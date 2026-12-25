# Fulfillment carrier authentication release (review only)

Repository: operationrecord1/fulfillment-carrier. Base: 2fd0647301abd05f27ba490bc7ed5c63cc46cd4b.
The deployed carrier is currently https://fulfilment.site/ (one L after the i), not the similarly named Sourcefy workspace. The requested spelling https://fulfillment.site/ (two Ls) was observed parked at review time. Do not add that address to Auth redirect configuration until ownership, TLS and the intended deployment have been independently verified.

## Changes
- Separate login, registration, forgot-password and reset-password routes; resend confirmation action.
- Supabase Auth only; no service-role key, role claims or local password storage.
- Registration does not assign any operator role. Existing server-side operator mapping, RLS, shipment ownership and the verified owner bootstrap are unchanged.
- Confirmation and password recovery use only the existing approved application origins. Unverified/expired callbacks are rejected; tokens are removed from the address bar, reset requires a verified recovery session and matching user, and the password confirmation is required.
- A recovery grant is intentionally in memory: refreshing the page after opening the recovery link requires requesting another link. During recovery, normal authenticated views remain blocked.
- Requests use a local one-minute retry cooldown; server rate limits remain authoritative. Sign-out uses Supabase Auth and clears the local application session.

## Before merging or deploying
1. Verify the live Supabase project `gbkvcpeejqsoyjrtfywq` belongs to the intended owner. At review time email signup was enabled and email confirmation was required. Do not disable confirmation.
2. In Authentication > URL Configuration confirm Site URL and permitted redirects for the verified canonical deployment: `https://fulfilment.site/` and its recovery link `https://fulfilment.site/#reset-password`. The existing GitHub Pages compatibility path `https://operationrecord1.github.io/fulfillment-carrier/` is allowed by this code, but currently redirects to the canonical domain; ensure actual email callbacks land on the canonical domain.
3. Verify existing custom SMTP sender, delivery, and account quotas. The project/provider settings read-back does not prove email delivery. Supabase default mail is unsuitable for ordinary customer signups. Do not send a real email to verify without controlled approval. Reference: https://supabase.com/docs/guides/auth/auth-smtp
4. If the double-L domain is later verified and migrated, update CNAME, site hosting, canonical origin allowlist in auth-flow.mjs, and Supabase Auth URLs together after review. Never configure unowned redirect destinations.
5. Verify the actual browser signup, email confirmation, login/logout, password recovery, expired link and ordinary-customer isolation in an authorized sandbox or controlled QA account. No live accounts or actual messages were created during this review. Existing production deployment was not modified.

## Tests
Run `node --test auth-flow.test.mjs`. These are mocked API tests, not live SMTP or production Auth tests. Run the existing database verification on an isolated test project if desired; the production schema and existing users were not touched.
