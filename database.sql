-- Fulfillment: private operational data; no public table access.
begin;
create table public.carrier_settings (
 id boolean primary key default true check(id), company_name text not null default 'Fulfillment',
 currency text not null default 'BDT', dimensional_divisor numeric not null default 5000 check(dimensional_divisor>0),
 rates_confirmed boolean not null default false
);
insert into public.carrier_settings default values;
create table public.service_rates (
 code text primary key, name text not null, base_rate numeric(12,2) not null check(base_rate>=0),
 per_kg numeric(12,2) not null check(per_kg>=0), enabled boolean not null default false,
 estimated_business_days integer not null check(estimated_business_days>0)
);
insert into public.service_rates values ('standard','Standard',60,20,false,3),('express','Express',100,30,false,1);
create table public.operators (user_id uuid primary key references auth.users(id), role text not null check(role in ('admin','dispatcher','driver')), created_at timestamptz not null default now());
create table public.shipments (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id),
 tracking_number text not null unique default ('F'||upper(encode(extensions.gen_random_bytes(10),'hex'))),
 sender jsonb not null, recipient jsonb not null,
 weight_kg numeric(10,3) not null check(weight_kg>0 and weight_kg<=1000),
 length_cm numeric(10,2) not null check(length_cm>0 and length_cm<=500),
 width_cm numeric(10,2) not null check(width_cm>0 and width_cm<=500),
 height_cm numeric(10,2) not null check(height_cm>0 and height_cm<=500),
 billable_weight_kg numeric(12,3) not null check(billable_weight_kg>0),
 service_code text not null references public.service_rates(code),
 price numeric(12,2) not null check(price>=0), currency text not null,
 status text not null default 'label_created' check(status in ('label_created','picked_up','in_transit','out_for_delivery','delivered','exception','returned','cancelled')),
 idempotency_key uuid not null unique,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index shipments_owner_created on public.shipments(owner_id,created_at desc);
