-- Tests use a verified trial owner and an isolated bookmark transaction.
begin;
set local plpgsql.check_asserts=on;
do $watch$
declare
  c uuid:=current_setting('qa.customer')::uuid; other_id uuid; code text; s uuid;
  original jsonb; a jsonb; b jsonb; ok boolean:=false; event_count integer;
begin
 select p.tracking_number,p.id into code,s from public.shipments p join fulfillment_private.trial_accounts t on p.owner_id=t.owner_id
 where p.owner_id=c and p.is_test order by p.created_at asc limit 1;
 select id into other_id from auth.users u where u.id<>c and not exists(select 1 from public.operators op where op.user_id=u.id and op.role='admin') limit 1;
 assert s is not null and other_id is not null;
 select count(*) into event_count from public.tracking_events where shipment_id=s;
 assert not has_function_privilege('anon','public.fulfillment_watchlist()','execute');
 assert not has_function_privilege('anon','public.fulfillment_set_watch(text,boolean)','execute');
 assert not has_table_privilege('authenticated','fulfillment_private.watched_shipments','select');
 perform set_config('request.jwt.claim.sub',c::text,true);
 original:=public.fulfillment_watchlist();
 perform public.fulfillment_set_watch(code,false);
 a:=public.fulfillment_set_watch(lower(code),true);
 b:=public.fulfillment_set_watch(code,true);
 assert a=b and a=public.fulfillment_watchlist();
 assert (select count(*) from jsonb_array_elements(a) items where items->>'tracking_number'=code)=1;
 assert (select bool_and(e-'is_test'-'tracking_number'-'updated_at'-'status'='{}'::jsonb) from jsonb_array_elements(a) e);
 perform set_config('request.jwt.claim.sub',other_id::text,true);
 assert not exists(select from jsonb_array_elements(public.fulfillment_watchlist()) e where e->>'tracking_number'=code);
 begin perform public.fulfillment_set_watch(code,true);exception when others then ok:=sqlerrm='Shipment unavailable.';end;
 assert ok;
 perform public.fulfillment_set_watch(code,false);
 perform set_config('request.jwt.claim.sub',c::text,true);
 assert a=public.fulfillment_watchlist();
 a:=public.fulfillment_set_watch(code,false);
 assert a=public.fulfillment_set_watch(code,false);
 assert not exists(select from jsonb_array_elements(a) e where e->>'tracking_number'=code);
 assert (select count(*) from public.tracking_events where shipment_id=s)=event_count;
end $watch$;
rollback;
