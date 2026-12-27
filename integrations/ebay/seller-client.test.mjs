import test from 'node:test';
import assert from 'node:assert/strict';
import {SellerClient, buildPlan, findAccepted} from './seller-client.mjs';
const shipment = {is_test:false,status:'picked_up',tracking_number:'F23456789ABCDEF012345',recipient:{name:'Test Recipient',address:'100 Example St',city:'Example',region:'NY',postal_code:'10001',country:'United States'}};
const order = {orderPaymentStatus:'PAID',cancelStatus:{cancelState:'NONE_REQUESTED'},lineItems:[{lineItemId:'line-1',quantity:1,lineItemFulfillmentStatus:'NOT_STARTED'}],fulfillmentStartInstructions:[{shippingStep:{shipTo:{fullName:'Test Recipient',contactAddress:{addressLine1:'100 Example St',city:'Example',stateOrProvince:'NY',postalCode:'10001',countryCode:'US'}}}}]};
const plan = () => buildPlan(shipment,order,{fulfillments:[]},'2026-01-01T12:00:00Z',Date.parse('2026-01-02'));
test('builds a seller tracking payload, never a delivery assertion',()=>{
 assert.deepEqual(plan(),{lineItems:[{lineItemId:'line-1',quantity:1}],shippedDate:'2026-01-01T12:00:00.000Z',shippingCarrierCode:'Fulfillment',trackingNumber:shipment.tracking_number});
 assert.equal('delivered' in plan(),false);
});
test('rejects test, label-only, wrong recipient, existing tracking and future pickup',()=>{
 for (const s of [{...shipment,is_test:true},{...shipment,status:'label_created'},{...shipment,recipient:{...shipment.recipient,postal_code:'99999'}}]) assert.throws(()=>buildPlan(s,order,{fulfillments:[]},'2026-01-01'));
 assert.throws(()=>buildPlan(shipment,order,{fulfillments:[{}]},'2026-01-01'));
 assert.throws(()=>buildPlan(shipment,order,{fulfillments:[]},'2099-01-01'));
});
test('requires paid uncancelled and entirely unfulfilled orders',()=>{
 for(const change of [{orderPaymentStatus:'PENDING'},{cancelStatus:{cancelState:'CANCEL_REQUESTED'}},{lineItems:[{lineItemId:'x',quantity:1,lineItemFulfillmentStatus:'FULFILLED'}]}]) assert.throws(()=>buildPlan(shipment,{...order,...change},{fulfillments:[]},'2026-01-01'));
});
test('exact carrier and tracking readback is acceptance, not Delivered',()=>{
 assert.equal(findAccepted({fulfillments:[{shipmentTrackingNumber:shipment.tracking_number,shippingCarrierCode:'Fulfillment',lineItems:plan().lineItems}]},plan()),true);
 assert.equal(findAccepted({fulfillments:[{shipmentTrackingNumber:shipment.tracking_number,shippingCarrierCode:'UPS',lineItems:plan().lineItems}]},plan()),false);
});
test('missing authorization makes zero network requests',async()=>{
 let calls=0;const c=new SellerClient({fetchImpl:async()=>{calls++;}});
 await assert.rejects(c.order('12-12345-12345'),/SELLER_AUTHORIZATION_NOT_CONFIGURED/);assert.equal(calls,0);
});
test('refreshes server-side once, uses production and redacts upstream failures',async()=>{
 const calls=[];const c=new SellerClient({clientId:'id',clientSecret:'secret',refreshToken:'refresh',fetchImpl:async(url,opts)=>{
 calls.push({url,opts});if(url.includes('oauth2'))return Response.json({access_token:'private',expires_in:7200});
 return Response.json({secret:'DO_NOT_ECHO'},{status:400});}});
 await assert.rejects(c.order('12-12345-12345'),/^Error: EBAY_HTTP_400$/);
 await assert.rejects(c.order('12-12345-12345'));
 assert.equal(calls.filter(c=>c.url.includes('oauth2')).length,1);
 assert.ok(calls.every(c=>c.url.startsWith('https://api.ebay.com/')&&c.opts.redirect==='error'));
 assert.equal(calls[1].opts.method,'GET');
});
