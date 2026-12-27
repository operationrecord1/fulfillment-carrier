create function public.fulfillment_tracking_v1(p_tracking text) returns jsonb language sql security invoker set search_path='' as $$
with source as materialized (select public.fulfillment_track(p_tracking) as s)
select jsonb_build_object('carrier','Fulfillment','tracking',s->'tracking_number','local_status',s->'status','physical_dispatch','unverified','marketplace_recognition','unverified','events',
(select coalesce(jsonb_agg(jsonb_build_object('id',e->'id','status',e->'status','occurred_at',e->'occurred_at','recorded_at',e->'recorded_at') order by n),'[]'::jsonb) from jsonb_array_elements(s->'events') with ordinality as t(e,n)))
from source where s->'is_test'='false'::jsonb
$$;
revoke all on function public.fulfillment_tracking_v1(text) from public;
grant execute on function public.fulfillment_tracking_v1(text) to anon,authenticated;