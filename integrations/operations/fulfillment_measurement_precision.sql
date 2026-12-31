-- Store the packed dimensions and full pounds ↔ kilograms conversion without losing tenths of ounces.
-- No historical values, prices or parcel events are recalculated.
set local lock_timeout='3s';
-- PostgreSQL requires rebinding this column-specific guard in the same locked transaction.
do $rebind$
begin
lock table public.shipments in access exclusive mode;
drop trigger fulfillment_packaging_guard on public.shipments;
alter table public.shipments
 alter column weight_kg type numeric(20,11),
 alter column billable_weight_kg type numeric(20,11),
 alter column length_cm type numeric(16,8),
 alter column width_cm type numeric(16,8),
 alter column height_cm type numeric(16,8);
create trigger fulfillment_packaging_guard before insert or update of sender,length_cm,width_cm,height_cm
on public.shipments for each row execute function public.fulfillment_validate_packaging();
end $rebind$;
create or replace function public.fulfillment_quote(p_weight numeric,p_length numeric,p_width numeric,p_height numeric,p_service text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.carrier_settings;r public.service_rates;cfg fulfillment_private.pound_rates;
 a numeric;dim numeric;cube numeric;bw numeric;begins numeric;step numeric;cost numeric;can_book boolean;
begin
 if p_weight is null or p_length is null or p_width is null or p_height is null
  or p_weight<0.00001 or p_weight>1000 or least(p_length,p_width,p_height)<0.0001 or greatest(p_length,p_width,p_height)>500
  then raise exception 'Check the package measurements. Use up to 1,000 kg and 500 cm per side.';end if;
 select * into strict c from public.carrier_settings where id;
 select * into r from public.service_rates where code=p_service;
 if r.code is null or p_service not in ('standard','express') then raise exception 'Choose a shipping service.';end if;
 select * into strict cfg from fulfillment_private.pound_rates where id;
 -- Allow the six decimal places used by previous clients converting lb to kg.
 a:=round(p_weight/0.45359237,5);
 cube:=ceil(round(p_length/2.54,5))*ceil(round(p_width/2.54,5))*ceil(round(p_height/2.54,5));
 dim:=ceil(cube/139); bw:=greatest(ceil(a),dim);
 can_book:=cfg.mode<>'paused' and c.manual_booking_enabled;
 if cfg.mode='instant' and bw<=cfg.max_lb then
   begins:=case when p_service='standard' then cfg.standard_first else cfg.express_first end;
   step:=case when p_service='standard' then cfg.standard_next else cfg.express_next end;
   cost:=begins+step*(bw-1);
 elsif cfg.mode='legacy' and c.rates_confirmed and r.enabled then
   cost:=round(r.base_rate+r.per_kg*ceil(greatest(p_weight,p_length*p_width*p_height/c.dimensional_divisor)*2)/2,2);
   can_book:=true;
 end if;
 if not can_book then cost:=null;end if;
 return jsonb_build_object('revision',cfg.revision,'quoted_at',now(),'billable_weight_lb',bw,'actual_weight_lb',a,
   'dimensional_weight_lb',dim,'dimensional_divisor',139,'rounded_volume_in3',cube,'billable_weight_kg',bw*0.45359237,
   'dimensional_weight_kg',dim*0.45359237,'amount',cost,'currency','USD','service_code',r.code,'estimated_business_days',null,
   'booking_enabled',can_book,'manual_quote',cost is null,'estimate_only',cost is null,
   'max_instant_lb',case when cfg.mode='instant' then cfg.max_lb end);
end $$;

-- Keep the existing RPC surface. Only validated order creation runs with the required privileges.
create function fulfillment_private.reserve_parcel(p_sender jsonb,p_recipient jsonb,p_weight numeric,p_length numeric,p_width numeric,p_height numeric,p_service text,p_idempotency_key uuid,p_revision bigint,p_expected numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb; old_row public.shipments;
begin
 if auth.uid() is null or p_idempotency_key is null then raise exception 'Sign in and use a valid booking request.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 select * into old_row from public.shipments where idempotency_key=p_idempotency_key;
 if found then
   if old_row.owner_id<>auth.uid() then raise exception 'Booking request unavailable.';end if;
   return to_jsonb(old_row);
 end if;
 perform 1 from fulfillment_private.pound_rates where id for share;
 q:=public.fulfillment_quote(p_weight,p_length,p_width,p_height,p_service);
 if (q->>'revision')::bigint is distinct from p_revision or
    (q->>'amount')::numeric is distinct from p_expected then
    raise exception 'The shipping rate changed. Return to Shipping details and review the new quote.';
 end if;
 return public.fulfillment_book(p_sender,p_recipient,p_weight,p_length,p_width,p_height,p_service,p_idempotency_key,false);
end$$;

create or replace function public.fulfillment_reserve(p_sender jsonb,p_recipient jsonb,p_weight numeric,p_length numeric,p_width numeric,p_height numeric,p_service text,p_idempotency_key uuid,p_revision bigint,p_expected numeric)
returns jsonb language sql security invoker set search_path='' as $$
select fulfillment_private.reserve_parcel(p_sender,p_recipient,p_weight,p_length,p_width,p_height,p_service,p_idempotency_key,p_revision,p_expected)
$$;
revoke all on function fulfillment_private.reserve_parcel(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid,bigint,numeric) from public,anon,authenticated;
grant execute on function fulfillment_private.reserve_parcel(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid,bigint,numeric) to authenticated;

-- Cover lookups on identity changes. A browser should only ever see the RPC response.
create index desk_replies_actor on fulfillment_private.desk_replies(actor);
create index notice_author on fulfillment_private.notices(author);
create index pound_rate_editor on fulfillment_private.pound_rates(editor);
create policy rpc_only on fulfillment_private.address_book as restrictive for all to anon,authenticated using(false) with check(false);
create policy rpc_only on fulfillment_private.address_budget as restrictive for all to anon,authenticated using(false) with check(false);
create policy rpc_only on fulfillment_private.desk_replies as restrictive for all to anon,authenticated using(false) with check(false);
create policy rpc_only on fulfillment_private.desk_threads as restrictive for all to anon,authenticated using(false) with check(false);
create policy rpc_only on fulfillment_private.notices as restrictive for all to anon,authenticated using(false) with check(false);
create policy rpc_only on fulfillment_private.pound_rates as restrictive for all to anon,authenticated using(false) with check(false);
notify pgrst,'reload schema';
