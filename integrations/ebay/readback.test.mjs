import test from 'node:test';
import assert from 'node:assert/strict';
import {SellerClient, READ_SCOPE, buildPlan, findAccepted} from './seller-client.mjs';
import {inspectSeller, recentOrders} from './readback.mjs';

const id = '12-12345-12345', now = Date.parse('2026-02-01T05:00:00Z');
const shipping = {countryCode:'US',addressLine1:'10 Private Ln',city:'Springfield',stateOrProvince:'CA',postalCode:'90000'};
const shipTo = {contactAddress:shipping,fullName:'Private Recipient'};
const shipment = {tracking_number:'F0123456789ABCDEF0123',is_test:false,status:'delivered',
  recipient:{name:'Private Recipient',address:'10 Private Ln',city:'Springfield',region:'CA',postal_code:'90000',country:'US'}};
const lines = [{lineItemId:'id1',quantity:1}];
const order = {orderId:id,orderPaymentStatus:'PAID',orderFulfillmentStatus:'FULFILLED',
  lineItems:[{...lines[0],lineItemFulfillmentStatus:'FULFILLED',lineItemFulfillmentInstructions:{
    shipByDate:'2026-02-01T08:00:00Z',maxEstimatedDeliveryDate:'2026-02-09T23:00:00Z'}}],
  fulfillmentStartInstructions:[{shippingStep:{shipTo}}],buyer:{username:'secretbuyer'}};
const pkg = {shipmentTrackingNumber:shipment.tracking_number,shippingCarrierCode:'fulfillment',
  lineItems:lines,shippedDate:'2026-02-01T04:00:00Z'};
const api = (o=order, list=[pkg]) => ({configured:()=>true,order:async()=>o,fulfillments:async()=>({fulfillments:list})});
const veryPrivate = /Private|secretbuyer|Springfield|90000|id1/;
const fakeConfig = {clientId:'id',clientSecret:'secret',refreshToken:'secret',sleep:async()=>{}};

