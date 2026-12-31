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
node --test integrations/operations/operations.test.mjs "integrations/ebay/*.test.mjs"
```

The tests read the shipped files. They do not send a shipment or change an account. Run the SQL files ending `_test.sql` only in an isolated session with a verified private trial account configured in `qa.customer`. Use a trial with at least one shipment for the watchlist check. Keep the explicit rollback. Review operator and unauthenticated permissions after any change to functions or policies.

For browser checks use separate administrator and trial customer sessions, never a real order. Open the same private shipment in both, update a scan, change a photo, withdraw a delivery and check the timeline on both screens. Confirm a third signed-out session cannot retrieve the trial by number. Check active and void labels separately. For each release compare the served root, linked assets and cache-revalidated root to the build before announcing a deployment.
