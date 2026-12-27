import test from 'node:test';
import assert from 'node:assert/strict';
import {applicationCheck} from './ebay-application.mjs';

const oauth='https://api.ebay.com/identity/v1/oauth2/token';
const carriers='https://api.ebay.com/sell/metadata/v1/shipping/marketplace/EBAY_US/get_shipping_carriers';
const token=()=>Response.json({access_token:'dummy-app-token',expires_in:7200});
const rows=()=>Response.json({shippingCarriers:[{shippingCarrier:'ABC',description:'EFS Fulfillment Service'}]});
const make=(fetchImpl,clock=Date.now)=>applicationCheck({clientId:'id',clientSecret:'private-sample',fetchImpl,clock});
test('the app-only check never asks for seller consent, orders or customer data',async()=>{
 const calls=[];
 const app=make(async(url,options)=>{
   calls.push([url,options]);
   return url===oauth?token():rows();
 });
 const [a,b]=await Promise.all([app.read(),app.read()]);
 assert.deepEqual(a,b);assert.equal(a.state,'checked');assert.equal(a.listed,false);
 assert.equal(a.eventRecognition,'unverified');assert.equal((await app.read()).cached,true);
 assert.deepEqual(calls.map(([u,o])=>[u,o.method,o.redirect]),[[oauth,'POST','error'],[carriers,'GET','error']]);
 const form=calls[0][1].body;
 assert.deepEqual(Object.fromEntries(form),{grant_type:'client_credentials',scope:'https://api.ebay.com/oauth/api_scope'});
 assert.equal(calls[1][1].body,undefined);assert.equal(calls[1][1].headers.Authorization,'Bearer dummy-app-token');
 assert.doesNotMatch(JSON.stringify(a),/dummy-app-token|private-sample|ABC/);
});
test('name appears in a directory, carrier scans remain unverified',async()=>{
 const r=await make(async u=>u===oauth?token():Response.json({shippingCarriers:[{shippingCarrier:'XX',description:'Fulfillment'}]})).read();
 assert.equal(r.listed,true);assert.equal(r.eventRecognition,'unverified');
});
test('no credentials, no calls, and an upstream error never dumps a secret',async()=>{
 let calls=0;
 const app=applicationCheck({fetchImpl:async()=>{calls++;throw Error('unexpected');}});
 assert.equal((await app.read()).state,'not_configured');assert.equal(calls,0);
 const r=await make(async()=>new Response('private-sample',{status:400})).read();
 assert.equal(r.http,400);assert.equal(r.state,'authorization_failed');
 assert.doesNotMatch(JSON.stringify(r),/private-sample/);
});
test('an incomplete directory cannot establish a missing carrier',async()=>{
 for(const body of [null,{shippingCarriers:[]},{shippingCarriers:[{}]},
   {shippingCarriers:[{shippingCarrier:'ABC'}],total:2},
   {shippingCarriers:[{shippingCarrier:'ABC'}],warnings:['partial']}]){
   const r=await make(async u=>u===oauth?token():Response.json(body)).read();
   assert.equal(r.state,'incomplete_metadata');assert.equal(r.listed,undefined);
 }
});
test('expiry refresh, 401 limit, cached results and 429 cooldown',async()=>{
 let now=Date.parse('2026-01-02T00:00Z'), grants=0, reads=0;
 const app=make(async u=>{
  if(u===oauth){grants++;return token();}
  reads++;
  if(reads===1)return new Response(null,{status:401});
  if(reads===3)return new Response(null,{status:429,headers:{'Retry-After':'180'}});
  return rows();
 },()=>now);
 assert.equal((await app.read()).state,'checked');assert.equal(grants,2);
 now+=301000;assert.equal((await app.read()).http,429);
 now+=61000;assert.equal((await app.read()).state,'retry_later');assert.equal(reads,3);
 now+=120000;assert.equal((await app.read()).state,'checked');assert.equal(grants,2);
 now+=7300000;assert.equal((await app.read()).state,'checked');assert.equal(grants,3);
 let calls=0;
 const no=await make(async u=>{calls++;return u===oauth?token():new Response(null,{status:401});}).read();
 assert.equal(no.http,401);assert.equal(calls,4);
});
