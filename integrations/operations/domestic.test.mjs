// Contract checks against precisely the same JS, images and table files as the public site.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {addressResults,handle} from './edge/us-address/index.ts';
const dir=dirname(fileURLToPath(import.meta.url));
const root=existsSync(resolve(dir,'site/index.html'))?resolve(dir,'site'):resolve(dir,'../..');
const read=(name)=>readFileSync(resolve(root,name),'utf8');
const js=read('assets/portal.js').replaceAll('\r\n','\n'),html=read('index.html'),css=read('assets/portal.css');
const table=JSON.parse(read('assets/postal-retail-20261004.json'));
function take(start,end){
 const a=js.indexOf(start),b=js.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return js.slice(a,b)
}
const fn=n=>take('function '+n+'(', '\n}')+'\n}\n';
const app=runInNewContext([
 take('const usStates =','const eventTransitions ='),
 take('const postalPattern =','async function postalLocation('),
 take('const roundedUS =','function weightSummary('),
 ...['shipmentMeasurements','suggestedAddress','displayPhone','validPhone','pickupZone','pickupDate','threadRoute'].map(fn),
 '({parcelMetrics,readZipRows,suggestedAddress,displayPhone,validPhone,pickupZone,pickupDate,threadRoute,retailReference})'
].join('\n'));
const make=(lb,x,y,z)=>({weight:lb*.45359237,length:x*2.54,width:y*2.54,height:z*2.54});
const packageIn=make(2,12,10,8);
test('Fulfillment owns the customer experience and keeps legal details in the mailing block',()=>{
 const info=JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
 assert.equal(info.name,'Fulfillment');
 assert.equal(info.url,'https://fulfilment.site/');
 assert.equal(info.legalName,'Artisan Mart LLC');
 assert.equal(info.address.postalCode,'33702');
 assert.equal(info.address.addressLocality,'St. Petersburg');
 assert.equal(info.address.addressRegion,'FL');
 for(const value of [info.legalName,info.address.streetAddress,info.address.addressLocality])assert.ok(js.includes(value));
 assert.equal(info.contactPoint.url,'https://fulfilment.site/#contact');
 assert.equal(info.contactPoint.areaServed,'US');
 for(const k of ['foundingDate','telephone','email'])assert.ok(!Object.hasOwn(info,k));
 assert.doesNotMatch(html+js,/artisanmart\.site|addison\s*mart|L26000147720|March 12, 2026|2026-03-12|727\D*225\D*5768|mailto:|tel:\+1|published business number|email app/i);
 assert.equal((html+js).match(/Artisan Mart LLC/gi)?.length,2);
 assert.doesNotMatch(fn('companyPage')+fn('renderFooter')+fn('contactPage'),/Artisan Mart|filing date|companyInfo\.(?:mail|phone|tel)/i);
 assert.match(fn('addressBlock'),/c\.legalName/);
});
test('The old email link opens the private request workflow or provides account recovery',()=>{
 const user={id:'test'}, calls=[],app={innerHTML:'',querySelectorAll:()=>[]};
 const ctx={session:{user},routeVersion:8,app,createThread:(...args)=>calls.push(args),deskHead:()=>'',routeList:list=>list.map(x=>x[0]).join('|'),actionLink:key=>key,addressBlock:()=>'',contactLinks:()=>''};
 const open=runInNewContext(fn('contactPage')+'\ncontactPage',ctx);
 open(true);assert.deepEqual(calls,[[8,'other','',true]]);
 ctx.session=null;open(true);
 assert.match(app.innerHTML,/forgot-password/);assert.match(app.innerHTML,/account-help/);
 open(false);assert.match(app.innerHTML,/requests\/pickup/);assert.match(app.innerHTML,/requests\/claim/);
 assert.equal(calls.length,1);
});
test('Only sourced photographs are referenced and every credit resolves to a real asset',()=>{
 const credits=read('assets/photography.txt');
 const pics=[...new Set((js+css+html).match(/[\w-]+\.(?:jpg|webp|avif)/g))];
 const files=['doorstep-handoff.jpg','doorstep-handoff-sm.jpg','order-packing.jpg','sealing-a-package.jpg','packing-at-home.jpg','warehouse-order.jpg','preparing-labels.jpg'];
 for(const photo of files){
  const buf=readFileSync(resolve(root,'assets/'+photo));
  assert.ok(buf.length>20000&&buf[0]===255&&buf[1]===216);
  assert.ok(pics.includes(photo)&&credits.includes(photo),photo);
 }
 assert.ok(!(js+html+css).includes('neighborhood-delivery.jpg'));
 assert.equal(new Set(credits.match(/www\.pexels\.com\/photo\//g)).size,1);
 assert.equal(credits.match(/www\.pexels\.com\/photo\//g).length,6)
});
test('The local postal index contains unique US ZIPs, with leading zeroes intact',()=>{
 const dataset=new Map();
 for(let i=0;i<=9;i++){
   const chunk=app.readZipRows(read('assets/us-zip-'+i+'.txt'));
   for(const [z,x] of chunk){assert.equal(String(i),z[0]);assert.ok(!dataset.has(z));dataset.set(z,x)}
 }
 assert.ok(dataset.size>40000);assert.equal(dataset.get('02108').city,'Boston');
 assert.equal(dataset.get('19082').city,'Upper Darby');assert.equal(dataset.get('33702').region,'FL');
 assert.equal(new Set([...dataset.values()].map(x=>x.region)).size,51);
});
test('The provider returns only usable US addresses and strips irrelevant metadata',()=>{
 const valid={country_code:'US',city:'Highland Park',housenumber:'511',street:'Larchwood Avenue',state_code:'PA',postcode:'19082',lat:0,lon:0,owner:'private'};
 const out=addressResults([{...valid,country_code:'ca'},valid,valid,{...valid,state_code:'PR'},{...valid,postcode:'bad'},{...valid,street:''}]);
 assert.deepEqual(out,[{line1:'511 Larchwood Avenue',postal_code:'19082',region:'PA',city:'Highland Park'}]);
 const selected=app.suggestedAddress(out[0],{region:'PA',city:'Upper Darby'},'511 Larchwood');
 assert.equal(selected.city,'Upper Darby');assert.equal(selected.locality,'Highland Park');
 assert.equal(app.suggestedAddress(out[0],null,'512 Larchwood'),null);
 assert.equal(app.suggestedAddress(out[0],{region:'NJ',city:'Other'},'511 Larchwood').city,'Highland Park')
});
test('The edge handler stops disallowed origin, method and missing key before external I/O',async()=>{
 const call=(origin,method)=>handle(new Request('https://example.invalid',{headers:{origin},method}));
 assert.equal((await call('https://example.invalid','POST')).status,403);
 assert.equal((await call('https://fulfilment.site','OPTIONS')).status,204);
 assert.equal((await call('https://fulfilment.site','GET')).status,405);
 assert.equal((await call('https://fulfilment.site','POST')).status,401);
 assert.doesNotMatch(js,/SUPABASE_SERVICE_ROLE_KEY|api\.geoapify\.com|sb_secret[_]|fulfillment_address_token/);
});
test('Phone formatting keeps an extension and rejects invalid area or exchange codes',()=>{
 assert.equal(app.displayPhone('+1 727 225 5768 x 12'),'(727) 225-5768 ext 12');
 for(const bad of ['1','212-000-0198','123-456-7890','2125550000a','+44 2075551212',''])assert.equal(app.validPhone(bad),false,bad);
});
test('A package is rounded up per side, including small changes just over a whole inch',()=>{
 const box=app.parcelMetrics(packageIn);
 assert.equal(box.volume,960);assert.equal(box.dim,7);assert.equal(box.lb,2);
 assert.equal(app.parcelMetrics(make(2,12.01,10,8)).dim,8);
 assert.equal(app.parcelMetrics(make(2,10,8,12)).girth,48);
});
test('Each Notice 123 comparison is correctly read in cents and delimited by zone',()=>{
 assert.equal(table.ground.length,75);assert.equal(table.express.length,71);
 for(const rows of [table.ground,table.express])for(const row of rows){
  assert.equal(row.length,9);assert.ok(row.slice(1).every(n=>Number.isSafeInteger(n)&&n>0))
 }
 const range=app.retailReference(packageIn,table),z=app.retailReference(packageIn,table,3);
 assert.equal(range[0].low,11.30);assert.equal(range[0].high,19.80);assert.equal(z[0].low,12.70);assert.equal(z[1].high,42.80);
 assert.equal(app.retailReference(packageIn,table,9).length,0);
 assert.ok(js.includes('Date.parse(data.until)'));
});
test('Ounce brackets, dimensional threshold, fee thresholds and oversized exclusions',()=>{
 const calc=(...xs)=>app.retailReference(make(...xs),table,1);
 assert.equal(calc(.5,4,4,4)[1].bracket,.5);assert.equal(calc(.51,4,4,4)[1].bracket,1);
 assert.equal(calc(.25,4,4,4)[0].bracket,.25);
 assert.equal(calc(2,12,12,12)[0].bracket,2);assert.equal(calc(2,12,12,12.01)[0].bracket,14);
 assert.equal(calc(5,22,2,1)[0].fee,0);assert.equal(calc(5,23,2,1)[0].fee,4.5);
 assert.equal(calc(5,31,15,10)[0].fee,31);assert.equal(calc(5,31,15,10)[1].fee,56);
 assert.equal(calc(5,51,22,9).length,1);assert.equal(calc(5,51,22,9)[0].bracket,'large');
 assert.equal(calc(5,91,22,9).length,0);assert.equal(calc(70.001,4,4,4).length,0);
});
test('Pickup day uses the pickup time zone across midnight, leap days and daylight saving',()=>{
 const now=new Date('2026-03-09T05:30:00Z');
 assert.equal(app.pickupDate(app.pickupZone('PA'),0,now),'2026-03-09');
 assert.equal(app.pickupDate(app.pickupZone('CA'),0,now),'2026-03-08');
 assert.equal(app.pickupDate('America/Phoenix',1,new Date('2028-02-28T22:00:00Z')),'2028-02-29');
 assert.equal(app.pickupZone('HI'),'Pacific/Honolulu');
});
test('Support and trial conversations stay in distinct routes and do not submit tracking events',()=>{
 assert.equal(app.threadRoute(true,true,'order'),'request-inbox/trial~order');
 assert.equal(app.threadRoute(true,false,'order'),'request-inbox/order');
 assert.equal(app.threadRoute(false,true,'order'),'requests/order');
 assert.doesNotMatch(take('function deskRPC','async function showServiceAlerts'),/rpc\('(scan|book|reserve|update_status)'/);
 assert.ok(js.includes("rpc('reserve',")&&js.includes('p_revision: q.revision')&&js.includes('p_expected: q.amount'));
});
test('All new routes and status changes have implementation and independently protected server actions',()=>{
 for(const route of ['requests','request-inbox','service-notices','address-book','settings','operations','shipments'])assert.ok(js.includes("case '"+route+"':"),route);
 for(const req of ['account_summary','notices','manage_notice','carrier_pricing','saved_contacts','service_desk'])assert.ok(js.includes("rpc('"+req+"'"),req);
 assert.match(js,/privateUpdates\(\s*topic,\s*\{\s*workspace_changed: \(\) => feed\.signal\(\), desk_changed: \(\) => feed\.signal\(\)/);
 assert.match(js,/privateUpdates\(topic, \{ desk_changed: signal \}/);
 assert.match(js,/await db\.realtime\.setAuth\(\)/);
});
 
test('Measurement conversions do not lose precision between the label and the booking',()=>{
 const view=runInNewContext(fn('shipmentMeasurements')+'\nshipmentMeasurements');
 const pack={weight_kg:0.90718474,length_cm:30.48,width_cm:25.4,height_cm:20.32};
 assert.equal(view(pack),'2 lb · 12 × 10 × 8 in');
 assert.equal(view({...pack,weight_kg:1.41747615625,length_cm:30.1625}),'3.125 lb · 11.875 × 10 × 8 in');
 assert.equal(view({...pack,weight_kg:'1.2',sender:{measurement_unit:'metric'}}),'1.2 kg · 30.48 × 25.4 × 20.32 cm');
});

test('A private pickup confirmation makes no real driver claim and new replies reset acknowledgment',()=>{
 const reply=take("async function readThread","async function showServiceAlerts");
 assert.match(reply,/trial\s*\?\s*'Simulate this pickup in the private trial inbox only\. No driver will be dispatched\.'/);
 assert.match(reply,/I verified this pickup address, local window and driver availability\./);
 assert.match(reply,/f\.elements\.message\.value\.trim\(\)\s*\|\|\s*f\.elements\.ack\.checked/);
 assert.match(reply,/f\.elements\.ack\.checked\s*=\s*false/);
});

test('A returning user keeps only an internal, known destination through sign-in',()=>{
 const route=runInNewContext(fn('safeAccountReturn')+'\nsafeAccountReturn');
 for(const h of ['email','requests/pickup~F1234567890ABCDEFABCD','address-book','request-inbox/trial~01234567-dead-0123-abc0-111223344556','track','shipments','settings','requests/claim'])assert.equal(route('#'+h),h);
 for(const h of ['#email/path','#email?next=other','https://example.org','#requests/javascript:alert','#track/../a','#requests/%2f%2fexample.org','#track/AA?bad=1','#anything','#//example.org',''])assert.equal(route(h),'');
});
test('A scheduled pickup replaces the create action and a closed label has no booking control',()=>{
 const {show,rev}=runInNewContext([fn('threadRoute'),fn('pickupSummary'),fn('shipmentRevision'),'({show:pickupSummary,rev:shipmentRevision})'].join('\n'),{actionLink:(href,title)=>href+' '+title,requestStatus:x=>x,dateWindow:x=>x.preferred_day});
 const s={status:'label_created',tracking_number:'F1234567890ABCDEFABCD',updated_at:'date',is_test:true};
 assert.match(show(s),/Request a Pickup/);assert.equal(show(s,true),'');
 const t={...s,pickup:{id:'tid',rev:1,state:'open',preferred_day:'2027-01-04'}};
 assert.notEqual(rev(s),rev(t));assert.match(show(t),/Requested Window/);
 const u={...t,pickup:{...t.pickup,rev:2,state:'confirmed'}};
 assert.notEqual(rev(t),rev(u));assert.doesNotMatch(show(u),/Request a Pickup/);
 assert.match(show(u),/Confirmed Window 2027-01-04/);assert.match(show(u),/requests\/tid/);
 assert.match(show(u,true),/request-inbox\/trial~tid/);assert.equal(show({...u,status:'picked_up'}),'');
});
test('Previously cached site pages also request the credited photograph',()=>{
 assert.deepEqual(readFileSync(resolve(root,'assets/neighborhood-delivery.jpg')),readFileSync(resolve(root,'assets/doorstep-handoff.jpg')));
});
