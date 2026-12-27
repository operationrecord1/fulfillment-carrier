import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessCarriers, checkCarrier } from './carrier-readiness.mjs';

test('similar carrier names do not establish Fulfillment integration', () => {
  assert.equal(assessCarriers({shippingCarriers:[{shippingCarrier:'EFS',description:'EFS Fulfillment Service'}]}).listed,false);
});
test('a listed carrier still does not prove delivery event ingestion', () => {
  const result=assessCarriers({shippingCarriers:[{shippingCarrier:'Fulfillment',description:'Fulfillment'}]});
  assert.equal(result.listed,true); assert.equal(result.deliveryEventIntegration,'not_verified');
});
test('sandbox check is read-only and cannot redirect bearer credentials', async () => {
  await checkCarrier({token:'mock-only',fetchImpl:async(url,options)=>{
    assert.equal(url,'https://api.sandbox.ebay.com/sell/metadata/v1/shipping/marketplace/EBAY_US/get_shipping_carriers');
    assert.equal(options.method,'GET'); assert.equal(options.redirect,'error');
    return {ok:true,json:async()=>({shippingCarriers:[]})};
  }});
});
test('missing credentials and API failure are not reported as success',async()=>{
  await assert.rejects(checkCarrier({token:''}),/APPLICATION_TOKEN/);
  await assert.rejects(checkCarrier({token:'mock',fetchImpl:async()=>({ok:false,status:401})}),/401/);
});
