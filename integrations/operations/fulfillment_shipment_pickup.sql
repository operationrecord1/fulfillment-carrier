-- The customer and operations team see one synchronized window for a label.
-- No message, driver assignment or contact details go into public tracking.
create or replace function fulfillment_private.shipment_details(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); s public.shipments; pickup jsonb;
begin
 if who is null then raise exception 'Sign in required';end if;
 select * into s from public.shipments a where a.id=p_id and (a.owner_id=who or public.fulfillment_operator_role()='admin');
 if not found then raise exception 'Shipment not found';end if;
 if s.status='label_created' then
   select jsonb_build_object('id',t.id,'rev',t.rev,'state',t.state,'preferred_day',t.preferred_day,
     'preferred_window',t.preferred_window,'time_zone',t.time_zone) into pickup
   from fulfillment_private.desk_threads t
   where t.tracking=s.tracking_number and t.trial=s.is_test and t.owner_id=s.owner_id
     and t.category='pickup' and t.state in ('open','responded','confirmed');
 end if;
 return to_jsonb(s)||jsonb_build_object('history',public.fulfillment_track(s.tracking_number)->'events','pickup',pickup);
end $$;
revoke all on function fulfillment_private.shipment_details(uuid) from public,anon,authenticated;
grant execute on function fulfillment_private.shipment_details(uuid) to authenticated;
create or replace function public.fulfillment_shipment(p_id uuid) returns jsonb
 language sql security invoker set search_path='' as $$
 select fulfillment_private.shipment_details(p_id)
$$;
revoke all on function public.fulfillment_shipment(uuid) from public,anon,authenticated;
grant execute on function public.fulfillment_shipment(uuid) to authenticated;
notify pgrst,'reload schema';
