// Read-only evidence summary. Local events never certify eBay recognition.
export function diagnoseShipment(shipment, events, submission, now = Date.now()) {
 const timeline = events.map(e => ({status:e.status, location:e.location,
  occurredAt:e.occurred_at, recordedAt:e.recorded_at, deliveryMethod:e.delivery_method || null}));
 const pickup = timeline.find(e => e.status === 'picked_up');
 const delivery = timeline.findLast(e => e.status === 'delivered');
 const span = pickup && delivery ? (Date.parse(delivery.occurredAt)-Date.parse(pickup.occurredAt))/1000 : null;
 return {
  checkedAt:new Date(now).toISOString(), trackingNumber:shipment.tracking_number,
  localStatus:shipment.status, testShipment:shipment.is_test, timeline,
  pickupToDeliverySeconds:Number.isFinite(span)?span:null,
  evidenceReview:delivery ? 'Confirm physical occurrence times against original driver or recipient evidence. Admin entry alone is not independent verification.' : 'No local delivery event recorded.',
  submission:submission?{state:submission.state,attemptStartedAt:submission.created_at,lastUpdatedAt:submission.updated_at}:null,
  submissionNote:submission?'This ledger describes seller tracking submission only.':'No submission through this application is recorded. Tracking may have been uploaded manually; this does not prove it is missing on eBay.',
  eventConnection:'not_connected', providerReceipt:null, ebayCarrierRecognition:'unverified',
  ebayAcceptanceScan:'unverified', ebayDelivered:'unverified',
  uploadTimeliness:'unverified', acceptanceTimeliness:'unverified',
  nextAction:'A supported carrier-event connection and authentic event evidence are required. Re-uploading tracking is not a delivery-event retry.'
 };
}

// Compare each published checkpoint to the original DB record by stable identity.
// Local publication, provider receipt and marketplace recognition remain separate.
export function checkPublication(shipment, events, snapshot) {
  const result = (state,count=0) => ({state,verifiedEvents:count,expectedEvents:events.length});
  if (shipment.is_test !== false) return result('excluded');
  if (!snapshot) return result('unavailable');
  if (snapshot.carrier !== 'Fulfillment' || snapshot.tracking !== shipment.tracking_number ||
      snapshot.local_status !== shipment.status || !Array.isArray(snapshot.events) ||
      !events.length || snapshot.events.length !== events.length) return result('different');
  const ids = new Set();
  for (const [index,actual] of snapshot.events.entries()) {
    const original = events[index];
    if (!actual?.id || ids.has(actual.id) || actual.id !== original.id ||
        actual.status !== original.status || Date.parse(actual.occurred_at) !== Date.parse(original.occurred_at) ||
        Date.parse(actual.recorded_at) !== Date.parse(original.recorded_at)) return result('different',ids.size);
    ids.add(actual.id);
  }
  if (snapshot.events.at(-1).status !== shipment.status) return result('different',ids.size);
  return result('published', ids.size);
}
