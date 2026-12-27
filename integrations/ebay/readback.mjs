// Seller order data is evidence of package registration only. Nothing in this
// API confirms the "Shipped to buyer" milestone in eBay's Track package panel.
import { IntegrationError, recipientMatches, sameLines } from './seller-client.mjs';

const orderPattern = /^\d{2}-\d{5}-\d{5}$/;
const utc = x => typeof x === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(x)
  && Number.isFinite(Date.parse(x)) ? new Date(x).toISOString() : null;
const state = value => ['NOT_STARTED','IN_PROGRESS','FULFILLED'].includes(value) ? value : 'UNKNOWN';
const invalid = () => { throw new IntegrationError('EBAY_RESPONSE_INCOMPLETE', 502); };

function summary(order, now) {
  if (typeof order?.orderId !== 'string' || !orderPattern.test(order.orderId)
    || !Array.isArray(order.lineItems) || !order.lineItems.length) invalid();
  const items = order.lineItems, active = items.filter(x => x?.lineItemFulfillmentStatus !== 'FULFILLED');
  const dates = (lines, key) => lines.map(x => utc(x?.lineItemFulfillmentInstructions?.[key])).filter(Boolean).sort();
  const schedule = dates(active.length ? active : items, 'shipByDate');
  const shipBy = schedule[0] || null, complete = state(order.orderFulfillmentStatus) === 'FULFILLED';
  const cancelled = order.cancelStatus && order.cancelStatus.cancelState !== 'NONE_REQUESTED';
  let alert = 'unknown';
  if (cancelled || order.orderPaymentStatus !== 'PAID') alert = 'review_order';
  else if (complete) alert = 'review_scans';
  else if (shipBy && active.length && state(order.orderFulfillmentStatus) !== 'UNKNOWN') {
    const remaining = Date.parse(shipBy) - now;
    alert = remaining <= 0 ? 'deadline_passed' : remaining <= 86400000 ? 'due_soon' : 'open';
  }
  return {
    orderId: order.orderId, createdAt: utc(order.creationDate),
    sellerState: state(order.orderFulfillmentStatus), shipBy, alert,
    incompleteDeadlines: schedule.length !== (active.length || items.length),
    earliestEstimate: dates(items,'minEstimatedDeliveryDate')[0] || null,
    latestEstimate: dates(items,'maxEstimatedDeliveryDate').at(-1) || null,
    lineCount: items.length
  };
}

export async function recentOrders(client, offset = 0, now = Date.now()) {
  if (!client.configured()) throw new IntegrationError('SELLER_AUTHORIZATION_NOT_CONFIGURED',503);
  const page = await client.recentOrders(offset);
  const orders = page?.total === 0 && page.orders === undefined ? [] : page?.orders;
  if (!Array.isArray(orders) || orders.length > 25 || !Number.isInteger(page.total)
    || page.total < orders.length || (page.offset !== undefined && page.offset !== offset)) invalid();
  return {checkedAt:new Date(now).toISOString(), offset, total:page.total,
    next: orders.length === 25 && page.total > offset + 25 && offset < 9975 ? offset + 25 : null,
    orders: orders.map(o => summary(o,now))};
}

export async function inspectSeller(client, orderId, shipment, now = Date.now()) {
  if (!client.configured()) return {status:'not_configured'};
  if (!shipment || shipment.is_test !== false || !/^F[0-9A-F]{20}$/.test(shipment.tracking_number || ''))
    return {status:'ineligible'};
  // No ledger prerequisite. Manual uploads are first-class readback candidates.
  try {
    const [order, packages] = await Promise.all([client.order(orderId), client.fulfillments(orderId)]);
    if (order?.orderId !== orderId) return {status:'order_mismatch'};
    const details = summary(order,now);
    const list = packages?.total === 0 && packages.fulfillments === undefined ? [] : packages?.fulfillments;
    if (!Array.isArray(list) || packages.warnings?.length ||
      (packages.total !== undefined && list.length !== packages.total) ||
      (Array.isArray(order.fulfillmentHrefs) && order.fulfillmentHrefs.length > list.length)) invalid();
    const matching = list.filter(p => p?.shipmentTrackingNumber === shipment.tracking_number);
    const item = matching.length === 1 ? matching[0] : null;
    const carrierMatched = !!item && typeof item.shippingCarrierCode === 'string'
      && item.shippingCarrierCode.trim().toUpperCase() === 'FULFILLMENT';
    const linesMatched = !!item && sameLines(order.lineItems, item.lineItems);
    const recipientMatched = recipientMatches(shipment,order);
    const status = !list.length ? 'missing' : !matching.length ? 'tracking_mismatch'
      : matching.length > 1 ? 'ambiguous' : !carrierMatched ? 'carrier_mismatch'
      : !linesMatched || list.length !== 1 ? 'partial_or_multiple'
      : !recipientMatched ? 'recipient_review' : 'matched';
    return {...details, status, trackingMatched: !!item, carrierMatched, linesMatched, recipientMatched,
      sellerShippedDate: carrierMatched && linesMatched ? utc(item.shippedDate) : null,
      uploadTime: null, acceptanceScan: 'unverified', packageProgress: 'unverified', delivery: 'unverified'};
  } catch (error) {
    const code = error instanceof IntegrationError && /^(EBAY_HTTP_\d{3}|EBAY_RESPONSE_INCOMPLETE|SELLER_AUTHORIZATION_FAILED|TOKEN_RESPONSE_INVALID|EBAY_READ_UNAVAILABLE)$/.test(error.code)
      ? error.code : 'EBAY_READ_UNAVAILABLE';
    return {status:'unavailable',code};
  }
}
