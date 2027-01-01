// Isolated node --test suite for the actual bundled portal. No network, storage or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
const dir=dirname(fileURLToPath(import.meta.url));
const root=existsSync(resolve(dir,'site/index.html'))?resolve(dir,'site'):resolve(dir,'../..');
const js=readFileSync(resolve(root,'assets/portal.js'),'utf8').replaceAll('\r\n','\n');
function fn(name){
 const start=js.match(new RegExp('^(?:async )?function '+name+'\\(','m'))?.index,stop=js.indexOf('\n}',start);
 if(start==null||stop<0)throw Error('No function '+name);
 return js.slice(start,stop+2)+'\n';
}
function isolate(keys,scope={},prefix=''){
 return runInNewContext(prefix+'\n'+keys.map(fn).join('')+'\n({'+keys.join(',')+'})',scope,{timeout:1000});
}
const requestID=js.match(/^const requestID = .*;$/m)[0];
const uuid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const code=i=>'F'+String(i).padStart(20,'0');
const num=code(1),id=uuid(7),key=uuid(10),owner=uuid(11);
const receipt={state:'found',id,tracking_number:num,is_test:false};
const shipment={...receipt,status:'label_created',sender:{},recipient:{},history:[{status:'label_created'}]};
const parcel=n=>({tracking_number:n,events:[],status:'label_created'});
const q={service_code:'express',revision:10,amount:null};
const lost=()=>Object.assign(Error('offline'),{temporary:true});

