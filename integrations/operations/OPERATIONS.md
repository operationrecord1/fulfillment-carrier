# Fulfillment operations

The site is served directly from the repository root. The release includes the production HTML and the readable runtime in `assets/portal.js` and `assets/portal.css`. The application uses Supabase Auth, PostgREST, Realtime and private Storage. A publishable client key is for this browser application only. Keep administrator, database and provider credentials out of the site.

## Shipments

- Domestic bookings cover the 50 US states and Washington, DC. A booking without a configured rate awaits price confirmation. A tracking number does not represent a charge or physical dispatch.
- A signed-in sender can create a shipment, see the label, open the shipment history, track by exact reference and cancel an eligible uncollected label. The printable label is available only in its active state. The Code 128 barcode encodes the shipment number. The QR code opens the tracking page.
- An administrator opens **Manage tracking**. Use the private trial list for training. New trial bookings are isolated by owner in the database. Public tracking, machine lookup and the marketplace code exclude them.
- Use **Update status** for confirmed physical events. Record the actual US Eastern occurrence time and location. Keep the original source of a handoff available. An operator entry alone cannot establish carrier acceptance by another platform.
- **Correct label details** is available for an eligible, uncollected original label. It preserves the number and creation time. Marketplace records, existing quotes and subsequent activity restrict the fields that can be changed.
- Correct a note, time, delivery method or location from the history. Withdraw an incorrect most recent scan to return to the preceding state. Superseded records remain in the audit trail. The reason stays with the administrator. Reversing a delivery retires its images. Senders see the corrected history.
- A delivery photo is optional. Upload JPG, PNG or WebP up to 5 MiB, with at most five active per shipment. A photo can be added after delivery, replaced, hidden, shared or removed. The default is private. Review the picture for personal information before enabling access by tracking number. A previous signed link can remain usable until its 60-second expiry. Someone who already downloaded an image keeps that copy.
- Watchlists are account-specific. Older bookmarks remain in the browser until the user saves individual entries to their account. Recent tracking stays in that browser and can be cleared separately. Profile edits change the display name only.

## Reading a label

Choose the camera control to open the scanner. Live camera scanning uses a barcode or QR code. **Choose a photo** accepts a saved image on the device. The browser tries barcode decoding first. A printed number without a barcode can be read using a character reader or a local Tesseract.js worker. Only the text fallback requires the on-demand compressed language data. The worker and data are loaded from the same site. Check the suggested letters and digits against the original and use the review field to correct them. Selecting a number fills the form. Tracking still requires the **Track** action. A blurry, cut off, or low-contrast image may need a closer photo or manual entry.

## Deployment dependencies

These SQL files are a record of **incremental migrations already applied to the existing carrier database**. They depend on its existing tables, storage policies, Auth, tracking and operator functions. The older root database snapshot alone does not recreate the deployed schema. Use a verified backup and a separate staging copy when revalidating upgrades. Do not rerun the migrations blindly.

1. `fulfillment_revisions.sql` adds correction history, role checks, trial isolation, proof lifecycle and list operations.
2. `fulfillment_reference.sql` adds owner-scoped reference lookup.
3. `fulfillment_workspace_feed.sql` adds private owner and administrator invalidation, the member proof reader and transactional event submission.
4. `fulfillment_label_corrections.sql` adds audited changes before collection.
5. `fulfillment_watchlist.sql` adds account-specific bookmarks. Writes use explicit desired state, serialize per account and return the current list.

Realtime signals request a fresh authorized read. No addresses, notes or images travel in the notification. Clients allow a periodic refresh and retry when the tab becomes visible again. Scan and photo mutations use request IDs and compare the current event to the event opened by the operator. On a conflict, reopen the shipment and verify the latest state before saving. Never force a stale write.

