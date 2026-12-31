// Local-only Deno handler smoke tests. All network calls are intercepted and
// asserted. No account credentials or access to a real order are required.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const previousFetch=globalThis.fetch;
const previousDeno=globalThis.Deno;
after(()=>{globalThis.fetch=previousFetch;globalThis.Deno=previousDeno;});
let handler, role='admin', calls=[], hide=false, trial=false;
const staging={SUPABASE_ANON_KEY:'dummy-anon',SUPABASE_SERVICE_ROLE_KEY:'dummy-server',SUPABASE_URL:'https://unit.invalid'};
const orderId='12-12345-12345', shipmentId='45676734-4251-4b56-a601-b5412264674d';
const tracking='F0123456789ABCDEF0123';
const events=[{id:'local',status:'picked_up',occurred_at:'2026-01-01T09:00:00Z',recorded_at:'2026-01-01T09:00:01Z'}];
globalThis.Deno={env:{get:name=>staging[name]},serve:fn=>{handler=fn;}};
globalThis.fetch=async(url,options={})=>{
 const path=new URL(url); calls.push(path.pathname+path.search);
 assert.equal(path.hostname,'unit.invalid');
 if(path.pathname==='/auth/v1/user')return Response.json({id:'private'});
 if(path.pathname.endsWith('/fulfillment_operator_role'))return Response.json(role);
 if(path.pathname.endsWith('/ebay_watch_list'))return Response.json({items:[],more:false});
 if(path.pathname.endsWith('/shipments'))return Response.json([{id:shipmentId,status:'picked_up',tracking_number:tracking,is_test:trial,reference:orderId}]);
 if(path.pathname.endsWith('/tracking_events')){
   assert.equal(path.searchParams.get('superseded_at'),'is.null');
   return Response.json(events);
 }
 if(path.pathname.endsWith('/ebay_submissions'))return Response.json([]);
 if(path.pathname.endsWith('/ebay_package_observations'))return Response.json([{package_heading:'Tracking provided',shipped_step:'Upcoming'}]);
 if(path.pathname.endsWith('/fulfillment_tracking_v1')){
  assert.equal(options.headers.apikey,'dummy-anon');
  assert.equal(options.headers.Authorization,undefined);
  return hide ? new Response('',{status:503}) : Response.json({carrier:'Fulfillment',tracking,local_status:'picked_up',events});
 }
 throw new Error('Unmocked request');
};
const filename=resolve(import.meta.dirname,'edge-index.ts');
const source=stripTypeScriptTypes(readFileSync(filename,'utf8')).replace(/from '(\.\/[^']+)'/g,
  (_,path)=>"from '"+pathToFileURL(resolve(import.meta.dirname,path)).href+"'");
await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const send = (body,auth=true)=>handler(new Request('https://unit.invalid/ebay-seller',
 {method:'POST',headers:auth ? {Authorization:'Bearer local-dummy'} : {},body:JSON.stringify(body)}));

test('admin role and valid session required for all observation routes',async()=>{
 calls=[]; assert.equal((await send({action:'watch'},false)).status,401);assert.deepEqual(calls,[]);
 role='customer';
 for(const action of ['diagnostics','watch','recentOrders','submit','carrierMetadata']){
  calls=[]; assert.equal((await send({action,orderId,shipmentId})).status,403);
  assert.equal(calls.length,2);
 }
 role='admin';
});
test('no seller credentials means no eBay order request and no submission',async()=>{
 calls=[];
 const readiness=await (await send({action:'readiness'})).json();
 assert.equal(readiness.sellerCredentialsConfigured,false);assert.equal(readiness.submissionEnabled,false);
 assert.equal((await send({action:'recentOrders'})).status,503);
 assert.equal((await send({action:'submit',shipmentId,orderId,confirm:true})).status,503);
 assert.ok(!calls.some(p=>p.includes('/sell/')||p.includes('/ebay_submissions')));
});
test('carrier check takes no shipment input and has no seller fallback',async()=>{
 calls=[];
 const readiness=await (await send({action:'readiness'})).json();
 assert.equal(readiness.applicationConfigured,false);
 assert.equal(readiness.orderReadback,false);
 assert.equal((await send({action:'carrierMetadata',orderId})).status,400);
 assert.equal((await send(null)).status,400);
 assert.equal((await send([])).status,400);
 const r=await (await send({action:'carrierMetadata'})).json();
 assert.equal(r.state,'not_configured');assert.equal(r.eventRecognition,'unverified');
 assert.ok(!calls.some(p=>p.includes('shipments')||p.includes('orders')||p.includes('/sell/')));
});
test('a conflicting eBay reference stops every operation before external access',async()=>{
 for (const action of ['preview','submit','diagnostics','reconcile']){
  calls=[];
  const r=await send({action,orderId:'00-11111-22222',shipmentId,confirm:true});
  assert.equal(r.status,409);
  assert.equal((await r.json()).error,'ORDER_REFERENCE_MISMATCH');
  assert.ok(!calls.some(p=>p.includes('tracking_events')||p.includes('ebay_submissions')||p.includes('/sell/')));
  assert.ok(calls.some(p=>p.includes('reference:sender-%3E%3Ereference')));
 }
});
test('watch pagination, invalid reference and auth boundary',async()=>{
 for(const offset of [1,-25,200000,'0'])assert.equal((await send({action:'watch',offset})).status,400);
 assert.equal((await send({action:'watch',offset:25})).status,200);
 assert.equal((await send({action:'diagnostics',orderId:[orderId],shipmentId})).status,400);
 assert.equal((await send({action:'diagnostics',orderId,shipmentId:'-'.repeat(36)})).status,400);
});
test('admin compares the carrier feed, preserves observed upcoming, never contacts eBay by default',async()=>{
 calls=[]; const response=await send({action:'diagnostics',orderId,shipmentId});
 assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 const data=await response.json();
 assert.equal(data.publication.state,'published');assert.equal(data.lastEbayObservation.shipped_step,'Upcoming');
 assert.equal(data.sellerReadback.status,'skipped');assert.equal(data.ebayDelivered,'unverified');
 assert.ok(!calls.some(p=>p.includes('recipient')||p.includes('/sell/')));
 assert.doesNotMatch(JSON.stringify(data),/private|dummy|recipient.name/);
 hide=true;
 const partial=await (await send({action:'diagnostics',orderId,shipmentId})).json();
 assert.equal(partial.publication.state,'unavailable');assert.equal(partial.timeline.length,1);
 assert.equal(partial.lastEbayObservation.package_heading,'Tracking provided');hide=false;
});
test('trial shipments never go to seller APIs or reconciliation',async()=>{
 trial=true;
 try{
  for(const action of ['diagnostics','submit','preview','reconcile']){
    calls=[];
    const r=await send({action,shipmentId,orderId,readSeller:true,confirm:true});
    assert.equal(r.status,409);
    assert.equal((await r.json()).error,'REAL_SHIPMENT_REQUIRED');
    assert.ok(!calls.some(p=>p.includes('tracking_events')||p.includes('ebay_submissions')||p.includes('/sell/')));
  }
 }finally{trial=false;}
});
