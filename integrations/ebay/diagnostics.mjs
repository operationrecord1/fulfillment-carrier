// Read-only evidence summary. Local events never certify eBay recognition.
// Dates shown by Seller Hub lack a cut-off time. Use the earliest displayed
// handling date for a reminder only. Never infer a late shipment defect.
export function reviewMilestones(observations,events,now=Date.now()) {
  const rows=observations.filter(x=>Number.isFinite(Date.parse(x?.observed_at)) &&
    Date.parse(x.observed_at)<=now).sort((a,b)=>Date.parse(b.observed_at)-Date.parse(a.observed_at));
  const latest=rows[0];
  const effective=latest?Date.parse(latest.observed_at):null;
  const recentChange=events.some(e=>Date.parse(e.recorded_at)>effective);
  const noScans=x=>x?.has_updates===false&&x.shipped_step==='Upcoming'&&
    x.out_for_delivery_step==='Upcoming'&&x.delivery_step==='Upcoming';
  const checks=new Set();
  for(const r of rows){
    if(!noScans(r))break;
    checks.add(Date.parse(r.observed_at));
  }
  const ymd=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&
    new Date(v).toISOString().slice(0,10)===v;
  const date=[latest?.handoff_by,latest?.ship_by].filter(ymd).sort()[0]||null;
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const et=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  const days=date?(Date.parse(date)-Date.UTC(+et.year,+et.month-1,+et.day))/86400000:null;
  const reminder=!latest?'check_order':latest.delivery_step==='Complete'?'review_validation':
    days===null?'date_unknown':days<0?'review_handling':days===0?'today':days===1?'tomorrow':'later';
  return {reminder,date,checksWithoutScans:checks.size,
    comparisonSpanMs:checks.size>1?effective-Math.min(...checks):null,
    checkNeeded:!latest||recentChange||now-effective>=86400000,
    localChangedSinceCheck:!!latest&&recentChange};
}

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
