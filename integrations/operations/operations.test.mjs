// Run with Node >= 22. Exercises the actual deployed functions without a browser,
// account, service credentials, backend writes or third-party I/O.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const dir=dirname(fileURLToPath(import.meta.url));
const root=existsSync(resolve(dir,'site/index.html'))?resolve(dir,'site'):resolve(dir,'../..');
const load=path=>readFileSync(resolve(root,path),'utf8').replaceAll('\r\n','\n');
const js=load('assets/portal.js'), html=load('index.html'), css=load('assets/portal.css');
function part(start,stop) {
 const a=js.indexOf(start),b=js.indexOf(stop,a+start.length);
 if(a<0||b<a)throw Error('Missing '+start+' in release');
 return js.slice(a,b);
}
function fn(k){return part('function '+k+'(', '\n}')+'\n}\n'}
function literal(k){return part('const '+k+' = {','\n};')+'\n};\n'}
const src=[
 part('const esc =','const $ ='),
 literal('symbolPaths'),literal('extraWords'),literal('contentPages'),literal('pageNames'),
 literal('eventTransitions'),part('const packageTypes = [','\n];')+'\n];',
 part('const photoTypes =','function validateProof'),
 "let session=null,role=null,shippingUnit='imperial',packageType='letter',packagingMode='standard';",
 "const isAdmin=()=>session&&role==='admin', US_TIME_ZONE='America/New_York';",
 ...['inkRuns','grayInk','printRows','tokenShape','matchPrintedRow','parcelSummary','previewMarkup','blankShelf','printedNumbers','drawTrackingQR','scanCode','sampleScanRow','readNarrowCode','labelScanBands','validateImport','addScan','appendScans','labelMarkup','validateProof','trackingID','normalizeTracking','parseTracking','cityLabel','shipmentCharge','shipmentMeasurements',
 'easternInput','easternInstant','workflowSteps','testBadge','canSeePage','rankedPages','glyph','actionLink',
 'displayName','accountPanel','watchedItems','trackGroups','eventHistory','trackingCard','copyButton','packageDimensions','badgeFor','dispatchNotes','dispatchLinks','listService','shipmentAction','shipmentRow','shippingSteps','methodSelect','proofPicker'].map(fn)
].join('\n');
const run=(expr,vars={})=>runInNewContext(src+'\n'+expr,vars,{timeout:1200});
const num='F'+'AB12'.repeat(5), ts='2026-12-30T07:11:22Z';
const fixture={tracking_number:num,id:'anon',service:'express',status:'delivered',is_test:true,events:[
 {status:'label_created',location:'City',occurred_at:ts},
 {status:'delivered',location:'<svg/onload=x>',note:'<b>visible</b>',delivery_method:'Handed to recipient',occurred_at:ts}
],origin:{city:'Origin',state:'NY'},destination:{city:'Destination',state:'NY'}};
test('Versioned local assets and fonts are present',()=>{
 for(const [path,data] of [['assets/portal.js',js],['assets/portal.css',css]]){
  assert.ok(html.includes(path+'?v='+createHash('sha256').update(data).digest('hex').slice(0,12)));
 }
 for(const path of [...html.matchAll(/(?:src|href)="(assets\/[^"?]+)(?:\?[^"]*)?"/g)].map(a=>a[1]))
  assert.ok(existsSync(resolve(root,path)),path);
 assert.equal(js.includes('https://esm.sh/'),false);
 assert.ok(css.includes('prefers-reduced-motion'));
});
test('ASCII tracking codes only, whitespace, copy separators and mixed case',()=>{
 for(const [v,ok] of [[num,true],[num.slice(1),false],[num+'A',false],['0'+num.slice(1),false],['F'+'X'.repeat(20),false],['',false]])assert.equal(run('trackingID(v)',{v}),ok);
 assert.equal(run('parseTracking(v).join("|")',{v:' f-ab12-ab12-ab12-ab12-ab12 \n,'+num.toLowerCase()+';'}),num+'|'+num);
 assert.ok(js.includes('codes.length > 25'));
});
test('Winter and summer use Eastern offsets irrespective of device time zone',()=>{
 assert.equal(run("easternInstant('2026-12-30T12:22')"),'2026-12-30T17:22:00.000Z');
 assert.equal(run("easternInstant('2026-07-01T12:22')"),'2026-07-01T16:22:00.000Z');
 assert.equal(run("easternInput(new Date('2026-12-31T02:01:33Z'))"),'2026-12-30T21:01');
});
test('Invalid and ambiguous wall times cannot be guessed',()=>{
 for(const v of ['2026-03-08T02:30','2026-11-01T01:30','2026-02-31T02:00','noon'])assert.throws(()=>run('easternInstant(v)',{v}));
});
test('Guest and customer search avoid management and incomplete deep links',()=>{
 for(const q of ['tracking','admin','photo','status','shipment','proof','pricing','settings']){
  assert.ok(run('rankedPages(q,99).every(([k])=>!["proof","scan","operations","shipment","settings","ebay"].includes(k))',{q}));
 }
 assert.equal(run("rankedPages('delivery photo')[0][0]"),'proof-help');
 assert.ok(run("session={};role='admin';rankedPages('admin').some(([k])=>k==='operations')"));
});
test('Help topics and all related links resolve',()=>{
 assert.equal(run('Object.values(contentPages).filter(p=>!p.sections?.length||!p.related?.length||p.related.some(k=>!pageNames[k])).map(p=>p.title).join(",")'),'');
});
test('Correct public history escapes locations and notes and has no operator controls',()=>{
 const page=run('trackingCard(s)',{s:fixture});
 assert.ok(page.includes('&lt;b&gt;visible&lt;/b&gt;')&&page.includes('&lt;svg/onload=x&gt;'));
 assert.ok(page.includes('#proof/'+num)&&page.includes('Private trial'));
 for(const unexpected of ['data-withdraw','data-adjust','<svg/onload=x>','<b>visible</b>'])assert.equal(page.includes(unexpected),false);
});
test('Only delivered shipments surface confirmation',()=>{
 const page=run('trackingCard(s)',{s:{...fixture,status:'out_for_delivery',events:fixture.events.slice(0,1)}});
 assert.equal(page.includes('View delivery proof'),false);
 assert.equal(page.includes('proof-gallery'),false);
});
test('One current indicator per round and no direct move from Label Created to Delivered',()=>{
 for(const status of ['label_created','picked_up','in_transit','out_for_delivery','delivered']){
  assert.equal(run('workflowSteps(s)',{s:status}).match(/aria-current="step"/g)?.length,1);
 }
 assert.equal(run('eventTransitions.label_created.includes("delivered")'),false);
 assert.equal(run('eventTransitions.delivered'),undefined);
 for(let i=0;i<5;i++)assert.equal(run('shippingSteps(i)',{i}).match(/aria-current="step"/g)?.length,1);
});
test('Packaging templates use inch and centimeter dimensions correctly',()=>{
 for(const [type,dims] of [['letter',null],['tube',[39,7,7]],['pak',[17,13,1]],['small',[13,12,3]],['medium',[16,12,4]],['large',[19,13,4]]]){
  for(const unit of ['metric','imperial'])assert.equal(run("packagingMode='branded';shippingUnit=unit;packageType=type;JSON.stringify(packageDimensions())",{type,unit}),JSON.stringify(dims?.map(n=>unit==='metric'?Number((n*2.54).toFixed(3)):n)||null));
 }
});
test('Billable charge and actual measurement labels stay distinct',()=>{
 const s={weight_kg:1.133981,length_cm:30.48,width_cm:22.86,height_cm:15.24};
 assert.equal(run('shipmentMeasurements(s)',{s}),'2.5 lb · 12 × 9 × 6 in');
 assert.equal(run('shipmentCharge(s)',{s}),'Shipping charge awaiting confirmation');
 assert.match(run('shipmentCharge({is_test:true})'),/no charge/);
});
test('Photo is optional at delivery. Sharing is off by default and unavailable in trials',()=>{
 const trial=run('proofPicker(true)'),live=run('proofPicker(false)');
 assert.doesNotMatch(trial,/name="publish"|name="photo"[^>]*required/);
 assert.match(live,/name="publish" disabled/);
 assert.doesNotMatch(live,/name="publish"[^>]*checked/);
 assert.match(run('proofPicker(true,true)'),/name="photo"[^>]*required/);
});
test('Reject empty, oversized or unsupported delivery images',()=>{
 for(const f of [null,{type:'image/png',size:0},{type:'image/jpeg',size:5242881},{type:'image/svg+xml',size:200}])assert.throws(()=>run('validateProof(f)',{f}));
 for(const type of ['image/jpeg','image/png','image/webp'])run('validateProof(f)',{f:{type,size:5242880}});
});
test('Private trial rows never offer a marketplace write or linking action',()=>{
 const s={...fixture,created_at:ts,recipient:{name:'Sample',city:'Sample'},sender:{reference:'00-00000-00000'}};
 assert.doesNotMatch(run('shipmentRow(s,true)',{s}),/#ebay/);
 assert.doesNotMatch(run('shipmentRow(s,false)',{s}),/#scan|Update status/);
});
test('No trial-account credentials, service key or session token in the release',()=>{
 assert.equal(/sb[_]secret[_]|-----BEGIN (?:RSA |EC )?PRIVATE|@(?:guerrilla)?mailblock|eyJ[\w-]{32}\./.test(js+html),false);
});

test('Import preserves order, checks the limit and isolates a malformed row',()=>{
 const nums=Array.from({length:26},(_,i)=>'F'+i.toString(16).toUpperCase().padStart(20,'0'));
 const read=v=>run('validateImport(v)',{v});
 assert.equal(read('\ufeff"'+nums[1]+'"\r\n'+nums[0]+'\n'+nums[0]).value,nums[1]+'\n'+nums[0]);
 assert.equal(read(nums.slice(0,25).join('\r\n')).value,nums.slice(0,25).join('\n'));
 assert.match(read(nums.join('\n')).error,/1 and 25/);
 assert.match(read(nums[0]+'\n=SUM(A1:A2)').error,/entry 2/);
});
test('Barcode input is duplicate safe and does not submit or replace other numbers',()=>{
 const list=Array.from({length:25},(_,i)=>'F'+String(i).padStart(20,'0')).join('\n');
 assert.equal(run('addScan(a,b).value',{a:num,b:num.toLowerCase()}),num);
 assert.equal(run('addScan(a,b).value',{a:num,b:list.split('\n')[0]}),num+'\n'+list.split('\n')[0]);
 assert.ok(run('addScan(a,b).error',{a:list,b:num}));
 assert.ok(run('addScan(a,b).error',{a:list,b:'wrong-code'}));
});
test('Reader locates the barcode away from center and ignores single row noise',()=>{
 const width=400,height=160,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=0;y<height;y++)if(y===15||y>=126&&y<150)for(let x=40;x<360;x+=4)data.fill(0,4*(y*width+x),4*(y*width+x+2));
 assert.equal(run('labelScanBands(data,width,height).join(",")',{data,width,height}),'138');
});
test('Only an active label includes barcode and print controls. Never print delivery instructions',()=>{
 const address={name:'<untrusted>',city:'Town',postal_code:'12345',delivery_instructions:'KEEP PRIVATE',address2:'Office B'};
 const s={...fixture,created_at:ts,sender:address,recipient:address,service_code:'standard',weight_kg:1,length_cm:1,width_cm:1,height_cm:1};
 for(const status of ['label_created','delivered','cancelled','out_for_delivery']){
   const page=run('labelMarkup(s)',{s:{...s,status}});
   assert.ok(page.includes('Private trial'));
   assert.ok(page.includes('Office B'));
   assert.doesNotMatch(page,/KEEP PRIVATE|<untrusted>/);
   assert.equal(page.includes('id="barcode"'),status==='label_created');
   assert.equal(page.includes('id="print"'),status==='label_created');
 }
});

test('Only an exact Fulfillment tracking URL or a complete code is accepted from a QR',()=>{
 const open='https://fulfilment.site/#track/'+num;
 assert.equal(run('addScan("",v).value',{v:open}),num);
 for(const v of [open+'?ignore',open.replace('site/','site.invalid/'),'javascript:void(0)',open.replace('https','http')])assert.ok(run('addScan("",v).error',{v}));
 const encoded=runInNewContext(load('assets/label-qr.js')+'\n'+fn('trackingID')+fn('drawTrackingQR')+'\nlet el={}; drawTrackingQR(el,num);el.innerHTML',{window:{},num});
 assert.equal(encoded,undefined);
 const env={num};env.window=env;
 const rendered=runInNewContext(load('assets/label-qr.js')+'\n'+fn('trackingID')+fn('drawTrackingQR')+'\nlet el={};drawTrackingQR(el,num);el.innerHTML',env);
 assert.match(rendered,/QR code for package tracking/);
 assert.match(rendered,/shape-rendering="crispEdges"/);
 assert.ok(!rendered.includes('http://fulfilment')&&!rendered.includes('href='));
});
test('Blank or low-information scan rows are ignored',()=>{
 assert.equal(run('readNarrowCode(line,()=>{throw Error("decoder called")})',{line:new Float32Array(500).fill(255)}),'');
 assert.equal(run('readNarrowCode(line,()=>{throw Error("decoder called")})',{line:new Float32Array(500).fill(0)}),'');
});

test('Search links never open a label or tracking detail page without a shipment ID',()=>{
 const items=run("rankedPages('shipping label',100).map(([id])=>id)");
 assert.ok(items.includes('labels'));
 assert.equal(items.some(k=>['label','shipment','scan','proof'].includes(k)),false);
});

test('Customer and operator dashboards expose the right shortcuts and escape profile values',()=>{
 const user={email:'a&b@example.invalid',user_metadata:{full_name:'<b>Example</b>'},email_confirmed_at:ts};
 const customer=run('accountPanel(user,false,true,true)',{user});
 assert.match(customer,/&lt;b&gt;Example&lt;\/b&gt;/);assert.match(customer,/a&amp;b/);
 assert.ok(customer.includes('Private trial')&&customer.includes('#resume')&&customer.includes('Email verified'));
 assert.ok(customer.includes('#watchlist')&&customer.includes('#shipments'));
 assert.doesNotMatch(customer,/#operations|#settings|<b>Example|Administrator/);
 const operator=run('accountPanel(user,true,false,false)',{user});
 assert.ok(operator.includes('#operations')&&operator.includes('#operations/trial')&&operator.includes('#settings'));
 assert.doesNotMatch(operator,/#resume|Private trial/);
 assert.equal(run('displayName({email:"anonymous@example.invalid"})'),'anonymous');
 assert.equal(run('displayName({user_metadata:{full_name:{}}})'),'My Account');
});

test('Saved and local tracking stay separate and entries are deduplicated before rendering',()=>{
 const second='F'+'0'.repeat(20),book=[{tracking_number:num,status:'delivered',is_test:true}];
 const items=run('watchedItems(book,local)',{book,local:['<b>unsafe</b>',num,second,second]});
 assert.deepEqual(JSON.parse(JSON.stringify(items)),[{number:num,status:'delivered',is_test:true,account:true},{number:second,account:false}]);
 assert.deepEqual(Array.from(run('watchedItems({},null)')),[]);
 assert.equal(run('trackGroups(watchedItems([],local))',{local:[num]}),'');
 assert.ok(!part('function savedTracking(', 'function saveTracking(').includes('rpc('));
});
test('Batches of saved tracking preserve the exact order with at most 25 per link',()=>{
 const items=Array.from({length:100},(_,i)=>({number:'F'+i.toString(16).toUpperCase().padStart(20,'0')}));
 const html=run('trackGroups(items)',{items});
 const groups=Array.from(html.matchAll(/href="#track\/([^"]+)"/g),a=>decodeURIComponent(a[1]).split(','));
 assert.deepEqual(groups.map(a=>a.length),[25,25,25,25]);
 assert.deepEqual(groups.flat(),items.map(x=>x.number));
});
test('A watch action checks the owner and route, uses explicit intent and refreshes after reconnecting',()=>{
 const body=fn('startWatchlist');
 for(const value of ['owner === session?.user?.id','version === routeVersion','watchlist_changed','set_watch','p_watch: add','visibilitychange','clearInterval(fallback)','if (!owner)'])assert.ok(body.includes(value),value);
 assert.doesNotMatch(body,/submit_event|save_scan|correct_event|ebay-seller/);
});
test('Display name changes update profile metadata only',()=>{
 const profile=fn('profileEdit');
 assert.ok(profile.includes('db.auth.updateUser')&&profile.includes('full_name: name'));
 assert.doesNotMatch(profile,/auth\.admin|user_role|app_metadata|password:|set_watch|shipments|rpc\(/);
});

test('Text reader uses the Fulfillment format, keeps distinct numbers and requires review',()=>{
 const next='F'+'0'.repeat(20);
 const raw='Tracking Number  '+num.toLowerCase()+'\n'+num+'\nF '+('0000-'.repeat(4))+'000O\nsome words';
 assert.deepEqual(Array.from(run('printedNumbers(value)',{value:raw})),[num,next]);
 for(const value of ['12345',num+'A','E'+num,'https://example.invalid/order/','F1234','F'+'Z'.repeat(20)])assert.equal(run('printedNumbers(value)',{value}).length,0);
 assert.ok(fn('offerNumbers').includes('Use this Number'));
 assert.doesNotMatch(fn('scanPrinted')+fn('workingPicture'),/\.upload\(|rpc\(|fetch\(/);
});
test('Recent package previews show a checked date, status and bookmark without notes or addresses',()=>{
 const summary=run('parcelSummary(s)',{s:fixture});
 assert.equal(summary.state,'delivered');assert.ok(!('note' in summary));
 const markup=run('previewMarkup(item,summary,true,false)',{summary,item:{number:num,account:true}});
 assert.match(markup,/Delivered/);assert.match(markup,/Remove from Watchlist/);
 assert.match(markup,/Private trial/);assert.ok(markup.includes('#track/'+num));
 assert.doesNotMatch(markup,/<svg\/onload|visible<\/b>/);
});
test('Empty package lists explain how to start or sign in',()=>{
 assert.match(run('blankShelf(true,null,false,false)'),/Sign in/);
 assert.match(run('blankShelf(true,true,false,false)'),/bookmark/);
 assert.match(run('blankShelf(false,true,false,false)'),/No Recently Tracked/);
});

test('Printed line segmentation ignores a blank frame and does not pad a short number',()=>{
 const w=290,h=38,px=new Uint8Array(w*h).fill(255);
 assert.equal(run('printRows(px,w,h)',{px,w,h}).length,0);
 const mark=k=>{for(let y=10;y<=20;y++)for(let x=14+k*11;x<22+k*11;x++)px[y*w+x]=33};
 for(let n=0;n<20;n++)mark(n);
 assert.equal(run('printRows(px,w,h)',{px,w,h}).length,0);mark(20);
 assert.equal(run('printRows(px,w,h)[0].segments.length',{px,w,h}),21);
});
test('Static OCR code and model parts are checked against the build digests',()=>{
 const files=runInNewContext(literal('ocrFiles')+'ocrFiles');
 for(const [id,meta] of Object.entries(files)){
   const buf=Buffer.concat(Array.from({length:meta.parts},(_,i)=>Buffer.from(load('assets/ocr-'+id+'-'+meta.tag.slice(0,8)+'-'+i+'.txt'),'base64')));
   assert.equal(createHash('sha256').update(buf).digest('hex'),meta.tag);
 }
});

test('A reviewed image can add one or multiple numbers without exceeding 25 or changing any order',()=>{
 const list=Array.from({length:25},(_,i)=>'F'+i.toString(16).toUpperCase().padStart(20,'0'));
 assert.equal(run('appendScans("",list).value',{list}),list.join('\n'));
 assert.equal(run('appendScans(list[0],[list[0],list[1]]).value',{list}),list.slice(0,2).join('\n'));
 assert.ok(run('appendScans(num,list).error',{num,list}));
 assert.ok(run("appendScans('',[num,'bad']).error",{num}));
 assert.ok(!fn('offerNumbers').includes('rpc('));
});

test('A valid image review reports success and keeps the found-numbers message visible',()=>{
 const field={value:num},flags=[{checked:true},{checked:false}],apply={},bulk={},alert={},info={};
 const rows=flags.map(box=>({querySelector:q=>q.includes('checkbox')?box:field}));
 const panel={hidden:true,querySelectorAll:()=>rows,querySelector:q=>q==='[data-use]'?apply:q==='[data-all]'?bulk:alert,scrollIntoView:()=>{}};
 const dialog={isConnected:true,querySelector:()=>panel};
 const values=[num,'F'+'D'.repeat(20)],capture=[];
 const result=run(fn('offerNumbers')+'offerNumbers(dialog,values,info,captured=>capture.push(...captured))',{dialog,values,info,capture});
 assert.equal(result,true);
 assert.match(info.textContent,/Found 2 numbers/);
 assert.equal(panel.hidden,false);assert.equal(bulk.textContent,'Select All');
 bulk.onclick();assert.match(apply.innerHTML,/Use 2 numbers/);
 apply.onclick();assert.equal(capture.length,2);
 assert.equal(run(fn('offerNumbers')+'offerNumbers(dialog,[],info,()=>{})',{dialog,info}),false);
});

test('The compact scanner overrides the shared form rule without clipping numbers inside the field',()=>{
 const narrow=css.indexOf('body .modal [data-read-text] .print-matches .print-match input[type="text"]');
 assert.ok(narrow>0);
 const rules=css.slice(narrow,narrow+570);
 assert.ok(rules.includes('ui-monospace'));
 assert.ok(rules.includes('padding: 6px 2px !important'));
 assert.match(css,/font-size: clamp\(10px, 4.2vw, 12px\)/);
});
test('Delivered tracker is invalidated by a photo-only revision even when the status and date stay identical',()=>{
 const first=run('trackingCard(s)',{s:{...fixture,updated_at:'2026-12-30T07:12:01.002345Z'}});
 const second=run('trackingCard(s)',{s:{...fixture,updated_at:'2026-12-30T07:12:01.002346Z'}});
 assert.notEqual(first,second);
 assert.match(first,/data-proof-revision="2026-12-30T07:12:01\.002345Z"/);
 assert.equal(first.replace(/data-proof-revision="[^"]+"/,''),second.replace(/data-proof-revision="[^"]+"/,''));
 assert.ok(!first.includes('storage/v1')&&!first.includes('signedUrl'));
});
