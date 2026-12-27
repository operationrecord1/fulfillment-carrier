import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseShipment,checkPublication,reviewMilestones} from './diagnostics.mjs';
const reviewRow=iso=>({observed_at:iso,has_updates:false,shipped_step:'Upcoming',
  delivery_step:'Upcoming',out_for_delivery_step:'Upcoming',handoff_by:'2027-02-09',ship_by:'2027-02-10'});
test('evidence gaps use observed checks only, not a synchronization timer',()=>{
 const a=reviewRow('2027-02-07T23:00:00Z'),b=reviewRow('2027-02-08T11:00:00Z');
 const now=Date.parse('2027-02-08T12:00:00Z');
 const r=reviewMilestones([a,b,b,reviewRow('2090-01-01T00:00:00Z')],[],now);
 assert.equal(r.checksWithoutScans,2);assert.equal(r.comparisonSpanMs,43200000);
 assert.equal(r.reminder,'tomorrow');assert.equal(r.checkNeeded,false);
 const observed={...reviewRow('2027-02-08T01:00:00Z'),has_updates:true,shipped_step:'Complete'};
 assert.equal(reviewMilestones([a,observed,b],[],now).checksWithoutScans,1);
 assert.equal(reviewMilestones([observed,a],[],now).comparisonSpanMs,null);
 assert.equal(reviewMilestones([a,observed],[],now).checksWithoutScans,0);
 assert.equal(reviewMilestones([a],[],now+86400000).checkNeeded,true);
 assert.equal(reviewMilestones([b],[{recorded_at:'2027-02-08T11:01:00Z'}],now).checkNeeded,true);
});
test('handling reminders use the earlier US date, preserve unknown values and respect daylight time',()=>{
 const row=reviewRow('2027-02-01T00:00:00Z');
 const state=(s,v=row)=>reviewMilestones([v],[],Date.parse(s)).reminder;
 assert.equal(state('2027-02-09T04:59:00Z'),'tomorrow');
 assert.equal(state('2027-02-09T05:00:00Z'),'today');
 assert.equal(state('2027-02-10T05:00:00Z'),'review_handling');
 assert.equal(state('2027-07-02T04:01:00Z',{...row,handoff_by:'2027-07-02',ship_by:null}),'today');
 assert.equal(state('2027-02-08T12:00:00Z',{...row,handoff_by:'2027-02-31',ship_by:null}),'date_unknown');
 assert.equal(state('2027-02-11T05:00:00Z',{...row,delivery_step:'Complete',has_updates:true}),'review_validation');
 assert.equal(reviewMilestones([],[]).reminder,'check_order');
});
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
