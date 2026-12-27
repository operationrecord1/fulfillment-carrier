-- Verified Seller Hub observations are independent of seller API submissions
-- and of driver records. No client may write an eBay milestone.
create table public.ebay_package_observations (
  shipment_id uuid not null references public.shipments(id),
  order_id text not null check(order_id ~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$'),
  observed_at timestamptz not null check(isfinite(observed_at)),
  order_banner text not null check(order_banner in ('Shipped','Delivered','Other')),
  package_heading text not null check(package_heading in
    ('Tracking provided','Shipped to buyer','Out for delivery','Delivered','Other')),
  shipped_step text not null check(shipped_step in ('Upcoming','Current','Complete','Unknown')),
  out_for_delivery_step text not null check(out_for_delivery_step in ('Upcoming','Current','Complete','Unknown')),
  delivery_step text not null check(delivery_step in ('Upcoming','Current','Complete','Unknown')),
  has_updates boolean not null,
  handoff_by date, ship_by date, estimate_start date, estimate_end date,
  primary key (shipment_id,order_id,observed_at),
  check(estimate_start is null or estimate_end is null or estimate_start <= estimate_end)
);
alter table public.ebay_package_observations enable row level security;
revoke all on public.ebay_package_observations from public,anon,authenticated,service_role;
grant select on public.ebay_package_observations to service_role;
comment on table public.ebay_package_observations is
  'Read-only, dated observations from an independently verified Seller Hub page. No local shipment event may create a row.';

create index shipments_marketplace_reference_updated on public.shipments (updated_at desc,id)
  where is_test is false and (sender->>'reference') ~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$';

-- A customer reference is only a candidate. The admin UI distinguishes it
-- from a verified package observation for the exact shipment and order.
create function public.ebay_watch_list(p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
with candidates as materialized (
  select s.id, s.tracking_number, s.status, s.updated_at, s.sender->>'reference' as order_id
  from public.shipments s
  where s.is_test is false and (s.sender->>'reference') ~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$'
  order by s.updated_at desc,s.id limit 26 offset greatest(0,least(p_offset,100000))
), page as (
  select c.*, o.package_heading, o.shipped_step, o.observed_at, o.has_updates,
    o.handoff_by, o.ship_by, o.delivery_step
  from candidates c
  left join lateral (
    select * from public.ebay_package_observations v
    where v.shipment_id=c.id and v.order_id=c.order_id
    order by v.observed_at desc limit 1
  ) o on true
  order by c.updated_at desc,c.id limit 25
)
select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(p) order by p.updated_at desc,p.id) from page p),'[]'::jsonb),
  'more',(select count(*)>25 from candidates),'checkedAt',now())
$$;
revoke all on function public.ebay_watch_list(integer) from public,anon,authenticated;
grant execute on function public.ebay_watch_list(integer) to service_role;
