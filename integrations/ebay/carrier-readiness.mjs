// Server-side, read-only eBay carrier discovery. Never bundle tokens into the website.
import { pathToFileURL } from 'node:url';

import {assessCarriers} from './ebay-application.mjs';
export {assessCarriers};

export async function checkCarrier({ token, environment = 'sandbox', fetchImpl = fetch }) {
  if (!['sandbox', 'production'].includes(environment)) throw new Error('Choose sandbox or production');
  if (!token || /[\r\n]/.test(token)) throw new Error('Set EBAY_APPLICATION_TOKEN securely on the server');
  const origin = environment === 'sandbox' ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com';
  const response = await fetchImpl(origin + '/sell/metadata/v1/shipping/marketplace/EBAY_US/get_shipping_carriers', {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', 'Accept-Language': 'en-US' }
  });
  if (!response.ok) throw new Error('eBay carrier lookup HTTP ' + response.status + '; check environment and application-token scope');
  return { environment, checkedAt: new Date().toISOString(), ...assessCarriers(await response.json()) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkCarrier({ token: process.env.EBAY_APPLICATION_TOKEN, environment: process.env.EBAY_ENVIRONMENT || 'sandbox' })
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
