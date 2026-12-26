import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseShipment} from './diagnostics.mjs';
const shipment={tracking_number:'F7081C149DF6EF530D130',status:'delivered',is_test:false,recipient:{name:'private'}};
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