The eBay edge handler in `integrations/ebay/edge-index.ts` excludes trial bookings and withdrawn scans from the relevant paths. The public tracking response and the order page of a marketplace are independent. Keep any carrier-event exchange disabled until there is a separately supported, authenticated route. A saved number, order fulfillment record or website status does not establish marketplace scan recognition.

## Checks

From a checkout with Node.js 22 or later run

```sh
node --test "integrations/operations/*.test.mjs" "integrations/ebay/*.test.mjs"
```

The tests read the shipped files. They do not send a shipment or change an account. Run the SQL files ending `_test.sql` only in an isolated session with a verified private trial account configured in `qa.customer`. Use a trial with at least one shipment for the watchlist check. Keep the explicit rollback. Review operator and unauthenticated permissions after any change to functions or policies.

For browser checks use separate administrator and trial customer sessions, never a real order. Open the same private shipment in both, update a scan, change a photo, withdraw a delivery and check the timeline on both screens. Confirm a third signed-out session cannot retrieve the trial by number. Check active and void labels separately. For each release compare the served root, linked assets and cache-revalidated root to the build before announcing a deployment.

## Domestic service desk and rates

The additional incremental migrations on this project, in order, are `fulfillment_us_lookup`, `fulfillment_address_book`, `fulfillment_desk`, `fulfillment_service_notices`, `fulfillment_pound_rates`, `fulfillment_account_summary` and `fulfillment_measurement_precision`. They are already applied. The last change preserves fractional pounds and inches in storage and keeps the reservation function implementation private. The paired SQL checks are transactional. Set a private trial user's UUID in `qa.customer` locally in the QA transaction and roll it back. Keep real shipment data out of tests.