test('manually saved package without ledger is readable and cannot satisfy any carrier milestone',async()=>{
 const out=await inspectSeller(api(),id,shipment,now);
 assert.equal(out.status,'matched'); assert.equal(out.sellerState,'FULFILLED');
 assert.equal(out.alert,'review_scans'); assert.equal(out.sellerShippedDate,'2026-02-01T04:00:00.000Z');
 assert.equal(out.uploadTime,null);assert.equal(out.acceptanceScan,'unverified');
 assert.equal(out.packageProgress,'unverified');assert.equal(out.delivery,'unverified');
 assert.doesNotMatch(JSON.stringify(out),veryPrivate);
});
test('no credential or test data performs no upstream call',async()=>{
 let calls=0; const a=api(); a.order=async()=>{calls++}; a.configured=()=>false;
 assert.equal((await inspectSeller(a,id,shipment)).status,'not_configured');
 await assert.rejects(recentOrders(a),/SELLER_AUTHORIZATION_NOT_CONFIGURED/);
 a.configured=()=>true;
 assert.equal((await inspectSeller(a,id,{...shipment,is_test:true})).status,'ineligible');
 assert.equal(calls,0);
});
test('mismatched and ambiguous package states cannot be mistaken for matched',async()=>{
 for(const [o,p,status] of [
   [{...order,orderId:'12-11111-11111'},[pkg],'order_mismatch'],
   [order,[],'missing'], [order,[{...pkg,shipmentTrackingNumber:'another'}],'tracking_mismatch'],
   [order,[{...pkg,shippingCarrierCode:'Other'}],'carrier_mismatch'],
   [order,[{...pkg,lineItems:[{lineItemId:'id1',quantity:2}]}],'partial_or_multiple'],
   [order,[pkg,pkg],'ambiguous'], [order,[pkg,{...pkg,shipmentTrackingNumber:'other'}],'partial_or_multiple'],
   [{...order,fulfillmentStartInstructions:[]},[pkg],'recipient_review'],
   [{...order,fulfillmentHrefs:['x']},[],'unavailable']
 ]) assert.equal((await inspectSeller(api(o,p),id,shipment)).status,status);
 assert.equal(findAccepted({fulfillments:[{...pkg,lineItems:[...lines,...lines]}]},
   {shippingCarrierCode:'Fulfillment',trackingNumber:shipment.tracking_number,lineItems:lines}),false);
});
test('readback errors and response details are sanitized',async()=>{
 const c=api(); c.order=async()=>{throw Error('Private data')};
 assert.deepEqual(await inspectSeller(c,id,shipment),{status:'unavailable',code:'EBAY_READ_UNAVAILABLE'});
 c.order=async()=>order;c.fulfillments=async()=>({total:2,fulfillments:[pkg]});
 assert.deepEqual(await inspectSeller(c,id,shipment),{status:'unavailable',code:'EBAY_RESPONSE_INCOMPLETE'});
});
test('open orders use earliest unfinished deadline, estimates separate, no PII',async()=>{
 const line = d=>({lineItemFulfillmentStatus:'NOT_STARTED',lineItemFulfillmentInstructions:{shipByDate:d}});
 const o={...order,orderFulfillmentStatus:'IN_PROGRESS',lineItems:[...order.lineItems,line('2026-02-02T00:00:00Z'),line('2026-02-01T23:00:00Z')]};
 const c=api();c.recentOrders=async()=>({total:5,orders:[o,{...o,lineItems:[line('2026-01-31T00:00:00Z')]},
  {...o,lineItems:[line(null)]},{...o,orderPaymentStatus:'PENDING'},order]});
 const data=await recentOrders(c,0,now);
 assert.deepEqual(data.orders.map(x=>x.alert),['due_soon','deadline_passed','unknown','review_order','review_scans']);
 assert.equal(data.orders[0].shipBy,'2026-02-01T23:00:00.000Z');
 assert.equal(data.orders[0].latestEstimate,'2026-02-09T23:00:00.000Z');
 assert.doesNotMatch(JSON.stringify(data),veryPrivate);
 c.recentOrders=async()=>({total:0});assert.deepEqual((await recentOrders(c)).orders,[]);
 c.recentOrders=async()=>({total:26,offset:0,orders:Array(25).fill(o)});assert.equal((await recentOrders(c)).next,25);
});
test('parallel GETs share one token renewal, read-only scope never permits a POST',async()=>{
 const calls=[]; const c=new SellerClient({...fakeConfig,readOnly:true,fetchImpl:async(url,opts)=>{
  calls.push([url,opts.method]);
  if(url.includes('/oauth2/')){ assert.equal(opts.body.get('scope'),READ_SCOPE);return Response.json({access_token:'mock',expires_in:3600}); }
  if(url.endsWith('/shipping_fulfillment'))return Response.json({fulfillments:[pkg]});
  if(url.endsWith('order?limit=25&offset=25'))return Response.json({orders:[],total:25,offset:25});
  return Response.json(order);
 }});
 assert.equal((await inspectSeller(c,id,shipment)).status,'matched');await recentOrders(c,25);
 await assert.rejects(c.submit(id,{}),/READ_ONLY_CREDENTIALS/);
 await assert.rejects(c.recentOrders(-1),/INVALID_OFFSET/);
 assert.deepEqual(calls.map(x=>x[1]),['POST','GET','GET','GET']);
});
test('read retry is bounded and no write is automatically replayed',async()=>{
 for(const [status,expected,reads,writes] of [[401,2,2,1],[502,1,2,1],[503,1,2,1],[403,1,1,1],[429,1,1,0]]){
  let tokens=0,gets=0,posts=0;
  const c=new SellerClient({...fakeConfig,fetchImpl:async(url,opts)=>{
   if(url.includes('oauth2'))return Response.json({access_token:'test'+(++tokens),expires_in:3600});
   if(opts.method==='GET')gets++;else posts++;return Response.json({private:'Private'},{status});
  }});
  await assert.rejects(c.order(id),new RegExp('EBAY_HTTP_'+status));
  assert.equal(tokens,expected);assert.equal(gets,reads);
  await assert.rejects(c.submit(id,{}));assert.equal(posts,writes);
 }
});
test('transport interruption on GET may recover but an ambiguous write stops immediately',async()=>{
 let count=0;
 const c=new SellerClient({...fakeConfig,fetchImpl:async(url,opts)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'test',expires_in:3600});
  count++;
  if(count===1 || opts.method==='POST')throw Error('Private network failure');
  return Response.json(order);
 }});
 assert.equal((await c.order(id)).orderId,id);assert.equal(count,2);
 await assert.rejects(c.submit(id,{}),/WRITE_RESULT_UNKNOWN/);assert.equal(count,3);
});
test('conflicting existing records or missing destination components block a new submission',()=>{
 const unfulfilled={...order,lineItems:[{...lines[0],lineItemFulfillmentStatus:'NOT_STARTED'}]};
 const plan=(o,p,s=shipment)=>buildPlan(s,o,p,'2026-01-01',now);
 assert.throws(()=>plan({...unfulfilled,fulfillmentHrefs:['package']},{fulfillments:[]}),/EXISTING_TRACKING/);
 assert.throws(()=>plan(unfulfilled,{fulfillments:[],total:1}),/EXISTING_TRACKING/);
 const empty={...unfulfilled,fulfillmentStartInstructions:[{shippingStep:{shipTo:{...shipTo,fullName:''}}}]};
 assert.throws(()=>plan(empty,{fulfillments:[]},{...shipment,recipient:{...shipment.recipient,name:''}}),/RECIPIENT_MISMATCH/);
});
