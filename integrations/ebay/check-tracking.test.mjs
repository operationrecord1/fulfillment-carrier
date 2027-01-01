import test from 'node:test';
import assert from 'node:assert/strict';
import {checkTracking} from './check-tracking.mjs';

const number = 'F' + 'A'.repeat(20);
const site = 'https://fulfilment.site/';
const server = 'https://gbkvcpeejqsoyjrtfywq.supabase.co';
const path = 'assets/portal.js?v=eeaf499fb320';
const tag = '<script type="module" src="' + path + '"></script>';
const bundle = "createClient(\n  '" + server + "',\n  'sb_publishable_unit-test'\n)";
const sample = {carrier:'Fulfillment',tracking:number,local_status:'picked_up',
  physical_dispatch:'unverified',marketplace_recognition:'unverified',
  events:[{id:'event-a',status:'picked_up',occurred_at:'2026-12-26T00:00:00Z',recorded_at:'2026-12-26T00:00:01Z'}]};

function fixture({html=tag, script=bundle, post=sample, get=post, invalid=null}={}) {
  const calls=[];
  return {calls,async send(url,init){
    calls.push(url);
    assert.equal(init.redirect,'error');
    if(url===site) return new Response(html);
    if(url===site+path) return new Response(script);
    const req=new URL(url);
    assert.equal(req.origin,server);
    assert.equal(req.pathname,'/rest/v1/rpc/fulfillment_tracking_v1');
    assert.equal(init.headers.apikey,'sb_publishable_unit-test');
    if(init.method==='GET'){
      assert.equal(req.searchParams.get('p_tracking'),number);
      return Response.json(get);
    }
    assert.equal(init.method,'POST');
    const key=JSON.parse(init.body).p_tracking;
    assert.ok([number,'invalid'].includes(key));
    return Response.json(key===number?post:invalid);
  }};
}

test('versioned production module and legacy inline configuration both work',async()=>{
  for (const html of [tag, '<script>'+bundle+'</script>']) {
    const f=fixture({html}), result=await checkTracking(number,f.send);
    assert.equal(f.calls.length,html===tag?5:4);
    assert.equal(result.events,1);
    assert.deepEqual(result.methods,['GET','POST']);
    assert.equal(result.marketplace,'unverified');
    assert.ok(!JSON.stringify(result).includes('sb_publishable_'));
    assert.ok(!JSON.stringify(result).includes(number));
  }
});
test('never follow foreign modules, arbitrary scripts, or accept a key for another project',async()=>{
  for (const html of [tag.replace(path,'https://example.org/'+path),tag.replace('portal','other'),tag.replace(path,path+'&other=1')]) {
    const f=fixture({html});
    await assert.rejects(checkTracking(number,f.send),/public configuration/);
    assert.deepEqual(f.calls,[site]);
  }
  for(const script of [bundle.replace(server,'https://wrong.example.org'),bundle.replace('sb_publishable_','sb_secret_')]){
    const f=fixture({script});
    await assert.rejects(checkTracking(number,f.send),/public configuration/);
    assert.equal(f.calls.length,2);
  }
});
test('malformed tracking numbers cause no requests',async()=>{
  const f=fixture();
  await assert.rejects(checkTracking(number+'?',f.send),/tracking number/);
  assert.equal(f.calls.length,0);
});
test('reject mismatched snapshots, duplicate ids, leaks and unsupported claims',async()=>{
  for (const scenario of [
    {invalid:sample},{get:null},{post:{...sample,tracking:'other'}},
    {post:{...sample,events:[]}},{post:{...sample,events:[...sample.events,...sample.events]}},
    {post:{...sample,recipient:'not public'}},{post:{...sample,events:[{...sample.events[0],contact:'not public'}]}},
    {post:{...sample,local_status:'delivered'}},{post:{...sample,physical_dispatch:'verified'}},
    {post:{...sample,marketplace_recognition:'delivered'}}
  ]) await assert.rejects(checkTracking(number,fixture(scenario).send));
});