- Customers go to **Your account → My shipments → Shipment details → Request a pickup**. Pickup requests require an uncollected label. Select a local time zone, day and window and wait for confirmation in **Service requests**.
- Administrators use **Manage tracking → Support inbox**. Confirm only an eligible time with an available driver. Customer and trial requests are separate. Confirmation schedules the collection. A driver taking possession is a separate physical event.
- **Manage tracking → Service notices** publishes an expiring public notice. Use area or route names only. Retiring removes it from the public list. The alerts page checks for changes every 30 seconds while visible.
- **Booking settings** starts with individual quote review. For instant prices, an administrator must explicitly approve the first pound and each additional pound in USD for each service, and the largest supported weight for instant quotes. These apply to domestic bookings uniformly. Above that weight request individual review. Do not put a competitor's rates in this form unless those are the operator's approved prices.
- The Fulfillment weight is the larger of actual whole pounds and dimensional pounds. Round each outside edge up to an inch, divide cubic inches by 139 and round up. The reservation RPC rechecks the tariff revision and amount before creating a label. Retries with the same booking identifier return the original authorized shipment. Online payment collection is unchanged.
- Compare published retail prices separately for ordinary rectangular parcels. The October 4, 2026 [USPS Notice 123](https://pe.usps.com/text/dmm300/Notice123.htm) comparison covers zones 1 through 8. The browser stops showing it at the published January change. A new tariff needs review of the [Ground Advantage](https://pe.usps.com/text/dmm300/133.htm) and [Priority Mail Express](https://pe.usps.com/text/dmm300/113.htm) rules, effective date, fees and automated fixtures. The extractor `retail-build.mjs` uses an official local HTML file and a target assets directory as arguments.
- Address suggestions use the deployed `us-address` function. The approved provider credential stays in Supabase Vault under `fulfillment_address_provider`. The service role is the only API role allowed to request this value. Frontend and signup are never given the provider credential. Only the entered street search text is sent for a lookup. The customer can use manual entry. Throttling and network failure must leave manual input available.
- US ZIP data is derived from the [GeoNames postal download](https://download.geonames.org/export/zip/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `postal-build.mjs` takes the unzipped `US.txt` and the output assets directory. It omits ambiguous ZIPs and places outside the service area. Local postal names are suggestions. They do not guarantee delivery or certify a street address.
- Photography attribution and source links are in `assets/photography.txt`. The pictures illustrate the service and cannot serve as proof of an individual delivery.

### Label and pickup details

Apply `fulfillment_shipment_pickup.sql` after the service desk. The signed-in shipment endpoint includes just the active window, state, identifier and revision for this label. The public tracking response never includes request details. Existing pickup links open the correct conversation. Carrier Operations shows the planned time without turning a confirmation into a pickup scan. A physical pickup closes the request separately. A private trial stays within its own queue.

### Dispatch, tracking and interrupted bookings

The incremental migration `20270101014451_fulfillment_dispatch_queue.sql` follows `fulfillment_shipment_pickup`. The hosted migration history records the applied change as `20270101014628_fulfillment_dispatch_queue`. The two timestamps identify the same change. Skip it when that migration already exists.

1. In **My Shipments**, use **Request a Pickup** on a new label. The sender sees the selected service, estimate or pending price, pickup window, tracking state and latest event. **Awaiting Reply** links back to the existing request.
2. In **Manage Tracking**, use **Needs a Quote** and **Review Price** to confirm an individual USD shipping charge. The server checks the operator and compares the latest record timestamp under a row lock. A conflicting edit requires a fresh review. This operation does not collect money.
3. Use **Pickup Requests** to open a conversation. Confirm only a pickup the team can make. **Today’s Pickups** includes open as well as confirmed windows in the selected local time zone. **Window Passed** flags an active request with no recorded pickup after its window ends. These counts can overlap. They follow the current search.
4. Only use **Update Status** after a real handoff, movement or delivery. Delivery photos remain optional. Use **Trial Shipments** for walkthroughs. Trial accounts do not appear in the public tracker. US Eastern time is used for activity. The pickup zone is explicit.
5. A sender who loses the response after confirming should use **Check Booking**. The tab retains an opaque request UUID per owner. The server checks the owner and request ID before returning a receipt. A retry reuses the original ID. In a different tab or after clearing browser data, check **My Shipments** first. A separate request creates a separate label.

Private lists use [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization). Public tracking, owner lists and operator lists use [Broadcast](https://supabase.com/docs/guides/realtime/broadcast) to request a fresh read. A signal cannot write status. Visible tracking and shipment list pages also refresh after 15 seconds without a signal. Dashboard counts use a 30 second fallback. The client [bounds reads](https://supabase.com/docs/reference/javascript/using-modifiers-abortsignal), retries temporary failures with backoff and rechecks when returning online. Tracking 2 to 25 distinct numbers uses one ordered batch and requests any available photos separately. Never infer a marketplace scan, a payment, or a pickup from a refresh, booking receipt or pickup confirmation.

Run `node --test "integrations/operations/*.test.mjs" "integrations/ebay/*.test.mjs"` in a checkout. `fulfillment_dispatch_queue_test.sql` exercises the database in a transaction with rollback. Use an isolated test database with an authorized trial owner and a separate administrator, the review pricing mode and the existing migrations. Keep the transaction intact.

On a fresh sign-in, each private feed checks the current owner and [authenticates Realtime before subscribing](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes). A failed join falls back to periodic reads. The client tries to join again after 1.2, 3.6, 10 and 30 seconds, and when the connection returns. The old page releases its channel and pending timers on navigation. The operator feed and each owner feed remain protected by the existing database authorization policies.

### Replies to confirmed pickups

Apply `20270101024331_fulfillment_pickup_conversation.sql` after the dispatch queue. The hosted history records this same migration as `20270101024450_fulfillment_pickup_conversation`. It changes how future replies are handled. Existing messages and appointments are preserved without rewriting history. **Needs Reply** and **Confirmed Pickups** can both include the same thread after a follow-up. The operator’s reply clears the outstanding message while preserving the pickup. An elapsed slot cannot receive a new confirmation. Closing the request or cancelling the label is a separate action. Questions never create physical scans.
