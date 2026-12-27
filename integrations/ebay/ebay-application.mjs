// Application credentials authorize metadata reads. This code never receives
// an order, seller token, address, tracking number or a carrier event.
const origin = 'https://api.ebay.com';
const apiScope = origin + '/oauth/api_scope';
const carriersPath = '/sell/metadata/v1/shipping/marketplace/EBAY_US/get_shipping_carriers';
const normalized = x => typeof x === 'string' ? x.trim().toLowerCase() : '';
const validString = x => typeof x === 'string' && x.length && !/[\s\x00-\x1f]/.test(x);

export function assessCarriers(data, name = 'Fulfillment') {
  if (!Array.isArray(data?.shippingCarriers) || !normalized(name)) throw Error('Unexpected eBay carrier response');
  const matches = data.shippingCarriers.filter(c =>
    [c?.shippingCarrier,c?.description].some(v => normalized(v) === normalized(name)));
  return {marketplace:'EBAY_US', carrierName:name, listed:matches.length > 0, matches,
    deliveryEventIntegration:'not_verified',
    note:'Carrier listing does not verify delivery-event ingestion. No order was changed.'};
}

// Hold one token in the warm worker. Only contact the two fixed production
// URLs on an explicit administrator check. Never poll while rendering a page.
export function applicationCheck({clientId,clientSecret,fetchImpl=fetch,clock=Date.now}) {
  const configured = !!(validString(clientId) && validString(clientSecret) && !clientId.includes(':'));
  let token='', expires=0, blockedUntil=0, latest=null, active=null;
  const stamp=()=>new Date(clock()).toISOString();
  const base={marketplace:'EBAY_US',scope:'carrier_metadata',eventRecognition:'unverified'};
  const reply=(state,fields={})=>({...base,state,checkedAt:stamp(),...fields});
  async function send(path,init) {
    const res = await fetchImpl(origin+path,{...init,redirect:'error',signal:AbortSignal.timeout(10500)});
    if (res.ok) return {body:await res.json()};
    if (res.status === 429 || res.status === 503) {
      const header=res.headers.get('retry-after');
      const t=header && /^\d+$/.test(header) ? clock()+Number(header)*1000 : Date.parse(header);
      blockedUntil=Math.max(clock()+60000,Number.isFinite(t)&&t<8640000000000000?t:0);
    }
    await res.body?.cancel().catch(()=>{});
    return {status:res.status};
  }
  async function check() {
    try {
      for(let i=0;i<2;i++){
        if (!token || clock() >= expires) {
          const grant=await send('/identity/v1/oauth2/token',{
            method:'POST',headers:{Authorization:'Basic '+btoa(clientId+':'+clientSecret),
              'Content-Type':'application/x-www-form-urlencoded'},
            body:new URLSearchParams({grant_type:'client_credentials',scope:apiScope})
          });
          if(grant.status)return reply('authorization_failed',{http:grant.status});
          const b=grant.body;
          if(!validString(b?.access_token) || !Number.isFinite(b.expires_in) || b.expires_in<=0)
            return reply('invalid_authorization');
          token=b.access_token;expires=clock()+Math.max(0,b.expires_in-60)*1000;
        }
        const data=await send(carriersPath,{method:'GET',
          headers:{Authorization:'Bearer '+token,Accept:'application/json','Accept-Language':'en-US'}});
        if(data.status===401){token='';expires=0;if(i===0)continue;}
        if(data.status)return reply('metadata_failed',{http:data.status});
        const list=data.body?.shippingCarriers;
        if(!Array.isArray(list)||!list.length||list.some(x=>!normalized(x?.shippingCarrier))||
            data.body?.warnings?.length||data.body?.errors?.length||data.body?.next||
            (data.body?.total!==undefined&&data.body.total!==list.length))
          return reply('incomplete_metadata');
        latest=reply('checked',{count:list.length,listed:assessCarriers(data.body).listed});
        return {...latest,cached:false};
      }
    } catch { return reply('unavailable'); }
    return reply('unavailable');
  }
  return {
    configured,
    async read() {
      if(!configured)return reply('not_configured');
      if(blockedUntil>clock())return reply('retry_later',{retryAt:new Date(blockedUntil).toISOString()});
      if(latest&&clock()-Date.parse(latest.checkedAt)<300000)return {...latest,cached:true};
      if(!active)active=check().finally(()=>{active=null;});
      return active;
    }
  };
}
