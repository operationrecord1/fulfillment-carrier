import test from 'node:test';
import assert from 'node:assert/strict';
import {audit,inspectDocument} from './check-direct.mjs';

const contract={
 openapi:'3.0.0',info:{version:'unit'},
 components:{schemas:{
  Package:{properties:{scans:{type:'array',items:{$ref:'#/components/schemas/Scan'}}}},
  Scan:{properties:{carrierScan:{type:'string'},previous:{$ref:'#/components/schemas/Scan'}}}
 }},
 paths:{'/unit':{
  get:{operationId:'readOnly'},
  post:{operationId:'testOnly',security:[{oauth:['unit.scope']}],
    requestBody:{content:{'application/json':{schema:{$ref:'#/components/schemas/Package'}}}}}
 }}
};
test('public contract check follows nested fields, paths, and scopes without looping',()=>{
 const [,post]=inspectDocument(contract).operations;
 assert.equal(post.mentionsScanInput,true);
 assert.deepEqual(post.scopes,['unit.scope']);
 assert.ok(post.requestFields.includes('scans[].carrierScan'));
 assert.throws(()=>inspectDocument({...contract,paths:{}}),/Empty/);
});
test('only reads public eBay contracts and exposes failures',async()=>{
 let calls=0;
 const report=await audit(async(url,options)=>{
  assert.equal(new URL(url).origin,'https://developer.ebay.com');
  assert.equal(options.method,'GET');assert.equal(options.headers,undefined);assert.equal(options.body,undefined);
  assert.equal(options.redirect,'error');calls++;
  return calls===1?new Response('',{status:503}):Response.json(contract);
 });
 assert.equal(calls,5);assert.equal(report.contractCount,4);assert.equal(report.nonGetCount,4);
 assert.equal(report.explicitScanInputCandidates.length,4);
 assert.ok(report.documents[0].error);
});
