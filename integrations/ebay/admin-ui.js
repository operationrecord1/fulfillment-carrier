async function ebayIntegration(version, selectedTracking=''){
 if(!requireUser())return;
 if(role!=='admin'){shell('eBay Connection','<p>Administrator access is required.</p>');return;}
 const active=()=>version===routeVersion&&role==='admin';
 const validTracking=s=>/^F[0-9A-F]{20}$/.test(s);
 const validOrder=s=>/^\d{2}-\d{5}-\d{5}$/.test(s);
 const et=(value,short=false)=>value?new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short',...(short?{}:{year:'numeric',month:'short',day:'numeric'}),hour:'numeric',minute:'2-digit',second:'2-digit'}):'Unverified';
 const day=v=>v?new Date(v+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'America/New_York',year:'numeric',month:'short',day:'numeric'}):'Unverified';
 const sellerLink=id=>validOrder(id)?'<a class="btn outline" href="https://www.ebay.com/mesh/ord/details?mode=SH&amp;orderid='+esc(id)+'" rel="noopener noreferrer" target="_blank">Open order on eBay <span aria-hidden="true">↗</span></a>':'';
 shell('eBay tracking',`<div class="ew">
 <style>
 .ew{font-size:16px;line-height:1.45;color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
 .ew .ew-tools,.ew .ew-line{display:flex;align-items:center;justify-content:space-between;gap:10px 22px;flex-wrap:wrap}
 .ew .ew-tools{margin:0 0 18px}.ew .ew-line{align-items:baseline}
 .ew h2,.ew h3,.ew p{margin:0}.ew h2{font-size:22px;letter-spacing:-.3px}.ew h3{font-size:18px;font-weight:600}
 .ew p{max-width:76ch}.ew .ew-small{font-size:14px;color:#545554;line-height:1.55}.ew .ew-warning{color:#844800;font-weight:500}
 .ew .ew-link{color:var(--blue);background:transparent;font-size:15px;font-weight:600;padding:5px 0;text-align:left}
 .ew .ew-link:hover{text-decoration:underline}.ew :focus-visible{outline:3px solid var(--blue);outline-offset:3px}
 .ew .ew-board{background:white;border-top:4px solid var(--blue);margin-bottom:20px}
 .ew .ew-path{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:18px 0 24px;padding:15px 0;background:#f5f8fa;border-radius:6px}
 .ew .ew-path>div{padding:0 18px}.ew .ew-path>div+div{border-left:1px solid var(--line)}
 .ew .ew-path dt{font-size:13px;color:#49586a;font-weight:600}.ew .ew-path dd{margin:3px 0 0;font-size:16px;font-weight:650}
 .ew .ew-path dd small{display:block;font-size:13px;font-weight:400;color:#49586a;margin-top:3px}
 @media(max-width:850px){.ew .ew-path{grid-template-columns:1fr;gap:10px;padding:12px 14px}.ew .ew-path>div{padding:0}.ew .ew-path>div+div{border-left:0;border-top:1px solid var(--line);padding-top:10px}}
 .ew .ew-board>section,.ew .ew-board>details{padding:22px 28px;border-bottom:1px solid var(--line)}
 .ew .ew-row{display:grid;grid-template-columns:minmax(145px,1fr) minmax(190px,1.3fr) minmax(115px,.8fr) minmax(150px,1fr);gap:6px 16px;text-align:left;width:100%;align-items:center;font-size:15px;padding:13px 14px;background:#fff;color:inherit;border-bottom:1px solid var(--line)}
 .ew .ew-row[aria-pressed=true]{box-shadow:inset 4px 0 var(--gold);background:#f4f7f9}
 .ew .ew-row:hover strong{text-decoration:underline}.ew .ew-row strong{color:var(--blue)}.ew .ew-head{background:#f7f7f6;color:#595754;font-weight:500;font-size:14px;margin-top:16px}
 .ew .ew-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px 38px;margin:18px 0}
 .ew .ew-columns>section+section{border-left:1px solid var(--line);padding-left:34px}
 .ew .ew-state{font-size:26px;line-height:1.25;font-weight:500;margin:5px 0 1px}.ew .ew-warn{margin:14px 0 4px;border-left:3px solid #c78017;padding:8px 12px;background:#fff9ec;color:#663d09;font-size:14px}
 .ew .ew-log{list-style:none;padding:0;margin:18px 0 16px}.ew .ew-log li{position:relative;margin:0 0 0 6px;padding:0 0 14px 19px;border-left:2px solid var(--line);line-height:1.4}
 .ew .ew-log li:last-child{padding-bottom:0;border-color:transparent}.ew .ew-log li:before{content:"";width:12px;height:12px;border-radius:50%;border:2px solid #8c8981;background:white;position:absolute;left:-7px;top:5px;box-sizing:border-box}
 .ew .ew-log li.ew-local:before{background:var(--blue);border-color:var(--blue)}.ew .ew-log li.ew-done:before{background:var(--green);border-color:var(--green)}
 .ew .ew-log b{font-weight:600}.ew .ew-log time,.ew .ew-log small{font-size:14px;color:#525558;display:block}
 .ew .ew-links{display:flex;gap:12px 24px;align-items:center;flex-wrap:wrap;margin-top:16px}
 .ew summary{cursor:pointer;font-weight:600;color:var(--blue)}
 .ew .ew-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 20px;margin:16px 0}
 .ew label{margin:0;display:block}.ew input{min-width:0;width:100%;margin-top:5px}.ew .btn{font-size:15px;min-height:42px;max-width:100%;padding:10px 20px;white-space:normal}
 .ew [hidden]{display:none!important}.ew .ew-gap{margin-top:12px}
 @media(max-width:850px){.ew .ew-board>section,.ew .ew-board>details{padding:18px}.ew .ew-columns,.ew .ew-fields{grid-template-columns:1fr}.ew .ew-columns>section+section{border-left:0;border-top:1px solid var(--line);padding:18px 0 0}.ew .ew-row{grid-template-columns:1fr 1fr}.ew .ew-row:not(.ew-head) span:nth-child(3):before{content:'Fulfillment · '}.ew .ew-row:not(.ew-head) span:nth-child(4):before{content:'eBay · '}.ew .ew-head{display:none}.ew #ew-list{margin-top:12px}}
 @media(max-width:530px){.ew .ew-row{grid-template-columns:minmax(0,1fr);font-size:14px}.ew .ew-board>section,.ew .ew-board>details{padding:15px}.ew .ew-state{font-size:23px}.ew .ew-links .btn{width:100%}.ew .ew-line{gap:4px 12px}}
 </style>
 <div class="ew-tools"><a href="#operations">← Admin Dashboard</a><button class="ew-link" id="ew-refresh" type="button">Refresh Fulfillment</button></div>
 <div class="ew-board">
 <section><div class="ew-line"><h2>Order references</h2><span id="ew-sync" class="ew-small" role="status">Loading shipments…</span></div>
 <p class="ew-small">Enter the eBay order number as the shipment reference to list a parcel here.</p>
 <div id="ew-list"></div><div class="ew-links" id="ew-pages" hidden><button class="ew-link" id="ew-prev">Previous</button><button class="ew-link" id="ew-next">Next</button></div></section>
 <section id="ew-details" hidden><div id="ew-summary"></div><p role="status" class="ew-small ew-gap" id="ew-progress"></p></section>
 <details id="ew-find"><summary>Look up another shipment</summary>
 <form id="ebay-form"><div class="ew-fields">
 <label>Fulfillment tracking number<input name="tracking" required pattern="[Ff][0-9A-Fa-f]{20}" maxlength="21" autocomplete="off"></label>
 <label>eBay order number<input name="order" required pattern="[0-9]{2}-[0-9]{5}-[0-9]{5}" placeholder="00-00000-00000" autocomplete="off"></label>
 </div><div class="ew-links"><button class="btn" id="ebay-audit" type="submit">View shipment</button><button type="button" class="ew-link" hidden id="ebay-preview">Preview seller upload</button></div><div id="ebay-result" role="status"></div></form></details>
 <details><summary>Connection details</summary><p class="ew-gap" id="ebay-ready" role="status">Checking…</p><p class="ew-small">Fulfillment refreshes while this page is open. The eBay section shows a dated Seller Hub check. To see the latest scans, open the order and choose Track package.</p>
 <div class="ew-links"><button class="ew-link" id="ebay-refresh" type="button">Check connection</button><button class="ew-link" id="ew-carriers" type="button">Check eBay US carrier list</button></div>
 <p class="ew-small" id="ew-carrier-result" role="status">The US list shows carrier names. A listing alone cannot verify scans.</p></details>
 </div></div>`);
 const f=$('#ebay-form'),result=$('#ebay-result'),details=$('#ew-details'),summary=$('#ew-summary'),progress=$('#ew-progress');
 let ready=null,selected=null,run=0,offset=0,listing=false,signature='',first=true,watchBusy=false,retry=false,channelCode='',lastDetail=0,detailSignature='',watchRows=[],inPreview=false;
 const labels={SELLER_AUTHORIZATION_NOT_CONFIGURED:'No seller account connected.',EXISTING_TRACKING_REQUIRES_REVIEW:'Tracking already exists. Check the eBay order before making any changes.',RECIPIENT_MISMATCH:'Check the recipient and address on both records.',SUBMISSION_ALREADY_CLAIMED:'This order already has a submission. Check the existing record.',EBAY_HTTP_429:'eBay requested a pause. Try later.',ADMIN_REQUIRED:'Sign in as an administrator.',SIGN_IN_REQUIRED:'Sign in to continue.',DATABASE_REQUEST_FAILED:'The shipment records could not be read. Refresh Fulfillment to try again.'};
 labels.ORDER_REFERENCE_MISMATCH='The shipment has a different eBay reference. Verify the order number.';
 async function call(body){
  const {data,error}=await db.functions.invoke('ebay-seller',{body});
  if(error){let code='';try{code=(await error.context.json()).error;}catch{}throw new Error(labels[code]||'Unable to complete the check. Refresh and try again.');}return data;
 }
 async function readiness(){
  try{const r=await call({action:'readiness'});if(!active())return;ready=r;
   $('#ebay-ready').textContent=(r.applicationConfigured?'Developer keys are configured. ':'Developer keys are not set on this server. ')+(r.sellerCredentialsConfigured?'Seller credentials are configured. ':'No seller account connected to this server. ')+(r.deliveryEventIntegration==='not_connected'?'This integration has no carrier feed configured.':'Verify the carrier feed separately.');
   $('#ebay-preview').hidden=!r.sellerCredentialsConfigured||r.readOnly;
  }catch(e){if(active()){$('#ebay-ready').textContent=e.message;$('#ebay-preview').hidden=true;}}
 }
 $('#ew-carriers').onclick=async()=>{
  const b=$('#ew-carriers'),out=$('#ew-carrier-result');
  if(b.disabled)return;
  b.disabled=true;out.textContent='Checking the US carrier directory…';
  try{
   const r=await call({action:'carrierMetadata'});if(!active())return;
   if(r.state==='checked'){
    out.textContent=(r.listed?'Fulfillment appeared in the US list.':'No exact Fulfillment match in the US list.')+' '+r.count+' carriers checked '+et(r.checkedAt)+'. Carrier scans require separate verification.';
   }else if(r.state==='not_configured')out.textContent='The server needs eBay application credentials to read the carrier list. No order was sent.';
   else if(r.state==='retry_later')out.textContent='eBay asked us to pause. Try after '+et(r.retryAt)+'.';
   else out.textContent='Carrier list unavailable. Check the application credentials and retry later.';
  }catch(e){if(active())out.textContent=e.message;}
  finally{if(active())b.disabled=false;}
 };
 function scanReview(r,v){
  const notes=[];
  if(r?.checksWithoutScans>1&&Number.isFinite(r.comparisonSpanMs)){
   const mins=Math.floor(r.comparisonSpanMs/60000);
   const span=mins<1?'less than a minute':(mins>=60?Math.floor(mins/60)+'h ':'')+mins%60+'m';
   notes.push(r.checksWithoutScans+' Seller Hub checks over '+span+' showed no carrier scans.');
  }else if(v?.has_updates===false)notes.push('No carrier scans were visible at the last check.');
  if(r?.localChangedSinceCheck)notes.push('Fulfillment has new activity since that check.');
  else if(v&&r?.checkNeeded)notes.push('This check is over a day old. Review Track package on eBay.');
  const hints={today:'The earliest handling date shown is today.',tomorrow:'The earliest handling date shown is tomorrow.',review_handling:'The earlier handling date has passed. Check the seller report.'};
  if(hints[r?.reminder])notes.push(hints[r.reminder]);
  return notes.length?'<p class="ew-warn">'+esc(notes.join(' '))+'</p>':'';
 }
 const range=(a,b)=>a&&b?esc(day(a))+' – '+esc(day(b)):'Unverified';
 function carrierEvidence(a){
  // The application can compare the public API, but it cannot infer third-party receipt.
  const p=a.publication,v=a.lastEbayObservation;
  const published=p?.state==='published'&&Number.isInteger(p.expectedEvents)&&p.expectedEvents>0&&p.expectedEvents===p.verifiedEvents;
  const api=published?p.verifiedEvents+' of '+p.expectedEvents+' events match':p?.state==='different'?'Records differ':p?.state==='excluded'?'Trial excluded':'Unverified';
  const dated=!!v?.observed_at&&Number.isFinite(Date.parse(v.observed_at))&&Date.parse(v.observed_at)<=Date.parse(a.checkedAt);
  const scan=!dated?'Unverified':v.has_updates===true?'Updates visible':v.has_updates===false?'No updates visible':'Unverified';
  const partner=a.providerReceipt!=null?'Review receipt':'Unverified';
  const note=a.providerReceipt!=null?'Check the provider reference for this package.':a.eventConnection==='not_connected'?'No carrier feed is set up here.':'No receipt is available for these events.';
  const item=(label,state,detail)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(state)+'<small>'+esc(detail)+'</small></dd></div>';
  return '<dl class="ew-path" aria-label="Tracking evidence">'+
   item('Fulfillment API',api,published?'Compared with saved shipment events.':p?.state==='excluded'?'Private trial data stays off the public API.':'Refresh Fulfillment to check again.')+
   item('Partner Receipt',partner,note)+
   item('eBay Tracking History',scan,dated?'Checked '+et(v.observed_at):'Open Track package on eBay to check.')+'</dl>';
 }
 function render(a,parcel){
  const v=a.lastEbayObservation,p=a.publication,id=parcel.order_id;
  const gap=a.pickupToDeliverySeconds;
  const scanItems=[['Shipped to buyer',v?.shipped_step],['Out for delivery',v?.out_for_delivery_step],['Delivery',v?.delivery_step]];
  const signature=JSON.stringify([parcel.tracking_number,id,v,p,a.timeline,a.submission,a.localStatus,a.review,a.eventConnection,a.providerReceipt!=null]);
  if(detailSignature!==signature){
    detailSignature=signature;
    const keepOpen=summary.querySelector('details')?.open;
    summary.innerHTML='<div class="ew-line"><h2>Order '+esc(id)+'</h2><a href="#track/'+esc(a.trackingNumber)+'">'+esc(a.trackingNumber)+'</a></div>'+
     carrierEvidence(a)+
     '<div class="ew-columns"><section><h3>Fulfillment</h3><p class="ew-state">'+esc(status(a.localStatus))+'</p>'+
     '<ol class="ew-log">'+a.timeline.map(e=>'<li class="ew-local"><b>'+esc(status(e.status))+'</b>'+(e.location?' · '+esc(e.location):'')+'<time>'+esc(et(e.occurredAt))+'</time>'+(e.deliveryMethod?'<small>'+esc(e.deliveryMethod)+'</small>':'')+'</li>').join('')+'</ol>'+
     (gap!==null&&gap<300?'<p class="ew-warn">Pickup and delivery were recorded '+esc(gap)+' seconds apart. Check the original driver times.</p>':'')+
     '<div class="ew-links"><a href="#scan/'+esc(parcel.id)+'">View driver activity</a><a href="#track/'+esc(a.trackingNumber)+'">Public tracking</a></div></section>'+
     '<section><h3>Last eBay check</h3><p class="ew-state">'+esc(v?.package_heading||'Unverified')+'</p>'+
     '<ol class="ew-log">'+scanItems.map(([title,step])=>'<li class="'+(step==='Complete'?'ew-done':'')+'"><div class="ew-line"><b>'+title+'</b><span class="ew-small">'+esc(step||'Unverified')+'</span></div></li>').join('')+'</ol>'+
     (v?'<p class="ew-small">Order page · '+esc(v.order_banner)+'</p>':'')+
     scanReview(a.review,v)+
     '<div class="ew-links">'+sellerLink(id)+'</div><p class="ew-small ew-gap">Choose Track package on eBay to see its current status.</p></section></div>'+
     '<details'+(keepOpen?' open':'')+'><summary>Deadlines and event times</summary><div class="ew-columns"><section><h3>Handling and delivery</h3>'+
     '<p>Carrier handoff by '+esc(day(v?.handoff_by))+'</p><p>Ship by '+esc(day(v?.ship_by))+'</p><p>Buyer estimate · '+range(v?.estimate_start,v?.estimate_end)+'</p>'+
     '<p class="ew-small ew-gap">Exact tracking upload time and acceptance scan timing remain unverified. Review the seller performance report for any defects.</p></section>'+
     '<section><h3>Data entry times</h3>'+a.timeline.map(e=>'<p class="ew-small">'+esc(status(e.status))+' · '+esc(et(e.recordedAt))+'</p>').join('')+
     '<p class="ew-small ew-gap">All times use US Eastern time. These are the times Fulfillment saved each update.</p></section></div></details>';
  }
  progress.textContent='Fulfillment refreshed at '+et(a.checkedAt,true)+'. The eBay result comes from the dated Seller Hub check.';
 }
 function unsubscribe(){
  if(trackingChannel){db.removeChannel(trackingChannel);trackingChannel=null;}
  channelCode='';
 }
 function follow(s){
  if(!active()||!s||!validOrder(s.order_id)||!validTracking(s.tracking_number))return;
  run++; selected=s; detailSignature='';lastDetail=0;
  summary.textContent='Reading shipment history…';details.hidden=false;progress.textContent='';
  if(channelCode!==s.tracking_number){
   unsubscribe();channelCode=s.tracking_number;
   const code=channelCode;
   trackingChannel=db.channel('tracking:'+code).on('broadcast',{event:'shipment_updated'},()=>{
    if(active()&&code===channelCode){refreshDetail();loadList();}
   }).subscribe();
  }
  all('#ew-list button[data-parcel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.parcel===s.id)));
  refreshDetail();
 }
 async function refreshDetail(){
  if(!active()||!selected)return;
  if(watchBusy){retry=true;return;}
  const ticket=run,s=selected;watchBusy=true;
  try{
    const a=await call({action:'diagnostics',shipmentId:s.id,orderId:s.order_id});
    if(!active()||run!==ticket)return;
    if(a.trackingNumber!==s.tracking_number||a.testShipment)throw Error('This shipment needs review.');
    lastDetail=Date.now();render(a,s);
  }catch(e){
    if(active()&&run===ticket){if(!detailSignature)summary.textContent='Shipment check unavailable.';progress.textContent='Refresh failed. '+e.message;}
  }finally{watchBusy=false;if(retry&&active()){retry=false;refreshDetail();}}
 }
 async function lookup(tracking,orderId){
   if(!validTracking(tracking))throw Error('Enter a valid Fulfillment tracking number.');
   const list=await rpc('list',{p_ops:true,p_search:tracking,p_status:'',p_offset:0});
   const s=list.items.find(x=>x.tracking_number===tracking&&!x.is_test);
   if(!s)throw Error('Tracking number not found.');
   const ref=String(s.sender?.reference||'').trim();
   if(validOrder(ref)&&orderId&&ref!==orderId)throw Error('The shipment has a different eBay order reference. Check both numbers.');
   if(!validOrder(orderId||ref))throw Error('Enter the corresponding eBay order number.');
   return {id:s.id,tracking_number:tracking,order_id:orderId||ref};
 }
 async function loadList(force=false){
  if(!active()||listing)return;
  listing=true;
  try{
   const data=await call({action:'watch',offset});
   if(!active())return;
   watchRows=data.items;
   const next=JSON.stringify([offset,watchRows]);
   if(next!==signature){
    signature=next;
    $('#ew-list').innerHTML=!watchRows.length?'<p class="ew-gap">No shipments on this page have an eBay order reference. Use the lookup below.</p>':
     '<div class="ew-row ew-head" aria-hidden="true"><span>Order</span><span>Tracking number</span><span>Fulfillment</span><span>Last eBay check</span></div>'+
     watchRows.map(s=>'<button class="ew-row" type="button" data-parcel="'+esc(s.id)+'" aria-pressed="'+(selected?.id===s.id)+'"><strong>'+esc(s.order_id)+'</strong><span>'+esc(s.tracking_number)+'</span><span>'+esc(status(s.status))+'</span><span>'+esc(s.package_heading||'Unverified')+'</span></button>').join('');
    all('#ew-list button[data-parcel]').forEach(b=>b.onclick=()=>{const s=watchRows.find(x=>x.id===b.dataset.parcel);if(s)follow(s);});
    $('#ew-pages').hidden=!offset&&!data.more;$('#ew-prev').disabled=!offset;$('#ew-next').disabled=!data.more;
   }
   $('#ew-sync').textContent='Fulfillment refreshed at '+et(data.checkedAt,true);
   if(first&&!selected){
    first=false;
    if(validTracking(selectedTracking)){
     const existing=watchRows.find(s=>s.tracking_number===selectedTracking);
     if(existing)follow(existing);
     else {f.elements.tracking.value=selectedTracking;$('#ew-find').open=true;
       const ticket=run;
       try{const found=await lookup(selectedTracking,'');if(active()&&run===ticket)follow(found);}catch(e){if(active()&&run===ticket)result.textContent=e.message;}
     }
    }else if(watchRows.length)follow(watchRows[0]);
    else $('#ew-find').open=true;
   }else if(selected){
    const updated=watchRows.find(s=>s.id===selected.id);
    if(updated&&updated.order_id!==selected.order_id){unsubscribe();run++;selected=null;summary.textContent='The order reference changed. Select the shipment again.';progress.textContent='';}
    else if(force||Date.now()-lastDetail>=60000||updated&&(updated.updated_at!==selected.updated_at||updated.observed_at!==selected.observed_at)){if(updated)selected=updated;refreshDetail();}
   }
  }catch(e){if(active())$('#ew-sync').textContent='List refresh failed. '+e.message;}
  finally{listing=false;}
 }
 $('#ew-prev').onclick=()=>{if(!listing&&offset){offset-=25;loadList();}};
 $('#ew-next').onclick=()=>{if(!listing&&offset<100000){offset+=25;loadList();}};
 $('#ew-refresh').onclick=()=>loadList(true);
 $('#ebay-refresh').onclick=readiness;
 f.onsubmit=async e=>{
  e.preventDefault();if(inPreview||!f.reportValidity())return;
  const tracking=f.elements.tracking.value.trim().toUpperCase(),id=f.elements.order.value.trim(),ticket=run;
  busy(f,true);result.textContent='Looking up the parcel…';
  try{
   const s=await lookup(tracking,id);if(!active()||run!==ticket)return;
   follow(s);result.textContent='';$('#ew-find').open=false;details.scrollIntoView({block:'start'});
  }catch(e){if(active())result.textContent=e.message;}
  finally{if(active())busy(f,false);}
 };
 f.addEventListener('input',()=>{result.replaceChildren();});
 $('#ebay-preview').onclick=async()=>{
  if(!ready?.sellerCredentialsConfigured||ready.readOnly||!f.reportValidity())return;
  const tracking=f.elements.tracking.value.trim().toUpperCase(),orderId=f.elements.order.value.trim();
  inPreview=true;busy(f,true);result.textContent='Checking the seller order…';
  try{
   const s=await lookup(tracking,orderId);
   const plan=await call({action:'preview',shipmentId:s.id,orderId});
   if(!active()||tracking!==f.elements.tracking.value.trim().toUpperCase()||orderId!==f.elements.order.value.trim())return;
   result.innerHTML='<h3 class="ew-gap">Review tracking</h3><p>Order '+esc(orderId)+' · '+esc(plan.payload.shippingCarrierCode)+' '+esc(plan.payload.trackingNumber)+'</p><p>Recipient matched. Saving may mark the order shipped. Carrier scans are verified separately.</p>';
   if(ready.submissionEnabled){
    const send=document.createElement('button');send.type='button';send.className='btn';send.textContent='Confirm and send tracking';result.appendChild(send);
    send.onclick=async()=>{
     if(!active()||inPreview||!send.isConnected)return;
     inPreview=true;busy(f,true);
     try{const saved=await call({action:'submit',shipmentId:s.id,orderId,confirm:true});
      result.textContent=saved.trackingRecordedOnEbay?'Tracking saved on eBay. Check Track package for carrier scans.':'Check the existing eBay record before retrying.';
     }catch(err){result.textContent=err.message;}
     finally{inPreview=false;if(active())busy(f,false);}
    };
   }else result.insertAdjacentHTML('beforeend','<p>Seller uploads are disabled.</p>');
  }catch(e){if(active())result.textContent=e.message;}
  finally{inPreview=false;if(active())busy(f,false);}
 };
 poll=setInterval(()=>{if(active()&&!document.hidden)loadList();},30000);
 await Promise.all([readiness(),loadList()]);
}
