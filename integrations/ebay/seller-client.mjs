// Server-side only. No carrier registration or synthetic delivery events.
export const API = 'https://api.ebay.com';
export const SCOPE = 'https://api.ebay.com/oauth/api_scope/sell.fulfillment';
export class IntegrationError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
const requireValue = (ok, code) => { if (!ok) throw new IntegrationError(code); };
const norm = x => String(x ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
export function buildPlan(shipment, order, existing, pickupAt, now = Date.now()) {
  requireValue(shipment && !shipment.is_test, 'REAL_SHIPMENT_REQUIRED');
  requireValue(/^F[0-9A-F]{20}$/.test(shipment.tracking_number), 'INVALID_TRACKING');
  requireValue(['picked_up','in_transit','out_for_delivery','delivered'].includes(shipment.status), 'RECORDED_PICKUP_REQUIRED');
  requireValue(Number.isFinite(Date.parse(pickupAt)) && Date.parse(pickupAt) <= now, 'VALID_PICKUP_TIME_REQUIRED');
  requireValue(order?.orderPaymentStatus === 'PAID', 'PAID_ORDER_REQUIRED');
  requireValue(!order.cancelStatus || order.cancelStatus.cancelState === 'NONE_REQUESTED', 'CANCELLATION_REQUIRES_REVIEW');
  requireValue(Array.isArray(existing?.fulfillments), 'FULFILLMENT_RESPONSE_INVALID');
  requireValue(existing.fulfillments.length === 0, 'EXISTING_TRACKING_REQUIRES_REVIEW');
  requireValue(order.fulfillmentStartInstructions?.length === 1, 'SINGLE_DESTINATION_REQUIRED');
  const target = order.fulfillmentStartInstructions[0]?.shippingStep?.shipTo;
  const addr = target?.contactAddress;
  const recipient = shipment.recipient;
  requireValue(addr?.countryCode === 'US' && ['US','UNITED STATES'].includes(norm(recipient?.country)), 'US_DESTINATION_REQUIRED');
  // Conservative exact match: differences require a human review, never a silent reassignment.
  requireValue(norm(target.fullName) === norm(recipient.name) &&
    norm([addr.addressLine1, addr.addressLine2].filter(Boolean).join(' ')) === norm(recipient.address) &&
    norm(addr.city) === norm(recipient.city) && norm(addr.stateOrProvince) === norm(recipient.region) &&
    norm(addr.postalCode) === norm(recipient.postal_code), 'RECIPIENT_MISMATCH');
  requireValue(Array.isArray(order.lineItems) && order.lineItems.length > 0, 'ORDER_LINES_REQUIRED');
  const lineItems = order.lineItems.map(line => {
    requireValue(typeof line.lineItemId === 'string' && line.lineItemId.length > 0 &&
      Number.isInteger(line.quantity) && line.quantity > 0 && line.lineItemFulfillmentStatus === 'NOT_STARTED', 'UNFULFILLED_ORDER_REQUIRED');
    return { lineItemId: line.lineItemId, quantity: line.quantity };
  });
  return { lineItems, shippedDate: new Date(pickupAt).toISOString(),
    shippingCarrierCode: 'Fulfillment', trackingNumber: shipment.tracking_number };
}
export class SellerClient {
  constructor({clientId, clientSecret, refreshToken, fetchImpl = fetch}) {
    this.config = {clientId, clientSecret, refreshToken}; this.fetch = fetchImpl;
    this.token = null; this.expires = 0;
  }
  configured() { return Object.values(this.config).every(v => typeof v === 'string' && v.length > 0); }
  async accessToken() {
    if (this.token && Date.now() < this.expires) return this.token;
    if (!this.configured()) throw new IntegrationError('SELLER_AUTHORIZATION_NOT_CONFIGURED', 503);
    const {clientId,clientSecret,refreshToken} = this.config;
    const response = await this.fetch(API + '/identity/v1/oauth2/token', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Basic ' + btoa(clientId + ':' + clientSecret),'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refreshToken,scope:SCOPE})
    });
    if (!response.ok) throw new IntegrationError('SELLER_AUTHORIZATION_FAILED', 502);
    const body = await response.json();
    if (!body.access_token || !Number.isFinite(body.expires_in)) throw new IntegrationError('TOKEN_RESPONSE_INVALID', 502);
    this.token = body.access_token; this.expires = Date.now() + Math.max(0, body.expires_in - 60) * 1000;
    return this.token;
  }
  async request(path, method = 'GET', body) {
    const token = await this.accessToken();
    const response = await this.fetch(API + '/sell/fulfillment/v1/' + path, {
      method, redirect:'error', signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json'},
      ...(body ? {body:JSON.stringify(body)} : {})
    });
    // Never echo raw upstream errors: they can contain customer data or request values.
    if (!response.ok) throw new IntegrationError('EBAY_HTTP_' + response.status, 502);
    return response;
  }
  orderPath(orderId) {
    if (!/^\d{2}-\d{5}-\d{5}$/.test(orderId)) throw new IntegrationError('INVALID_ORDER_ID');
    return 'order/' + encodeURIComponent(orderId);
  }
  async order(orderId) { return (await this.request(this.orderPath(orderId))).json(); }
  async fulfillments(orderId) { return (await this.request(this.orderPath(orderId) + '/shipping_fulfillment')).json(); }
  async submit(orderId, plan) {
    const response = await this.request(this.orderPath(orderId) + '/shipping_fulfillment', 'POST', plan);
    if (response.status !== 201) throw new IntegrationError('UNEXPECTED_SUBMISSION_RESPONSE', 502);
    return {accepted:true};
  }
}
export function findAccepted(existing, plan) {
  return existing?.fulfillments?.some(f => f.shipmentTrackingNumber === plan.trackingNumber &&
    norm(f.shippingCarrierCode) === norm(plan.shippingCarrierCode) &&
    plan.lineItems.every(line => f.lineItems?.some(actual => actual.lineItemId === line.lineItemId && actual.quantity === line.quantity))) === true;
}
