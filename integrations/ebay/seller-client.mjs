// Server-side only. No carrier registration or synthetic delivery events.
export const API = 'https://api.ebay.com';
export const SCOPE = 'https://api.ebay.com/oauth/api_scope/sell.fulfillment';
export const READ_SCOPE = SCOPE + '.readonly';
export class IntegrationError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
const requireValue = (ok, code) => { if (!ok) throw new IntegrationError(code); };
const norm = x => String(x ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
export function recipientMatches(shipment, order) {
  const steps = order?.fulfillmentStartInstructions;
  if (!Array.isArray(steps) || steps.length !== 1) return false;
  const target = steps[0]?.shippingStep?.shipTo;
  const addr = target?.contactAddress, recipient = shipment?.recipient;
  if (addr?.countryCode !== 'US' || !['US','UNITED STATES'].includes(norm(recipient?.country))) return false;
  const pairs = [[target.fullName, recipient.name],
    [[addr.addressLine1, addr.addressLine2].filter(Boolean).join(' '), recipient.address],
    [addr.city, recipient.city], [addr.stateOrProvince, recipient.region], [addr.postalCode, recipient.postal_code]];
  return !!norm(addr.addressLine1) && pairs.every(([a,b]) => !!norm(a) && norm(a) === norm(b));
}
export function sameLines(a,b) {
  if (!Array.isArray(a) || !a.length || !Array.isArray(b) || a.length !== b.length) return false;
  const ids = new Map();
  for (const x of a) {
    if (typeof x?.lineItemId !== 'string' || !x.lineItemId.trim() || ids.has(x.lineItemId)
      || !Number.isInteger(x.quantity) || x.quantity <= 0) return false;
    ids.set(x.lineItemId, x.quantity);
  }
  return b.every(x => Number.isInteger(x?.quantity) && ids.get(x.lineItemId) === x.quantity && ids.delete(x.lineItemId));
}
export function buildPlan(shipment, order, existing, pickupAt, now = Date.now()) {
  requireValue(shipment && !shipment.is_test, 'REAL_SHIPMENT_REQUIRED');
  requireValue(/^F[0-9A-F]{20}$/.test(shipment.tracking_number), 'INVALID_TRACKING');
  requireValue(['picked_up','in_transit','out_for_delivery','delivered'].includes(shipment.status), 'RECORDED_PICKUP_REQUIRED');
  requireValue(Number.isFinite(Date.parse(pickupAt)) && Date.parse(pickupAt) <= now, 'VALID_PICKUP_TIME_REQUIRED');
  requireValue(order?.orderPaymentStatus === 'PAID', 'PAID_ORDER_REQUIRED');
  requireValue(!order.cancelStatus || order.cancelStatus.cancelState === 'NONE_REQUESTED', 'CANCELLATION_REQUIRES_REVIEW');
  requireValue(Array.isArray(existing?.fulfillments), 'FULFILLMENT_RESPONSE_INVALID');
  requireValue(existing.fulfillments.length === 0 && (existing.total === undefined || existing.total === 0)
    && (order.fulfillmentHrefs === undefined || (Array.isArray(order.fulfillmentHrefs) && !order.fulfillmentHrefs.length))
    && !existing.warnings?.length, 'EXISTING_TRACKING_REQUIRES_REVIEW');
  requireValue(order.fulfillmentStartInstructions?.length === 1, 'SINGLE_DESTINATION_REQUIRED');
  const target = order.fulfillmentStartInstructions[0]?.shippingStep?.shipTo;
  const addr = target?.contactAddress;
  const recipient = shipment.recipient;
  requireValue(addr?.countryCode === 'US' && ['US','UNITED STATES'].includes(norm(recipient?.country)), 'US_DESTINATION_REQUIRED');
  // Conservative exact match: differences require a human review, never a silent reassignment.
  requireValue(recipientMatches(shipment, order), 'RECIPIENT_MISMATCH');
  requireValue(Array.isArray(order.lineItems) && order.lineItems.length > 0, 'ORDER_LINES_REQUIRED');
  const lineItems = order.lineItems.map(line => {
    requireValue(typeof line.lineItemId === 'string' && line.lineItemId.length > 0 &&
      Number.isInteger(line.quantity) && line.quantity > 0 && line.lineItemFulfillmentStatus === 'NOT_STARTED', 'UNFULFILLED_ORDER_REQUIRED');
    return { lineItemId: line.lineItemId, quantity: line.quantity };
  });
  requireValue(sameLines(lineItems, order.lineItems), 'AMBIGUOUS_ORDER_LINES');
  return { lineItems, shippedDate: new Date(pickupAt).toISOString(),
    shippingCarrierCode: 'Fulfillment', trackingNumber: shipment.tracking_number };
}
export class SellerClient {
  constructor({clientId, clientSecret, refreshToken, readOnly = false, fetchImpl = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms))}) {
    this.readOnly = readOnly === true;
    this.config = {clientId, clientSecret, refreshToken}; this.fetch = fetchImpl;
    this.token = null; this.expires = 0; this.renewing = null; this.sleep = sleep; this.retryAfter = 0;
  }
  configured() { return Object.values(this.config).every(v => typeof v === 'string' && v.length > 0); }
  async accessToken() {
    if (this.token && Date.now() < this.expires) return this.token;
    if (!this.configured()) throw new IntegrationError('SELLER_AUTHORIZATION_NOT_CONFIGURED', 503);
    if (!this.renewing) this.renewing = this.renew().finally(() => { this.renewing = null; });
    return this.renewing;
  }
  async renew() {
    const {clientId,clientSecret,refreshToken} = this.config;
    const response = await this.fetch(API + '/identity/v1/oauth2/token', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Basic ' + btoa(clientId + ':' + clientSecret),'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refreshToken,scope:this.readOnly ? READ_SCOPE : SCOPE})
    });
    if (!response.ok) throw new IntegrationError('SELLER_AUTHORIZATION_FAILED', 502);
    const body = await response.json();
    if (typeof body.access_token !== 'string' || !body.access_token || !(body.expires_in > 0) || !Number.isFinite(body.expires_in)) throw new IntegrationError('TOKEN_RESPONSE_INVALID', 502);
    this.token = body.access_token; this.expires = Date.now() + Math.max(0, body.expires_in - 60) * 1000;
    return this.token;
  }
  async request(path, method = 'GET', body) {
    const read = method === 'GET';
    if (!read && this.readOnly) throw new IntegrationError('READ_ONLY_CREDENTIALS',403);
    // A write may already have succeeded. Only idempotent reads can be retried.
    for (let attempt = 0; ; attempt++) {
      if (this.retryAfter > Date.now()) throw new IntegrationError('EBAY_HTTP_429', 429);
      const token = await this.accessToken();
      let response;
      try {
        response = await this.fetch(API + '/sell/fulfillment/v1/' + path, {
          method, redirect:'error', signal:AbortSignal.timeout(read ? 9500 : 20000),
          headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json'},
          ...(body ? {body:JSON.stringify(body)} : {})
        });
      } catch {
        if (read && attempt === 0) { await this.sleep(350 + Math.floor(Math.random()*250)); continue; }
        throw new IntegrationError(read ? 'EBAY_READ_UNAVAILABLE' : 'WRITE_RESULT_UNKNOWN', 502);
      }
      if (response.ok) return response;
      const status = response.status;
      await response.body?.cancel().catch(() => {});
      if (status === 401 && this.token === token) { this.token = null; this.expires = 0; }
      if (read && status === 401 && attempt === 0) continue;
      if (status === 429) {
        const raw = response.headers.get('retry-after');
        const until = raw && /^\d+$/.test(raw) ? Date.now() + Number(raw)*1000 : Date.parse(raw);
        this.retryAfter = Math.max(this.retryAfter, Date.now()+60000, Number.isFinite(until) ? until : 0);
        throw new IntegrationError('EBAY_HTTP_429', 429);
      }
      if (read && attempt === 0 && [502,503,504].includes(status) && !response.headers.has('retry-after')) {
        await this.sleep(350 + Math.floor(Math.random()*250)); continue;
      }
      throw new IntegrationError('EBAY_HTTP_' + status, 502);
    }
  }
  orderPath(orderId) {
    if (typeof orderId !== 'string' || !/^\d{2}-\d{5}-\d{5}$/.test(orderId)) throw new IntegrationError('INVALID_ORDER_ID');
    return 'order/' + encodeURIComponent(orderId);
  }
  async order(orderId) { return (await this.request(this.orderPath(orderId))).json(); }
  async recentOrders(offset = 0) {
    requireValue(Number.isInteger(offset) && offset >= 0 && offset <= 9975 && offset % 25 === 0, 'INVALID_OFFSET');
    return (await this.request('order?limit=25&offset=' + offset)).json();
  }
  async fulfillments(orderId) { return (await this.request(this.orderPath(orderId) + '/shipping_fulfillment')).json(); }
  async submit(orderId, plan) {
    const response = await this.request(this.orderPath(orderId) + '/shipping_fulfillment', 'POST', plan);
    if (response.status !== 201) throw new IntegrationError('UNEXPECTED_SUBMISSION_RESPONSE', 502);
    return {accepted:true};
  }
}
export function findAccepted(existing, plan) {
  return !!plan?.trackingNumber && !!norm(plan.shippingCarrierCode) && Array.isArray(existing?.fulfillments) &&
    existing.fulfillments.some(f => f?.shipmentTrackingNumber === plan.trackingNumber &&
      norm(f.shippingCarrierCode) === norm(plan.shippingCarrierCode) && sameLines(plan.lineItems, f.lineItems));
}
