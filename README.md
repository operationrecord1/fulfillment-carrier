# Fulfillment

Independent carrier shipping and tracking software, custom-written and hosted on GitHub Pages with Supabase. No Lovable-generated application is used.

Website: https://operationrecord1.github.io/fulfillment-carrier/

Supabase project: gbkvcpeejqsoyjrtfywq (Fulfillment).

## Implemented

- Tracking-first responsive homepage and customer support information.
- Sender/recipient form, weight and dimensions, service comparison and shipment review.
- Server-side dimensional rating: max(actual kg, L × W × H / configured divisor), rounded up to 0.5 kg.
- Unique server-generated F + 20 uppercase hexadecimal tracking characters (80 random bits), unique database constraint, idempotent shipment requests.
- Account signup/login, recovery, own shipment listing and pre-pickup cancellation.
- Printable shipping labels with Code 128 barcode.
- Operator shipment search and authorized status updates with transition validation.
- Public tracking with restricted fields, Realtime broadcast refresh notifications and 10-second polling fallback.
- Admin-configurable currency, rates, dimensional divisor and supported country/cities. Bookings are blocked until the administrator confirms configuration.
- RLS on every operational table, no direct anon/authenticated table access, narrowly granted security-definer RPCs with ownership/role checks.

## Current launch state

The website is published. The database schema, functions, limited API permissions and authentication URL configuration are deployed.

Operational launch is NOT complete. Remaining dependencies:

1. Register cityoftrader@gmail.com through the website and confirm its email. Only this verified address is bootstrapped as administrator. Database dashboard login is separate from a website user account.
2. Log in, open My account → Carrier settings, set your real approved rates and serviced cities, and enable booking. Current BDT rates are illustrative and booking is disabled.
3. Configure custom SMTP in Supabase Authentication → Emails → SMTP Settings for ordinary customer signups. Supabase's default email server only sends to organization team addresses and is not intended for production. Reference: https://supabase.com/docs/guides/auth/auth-smtp
4. Complete browser end-to-end acceptance using the registered account: create a shipment, print/scan the label, record a real carrier update, and verify another browser sees the update.
5. Set up the actual physical delivery operation. This site does not provide UPS network access, UPS rate contracts, vehicle dispatch, GPS, online payments, customs clearance, automated email/SMS shipment alerts, or guaranteed delivery dates. These need separate integrations and operational decisions.

No real customer shipments or fake delivered shipments were inserted. Transactional regression fixtures are rolled back.

## Files

- index.html: custom frontend, CSS and application logic. Uses public Supabase publishable key only; no service-role secret.
- database.sql: initial schema and functions for a NEW Supabase project. It is not an idempotent migration and should not be rerun on the existing project.
- verification.sql: transactional backend regression suite; execute in Supabase SQL Editor as database administrator. It rolls back test users, shipments and rate changes.

## Validation completed

Backend tests passed for dimensional/actual-weight pricing, negative input rejection, authenticated access, private table grants, customer isolation, cross-customer cancellation denial, operator/admin authorization, service-area enforcement, unique tracking format, idempotency, invalid status transitions, shipment lifecycle and public tracking privacy.

Browser checks passed for live server quotes, shipment details → service selection → review, blocked booking without configured rates/login, invalid and nonexistent tracking, account/support pages, and desktop rendering. A 390px account layout was inspected without horizontal overflow. Latest checked browser error/warning log was empty. Authenticated browser label printing and end-to-end Realtime delivery remain unverified until admin signup is complete.

## Operations

Only record events that actually occurred. Label Created means information received, not physical possession. Terminal delivered/returned/cancelled shipments cannot be advanced by the normal status API. User addresses and phone numbers are never included in public tracking. Public notes must not contain private personal information.

Frontend deployments run automatically from main through GitHub Pages. Supabase data persists independently of deployments. Database schema modifications should be reviewed and versioned. For a new backend, update the frontend project URL/publishable key and configure the verified administrator address and auth redirects before use.
