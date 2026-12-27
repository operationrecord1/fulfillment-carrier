// Non-mutating evidence audit. Fetch only eBay's published contracts. The
// output flags operations for review, never grants permission or sends events.
import {pathToFileURL} from 'node:url';

const contracts = {
  fulfillment:'sell/fulfillment/openapi/3/sell_fulfillment_v1_oas3.json',
  metadata:'sell/metadata/openapi/3/sell_metadata_v1_oas3.json',
  notifications:'commerce/notification/openapi/3/commerce_notification_v1_oas3.json',
  feeds:'sell/feed/openapi/3/sell_feed_v1_oas3.json',
  buyOrder:'buy/order/openapi/3/buy_order_v2_oas3.json'
};
const url = key=>'https://developer.ebay.com/api-docs/master/'+contracts[key];
const verbs=new Set(['get','post','put','patch','delete']);

export function inspectDocument(spec) {
 if (!spec?.openapi?.startsWith('3.') || !spec.paths || !spec.info?.version)
  throw Error('Expected a versioned OpenAPI 3 document');
 const fields=(schema,visited=new Set(),prefix='')=>{
  if(!schema || typeof schema!=='object'||visited.has(schema))return [];
  const seen=new Set([...visited,schema]);
  if(schema.$ref){
   if(!/^#\/components\/(?:schemas|requestBodies)\/[A-Za-z0-9_]+$/.test(schema.$ref)) throw Error('Review changed schema reference');
   const resolved=schema.$ref.slice(2).split('/').reduce((s,k)=>s?.[k],spec);
   if(!resolved) throw Error('Missing schema reference');
   return fields(resolved,seen,prefix);
  }
  const result=[];
  if(schema.items)result.push(...fields(schema.items,seen,prefix+'[]'));
  for(const item of [...schema.allOf||[],...schema.anyOf||[],...schema.oneOf||[]])result.push(...fields(item,seen,prefix));
  for(const [key,s] of Object.entries(schema.properties||{})){
   const label=prefix ? prefix+'.'+key:key;result.push(label,...fields(s,seen,label));
  }
  return result;
 };
 const operations=[];
 for(const [path,details] of Object.entries(spec.paths)){
  for(const [method,op] of Object.entries(details)){
   if(!verbs.has(method))continue;
   let body=op.requestBody;
   if(body?.$ref){
    if(!body.$ref.startsWith('#/components/requestBodies/'))throw Error('External body reference requires review');
    body=spec.components.requestBodies[body.$ref.split('/').at(-1)];
    if(!body)throw Error('Unresolved request body');
   }
   const names=Object.values(body?.content||{}).flatMap(media=>fields(media.schema));
   const scopes=(op.security||spec.security||[]).flatMap(s=>Object.values(s).flat());
   const parameters=[...details.parameters||[],...op.parameters||[]].map(p=>p.name||p.$ref);
   const match=/shipment.?event|carrier.?scan|acceptance.?scan|delivery.?event|tracking.?event|shipped.?to.?buyer|out.?for.?delivery|delivery.?status|tracking.?status|checkpoint|mark.?delivered/i;
   operations.push({id:op.operationId,method:method.toUpperCase(),path,
    scopes:[...new Set(scopes)],requestFields:[...new Set(names)].sort(),parameters,
    mentionsScanInput:method!=='get'&&[op.operationId,path,...names,...parameters].some(v=>match.test(v))});
  }
 }
 if(!operations.length)throw Error('Empty operation list');
 return {version:spec.info.version,operations};
}

export async function audit(fetchImpl=fetch){
 const result=await Promise.all(Object.keys(contracts).map(async key=>{
  const source=url(key);
  try {
   const response=await fetchImpl(source,{method:'GET',redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Error('HTTP '+response.status);
   const data=inspectDocument(await response.json());
   return {key,source,...data};
  }catch(e){return {key,source,error:e.name==='TimeoutError'?'Timeout':'Contract unavailable or changed. Inspect manually.'};}
 }));
 const all=result.flatMap(r=>r.operations||[]);
 const seller=all.find(o=>o.id==='createShippingFulfillment');
 const hits=all.filter(o=>o.mentionsScanInput);
 return {checkedAt:new Date().toISOString(),contractCount:result.filter(x=>!x.error).length,
  operationCount:all.length,nonGetCount:all.filter(x=>x.method!=='GET').length,
  advertisedSellerFields:seller?.requestFields??null,sellerScopes:seller?.scopes??null,
  explicitScanInputCandidates:hits.map(({method,path,id})=>({method,path,id})),
  additionalPackageInThisContract:all.some(x=>x.id==='createAdditionalShippingFulfillment'),
  limits:'A field search is not exhaustive. Some current methods are documented separately. Review the eBay order management guide and private partner permissions before building an adapter. No API credential, tracking number, customer record or seller order is sent.',
  documents:result};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await audit();console.log(JSON.stringify(result,null,2));
 if(result.contractCount!==Object.keys(contracts).length||!result.sellerScopes)process.exitCode=1;
}
