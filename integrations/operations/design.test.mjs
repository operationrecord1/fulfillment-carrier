// Regression checks for the shipping experience. No database writes or external I/O.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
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
const fn=k=>part('function '+k+'(', '\n}')+'\n}\n';
const definitions=[
 part('const esc =','const $ ='),part('const symbolPaths = {','\n};')+'\n};',
 part('const packageTypes = [','\n];')+'\n];',part('const deliveryLegs = [','\n];')+'\n];',
 "const parcelAxes=['length','width','height']; const US_TIME_ZONE='America/New_York';",
 ...['parcelSketch','mapPin','parcelVan','deliverySketch','glyph','workflowSteps','trackingForm','trackingIntro','trackingShortcuts','diagramValues','parcelGeometry','measurementArt','guideTicks','shippingSteps','packageArt','safeAccountReturn','eventHistory','actionLink','bindRowHistory','parseTracking','trackingID','normalizeTracking','toolIcon','copyButton','testBadge','proofSummary','statusDraftText'].map(fn)
].join('\n');
const run=(expr,vars={})=>runInNewContext(definitions+'\n'+expr,vars,{timeout:800});
test('The shipment guide follows the real five states and never writes shipment data',()=>{
 const states=run('deliveryLegs.map(a=>a[0])');
 assert.equal(states.join(','),'label_created,picked_up,in_transit,out_for_delivery,delivered');
 assert.doesNotMatch(fn('trackingGuide'),/submit_event|\brpc\(|\bfetch\(/);
 assert.match(fn('trackingGuide'),/aria-selected/);
 assert.match(fn('trackingGuide'),/ArrowRight/);
 assert.match(fn('trackingGuide'),/ArrowLeft/);
 const scenes=run('deliveryLegs.map((_,i)=>deliverySketch(i))');
 assert.equal(new Set(scenes).size,5);
 for(const x of scenes){assert.match(x,/<svg/);assert.doesNotMatch(x,/undefined|onload=|https?:\/\//)}
});
test('A hold cannot look like the standard delivered progression',()=>{
 for(const state of ['exception','returned','cancelled']){
   const m=run('workflowSteps(state)',{state});
   assert.match(m,/progress-hold/);
   assert.doesNotMatch(m,/Delivered|aria-current="step"/);
 }
});
test('Every package and task has distinct self-contained artwork',()=>{
 const packaging=run('packageTypes.map(p=>packageArt(p.id))');
 assert.equal(new Set(packaging).size,6);
 for(const s of packaging)assert.match(s,/<svg class="pack-model"/);
 const shortcuts=run("['box','calendar','calculator','label'].map(toolIcon)");
 assert.equal(new Set(shortcuts).size,4);
 for(const s of shortcuts)assert.doesNotMatch(s,/undefined|https?:\/\//);
});
test('Changing units preserves the projection and updates the axis labels',()=>{
 const original=run('diagramValues([16,11,7])');
 const metric=run('diagramValues([40.64,27.94,17.78],true)');
 for(const axis of ['l','w','h'])assert.ok(Math.abs(metric.edges[axis]-original.edges[axis])<1e-8);
 assert.equal(metric.labels.join('|'),'L 40.64 cm|W 27.94 cm|H 17.78 cm');
 assert.equal(original.labels.join('|'),'L 16 in|W 11 in|H 7 in');
 assert.equal(run("diagramValues([0,'','<img>']).labels.join()"),'Length,Width,Height');
 assert.equal((run('measurementArt()').match(/data-edge=/g)||[]).length,3);
});
test('The live diagram stays inside the canvas for flat, tall and partially typed parcels',()=>{
 const shapes=run(`[[0,0,0],[500,.001,.01],[0,1,500],[8.25,5,6],[1e200,1,0],['',null,Infinity],[11,11,11],[1,1,1e-5]].map(values=>parcelGeometry(diagramValues(values).edges))`);
 for(const {parts,dims} of shapes){
  assert.equal(parts.length,10);assert.equal(dims.length,3);
  for(const part of parts)for(const point of part.split(' ')){
    const [x,y]=point.split(',').map(Number);
    assert.ok(x>=0&&x<=394&&y>=0&&y<=266,'visible corners');
  }
  for(const line of dims){assert.ok(line.every(Number.isFinite));assert.ok(line[5]<266);assert.ok(line[4]<394)}
 }
});
test('25 copies from a spreadsheet can be read by the home and tracking views',()=>{
 const numbers=Array.from({length:25},(_,i)=>'F'+i.toString(16).padStart(20,'0'));
 const list=run('parseTracking(raw)',{raw:numbers.join('\r\n')});
 assert.equal(list.length,25);
 assert.equal(run('list.every(trackingID)',{list}),true);
 assert.match(fn('home'),/codes\.length > 25/);
 assert.match(run('trackingIntro(raw)',{raw:'</textarea><script>'}),/&lt;\/textarea&gt;&lt;script&gt;/);
 assert.match(run('trackingShortcuts()'),/href="#proof-help"/)
});
test('Sign-in can resume private account paths without redirecting off-site',()=>{
 for(const path of ['watchlist','requests/pickup','shipments','address-book','operations/trial'])assert.equal(run('safeAccountReturn(x)',{x:'#'+path}),path);
 for(const x of ['#https://example.org','#//example.org','#watchlist/../../admin','#requests/#ship'])assert.equal(run('safeAccountReturn(x)',{x}),'');
});
test('Guide design and app structure remain accessible without motion',()=>{
 assert.ok(html.includes('gsap-3.15.1.min.js'));
 assert.match(js,/prefers-reduced-motion: no-preference/);
 assert.match(fn('smoothDisclosure'),/old\.animation\.cancel/);
 assert.match(fn('smoothDisclosure'),/panel\.inert = !opening/);
 assert.match(css,/prefers-reduced-motion: reduce/);
 assert.match(fn('home'),/aria-selected/);assert.match(fn('home'),/tabIndex/);
 assert.match(fn('shippingMap'),/aria-controls/);
 for(let i=0;i<5;i++)assert.equal(run('shippingSteps(i)',{i}).match(/aria-current="step"/g)?.length,1);
});
test('The inline history reads only when requested and blocks stale or mismatched data',async()=>{
 const ticks=()=>new Promise(resolve=>setImmediate(resolve));
 const state={id:'a',tracking_number:'F'+'A'.repeat(20)},calls=[];
 const button={dataset:{queryHistory:'a'},attrs:{},getAttribute(k){return this.attrs[k]},setAttribute(k,v){this.attrs[k]=v},closest(){return {querySelector:()=>slot}}};
 const slot={isConnected:true,innerHTML:'',setAttribute(){},removeAttribute(){},querySelector(){return {}},replaceChildren(){this.innerHTML=''}};
 const list={querySelectorAll:()=>[button]};
 run('bindRowHistory(list,[state])',{list,state,rpc:(name,params)=>new Promise(resolve=>calls.push({name,params,resolve})),smoothDisclosure:(_,show,done)=>done(),revealPanel:()=>{}});
 assert.equal(calls.length,0);
 button.onclick();assert.equal(calls[0].name,'shipment');assert.equal(calls[0].params.p_id,'a');
 button.onclick();calls[0].resolve({...state,history:[]});await ticks();assert.equal(slot.innerHTML,'');
 button.onclick();calls[1].resolve({...state,tracking_number:'unrelated',history:[{note:'wrong shipment'}]});await ticks();
 assert.match(slot.innerHTML,/Try Again/);assert.doesNotMatch(slot.innerHTML,/wrong shipment/);
 button.onclick();button.onclick();
 calls[2].resolve({...state,history:[1,2,3,4].map(i=>({status:'in_transit',note:'stop-'+i,location:'<img>',occurred_at:'2026-11-08T08:00:00Z'}))});await ticks();
 assert.match(slot.innerHTML,/stop-4/);assert.match(slot.innerHTML,/stop-2/);assert.doesNotMatch(slot.innerHTML,/stop-1|<img>/);
 assert.ok(slot.innerHTML.indexOf('stop-4')<slot.innerHTML.indexOf('stop-3'));
});
test('Status draft feedback stays in the form and saves only on the existing submit path',()=>{
 const form=fn('bindScanForm');
 const preview=form.slice(form.indexOf('const updatePreview'),form.indexOf('const place'));
 assert.match(preview,/\.textContent/);
 assert.doesNotMatch(preview,/rpc\(|innerHTML|fetch\(/);
 assert.ok(form.indexOf('f.onsubmit')>0&&form.indexOf('submit_event')>form.indexOf('f.onsubmit'));
});

test('The status guide keeps one labelled, interactive tab panel at a time and a steady shared grid',()=>{
 const view=fn('trackingGuide');
 assert.match(view,/aria-controls="journey-panel-/);
 assert.match(view,/role="tabpanel" aria-labelledby="journey-tab-/);
 assert.match(view,/panels\[j\]\.inert = n !== j/);
 assert.match(view,/panels\[j\]\.hidden = n !== j/);
 assert.match(css,/\.journey-notes\s*>\s*\.journey-copy\[hidden\]/);
 assert.match(fn('renderFooter'),/timeZone: 'America\/New_York'/);
});

test('Trial status draft removes duplicate service markers only for private notes',()=>{
 for(const input of ['[TEST] [TEST] Arrived',' [test] Arrived ','Arrived','[Test]   [test]Arrived']){
  assert.equal(run('statusDraftText(input,true)',{input}),'Arrived');
  assert.equal(run('statusDraftText(input,false)',{input}),input.trim());
 }
 assert.equal(run('statusDraftText("[TEST]",true)'),'');
 assert.match(fn('bindScanForm'),/p_note:\s*statusDraftText\(fields.note.value, s.is_test\)/);
 assert.match(fn('bindScanForm'),/\.setCustomValidity\(/);
 assert.match(fn('adjustDialog'),/dt !== original \? easternInstant\(dt\) : chosen.occurred_at/);
});
test('The proof page requires a matching delivered event before rendering any handoff or photo',()=>{
 const time='2026-12-31T18:38:00.000Z';
 const s={tracking_number:'F'+'01234'.repeat(4),status:'delivered',events:[]};
 for(const event of [null,{status:'in_transit',occurred_at:time},{status:'delivered'}]){
  const view=run('proofSummary(s)',{s:{...s,events:event?[event]:[]}});
  assert.ok(view.includes('no current delivery confirmation'));
  assert.doesNotMatch(view,/proof-confirmed|proof-view|proof-timeline/);
 }
 const ok={status:'delivered',occurred_at:time,location:'<img src=x>',delivery_method:'Front <door>'};
 const view=run('proofSummary(s)',{s:{...s,is_test:true,events:[ok]}});
 assert.match(view,/proof-confirmed/);
 assert.match(view,/proof-view/);
 assert.match(view,/1:38 PM EST/);
 assert.match(view,/Only the trial customer/);
 assert.match(view,/&lt;door&gt;/);
 assert.doesNotMatch(view,/<img src=x>|<door>/);
 assert.doesNotMatch(run('proofSummary(s)',{s:{...s,status:'returned',events:[ok]}}),/proof-confirmed|proof-view/);
});

test('No hover state draws text decoration or moves type or icons in any shipped style source',()=>{
 const inline=[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]);
 for(const source of [...inline,css,js]){
  assert.doesNotMatch(source,/text-decoration(?:-line)?\s*:[^;}]*underline/i);
  for(const match of source.matchAll(/([^{}]*:(?:hover|active)\b[^{}]*)\{([^{}]+)\}/g)){
   assert.doesNotMatch(match[2],/(?:^|;)\s*(?:transform|translate|font-size|font-weight|margin|padding|letter-spacing)\s*:/i,match[1].slice(-90));
  }
 }
 assert.match(css,/:focus-visible/);
 assert.doesNotMatch(fn('home'),/task-rule|placeRule|scaleX/);
 assert.doesNotMatch(fn('presentScreen'),/\by:\s*\d/);
 assert.doesNotMatch(fn('revealPanel'),/\by:\s*\d/);
});
test('The shipping counter has a single stable title and editorial casing throughout',()=>{
 const main=fn('home');
 assert.equal((main.match(/<h1>/g)||[]).length,1);
 for(const label of ['Create a Shipment','Calculate a Rate','Request a Pickup','Print a Label','Track by Reference','Track Multiple Packages'])assert.ok(main.includes(label),label);
 for(const title of ['Payment','US Service Rates','Package Size and Weight','Shipping Services','How to Ship a Package','Delivery Photos','Out for Delivery','Sign In'])assert.ok(js.includes(title),title);
 assert.match(main,/aria-controls="dispatch-panel-/);
 assert.match(main,/doorstep-handoff\.jpg/);
 assert.doesNotMatch(main,/deliverySketch\(/);
});

test('Task selectors, photo sources and tracking help match the available features',()=>{
  assert.match(fn('trackingIntro'),/Find Your Tracking Number/);
  assert.match(fn('trackingIntro'),/21 characters/);
  assert.match(fn('trackingIntro'),/Find My Shipments/);
  assert.match(fn('trackingForm'),/Track by Reference/);
  assert.match(fn('trackingForm'),/Import Numbers/);
  assert.match(fn('trackingForm'),/More Options/);
  assert.match(fn('shippingSteps'),/aria-label="\$\{s\}"/);
  assert.match(fn('shippingShell'),/Shipping Details/);
  assert.doesNotMatch(fn('shippingShell'),/fromTo|\bscale:/);
  assert.match(fn('accountScreen'),/editorialImage/);
  assert.match(fn('memberEntry'),/editorialImage/);
  assert.doesNotMatch(fn('enrichNavigation'),/deliverySketch/);
  for(const f of ['doorstep-handoff.jpg','order-packing.jpg','packing-at-home.jpg','warehouse-order.jpg','sealing-a-package.jpg','preparing-labels.jpg'])assert.ok(existsSync(resolve(root,'assets',f)),f);
});

test('The compact layout preserves the grid order and keeps each action under its icon',()=>{
 assert.match(css,/\.quick-bar a:nth-child\(n\)\s*\{\s*flex-direction: column;\s*justify-content: center;\s*align-items: center/);
 assert.match(css,/\.package-catalog ul li\s*>\s*:is\(div:nth-child\(n\), \.catalog-art, \.text-action, strong\)\s*\{\s*grid-column: 1;\s*grid-row: auto/);
 const menu=part('const navigationGroups =', 'const menuLabels =');
 const quick=runInNewContext(menu+'\n;navigationGroups[0][1][0][1].join(",")');
 assert.equal(quick,'track,ship,quote,pickup,zip,shipments,requests,status');
});
