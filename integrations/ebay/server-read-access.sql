-- Applied as Supabase migration ebay_server_read_access.
-- Only the existing server role receives SELECT. No public/customer grants.
grant select on public.shipments, public.tracking_events to service_role;