test('Tracking sends one ordered 25-item batch and preserves genuinely missing slots',async()=>{
 const labels=Array.from({length:25},(_,i)=>code(i)), calls=[];
 const {packageSnapshots}=isolate(['packageSnapshots','trackingID'],{rpc:async(name,a)=>{calls.push(name);return a.p_numbers.map((x,i)=>i===1?null:parcel(x))}});
 const result=await packageSnapshots([...labels,labels[0]]);
 assert.deepEqual(calls,['track_packages']);assert.deepEqual([...result.keys()],labels);
 assert.equal(result.get(labels[1]),null);assert.equal(result.get(labels[24]).tracking_number,labels[24]);
 await assert.rejects(()=>packageSnapshots(labels.concat(code(26))),/Invalid/);
 await assert.rejects(()=>packageSnapshots(['bad']),/Invalid/);
 assert.equal(calls.length,1);
});
test('Rejects cross-wired, truncated or malformed snapshots instead of showing another parcel',async()=>{
 let reply;
 const {packageSnapshots}=isolate(['packageSnapshots','trackingID'],{rpc:async()=>reply});
 for(reply of [[parcel(code(2)),parcel(num)],[parcel(num)],[{},null],[{tracking_number:num,status:'delivered'},null]]){
  await assert.rejects(()=>packageSnapshots([num,code(2)]),/Incomplete|Unmatched/);
 }
});
test('Single lookup keeps its original operation and missing entries stay unknown',async()=>{
 const {packageSnapshots}=isolate(['packageSnapshots','trackingID'],{rpc:async(n,a)=>{assert.equal(n,'track');assert.equal(a.p_tracking,num);return null}});
 assert.equal((await packageSnapshots([])).size,0);
 assert.equal((await packageSnapshots([num,num])).get(num),null);
});
test('Gallery fetches are bounded to three, skip detached slots and never replace status',async()=>{
 let max=0,count=0,active=0;
 const {refreshProofs}=isolate(['refreshProofs'],{publicProofGallery:async()=>{count++;active++;max=Math.max(active,max);await Promise.resolve();active--}});
 const cells=Array.from({length:12},(_,i)=>[code(i),{isConnected:i!==8,dataset:{}}]);
 await refreshProofs(cells,()=>true);assert.equal(count,11);assert.equal(max,3);assert.ok(cells.every(([,el])=>!el.dataset.pending));
 await refreshProofs(cells,()=>false);assert.equal(count,11);
});
test('Customer vs dispatcher actions, pickup windows and trial queue stay separate',()=>{
 const {dispatchLinks,dispatchShortcuts,filterExplanation,dispatchNotes}=isolate(['dispatchLinks','dispatchFilters','dispatchShortcuts','filterExplanation','dispatchNotes','threadRoute'],{esc:String,dateWindow:()=>'',glyph:()=>''});
 const a={...shipment,needs_quote:true};
 assert.match(dispatchLinks(a,false),/requests\/pickup~/);assert.doesNotMatch(dispatchLinks(a,false),/Price/);
 assert.match(dispatchLinks(a,true),/Review Price/);assert.equal(dispatchLinks({...a,is_test:true},true),'');
 assert.match(dispatchShortcuts(true,false),/Needs a Quote/);assert.match(dispatchShortcuts(false,false),/Price Pending/);
 assert.doesNotMatch(dispatchShortcuts(false,true),/needs_quote/);
 assert.match(filterExplanation('pickup_overdue',true),/driver/);
 assert.match(filterExplanation('pickup_overdue',false),/contact the team/i);
 assert.doesNotMatch(filterExplanation('pickup_overdue',false),/before updating/);
 const row={...a,pickup:{id,state:'confirmed',elapsed:true}};
 assert.match(dispatchNotes(row,true),/Window Passed · Pickup Confirmed/);
 assert.ok(dispatchNotes({...row,is_test:true},true).includes('#request-inbox/trial~'+id));
 assert.ok(dispatchNotes(row,false).includes('#requests/'+id));
 assert.equal(dispatchNotes({...row,status:'picked_up'},false),'');
});
test('Never render a private list in a live workspace, a mismatched ID, or an incomplete shipment',()=>{
 const {validatedQueue,checkShipment}=isolate(['validatedQueue','trackingID','checkShipment'],{},requestID);
 const list={trial:false,items:[shipment],total:1,counts:{all:1}};
 assert.equal(validatedQueue(list,false),list);
 assert.throws(()=>validatedQueue(list,true));assert.throws(()=>validatedQueue({...list,items:[{...shipment,is_test:true}]},false));
 assert.throws(()=>validatedQueue({...list,items:Array(26).fill(shipment)},false));
 assert.equal(checkShipment(shipment,id),shipment);
 assert.throws(()=>checkShipment(shipment,key));assert.throws(()=>checkShipment({...shipment,history:[]},id));
});
function booking(handler){
 const store=new Map(),events=[],calls=[],back={},btn={isConnected:true,disabled:false,setAttribute(){},removeAttribute(){}};
 const env={session:{user:{id:owner}},requestId:key,selected:'express',location:{hash:''},trialMode:false,
   shipDraft:{is_test:false,sender:{name:'Anonymous QA',payment_ack:true},recipient:{name:'Another Fixture'},weight:1,length:10,width:7,height:8},
   sessionStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
   $:k=>k==='#back'?back:{scrollIntoView(){}},message:m=>events.push(m),paymentShipping:()=>events.push('review-charge'),
   resetCustomerDraft(){env.shipDraft=null;env.requestId=null},
   rpc:async(n,args)=>{calls.push({n,args});return handler(n,args,env)}
 };
 const api=isolate(['trackingID','pendingReservation','rememberReservation','clearReservation','receiptMatches','readReceipt','submitBooking'],env,requestID+'\nconst recentReservations=new Map(),inFlightReservations=new Set();');
 return {api,env,btn,back,events,store,calls,submit:()=>api.submitBooking(btn,q)};
}
test('Rapid double-confirm starts one booking, carries the quote revision and clears its opaque key',async()=>{
 let release;const response=new Promise(resolve=>release=resolve);
 const a=booking(n=>n==='is_trial'?false:response);
 const p=a.submit();await a.submit();assert.equal(a.btn.disabled,true);
 release(receipt);await p;
 assert.deepEqual(a.calls.map(c=>c.n),['is_trial','reserve']);
 const args=a.calls[1].args;assert.equal(args.p_revision,q.revision);assert.equal(args.p_expected,null);assert.equal(args.p_idempotency_key,key);
 assert.equal(args.p_service,q.service_code);assert.equal(a.env.location.hash,'shipment/'+id);assert.equal(a.store.size,0);
});
test('A lost success response uses the owner receipt without reissuing the booking',async()=>{
 const a=booking((n,args)=>{if(n==='is_trial')return false;if(n==='reserve')throw lost();assert.equal(args.p_key,key);return receipt});
 await a.submit();
 assert.deepEqual(a.calls.map(c=>c.n),['is_trial','reserve','reservation_status']);
 assert.equal(a.env.location.hash,'shipment/'+id);assert.equal(a.store.size,0);
});
test('Still processing after a timeout blocks resubmission and persists only the opaque key',async()=>{
 let state='processing';
 const a=booking(n=>{if(n==='is_trial')return false;if(n==='reserve')throw lost();return state==='found'?receipt:{state}});
 await a.submit();assert.deepEqual([...a.store.values()],[key]);assert.equal(a.btn.disabled,false);
 assert.equal(a.btn.textContent,'Check Booking');await a.submit();assert.equal(a.env.location.hash,'');
 state='found';await a.submit();assert.equal(a.env.location.hash,'shipment/'+id);
 assert.equal(a.calls.filter(c=>c.n==='reserve').length,1);
});
test('Retry only follows missing confirmation and reuses exactly the same UUID',async()=>{
 let calls=0;
 const a=booking(n=>{if(n==='is_trial')return false;if(n==='reservation_status')return {state:'missing'};if(!calls++)throw lost();return receipt});
 await a.submit();await a.submit();
 assert.deepEqual(a.calls.filter(x=>x.n==='reserve').map(x=>x.args.p_idempotency_key),[key,key]);
 assert.equal(a.env.location.hash,'shipment/'+id);
});
test('Stale mode, changed service or unchecked charge returns to charge review',async()=>{
 for(const kind of ['trial','service','ack']){
  const a=booking(()=>kind==='trial');
  if(kind==='service')a.env.selected='standard';if(kind==='ack')a.env.shipDraft.sender.payment_ack=false;
  await a.submit();
  assert.deepEqual(a.calls.map(c=>c.n),['is_trial']);assert.ok(a.events.includes('review-charge'));
  assert.equal(a.env.shipDraft.sender.payment_ack,false);assert.equal(a.env.location.hash,'');
 }
});
test('Owner switch in transit cannot surface a prior customer receipt or trigger another save',async()=>{
 const a=booking((n,args,scope)=>{if(n==='is_trial')return false;scope.session.user.id=uuid(12);return receipt});
 await a.submit();assert.equal(a.env.location.hash,'');
 assert.equal(a.api.pendingReservation(uuid(12)),'');assert.equal(a.api.pendingReservation(owner),key);
 await assert.rejects(()=>a.api.readReceipt(owner,key),/Sign in/);
});
test('Invalid or wrong-owner receipt never navigates to someone else’s shipment',async()=>{
 for(const result of [{...receipt,owner_id:uuid(50)},{...receipt,id:'bad'},{...receipt,is_test:true},{...receipt,tracking_number:'bad'}]){
  const a=booking(n=>n==='is_trial'?false:result);await a.submit();assert.equal(a.env.location.hash,'');assert.equal(a.env.requestId,key);
 }
});
test('Server-side validation errors leave the form editable and no ambiguous receipt',async()=>{
 const a=booking(n=>{if(n==='is_trial')return false;throw Error('Shipping rate changed')});
 await a.submit();assert.ok(a.events.includes('Shipping rate changed'));assert.equal(a.btn.disabled,false);assert.equal(a.back.disabled,false);assert.equal(a.store.size,0);
});
function reader(read){
 const timers=new Map(),reports=[],events={};let tick=0;
 const context={
  setTimeout(cb,ms){timers.set(++tick,{cb,ms});return tick},clearTimeout(i){timers.delete(i)},
  window:{addEventListener(n,f){events[n]=f},removeEventListener(n){delete events[n]}},
  navigator:{onLine:true},document:{hidden:false}
 };
 const {liveReads}=isolate(['liveReads','checkedTime'],context);
 const feed=liveReads({report:v=>reports.push(v),read,isCurrent:()=>true});
 const delays=()=>[...timers.values()].map(r=>r.ms).sort((a,b)=>a-b);
 const fire=async()=>{const [key,v]=[...timers.entries()].sort((a,b)=>a[1].ms-b[1].ms)[0];timers.delete(key);await v.cb();await Promise.resolve()};
 return {feed,reports,delays,fire,context,events};
}
test('Realtime bursts during an active request create only one follow-up read',async()=>{
 let release,runs=0;
 const a=reader(()=>++runs===1?new Promise(resolve=>release=resolve):undefined);
 const pending=a.feed.run();a.feed.connection(true);
 for(let j=0;j<38;j++)a.feed.signal();
 assert.equal(runs,1);release();await pending;assert.deepEqual(a.delays(),[50]);
 await a.fire();assert.equal(runs,2);assert.deepEqual(a.delays(),[15000]);
 assert.equal(a.reports.at(-1).joined,true);a.feed.stop();
 assert.deepEqual(a.delays(),[]);assert.equal(a.events.offline,undefined);
});
test('Recovery backoff is bounded, resets on success and cleans up on page change',async()=>{
 let failures=6;
 const a=reader(()=>{if(failures-->0)throw lost()});
 await a.feed.run();
 for(const ms of [1500,3000,6000,12000,24000,30000]){
   assert.equal(a.reports.at(-1).name,'failed');assert.deepEqual(a.delays(),[ms]);await a.fire()
 }
 assert.equal(a.reports.at(-1).name,'checked');assert.deepEqual(a.delays(),[15000]);
 a.feed.stop();a.feed.signal();await a.feed.run();assert.deepEqual(a.delays(),[]);
});
test('Offline, hidden and superseded results never get a false fresh timestamp',async()=>{
 let reads=0;const a=reader(()=>++reads===1?false:undefined);
 a.context.navigator.onLine=false;await a.feed.run();assert.equal(reads,0);assert.equal(a.reports.at(-1).name,'offline');
 a.context.navigator.onLine=true;await a.feed.run();assert.ok(!a.reports.some(r=>r.name==='checked'));
 await a.feed.run();a.context.document.hidden=true;await a.feed.run();assert.equal(reads,2);
 a.events.offline();assert.equal(a.reports.at(-1).name,'offline');assert.ok(a.reports.at(-1).last);
 a.feed.stop();
});
test('Temporary failures receive a safe message with bounded reads. Ordinary writes are not retried',async()=>{
 const timer=[],cleared=[],signals=[];
 const scope={AbortController,setTimeout(fn,n){timer.push(n);return n},clearTimeout(t){cleared.push(t)},
 db:{rpc(name){
  const error={message:'permission denied for relation private_record'};
  return {error,status:403,abortSignal(signal){signals.push(signal);return {error,status:name==='fulfillment_shipment'?403:503}}}
 }}};
 const {rpc}=isolate(['rpc'],scope,js.match(/const boundedOperations = new Set\([\s\S]*?\);/)[0]);
 await assert.rejects(()=>rpc('reserve'),e=>e.temporary&&!e.message.includes('private_record'));
 await assert.rejects(()=>rpc('shipment'),/cannot perform/);await assert.rejects(()=>rpc('submit_event'),/cannot perform/);
 assert.deepEqual(timer,[24000,14000]);assert.deepEqual(cleared,timer);assert.equal(signals.length,2);
});
function privateFixture(opts={}){
 const trace=[],channels=[],ticks=new Map(),listeners={},changed=[],joins=[];let tick=0,activeOwner=owner;
 const ctx={
   routeVersion:8,routeCleanup:()=>trace.push('previous'),isAdmin:()=>!!opts.admin,session:{user:{id:owner}},
   navigator:{onLine:true},window:{addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener:k=>delete listeners[k]},
   document:{hidden:false,addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener:k=>delete listeners[k]},
   clearTimeout:i=>ticks.delete(i),setTimeout:(fn,ms)=>{ticks.set(++tick,{fn,ms});return tick},
   db:{
    auth:{async getSession(){trace.push('user');return {data:{session:{user:{id:activeOwner}}}}}},
    realtime:{async setAuth(){trace.push('auth');if(opts.fail)throw Error('temporarily offline')}},
    channel(name,setup){
     trace.push('channel');
     const c={name,setup,subs:{},on(what,{event},callback){this.subs[event]=callback;return this},subscribe(fn){trace.push('subscribe');this.change=fn;return this}};
     channels.push(c);return c;
    },
    async removeChannel(c){trace.push('remove');c.change?.('CLOSED')}
   }
 };
 const {privateUpdates}=isolate(['privateUpdates'],ctx);
 const flush=()=>new Promise(done=>setImmediate(done));
 const begin=async(topic='fulfillment-owner:'+owner)=>{
  privateUpdates(topic,{workspace_changed:()=>changed.push('list'),desk_changed:()=>changed.push('desk')},state=>joins.push(state));
  await flush()
 };
 return {trace,channels,ctx,changed,joins,begin,listeners,ticks,flush,
  stop:()=>ctx.routeCleanup(),switchTo:id=>activeOwner=id,async tick(){const [i,t]=ticks.entries().next().value;ticks.delete(i);t.fn();await flush()}};
}
test('Cold start authenticates Realtime before joining an admin or owner feed',async()=>{
 for(const admin of [false,true]){
  const a=privateFixture({admin}),topic=admin?'fulfillment-ops':'fulfillment-owner:'+owner;
  await a.begin(topic);assert.deepEqual(a.trace,['user','auth','channel','subscribe']);
  const c=a.channels[0];assert.equal(c.name,topic);assert.equal(c.setup.config.private,true);
  c.subs.workspace_changed();assert.equal(a.changed.length,0);c.change('SUBSCRIBED');
  c.subs.workspace_changed({fakeParcel:'do not trust'});c.subs.desk_changed();assert.deepEqual(a.changed,['list','desk']);
  assert.deepEqual(a.joins,[true]);a.stop();c.subs.workspace_changed();
  assert.deepEqual(a.changed,['list','desk']);assert.equal(a.ticks.size,0);assert.equal(Object.keys(a.listeners).length,0);
 }
});
test('Customer cannot request admin or foreign private topics. Stale account cannot join',async()=>{
 const a=privateFixture();
 await a.begin('fulfillment-ops');await a.begin('fulfillment-owner:'+uuid(19));assert.equal(a.trace.length,0);
 a.switchTo(uuid(23));await a.begin();assert.deepEqual(a.trace,['user']);assert.equal(a.channels.length,0);
 a.stop();assert.equal(a.ticks.size,0);
});
test('A rejected first join is replaced, with fresh auth and no old callbacks',async()=>{
 const a=privateFixture({admin:true});await a.begin('fulfillment-ops');const old=a.channels[0];
 old.change('CHANNEL_ERROR');old.change('CLOSED');assert.equal(a.ticks.size,1);
 await a.tick();assert.equal(a.channels.length,2);assert.equal(a.trace.filter(v=>v==='auth').length,2);
 old.change('SUBSCRIBED');old.subs.workspace_changed();assert.deepEqual(a.changed,[]);
 a.channels[1].change('SUBSCRIBED');a.channels[1].subs.desk_changed();assert.deepEqual(a.changed,['desk']);
 a.ctx.session=null;a.channels[1].subs.desk_changed();assert.deepEqual(a.changed,['desk']);
 a.stop();
});
test('Failed private auth has a retry ceiling and reconnects on a new connection',async()=>{
 const opts={fail:true},a=privateFixture(opts);await a.begin();
 for(const delay of [1200,3600,10000,30000]){
  assert.equal(a.ticks.values().next().value.ms,delay);await a.tick()
 }
 assert.equal(a.ticks.size,0);assert.equal(a.channels.length,0);
 opts.fail=false;a.listeners.online();await a.flush();assert.equal(a.channels.length,1);a.stop()
});
test('Navigation during authorization cannot attach a stale subscription',async()=>{
 const a=privateFixture(), pending=a.begin();
 a.ctx.routeVersion++;a.stop();await pending;
 assert.equal(a.channels.length,0);assert.equal(a.ticks.size,0);
});
test('A confirmed window can still require a reply. The sender and team see the correct actions',()=>{
 const {requestBadges,dispatchNotes}=isolate(['requestBadges','dispatchNotes','threadRoute'],{requestStatus:v=>v,esc:String,dateWindow:()=>'',glyph:()=>''});
 const pickup={state:'confirmed',id,needs_reply:true};
 assert.match(requestBadges(pickup,true),/Needs Reply/);assert.match(requestBadges(pickup,false),/Waiting for Team/);
 assert.match(dispatchNotes({...shipment,pickup},true),/Pickup Confirmed · Needs Reply/);
 assert.match(dispatchNotes({...shipment,pickup},true),/Review Request/);
 assert.equal(requestBadges({...pickup,needs_reply:false},true),'confirmed');
 assert.doesNotMatch(dispatchNotes({...shipment,pickup:{...pickup,needs_reply:false}},true),/Review Request/);
});
test('Photo reads refresh immediately for missing or expired content and never race a pending gallery',()=>{
 const {proofReadDue}=isolate(['proofReadDue']);
 const el={isConnected:true,dataset:{signature:'[]',loadedAt:'1000'}};
 assert.equal(proofReadDue(el,44999),false);assert.equal(proofReadDue(el,45000),true);
 assert.equal(proofReadDue(el,990),true);
 delete el.dataset.loadedAt;assert.equal(proofReadDue(el,1300),true);
 el.dataset.pending='1';assert.equal(proofReadDue(el,1300),false);
 delete el.dataset.pending;el.isConnected=false;assert.equal(proofReadDue(el,64000),false);
 assert.equal(proofReadDue(null),false);
});
