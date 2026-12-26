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
