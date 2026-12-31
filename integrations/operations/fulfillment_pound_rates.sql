-- Fulfillment US shipping. Originals stay on existing shipments. No changes to payment collection.
create table fulfillment_private.pound_rates(
 id boolean primary key default true check (id),
 revision bigint not null default 0,
 mode text not null check(mode in ('review','instant','paused','legacy')),
 standard_first numeric(9,2), standard_next numeric(9,2),
 express_first numeric(9,2), express_next numeric(9,2),
 max_lb int check(max_lb between 1 and 150),
 updated_at timestamptz not null default clock_timestamp(),
 editor uuid references auth.users(id) on delete set null,
 check(mode<>'instant' or (
  standard_first is not null and standard_first>0 and standard_next is not null and standard_next>=0 and
  express_first is not null and express_first>0 and express_next is not null and express_next>=0 and max_lb is not null))
);
alter table fulfillment_private.pound_rates enable row level security;
revoke all on fulfillment_private.pound_rates from public,anon,authenticated;
insert into fulfillment_private.pound_rates(mode)
select case when rates_confirmed then 'legacy' when manual_booking_enabled then 'review' else 'paused' end
from public.carrier_settings where id=true;

create function fulfillment_private.carrier_pricing(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg fulfillment_private.pound_rates; k text; m text:=p_data->>'mode';
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required.';end if;
 if p_action='save' then
  if m is null or m not in ('review','instant','paused') or p_data->'confirmed' is distinct from 'true'::jsonb then raise exception 'Review and confirm the booking changes.';end if;
  if m='instant' then
    foreach k in array array['standard_first','standard_next','express_first','express_next'] loop
      if coalesce(p_data->>k,'') !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$'
        or right(k,5)='first' and (p_data->>k)::numeric<=0 then
        raise exception 'Use a positive first-pound rate and a nonnegative additional rate in USD, with up to two decimal places.';
      end if;
    end loop;
    if coalesce(p_data->>'max_lb','') !~ '^[0-9]{1,3}$' or (p_data->>'max_lb')::int not between 1 and 150 then raise exception 'Choose a weight limit from 1 to 150 lb.';end if;
  end if;
  update fulfillment_private.pound_rates set mode=m,revision=revision+1,updated_at=clock_timestamp(),editor=auth.uid(),
   standard_first=case when m='instant' then (p_data->>'standard_first')::numeric else standard_first end,
   standard_next=case when m='instant' then (p_data->>'standard_next')::numeric else standard_next end,
   express_first=case when m='instant' then (p_data->>'express_first')::numeric else express_first end,
   express_next=case when m='instant' then (p_data->>'express_next')::numeric else express_next end,
   max_lb=case when m='instant' then (p_data->>'max_lb')::int else max_lb end
  where id and revision=(p_data->>'revision')::bigint returning * into cfg;
  if not found then raise exception 'Booking settings changed. Reload before saving.';end if;
  update public.carrier_settings set service_country='United States',currency='USD',manual_booking_enabled=m<>'paused',rates_confirmed=false where id;
 elsif p_action='read' then
  select * into strict cfg from fulfillment_private.pound_rates where id;
 else raise exception 'Unknown booking settings action.';
 end if;
 return to_jsonb(cfg)-'editor'-'id';
end $$;
create function public.fulfillment_carrier_pricing(p_action text,p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.carrier_pricing(p_action,p_data) $$;
revoke all on function public.fulfillment_carrier_pricing(text,jsonb),fulfillment_private.carrier_pricing(text,jsonb) from public,anon,authenticated;
grant execute on function public.fulfillment_carrier_pricing(text,jsonb),fulfillment_private.carrier_pricing(text,jsonb) to authenticated;

create or replace function public.fulfillment_quote(p_weight numeric,p_length numeric,p_width numeric,p_height numeric,p_service text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.carrier_settings;r public.service_rates;cfg fulfillment_private.pound_rates;
 a numeric;dim numeric;cube numeric;bw numeric;begins numeric;step numeric;cost numeric;can_book boolean;
begin
 if p_weight is null or p_length is null or p_width is null or p_height is null
  or p_weight<0.0005 or p_weight>1000 or least(p_length,p_width,p_height)<0.005 or greatest(p_length,p_width,p_height)>500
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
revoke all on function public.fulfillment_quote(numeric,numeric,numeric,numeric,text) from public;
grant execute on function public.fulfillment_quote(numeric,numeric,numeric,numeric,text) to anon,authenticated;

-- One transaction covers quote confirmation, retry detection and creation.
create function public.fulfillment_reserve(p_sender jsonb,p_recipient jsonb,p_weight numeric,p_length numeric,p_width numeric,p_height numeric,p_service text,p_idempotency_key uuid,p_revision bigint,p_expected numeric)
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
revoke all on function public.fulfillment_reserve(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid,bigint,numeric) from public,anon;
grant execute on function public.fulfillment_reserve(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid,bigint,numeric) to authenticated;
notify pgrst,'reload schema';
