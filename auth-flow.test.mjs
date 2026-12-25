import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as flow from './auth-flow.mjs';
const loc=new URL('https://fulfilment.site/');
const user={id:'customer-1',email:'customer@example.invalid'};
const session={user,access_token:'test-token',refresh_token:'test-refresh'};
const d={email:user.email,password:'synthetic-pass-123',confirm:'synthetic-pass-123',full_name:'Test Customer'};
function mock(){
  const calls=[];
  const auth={};
  for(const [method,data] of Object.entries({getUser:{user},signUp:{session:null},resend:{},resetPasswordForEmail:{},signInWithPassword:{session},setSession:{session},exchangeCodeForSession:{session},verifyOtp:{session},updateUser:{user}}))auth[method]=async (...args)=>{calls.push([method,...args]);return {data,error:null};};
  return {auth,calls};
}
test('redirect allowlist rejects parked double-L and arbitrary origins',()=>{
 assert.equal(flow.callbackURL(loc,'recovery'),'https://fulfilment.site/#reset-password');
 assert.equal(flow.callbackURL(loc,'signup'),'https://fulfilment.site/');
 assert.throws(()=>flow.callbackURL(new URL('https://fulfillment.site/'),'signup'));
 assert.throws(()=>flow.callbackURL(new URL('https://attacker.invalid/'),'recovery'));
 assert.throws(()=>flow.callbackURL(new URL('https://fulfilment.site/unapproved'),'recovery'));
});
test('registration sends only name metadata; confirmation required by provider',async()=>{
 const {auth,calls}=mock();assert.equal((await flow.register(auth,loc,d)).session,null);
 assert.deepEqual(calls[0],['signUp',{email:user.email,password:d.password,options:{data:{full_name:d.full_name},emailRedirectTo:loc.href}}]);
 await assert.rejects(()=>flow.register(auth,loc,{...d,confirm:'wrong'}));assert.equal(calls.length,1);
});
test('resend and recovery requests use approved callbacks',async()=>{
 const {auth,calls}=mock();await flow.resendConfirmation(auth,loc,d.email);await flow.sendRecovery(auth,loc,d.email);
 assert.deepEqual(calls,[['resend',{type:'signup',email:d.email,options:{emailRedirectTo:loc.href}}],['resetPasswordForEmail',d.email,{redirectTo:loc.href+'#reset-password'}]]);
});
test('sign in verifies identity and supports existing shorter passwords',async()=>{
 const {auth,calls}=mock();assert.deepEqual(await flow.signIn(auth,{...d,password:'old123'}),session);
 assert.equal(calls[1][0],'getUser');
 auth.getUser=async()=>({data:{user:{id:'wrong'}},error:null});await assert.rejects(()=>flow.signIn(auth,d));
});
test('recovery callback consumes actual credentials, direct route cannot reset',async()=>{
 const {auth,calls}=mock();
 assert.equal(flow.parseCallback(new URL(loc.href+'#reset-password')),null);
 const cb=flow.parseCallback(new URL(loc.href+'#access_token=x&refresh_token=y&type=recovery'));
 const result=await flow.consumeCallback(auth,cb);
 assert.equal(result.recovery,true);
 await assert.rejects(()=>flow.finishRecovery(auth,null,session,d));
 await assert.rejects(()=>flow.finishRecovery(auth,'different-user',session,d));
 assert.equal(calls.filter(c=>c[0]==='updateUser').length,0);
 await flow.finishRecovery(auth,user.id,session,d);
 assert.equal(calls.filter(c=>c[0]==='updateUser').length,1);
});
test('expired malformed links do not reuse cached session',async()=>{
 const {auth,calls}=mock();
 for(const tail of ['#error=access_denied&error_code=otp_expired','#access_token=x','#access_token=x&refresh_token=y&code=z']){
   await assert.rejects(()=>flow.consumeCallback(auth,flow.parseCallback(new URL(loc.href+tail))));
 }
 assert.equal(calls.length,0);
 auth.setSession=async()=>({data:{session},error:new Error('expired')});
 await assert.rejects(()=>flow.consumeCallback(auth,flow.parseCallback(new URL(loc.href+'#access_token=x&refresh_token=y&type=recovery'))));
});
test('code and token hash verify through auth; no update until grant',async()=>{
 const {auth,calls}=mock();await flow.consumeCallback(auth,flow.parseCallback(new URL(loc.href+'?code=fixture#reset-password')));
 await flow.consumeCallback(auth,flow.parseCallback(new URL(loc.href+'?token_hash=fixture&type=recovery')));
 assert.equal(calls[0][0],'exchangeCodeForSession');assert.equal(calls[2][0],'verifyOtp');
 assert.equal(calls.filter(c=>c[0]==='updateUser').length,0);
});
test('route wiring and authorization SQL unchanged',()=>{
 const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8');
 for(const route of ['login','register','forgot-password','reset-password'])assert.ok(html.includes("case '"+route+"':"));
 assert.match(html,/role=next/);assert.match(html,/rpc\('operator_role'\)/);
 assert.doesNotMatch(html,/fulfillment\.site\/#reset-password/);
});
