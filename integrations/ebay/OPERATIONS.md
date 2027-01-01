# eBay shipment checks

Open the eBay tracking page in Carrier Operations with an authenticated Fulfillment administrator. A shipment reference in eBay order format is a lookup hint. Compare the recipient and package before relying on any match. The public site never receives API secrets or seller credentials.

## What the page measures

- The left column uses Fulfillment shipment records and compares the event IDs, order, statuses and recorded times with the public carrier API. It refreshes from Supabase Realtime while open and falls back to a periodic read.
- The right column displays the last dated Seller Hub inspection for the exact order and parcel pair. Local activity cannot advance the eBay steps. The button opens the actual order. Select **Track package** to inspect its latest milestones.
- A warning compares up to 20 successive dated inspections with no visible carrier scans. The interval spans observations only. Receipt by eBay and synchronization latency require separate evidence.
- Handling reminders use the earlier of the dates displayed by eBay. The comparison uses the US Eastern calendar and makes no claim about the precise cutoff or performance outcome. The page flags a stale inspection after one day or a newer Fulfillment event.

## Direct application check

The deployed function requires a signed-in admin. Send only `{"action":"carrierMetadata"}` from **Connection details**. The fixed production client-credentials grant requests the base eBay scope for [getShippingCarriers](https://developer.ebay.com/develop/api/sell/metadata_api/shipping%3Amarketplace/getShippingCarriers). The worker accepts the application credentials via Supabase secrets `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET`. Keep their values out of code and logs. No seller connection is needed for this directory. The request has no order or shipment fields.

An absent key returns `not_configured` without an upstream request. The warm worker shares a token, renews before expiration, retries a rejected token once, honors rate limits and caches a complete result for five minutes. An incomplete result leaves membership unknown. Directory membership cannot verify that eBay receives a carrier's physical scans.

## Seller operations

The optional [seller authorization](https://developer.ebay.com/develop/guides/sell/authorization) and order endpoints have separate gates. With no seller credentials the production service does not contact the seller API. The application token cannot substitute for a seller grant. Do not enable a seller connection or write access without the seller's authorization.

The seller path checks the order, destination, line items, previous uploads, pickup and existing observations. It rejects a conflicting reference. A unique order and shipment claim precedes a confirmed upload. Readback checks the carrier, tracking and lines. An ambiguous write requires reconciliation. Never retry it as if no request occurred.

## Carrier events

The administrator sees three independent checks on each package. **Fulfillment API** compares active checkpoints with the published snapshot. **Partner Receipt** remains unverified until an approved connector can supply a receipt for this specific event. **eBay Tracking History** shows what was visible at the dated Seller Hub inspection. Refreshing the local carrier data leaves that inspection time unchanged. An absent connector is a statement about this deployment. It does not describe a response from a partner.

[AfterShip describes supplying carrier data to eBay](https://www.aftership.com/customers/ebay). Its [carrier program](https://www.aftership.com/partners/register/carrier) includes review, an agreement and API testing. Confirm the carrier identifier and US marketplace coverage for this service before enabling any transfer. The [merchant connection](https://support.aftership.com/en/tracking/articles/15441794-connect-ebay-with-aftership-tracking) imports orders into AfterShip. It does not document a carrier scan submission path for a new provider.

The [published seller contract](https://developer.ebay.com/api-docs/sell/static/orders/handling-unfulfilled-lineitems.html) provides shipment details. No approved carrier-event destination is configured. To support real scans, obtain an authorized event transport for this specific carrier and marketplace with a verifiable identity, event schema and receipt. Maintain original physical timestamps and separate entry times. Never resubmit an existing shipment to create a scan. A local event, tracking submission, directory result or receipt cannot set the observed marketplace delivery result.

## Reproducible checks

Run `node integrations/ebay/check-tracking.mjs <tracking-number>` privately with a package you are authorized to inspect. This read-only check uses the public site and its configured Supabase project. It checks GET and POST agreement, stable event IDs, chronological order, the public field list and an invalid lookup. Its summary excludes the identifier, location and recipient. It never contacts a carrier partner or eBay. A passing check confirms publication on Fulfillment only.

Run `node --test integrations/ebay/*.test.mjs` on a current Node version with TypeScript stripping support. These tests isolate all network calls. Run `node integrations/ebay/check-direct.mjs` for a read-only inspection of the public eBay REST contracts. The report is a list for review. Supplement field matches with the current documentation, including operations released separately.

When deploying the Edge Function, map `edge-index.ts` to `index.ts` and include `ebay-application.mjs`, `diagnostics.mjs`, `seller-client.mjs` and `readback.mjs`. Keep JWT verification enabled. The deployed site embeds the function from `admin-ui.js` in the existing module. Do not run archived SQL against a project that already has the corresponding migrations.
