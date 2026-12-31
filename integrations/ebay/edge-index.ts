import {SellerClient, IntegrationError, buildPlan, findAccepted} from './seller-client.mjs';
import {diagnoseShipment, checkPublication, reviewMilestones} from './diagnostics.mjs';
import {inspectSeller, recentOrders} from './readback.mjs';
import {applicationCheck} from './ebay-application.mjs';
const env = (name: string) => Deno.env.get(name) || '';
const client = new SellerClient({clientId:env('EBAY_CLIENT_ID'),clientSecret:env('EBAY_CLIENT_SECRET'),refreshToken:env('EBAY_SELLER_REFRESH_TOKEN'),readOnly:env('EBAY_SELLER_READ_ONLY')==='true'});
const appOnly=applicationCheck({clientId:env('EBAY_CLIENT_ID'),clientSecret:env('EBAY_CLIENT_SECRET')});
const canSubmit = () => !client.readOnly && client.configured() && env('EBAY_ENABLE_SUBMISSION')==='true';
const cors = {'Access-Control-Allow-Origin':'https://fulfilment.site','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
const json = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
async function rest(path:string, method='GET', body?:unknown, token=env('SUPABASE_SERVICE_ROLE_KEY')) {
 const response=await fetch(env('SUPABASE_URL')+'/rest/v1/'+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{apikey:env('SUPABASE_SERVICE_ROLE_KEY'),Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=representation'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!response.ok)throw new IntegrationError(response.status===409?'SUBMISSION_ALREADY_CLAIMED':'DATABASE_REQUEST_FAILED',409);
 return response.status===204?null:response.json();
}
// Exercise the same public read as the website. Mixing a server API key with
// a different anonymous bearer token can be rejected at the gateway.
async function publicSnapshot(tracking:string) {
 const response=await fetch(env('SUPABASE_URL')+'/rest/v1/rpc/fulfillment_tracking_v1',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
  headers:{apikey:env('SUPABASE_ANON_KEY'),'Content-Type':'application/json'},
  body:JSON.stringify({p_tracking:tracking})
 });
 if(!response.ok){
  console.warn(JSON.stringify({service:'ebay-seller',stage:'public-read',status:response.status}));
  return null;
 }
 return response.json();
}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
 try {
  const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if(!token) return json({error:'SIGN_IN_REQUIRED'},401);
  const auth=await fetch(env('SUPABASE_URL')+'/auth/v1/user',{headers:{apikey:env('SUPABASE_ANON_KEY'),Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
  if(!auth.ok)return json({error:'SIGN_IN_REQUIRED'},401);
  const user=await auth.json();
  const role=await rest('rpc/fulfillment_operator_role','POST',{},token);
  if(role!=='admin')return json({error:'ADMIN_REQUIRED'},403);
  const raw=await req.text();if(raw.length>4096)return json({error:'REQUEST_TOO_LARGE'},413);
  let input;
  try{ input=JSON.parse(raw); }catch{return json({error:'INVALID_REQUEST'},400);}
  if(!input||Array.isArray(input)||typeof input!=='object')return json({error:'INVALID_REQUEST'},400);
  if(input.action==='readiness')return json({environment:'production',applicationConfigured:appOnly.configured,sellerCredentialsConfigured:client.configured(),submissionEnabled:canSubmit(),readOnly:client.readOnly,orderReadback:client.configured(),carrierAutodetection:'not_verified',deliveryEventIntegration:'not_connected'});
  if(input.action==='carrierMetadata'){
   if(Object.keys(input).length!==1)return json({error:'UNEXPECTED_FIELDS'},400);
   const result=await appOnly.read();
   console.info(JSON.stringify({service:'ebay-seller',stage:'carrier-metadata',state:result.state}));
   return json(result);
  }
  if(input.action==='recentOrders') return json(await recentOrders(client,input.offset??0));
  if(input.action==='watch'){
   const offset=input.offset??0;
   if(!Number.isInteger(offset)||offset<0||offset>100000||offset%25!==0)throw new IntegrationError('INVALID_OFFSET');
   return json(await rest('rpc/ebay_watch_list','POST',{p_offset:offset}));
  }
  if(!['preview','submit','reconcile','diagnostics'].includes(input.action))throw new IntegrationError('UNKNOWN_ACTION');
  if(typeof input.shipmentId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input.shipmentId))throw new IntegrationError('INVALID_SHIPMENT_ID');
  client.orderPath(input.orderId);
  const localOnly=input.action==='diagnostics' && input.readSeller!==true;
  const [shipment]=await rest('shipments?id=eq.'+input.shipmentId+'&select=id,tracking_number,status,is_test,reference:sender->>reference'+(localOnly?'':',recipient'));
  if(!shipment)throw new IntegrationError('SHIPMENT_NOT_FOUND',404);
  if(shipment.is_test!==false && !localOnly)throw new IntegrationError('REAL_SHIPMENT_REQUIRED',409);
  const reference=String(shipment.reference??'').trim();
  if(/^\d{2}-\d{5}-\d{5}$/.test(reference)&&reference!==input.orderId)
    throw new IntegrationError('ORDER_REFERENCE_MISMATCH',409);
  if(input.action==='diagnostics'){
   const [events,entries,readback,observations,snapshot]=await Promise.all([
    rest('tracking_events?shipment_id=eq.'+input.shipmentId+'&superseded_at=is.null&select=id,status,location,occurred_at,recorded_at,delivery_method&order=occurred_at.asc,recorded_at.asc,id.asc'),
    rest('ebay_submissions?order_id=eq.'+input.orderId+'&shipment_id=eq.'+input.shipmentId+'&select=state,created_at,updated_at'),
    input.readSeller===true ? inspectSeller(client,input.orderId,shipment) : Promise.resolve({status:'skipped'}),
    rest('ebay_package_observations?order_id=eq.'+input.orderId+'&shipment_id=eq.'+input.shipmentId+'&select=observed_at,order_banner,package_heading,shipped_step,out_for_delivery_step,delivery_step,has_updates,handoff_by,ship_by,estimate_start,estimate_end&observed_at=lte.now&order=observed_at.desc&limit=20'),
    shipment.is_test ? null : publicSnapshot(shipment.tracking_number).catch(()=>null)
   ]);
   const publication=checkPublication(shipment,events,snapshot);
   if(publication.state!=='published'&&publication.state!=='excluded'){
    console.warn(JSON.stringify({service:'ebay-seller',stage:'publication',...publication}));
   }
   return json({...diagnoseShipment(shipment,events,entries[0]),publication,sellerReadback:readback,
    review:reviewMilestones(observations,events),lastEbayObservation:observations[0]??null});
  }
  if(!client.configured())throw new IntegrationError('SELLER_AUTHORIZATION_NOT_CONFIGURED',503);
  if(input.action==='reconcile'){
   const [entry]=await rest('ebay_submissions?order_id=eq.'+input.orderId+'&shipment_id=eq.'+input.shipmentId+'&select=*');
   if(!entry)throw new IntegrationError('SUBMISSION_NOT_FOUND',404);
   const accepted=findAccepted(await client.fulfillments(input.orderId),entry.payload);
   if(accepted)await rest('ebay_submissions?order_id=eq.'+input.orderId,'PATCH',{state:'accepted',updated_at:new Date().toISOString()});
   return json({state:accepted?'accepted':entry.state,trackingRecordedOnEbay:accepted,deliveryVerified:false});
  }
  const prior=await rest('ebay_package_observations?or=(order_id.eq.'+input.orderId+',shipment_id.eq.'+input.shipmentId+')&select=observed_at&limit=1');
  if(prior.length)throw new IntegrationError('EXISTING_TRACKING_REQUIRES_REVIEW',409);
  const [events,order,existing]=await Promise.all([
   rest('tracking_events?shipment_id=eq.'+input.shipmentId+'&superseded_at=is.null&status=eq.picked_up&select=occurred_at&order=occurred_at.asc&limit=1'),client.order(input.orderId),client.fulfillments(input.orderId)]);
  if(order?.orderId!==input.orderId)throw new IntegrationError('EBAY_ORDER_MISMATCH',409);
  const payload=buildPlan(shipment,order,existing,events[0]?.occurred_at);
  if(input.action==='preview')return json({orderId:input.orderId,shipmentId:shipment.id,payload,recipientMatched:true,carrierAutodetection:'not_verified',deliveryVerified:false});
  if(!canSubmit())throw new IntegrationError('LIVE_SUBMISSION_NOT_ENABLED',409);
  if(input.confirm!==true)throw new IntegrationError('CONFIRM_SUBMISSION_REQUIRED',409);
  // Unique order and shipment constraints claim once, including failures/timeouts.
  // No automatic POST retry: an ambiguous timeout may already have changed eBay.
  await rest('ebay_submissions','POST',{order_id:input.orderId,shipment_id:shipment.id,actor_id:user.id,payload,state:'submitting'});
  try {
   await client.submit(input.orderId,payload);
   const accepted=findAccepted(await client.fulfillments(input.orderId),payload);
   await rest('ebay_submissions?order_id=eq.'+input.orderId,'PATCH',{state:accepted?'accepted':'needs_reconciliation',updated_at:new Date().toISOString()});
   return json({state:accepted?'accepted':'needs_reconciliation',trackingRecordedOnEbay:accepted,deliveryVerified:false});
  }catch(error){
   await rest('ebay_submissions?order_id=eq.'+input.orderId,'PATCH',{state:'needs_reconciliation',updated_at:new Date().toISOString()});
   throw error;
  }
 } catch(error) {
  if(error instanceof IntegrationError){
   console.warn(JSON.stringify({service:'ebay-seller',error:error.code,status:error.status}));
   return json({error:error.code},error.status);
  }
  return json({error:'REQUEST_FAILED_NO_AUTOMATIC_RETRY'},502);
 }
});
