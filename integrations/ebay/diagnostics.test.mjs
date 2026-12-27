import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseShipment,checkPublication} from './diagnostics.mjs';
const shipment={tracking_number:'F0123456789ABCDEF0123',status:'delivered',is_test:false,recipient:{name:'private'}};
test('carrier publication requires exact ordered, unique local events without implying eBay receipt',()=>{
 const events=['picked_up','delivered'].map((status,i)=>({id:'e'+i,status,
   occurred_at:'2026-01-01T0'+i+':00:00.000Z',recorded_at:'2026-01-01T0'+i+':00:02.000Z'}));
 const data={carrier:'Fulfillment',tracking:shipment.tracking_number,local_status:shipment.status,events};
 assert.deepEqual(checkPublication(shipment,events,data),{state:'published',verifiedEvents:2,expectedEvents:2});
 assert.equal(checkPublication({...shipment,is_test:true},events,data).state,'excluded');
 assert.equal(checkPublication(shipment,events,null).state,'unavailable');
 for(const change of [{carrier:'Other'},{tracking:'other'},{local_status:'picked_up'},{events:[]},
   {events:events.slice(1)},{events:[events[0],events[0]]},{events:[...events].reverse()},
   {events:[events[0],{...events[1],recorded_at:'invalid'}]}]){
  assert.equal(checkPublication(shipment,events,{...data,...change}).state,'different');
 }
});
test('local delivered and accepted upload never imply recognized scans or delivery',()=>{
 const result=diagnoseShipment(shipment,[],{state:'accepted',created_at:'2026-12-26T17:00:00Z',updated_at:'2026-12-26T17:01:00Z'});
 assert.equal(result.ebayDelivered,'unverified'); assert.equal(result.ebayAcceptanceScan,'unverified');
 assert.equal(result.uploadTimeliness,'unverified'); assert.equal(result.eventConnection,'not_connected');
 assert.equal(JSON.stringify(result).includes('private'),false);
});
test('missing ledger does not falsely report manual tracking absent',()=>{
 const result=diagnoseShipment(shipment,[],null);
 assert.equal(result.submission,null); assert.match(result.submissionNote,/manually/);
 assert.equal(result.pickupToDeliverySeconds,null);
});
test('preserves occurrence and entry times and exposes short sequence for review',()=>{
 const result=diagnoseShipment(shipment,[
 {status:'picked_up',occurred_at:'2026-12-26T17:21:31.933Z',recorded_at:'2026-12-26T17:21:32.901Z'},
 {status:'delivered',occurred_at:'2026-12-26T17:22:54.565Z',recorded_at:'2026-12-26T17:22:55.709Z',delivery_method:'Handed to recipient'}
 ],null,Date.parse('2026-12-26T18:00:00Z'));
 assert.equal(result.pickupToDeliverySeconds,82.632);
 assert.equal(result.timeline[1].occurredAt,'2026-12-26T17:22:54.565Z');
 assert.notEqual(result.timeline[1].occurredAt,result.timeline[1].recordedAt);
 assert.match(result.evidenceReview,/physical occurrence/);
});
