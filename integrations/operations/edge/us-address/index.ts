// Public US-only autocomplete. The shipped site key identifies this application.
// The key is public; origin checks do not replace the independent server budget.
const origins=new Set(["https://fulfilment.site","https://www.fulfilment.site","http://127.0.0.1:4467","http://localhost:4467"]);
const publishableFingerprint="70ffe33b6a783e498745dc28cdf5d5c872f838fff9f6635a3a00a5ab542cd8a4";
const states=new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
type Part = Record<string,unknown>;
function clean(s:unknown):string{return typeof s==="string"?s.trim().replace(/\s+/g," ").slice(0,160):""}
async function digest(value:string) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(i=>i.toString(16).padStart(2,"0")).join("");
}
export function addressResults(rows:Part[]){
 const output: {line1:string,city:string,region:string,postal_code:string}[]=[],seen=new Set();
 for(const a of rows){
  if(!a||clean(a.country_code).toLowerCase()!=="us")continue;
  const region=clean(a.state_code).toUpperCase(),postal_code=clean(a.postcode);
  const city=clean(a.city)||clean(a.town)||clean(a.village)||clean(a.municipality);
  const number=clean(a.housenumber),street=clean(a.street);
  if(!states.has(region)||!city||!number||!street||!/^\d{5}(-\d{4})?$/.test(postal_code))continue;
  const line1=number+" "+street;
  const key=[line1,city,region,postal_code].join(" ").toLowerCase();
  if(seen.has(key)||line1.length>140||city.length>100)continue;
  seen.add(key);
  output.push({line1,city,region,postal_code});
  if(output.length===7)break;
 }
 return output;
}
export async function handle(req:Request):Promise<Response>{
 const origin=req.headers.get("origin")||"";
 const headers=new Headers({"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"});
 const reply=(status:number,payload:unknown)=>new Response(JSON.stringify(payload),{status,headers});
 if(!origins.has(origin))return reply(403,{error:"Origin not permitted."});
 headers.set("Access-Control-Allow-Origin",origin);
 headers.set("Access-Control-Allow-Methods","POST, OPTIONS");
 headers.set("Access-Control-Allow-Headers","authorization, apikey, x-client-info, content-type, x-supabase-api-version");
 headers.set("Access-Control-Max-Age","1800");
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"Use POST."});
 const apikey=req.headers.get("apikey")||"";
 if(apikey.length>100||await digest(apikey)!==publishableFingerprint)return reply(401,{error:"Carrier site key required."});
 if(!req.headers.get("content-type")?.startsWith("application/json")||Number(req.headers.get("content-length"))>850)return reply(400,{error:"Invalid request."});
 let text="";
 try{
  const body=await req.text();if(body.length>600)throw Error("Length");
  const json=JSON.parse(body);
  if(Object.keys(json).length!==1||typeof json.text!=="string")throw Error("Input");
  text=clean(json.text);
  if(text.length<4||text.length>110||!/[a-z]/i.test(text)||/[<>@\u0000-\u001f]/.test(text))throw Error("Input");
 }catch{return reply(400,{error:"Enter a US street address."})}
 try{
  const db=Deno.env.get("SUPABASE_URL")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const ip=(req.headers.get("x-forwarded-for")||"unknown").split(",")[0].trim().slice(0,64);
  const client=await digest(service+"|"+new Date().toISOString().slice(0,10)+"|"+ip);
  const token=await fetch(db+"/rest/v1/rpc/fulfillment_address_token",{method:"POST",
    headers:{"apikey":service,Authorization:"Bearer "+service,"Content-Type":"application/json"},
    body:JSON.stringify({p_client:client}),signal:AbortSignal.timeout(2800)});
  if(!token.ok)throw Error("Budget service");
  const key=await token.json();
  if(key==="limit"){headers.set("Retry-After","45");return reply(429,{error:"Address search is busy. Type the address manually."})}
  if(typeof key!=="string"||!key)throw Error("Configuration");
  const params=new URLSearchParams({apiKey:key,text,lang:"en",filter:"countrycode:us",format:"json",limit:"10"});
  const response=await fetch("https://api.geoapify.com/v1/geocode/autocomplete?"+params,{signal:AbortSignal.timeout(4400),redirect:"error"});
  if(!response.ok)throw Error("Provider");
  const value=await response.json();
  if(!Array.isArray(value.results))throw Error("Unexpected response");
  return reply(200,{matches:addressResults(value.results)});
 }catch{return reply(503,{error:"Address search is unavailable. Type the address manually."})}
}
if(import.meta.main)Deno.serve(handle);