create table public.tracking_events (
 id uuid primary key default gen_random_uuid(), shipment_id uuid not null references public.shipments(id),
 status text not null check(status in ('label_created','picked_up','in_transit','out_for_delivery','delivered','exception','returned','cancelled')),
 location text not null default '', public_note text not null default '',
 actor_id uuid references auth.users(id), occurred_at timestamptz not null default now(), recorded_at timestamptz not null default now()
);
create index tracking_events_shipment_time on public.tracking_events(shipment_id,occurred_at);
alter table public.carrier_settings enable row level security;
alter table public.service_rates enable row level security;
alter table public.operators enable row level security;
alter table public.shipments enable row level security;
alter table public.tracking_events enable row level security;
revoke all on public.carrier_settings,public.service_rates,public.operators,public.shipments,public.tracking_events from anon,authenticated;
create or replace function public.fulfillment_quote(p_weight numeric,p_length numeric,p_width numeric,p_height numeric,p_service text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare c carrier_settings; r service_rates; bw numeric; begin
 if p_weight is null or p_length is null or p_width is null or p_height is null or p_weight<=0 or p_weight>1000 or least(p_length,p_width,p_height)<=0 or greatest(p_length,p_width,p_height)>500 then raise exception 'Enter valid weight (0-1000 kg) and dimensions (0-500 cm)'; end if;
 select * into c from carrier_settings where id=true;
 select * into r from service_rates where code=p_service;
 if r.code is null then raise exception 'Unknown service'; end if;
 bw:=ceil(greatest(p_weight,p_length*p_width*p_height/c.dimensional_divisor)*2)/2;
 return jsonb_build_object('billable_weight_kg',bw,'dimensional_weight_kg',round(p_length*p_width*p_height/c.dimensional_divisor,3),'amount',round(r.base_rate+r.per_kg*bw,2),'currency',c.currency,'service_code',r.code,'estimated_business_days',r.estimated_business_days,'booking_enabled',c.rates_confirmed and r.enabled,'estimate_only',not(c.rates_confirmed and r.enabled));
end $$;
create or replace function public.fulfillment_create_shipment(p_sender jsonb,p_recipient jsonb,p_weight numeric,p_length numeric,p_width numeric,p_height numeric,p_service text,p_idempotency_key uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; s shipments; a jsonb; k text; begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_idempotency_key is null then raise exception 'Request identifier required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 select * into s from shipments where idempotency_key=p_idempotency_key;
 if found then if s.owner_id<>auth.uid() then raise exception 'Request identifier unavailable'; end if; return to_jsonb(s); end if;
 foreach a in array array[p_sender,p_recipient] loop
 if a is null or jsonb_typeof(a)<>'object' then raise exception 'Address required'; end if;
 foreach k in array array['name','phone','address','city','postal_code','country'] loop
 if length(trim(coalesce(a->>k,'')))<1 or length(a->>k)>300 then raise exception 'Address field % is required (maximum 300 characters)', k; end if;
 end loop; end loop;
 q:=fulfillment_quote(p_weight,p_length,p_width,p_height,p_service);
 if not (q->>'booking_enabled')::boolean then raise exception 'Booking is not open: carrier must confirm service rates'; end if;
 insert into shipments(owner_id,sender,recipient,weight_kg,length_cm,width_cm,height_cm,billable_weight_kg,service_code,price,currency,idempotency_key)
 values(auth.uid(),p_sender,p_recipient,p_weight,p_length,p_width,p_height,(q->>'billable_weight_kg')::numeric,p_service,(q->>'amount')::numeric,q->>'currency',p_idempotency_key) returning * into s;
 insert into tracking_events(shipment_id,status,public_note,actor_id) values(s.id,'label_created','Shipment information received. Awaiting carrier pickup.',auth.uid());
 return to_jsonb(s); end $$;
create or replace function public.fulfillment_track(p_tracking text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s shipments; e jsonb; begin
 if p_tracking is null or upper(trim(p_tracking)) !~ '^F[0-9A-F]{20}$' then return null; end if;
 select * into s from shipments where tracking_number=upper(trim(p_tracking)); if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('status',status,'location',location,'note',public_note,'occurred_at',occurred_at) order by occurred_at,id),'[]'::jsonb) into e from tracking_events where shipment_id=s.id;
 return jsonb_build_object('tracking_number',s.tracking_number,'status',s.status,'service',s.service_code,'created_at',s.created_at,'updated_at',s.updated_at,'events',e);
end $$;
create or replace function public.fulfillment_my_shipments()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin if auth.uid() is null then raise exception 'Sign in required'; end if;
return coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from (select * from shipments where owner_id=auth.uid() order by created_at desc limit 200) s),'[]'::jsonb); end $$;
create or replace function public.fulfillment_operator_role()
returns text language sql stable security definer set search_path=public,pg_temp as $$ select role from operators where user_id=auth.uid() $$;
create or replace function public.fulfillment_operations()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$ begin
if coalesce(fulfillment_operator_role(),'') not in ('admin','dispatcher','driver') then raise exception 'Operator access required'; end if;
return coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from (select * from shipments order by created_at desc limit 500) s),'[]'::jsonb); end $$;
create or replace function public.fulfillment_record_event(p_shipment uuid,p_status text,p_location text,p_note text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s shipments; begin
if coalesce(fulfillment_operator_role(),'') not in ('admin','dispatcher','driver') then raise exception 'Operator access required'; end if;
if p_status is null or p_status not in ('picked_up','in_transit','out_for_delivery','delivered','exception','returned','cancelled') then raise exception 'Invalid status'; end if;
if length(coalesce(p_location,''))>120 or length(coalesce(p_note,''))>500 then raise exception 'Location or note too long'; end if;
select * into s from shipments where id=p_shipment for update; if not found then raise exception 'Shipment not found'; end if;
if not ((s.status='label_created' and p_status in ('picked_up','cancelled')) or (s.status='picked_up' and p_status in ('in_transit','exception','returned')) or (s.status='in_transit' and p_status in ('in_transit','out_for_delivery','exception','returned')) or (s.status='out_for_delivery' and p_status in ('delivered','exception')) or (s.status='exception' and p_status in ('in_transit','out_for_delivery','returned'))) then raise exception 'Invalid transition from % to %',s.status,p_status; end if;
insert into tracking_events(shipment_id,status,location,public_note,actor_id) values(s.id,p_status,coalesce(p_location,''),coalesce(p_note,''),auth.uid());
update shipments set status=p_status,updated_at=now() where id=s.id returning * into s;
return to_jsonb(s); end $$;
create or replace function public.fulfillment_cancel(p_shipment uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$ declare s shipments; begin
if auth.uid() is null then raise exception 'Sign in required'; end if;
select * into s from shipments where id=p_shipment and owner_id=auth.uid() for update;
if not found then raise exception 'Shipment not found'; end if;
if s.status<>'label_created' then raise exception 'Only shipments awaiting pickup can be cancelled'; end if;
update shipments set status='cancelled',updated_at=now() where id=s.id;
insert into tracking_events(shipment_id,status,public_note,actor_id) values(s.id,'cancelled','Cancelled by sender before pickup.',auth.uid()); end $$;
revoke execute on function public.fulfillment_quote(numeric,numeric,numeric,numeric,text),public.fulfillment_create_shipment(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid),public.fulfillment_track(text),public.fulfillment_my_shipments(),public.fulfillment_operator_role(),public.fulfillment_operations(),public.fulfillment_record_event(uuid,text,text,text),public.fulfillment_cancel(uuid) from public,anon,authenticated;
commit;
select public.fulfillment_quote(2,40,30,20,'standard') as dimensional_quote,public.fulfillment_track('INVALID') as unknown_tracking;
begin;
alter table public.carrier_settings add column service_country text not null default 'Bangladesh', add column service_cities text[] not null default '{}';
create function public.fulfillment_settings() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$ begin
if coalesce(fulfillment_operator_role(),'')<>'admin' then raise exception 'Administrator access required'; end if;
return jsonb_build_object('settings',(select to_jsonb(c) from carrier_settings c where id=true),'rates',(select jsonb_agg(to_jsonb(r) order by code) from service_rates r)); end $$;
create function public.fulfillment_save_settings(p_currency text,p_country text,p_cities text[],p_divisor numeric,p_standard_base numeric,p_standard_kg numeric,p_express_base numeric,p_express_kg numeric,p_open boolean)
returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
if coalesce(fulfillment_operator_role(),'')<>'admin' then raise exception 'Administrator access required'; end if;
if p_currency is null or p_currency !~ '^[A-Z]{3}$' or length(trim(coalesce(p_country,'')))=0 or p_divisor is null or p_divisor<=0 or p_divisor>100000 or least(p_standard_base,p_standard_kg,p_express_base,p_express_kg)<0 or p_standard_base is null or p_standard_kg is null or p_express_base is null or p_express_kg is null or p_open is null then raise exception 'Invalid rate settings'; end if;
if p_open and coalesce(array_length(p_cities,1),0)=0 then raise exception 'Add at least one serviced city before opening bookings'; end if;
update carrier_settings set currency=p_currency,service_country=trim(p_country),service_cities=coalesce(p_cities,'{}'),dimensional_divisor=p_divisor,rates_confirmed=p_open where id=true;
update service_rates set base_rate=p_standard_base,per_kg=p_standard_kg,enabled=p_open where code='standard';
update service_rates set base_rate=p_express_base,per_kg=p_express_kg,enabled=p_open where code='express';
end $$;
create function public.fulfillment_validate_coverage() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$ declare c carrier_settings; a jsonb; begin
select * into c from carrier_settings where id=true;
foreach a in array array[new.sender,new.recipient] loop
if lower(trim(a->>'country'))<>lower(c.service_country) or not exists(select 1 from unnest(c.service_cities) city where lower(trim(city))=lower(trim(a->>'city'))) then raise exception 'This route is outside the configured service area. Contact the carrier.'; end if;
end loop; return new; end $$;
create trigger validate_service_coverage before insert on public.shipments for each row execute function public.fulfillment_validate_coverage();
revoke execute on function public.fulfillment_settings(),public.fulfillment_save_settings(text,text,text[],numeric,numeric,numeric,numeric,numeric,boolean),public.fulfillment_validate_coverage() from public,anon,authenticated;
commit;
select 'Admin rate and coverage controls created; bookings remain closed pending configuration' as result;
grant execute on function public.fulfillment_quote(numeric,numeric,numeric,numeric,text) to anon,authenticated;
begin;
grant execute on function public.fulfillment_track(text) to anon,authenticated;
grant execute on function public.fulfillment_create_shipment(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid),public.fulfillment_my_shipments(),public.fulfillment_operator_role(),public.fulfillment_operations(),public.fulfillment_record_event(uuid,text,text,text),public.fulfillment_cancel(uuid),public.fulfillment_settings(),public.fulfillment_save_settings(text,text,text[],numeric,numeric,numeric,numeric,numeric,boolean) to authenticated;
create function public.fulfillment_assign_owner_admin() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$ begin
if lower(new.email)='cityoftrader@gmail.com' and new.email_confirmed_at is not null then insert into public.operators(user_id,role) values(new.id,'admin') on conflict(user_id) do update set role='admin'; end if; return new; end $$;
create trigger fulfillment_verified_owner after insert or update of email_confirmed_at on auth.users for each row execute function public.fulfillment_assign_owner_admin();
insert into public.operators(user_id,role) select id,'admin' from auth.users where lower(email)='cityoftrader@gmail.com' and email_confirmed_at is not null on conflict(user_id) do update set role='admin';
create function public.fulfillment_notify_tracking() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$ begin
perform realtime.send(jsonb_build_object('tracking_number',new.tracking_number),'shipment_updated','tracking:'||new.tracking_number,false); return new;
exception when others then return new;
end $$;
create trigger fulfillment_tracking_broadcast after update of status on public.shipments for each row execute function public.fulfillment_notify_tracking();
revoke execute on function public.fulfillment_assign_owner_admin(),public.fulfillment_notify_tracking() from public,anon,authenticated;
commit;
select 'Approved API permissions and verified owner role enabled' as result,(select count(*) from public.operators where role='admin') as verified_admins;

-- Package selection validation
begin;
create or replace function public.fulfillment_validate_packaging() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare kind text:=coalesce(new.sender->>'package_type','standard'); dims numeric[];
begin
 if kind not in ('standard','letter','tube','pak','large','medium','small') then raise exception 'Unknown packaging type'; end if;
 dims:=case kind when 'tube' then array[99.06,17.78,17.78] when 'pak' then array[43.18,33.02,2.54] when 'large' then array[48.26,33.02,10.16] when 'medium' then array[40.64,30.48,10.16] when 'small' then array[33.02,30.48,7.62] else null end;
 if dims is not null and (abs(new.length_cm-dims[1])>0.01 or abs(new.width_cm-dims[2])>0.01 or abs(new.height_cm-dims[3])>0.01) then raise exception 'Measurements do not match selected packaging; use Standard for a different size'; end if;
 if length(coalesce(new.sender->>'reference',''))>300 or length(coalesce(new.sender->>'delivery_instructions',''))>500 then raise exception 'Shipment reference or instructions too long'; end if;
 return new;
end $$;
revoke all on function public.fulfillment_validate_packaging() from public,anon,authenticated;
create trigger fulfillment_packaging_guard before insert or update of sender,length_cm,width_cm,height_cm on public.shipments for each row execute function public.fulfillment_validate_packaging();
commit;
select 'Packaging dimensions and metadata validation enabled' as result;
