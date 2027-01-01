import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const ui=readFileSync(new URL('./admin-ui.js',import.meta.url),'utf8').replaceAll('\r','');
const fn=ui.slice(ui.indexOf('function carrierEvidence('),ui.indexOf('function render(a,parcel)'));
const show=runInNewContext(fn+'\ncarrierEvidence',{esc:s=>String(s).replaceAll('<','&lt;'),et:x=>x});
const published={state:'published',verifiedEvents:2,expectedEvents:2};
const stamp='2027-01-01T01:00:00Z';
test('A matching public API and local delivery never supply a partner receipt or eBay scan',()=>{
 const out=show({checkedAt:stamp,publication:published,localStatus:'delivered',eventConnection:'not_connected',providerReceipt:null,lastEbayObservation:{has_updates:false,observed_at:stamp,order_banner:'Shipped'}});
 assert.match(out,/2 of 2 events match/);assert.match(out,/Partner Receipt<\/dt><dd>Unverified/);
 assert.match(out,/No updates visible/);assert.ok(out.includes(stamp));assert.doesNotMatch(out,/Delivered|Updates visible/);
});
test('Unavailable data is distinct from a checked negative and from a success',()=>{
 assert.doesNotMatch(show({publication:{state:'unavailable'}}),/updates visible|events match/i);
 assert.doesNotMatch(show({publication:{...published,verifiedEvents:1}}),/events match/);
 assert.doesNotMatch(show({publication:{...published,expectedEvents:0,verifiedEvents:0}}),/events match/);
 assert.match(show({publication:{state:'excluded'}}),/Trial excluded/);
 assert.match(show({publication:{state:'different'}}),/Records differ/);
 assert.doesNotMatch(show({checkedAt:stamp,lastEbayObservation:{has_updates:'false',observed_at:stamp}}),/updates visible/i);
 for(const invalid of [undefined,'invalid','2039-02-04T00:00:00Z'])assert.doesNotMatch(show({checkedAt:stamp,lastEbayObservation:{has_updates:true,observed_at:invalid}}),/updates visible/i);
});
test('A provider reference has no authority over eBay and stays out of the markup',()=>{
 const out=show({providerReceipt:{reference:'sensitive'},eventConnection:'unknown'});
 assert.match(out,/Review receipt/);assert.doesNotMatch(out,/sensitive|updates visible|Delivered/i);
 const updated=show({checkedAt:stamp,lastEbayObservation:{has_updates:true,observed_at:stamp}});
 assert.match(updated,/Updates visible/);assert.doesNotMatch(updated,/Delivered|events match/);
 assert.match(updated,/Partner Receipt<\/dt><dd>Unverified/);
});
