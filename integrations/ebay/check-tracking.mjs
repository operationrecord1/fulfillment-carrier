// Read-only contract probe. Never import or execute the public site bundle.
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

const site = 'https://fulfilment.site/';
const endpoint = 'https://gbkvcpeejqsoyjrtfywq.supabase.co/rest/v1/rpc/fulfillment_tracking_v1';
const knownErrors = new WeakSet();
function check(ok, msg) {
  if (!ok) {
    const err = new Error(msg);
    knownErrors.add(err);
    throw err;
  }
}
const exactFields = (row, fields) => row && isDeepStrictEqual(Object.keys(row).sort(), fields);

export async function checkTracking(tracking, fetchImpl = fetch) {
  check(typeof tracking === 'string' && /^F[A-F0-9]{20}$/.test(tracking), 'Supply a Fulfillment tracking number');
  async function getText(url, init = {}) {
    const r = await fetchImpl(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(12000) });
    check(r.status === 200, 'Unexpected HTTP status ' + r.status);
    return r.text();
  }
  const page = await getText(site);
  const portal = page.match(/<script\b[^>]*\ssrc=["']\/?(assets\/portal\.js(?:\?v=[a-fA-F0-9]+)?)["']/i);
  const script = portal ? await getText(site + portal[1]) : page;
  const apikey = script.match(/\bcreateClient\(\s*['"]https:\/\/gbkvcpeejqsoyjrtfywq\.supabase\.co\/?['"]\s*,\s*['"](sb_publishable_[\w-]+)['"]/i)?.[1];
  check(apikey, 'Missing Fulfillment public configuration');
  async function read(p_tracking, method) {
    const raw = method === 'POST'
      ? await getText(endpoint, { method, headers: { apikey, 'Content-Type': 'application/json' }, body: JSON.stringify({p_tracking}) })
      : await getText(endpoint + '?' + new URLSearchParams({p_tracking}), { method, headers: {apikey} });
    return raw ? JSON.parse(raw) : null;
  }
  const [a,b,missing] = await Promise.all([read(tracking,'POST'),read(tracking,'GET'),read('invalid','POST')]);
  check(missing === null, 'An invalid tracking number returned data');
  check(a?.tracking === tracking && a.carrier === 'Fulfillment', 'Shipment or carrier mismatch');
  check(exactFields(a,['carrier','events','local_status','marketplace_recognition','physical_dispatch','tracking'])
    && Array.isArray(a.events) && a.events.length > 0, 'Missing events or unexpected public fields');
  check(a.marketplace_recognition === 'unverified' && a.physical_dispatch === 'unverified',
    'Public tracking must not assert independently verified dispatch or marketplace recognition');
  const ids = new Set();
  let previous = -Infinity;
  for(const e of a.events) {
    check(exactFields(e,['id','occurred_at','recorded_at','status']), 'Unexpected event fields');
    check(typeof e.id === 'string' && e.id && !ids.has(e.id), 'Duplicate or missing event ID');
    ids.add(e.id);
    check(Date.parse(e.occurred_at)>=previous && Number.isFinite(Date.parse(e.recorded_at)), 'Invalid event chronology');
    previous=Date.parse(e.occurred_at);
  }
  check(typeof a.local_status === 'string' && a.local_status === a.events.at(-1).status,
    'Last checkpoint does not match the current shipment status');
  check(isDeepStrictEqual(a,b), 'GET and POST differ. Check for a concurrent event or a stale response.');
  return {checked:new Date().toISOString(),methods:['GET','POST'],identical:true,
    invalidLookupEmpty:true,events:ids.size,local:a.local_status,dispatch:a.physical_dispatch,
    marketplace:a.marketplace_recognition};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkTracking(process.argv[2]).then(report => console.log(JSON.stringify(report,null,2))).catch(err => {
    console.error(knownErrors.has(err) ? err.message : 'Tracking probe failed. Check availability and the response format.');
    process.exitCode = 1;
  });
}
