-- Fulfillment: authenticated trial isolation, auditable corrections and photo revisions.
-- Built against the deployed booking/scan schema. No fixture, account ID or credential.
create schema if not exists fulfillment_private;
revoke all on schema fulfillment_private from public, anon, authenticated;
grant usage on schema fulfillment_private to authenticated;

create table fulfillment_private.trial_accounts(
  owner_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default clock_timestamp()
);
create table fulfillment_private.revisions(
 id bigint generated always as identity primary key,
 shipment_id uuid not null references public.shipments(id),
 action text not null check (action in ('edit','withdraw','attach','replace','hide','share','retire')),
 actor_id uuid not null references auth.users(id),
 changed_at timestamptz not null default clock_timestamp(),
 reason text not null check(char_length(btrim(reason)) between 3 and 300),
 before_state jsonb not null default '{}',
 after_state jsonb not null default '{}',
 request_id uuid not null unique
);
alter table fulfillment_private.trial_accounts enable row level security;
alter table fulfillment_private.revisions enable row level security;
revoke all on all tables in schema fulfillment_private from public, anon, authenticated;
create index revisions_by_shipment on fulfillment_private.revisions(shipment_id,id desc);
-- Keep all original event details and object paths in place. Only active entries are exposed.
alter table public.tracking_events add column superseded_at timestamptz;
alter table public.delivery_photos add column retired_at timestamptz;
create index fulfillment_active_event_time on public.tracking_events(shipment_id,occurred_at,recorded_at,id) where superseded_at is null;
create index fulfillment_active_proof on public.delivery_photos(shipment_id,created_at) where retired_at is null;
create index fulfillment_owner_recency on public.shipments(owner_id,created_at desc,id);
create index fulfillment_ops_recency on public.shipments(is_test,created_at desc,id);

create or replace function fulfillment_private.is_trial() returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from fulfillment_private.trial_accounts where owner_id=auth.uid()) $$;

-- An ordinary client cannot opt into test mode, override the server decision or claim another account.
CREATE OR REPLACE FUNCTION public.fulfillment_book(p_sender jsonb, p_recipient jsonb, p_weight numeric, p_length numeric, p_width numeric, p_height numeric, p_service text, p_idempotency_key uuid, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare q jsonb; s shipments; a jsonb; k text;
begin
 if p_test is distinct from false then raise exception 'Test shipment creation is disabled. Create a real shipment with accurate parcel details.'; end if;
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Sign in with a verified account.'; end if;
 p_test := fulfillment_private.is_trial();
 if p_idempotency_key is null or p_test is null then raise exception 'Request identifier and shipment mode required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 select * into s from shipments where idempotency_key=p_idempotency_key;
 if found then if s.owner_id<>auth.uid() then raise exception 'Request identifier unavailable'; end if; return to_jsonb(s); end if;
 foreach a in array array[p_sender,p_recipient] loop
  if a is null or jsonb_typeof(a)<>'object' or octet_length(a::text)>12000 then raise exception 'Valid address required'; end if;
  foreach k in array array['name','phone','address','city','postal_code','country','region'] loop
   if length(trim(coalesce(a->>k,'')))<1 or length(a->>k)>300 then raise exception 'Address field % is required (maximum 300 characters)',k; end if;
  end loop;
 end loop;
 q:=fulfillment_quote(p_weight,p_length,p_width,p_height,p_service);
 if not p_test and not (q->>'booking_enabled')::boolean then raise exception 'This service is unavailable. Choose another service or contact our team.'; end if;
 insert into shipments(owner_id,sender,recipient,weight_kg,length_cm,width_cm,height_cm,billable_weight_kg,service_code,price,currency,idempotency_key,is_test,charge_status)
 values(auth.uid(),p_sender,p_recipient,p_weight,p_length,p_width,p_height,(q->>'billable_weight_kg')::numeric,p_service,case when p_test then null else (q->>'amount')::numeric end,'USD',p_idempotency_key,p_test,case when p_test or q->>'amount' is null then 'pending_quote' else 'quoted' end) returning * into s;
 insert into tracking_events(shipment_id,status,location,public_note,actor_id) values(s.id,'label_created',concat_ws(', ',p_sender->>'city',p_sender->>'region'),case when p_test then 'TEST shipment created. No physical parcel or pickup.' else 'Shipment information received. Awaiting carrier acceptance and pickup.' end,auth.uid());
 return to_jsonb(s);
end $function$
;
CREATE OR REPLACE FUNCTION public.fulfillment_track(p_tracking text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s shipments; e jsonb;
begin
 if p_tracking is null or upper(trim(p_tracking)) !~ '^F[0-9A-F]{20}$' then return null; end if;
 select * into s from shipments where tracking_number=upper(trim(p_tracking)); if not found then return null; end if;
 if s.is_test and auth.uid() is distinct from s.owner_id and coalesce(fulfillment_operator_role(),'')<>'admin' then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'status',status,'location',location,'note',public_note,'occurred_at',occurred_at,'recorded_at',recorded_at,'delivery_method',delivery_method) order by occurred_at,recorded_at,id),'[]') into e from tracking_events where shipment_id=s.id and superseded_at is null;
 return jsonb_build_object('tracking_number',s.tracking_number,'status',s.status,'service',s.service_code,'is_test',s.is_test,'origin',jsonb_build_object('city',s.sender->>'city','state',s.sender->>'region','country','United States'),'destination',jsonb_build_object('city',s.recipient->>'city','state',s.recipient->>'region','country','United States'),'created_at',s.created_at,'updated_at',s.updated_at,'events',e);
end $function$
;
CREATE OR REPLACE FUNCTION public.fulfillment_event(p_shipment uuid, p_status text, p_location text, p_note text, p_request_id uuid, p_expected_status text, p_occurred_at timestamp with time zone DEFAULT now(), p_delivery_method text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s shipments; existing tracking_events; last_time timestamptz;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into s from shipments where id=p_shipment for update;
 if not found then raise exception 'Shipment not found'; end if;
 if coalesce(fulfillment_operator_role(),'')<>'admin' then raise exception 'Administrator access required'; end if;
 if p_request_id is null then raise exception 'Request identifier required'; end if;
 select * into existing from tracking_events where request_id=p_request_id;
 if found then if existing.shipment_id<>s.id or existing.actor_id<>auth.uid() or existing.status<>p_status or existing.superseded_at is not null then raise exception 'Request identifier unavailable'; end if; return to_jsonb(s); end if;
 if p_expected_status is distinct from s.status then raise exception 'Shipment changed. Refresh before recording this event.'; end if;
 if length(trim(coalesce(p_location,'')))<2 or length(p_location)>120 or length(trim(coalesce(p_note,'')))<3 or length(p_note)>500 then raise exception 'Enter a facility/city (2-120 characters) and public note (3-500 characters).'; end if;
 select max(occurred_at) into last_time from tracking_events where shipment_id=s.id and superseded_at is null;
 if p_occurred_at is null or not isfinite(p_occurred_at) or p_occurred_at<coalesce(last_time,s.created_at) or p_occurred_at>clock_timestamp()+interval '10 seconds' then raise exception 'Event time must follow the previous event and cannot be in the future.'; end if;
 if not ((s.status='label_created' and p_status in ('picked_up','cancelled')) or (s.status='picked_up' and p_status in ('in_transit','exception','returned')) or (s.status='in_transit' and p_status in ('in_transit','out_for_delivery','exception','returned')) or (s.status='out_for_delivery' and p_status in ('delivered','exception')) or (s.status='exception' and p_status in ('in_transit','out_for_delivery','returned'))) or p_status is null then raise exception 'Invalid transition from % to %',s.status,p_status; end if;
 if p_status='delivered' and coalesce(p_delivery_method,'') not in ('Handed to recipient','Left in a safe place','Reception or mailroom','Collected at facility') then raise exception 'Select how the package was delivered.'; end if;
 insert into tracking_events(shipment_id,status,location,public_note,actor_id,occurred_at,request_id,delivery_method)
 values(s.id,p_status,trim(p_location),case when s.is_test then '[TEST] ' else '' end||trim(p_note),auth.uid(),p_occurred_at,p_request_id,case when p_status='delivered' then p_delivery_method else null end);
 update shipments set status=p_status,updated_at=clock_timestamp() where id=s.id returning * into s;
 return to_jsonb(s);
end $function$
;
-- The original list interface remains compatible. Trial owners see their own trial data.
CREATE OR REPLACE FUNCTION public.fulfillment_list(p_ops boolean DEFAULT false, p_search text DEFAULT ''::text, p_status text DEFAULT ''::text, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare total bigint; items jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_ops and coalesce(fulfillment_operator_role(),'')<>'admin' then raise exception 'Administrator access required'; end if;
 if p_offset is null or p_offset<0 or p_offset>100000 or length(p_search)>100 then raise exception 'Invalid search'; end if;
 select count(*) into total from shipments s where (not s.is_test or (not p_ops and s.owner_id=auth.uid())) and (p_ops or s.owner_id=auth.uid()) and (p_status='' or s.status=p_status) and (p_search='' or position(lower(p_search) in lower(concat_ws(' ',s.tracking_number,s.recipient->>'name',s.recipient->>'city',s.sender->>'city',s.sender->>'reference')))>0);
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]') into items from (select s.* from shipments s where (not s.is_test or (not p_ops and s.owner_id=auth.uid())) and (p_ops or s.owner_id=auth.uid()) and (p_status='' or s.status=p_status) and (p_search='' or position(lower(p_search) in lower(concat_ws(' ',s.tracking_number,s.recipient->>'name',s.recipient->>'city',s.sender->>'city',s.sender->>'reference')))>0) order by s.created_at desc,s.id limit 25 offset p_offset) x;
 return jsonb_build_object('items',items,'total',total);
end $function$
;
-- Filter and aggregate with one consistent statement, with no arbitrary owner impersonation.
create or replace function fulfillment_private.workspace(p_ops boolean,p_search text,p_status text,p_offset integer,p_trial boolean)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare who uuid:=auth.uid(); q text:=lower(btrim(coalesce(p_search,''))); demo boolean; data jsonb;
begin
 if who is null or p_ops is null then raise exception 'Sign in required'; end if;
 if p_ops and public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 if length(q)>100 or p_offset is null or p_offset not between 0 and 100000 then raise exception 'Invalid search'; end if;
 demo:=case when p_ops then coalesce(p_trial,false) else fulfillment_private.is_trial() end;
 with pool as materialized (
   select s.id,s.created_at,s.status from public.shipments s
   where s.is_test=demo and (p_ops or s.owner_id=who)
   and (not demo or exists(select 1 from fulfillment_private.trial_accounts t where t.owner_id=s.owner_id))
   and (q='' or position(q in lower(concat_ws(' ',s.tracking_number,s.sender->>'name',s.recipient->>'name',
      s.sender->>'reference',s.sender->>'city',s.sender->>'region',s.sender->>'postal_code',
      s.recipient->>'city',s.recipient->>'region',s.recipient->>'postal_code',replace(s.status,'_',' '),s.service_code)))>0)
 ), filtered as (
    select * from pool where coalesce(p_status,'')='' or status=p_status or (p_status='moving' and status in ('picked_up','in_transit','out_for_delivery'))
 ), page as (
   select s.id,s.tracking_number,s.status,s.service_code,s.created_at,s.updated_at,s.price,s.currency,s.is_test,s.charge_status,
    jsonb_build_object('name',s.sender->>'name','city',s.sender->>'city','region',s.sender->>'region','reference',s.sender->>'reference') sender,
    jsonb_build_object('name',s.recipient->>'name','city',s.recipient->>'city','region',s.recipient->>'region') recipient,
    (select e.location from public.tracking_events e where e.shipment_id=s.id and e.superseded_at is null order by e.occurred_at desc,e.recorded_at desc,e.id desc limit 1) last_location,
    (select count(*) from public.delivery_photos p where p.shipment_id=s.id and p.retired_at is null) photos
   from (select * from filtered order by created_at desc,id limit 25 offset p_offset) f join public.shipments s on s.id=f.id
 )
 select jsonb_build_object('total',(select count(*) from filtered),'trial',demo,
   'counts',(select jsonb_build_object('all',count(*),'label_created',count(*) filter(where status='label_created'),
   'moving',count(*) filter(where status in ('picked_up','in_transit','out_for_delivery')),
   'delivered',count(*) filter(where status='delivered'),'exception',count(*) filter(where status='exception')) from pool),
   'items',(select coalesce(jsonb_agg(to_jsonb(page) order by created_at desc,id),'[]') from page)) into data;
 return data;
end $$;

-- Public delivery proof is opt-in. Old paths immediately stop authorizing new reads.
CREATE OR REPLACE FUNCTION public.fulfillment_delivery_photos(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
if auth.uid() is null or not exists(select 1 from shipments where id=p_id and (owner_id=auth.uid() or fulfillment_operator_role()='admin')) then raise exception 'Shipment access required';end if;
return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',object_path,'created_at',created_at,'published',published) order by created_at),'[]') from delivery_photos where shipment_id=p_id and retired_at is null and exists(select 1 from public.shipments s where s.id=p_id and s.status='delivered'));
end $function$
;
CREATE OR REPLACE FUNCTION public.fulfillment_public_delivery_photos(p_tracking text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
select coalesce(jsonb_agg(jsonb_build_object('path',p.object_path,'created_at',p.created_at) order by p.created_at),'[]') from delivery_photos p join shipments s on s.id=p.shipment_id where s.tracking_number=upper(trim(p_tracking)) and p.published and p.retired_at is null and not s.is_test and s.status='delivered' and upper(trim(p_tracking)) ~ '^F[0-9A-F]{20}$';
$function$
;
CREATE OR REPLACE FUNCTION public.fulfillment_photo_access(p_path text, p_write boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
select auth.uid() is not null and exists(select 1 from shipments s where s.id::text=split_part(p_path,'/',1)
and (fulfillment_operator_role()='admin' or (not p_write and s.status='delivered' and s.owner_id=auth.uid() and exists(select 1 from delivery_photos p where p.object_path=p_path and p.shipment_id=s.id and p.retired_at is null))));
$function$
;
CREATE OR REPLACE FUNCTION public.fulfillment_public_photo_access(p_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
select exists(select 1 from delivery_photos p join shipments s on s.id=p.shipment_id where p.object_path=p_path and p.published and p.retired_at is null and not s.is_test and s.status='delivered');
$function$
;
-- Push both progress and photo/revision changes using the existing, number-specific public channel.
drop trigger fulfillment_tracking_broadcast on public.shipments;
create trigger fulfillment_tracking_broadcast after update of status, updated_at on public.shipments
 for each row execute function public.fulfillment_notify_tracking();
-- The caller must have seen the latest active event before making a change.
create function fulfillment_private.save_scan(p_shipment uuid,p_status text,p_location text,p_note text,
 p_request_id uuid,p_expected_status text,p_occurred_at timestamptz,p_delivery_method text,p_previous_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.shipments; last_id uuid;
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 select * into s from public.shipments where id=p_shipment for update;
 if not found then raise exception 'Shipment not found'; end if;
 select id into last_id from public.tracking_events where shipment_id=s.id and superseded_at is null order by occurred_at desc,recorded_at desc,id desc limit 1;
 if last_id is distinct from p_previous_id and not exists(select 1 from public.tracking_events where shipment_id=s.id and request_id=p_request_id and actor_id=auth.uid() and superseded_at is null and status=p_status) then
   raise exception 'Another update was saved. Reload activity before submitting.';
 end if;
 return public.fulfillment_event(s.id,p_status,p_location,p_note,p_request_id,p_expected_status,p_occurred_at,p_delivery_method);
end $$;

create function fulfillment_private.correct_event(
 p_shipment uuid,p_event uuid,p_last uuid,p_action text,p_reason text,p_request_id uuid,
 p_location text,p_note text,p_occurred_at timestamptz,p_delivery_method text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.shipments; old public.tracking_events; fresh public.tracking_events; prior public.tracking_events;
 following timestamptz; recent uuid; at_time timestamptz; affected jsonb; after_json jsonb; old_photos jsonb;
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 if p_request_id is null or p_event is null or p_action is null or p_action not in ('edit','withdraw') or char_length(btrim(coalesce(p_reason,''))) not between 3 and 300 then
   raise exception 'Give a reason for this correction (3–300 characters).';
 end if;
 select * into s from public.shipments where id=p_shipment for update;
 if not found then raise exception 'Shipment not found'; end if;
 if exists(select 1 from fulfillment_private.revisions r where r.request_id=p_request_id and r.shipment_id=s.id and actor_id=auth.uid() and r.action=p_action and (r.before_state->>'event')=p_event::text) then
   return jsonb_build_object('status',s.status,'replayed',true);
 end if;
 select * into old from public.tracking_events where id=p_event and shipment_id=s.id and superseded_at is null;
 if not found then raise exception 'The event changed. Reload activity.'; end if;
 select id into recent from public.tracking_events where shipment_id=s.id and superseded_at is null order by occurred_at desc,recorded_at desc,id desc limit 1;
 if recent is distinct from p_last then raise exception 'New activity was recorded. Reload before correcting.'; end if;
 select * into prior from public.tracking_events where shipment_id=s.id and superseded_at is null and
   (occurred_at,recorded_at,id)<(old.occurred_at,old.recorded_at,old.id) order by occurred_at desc,recorded_at desc,id desc limit 1;
 at_time:=clock_timestamp();
 if p_action='withdraw' then
   if old.status='label_created' or prior.id is null then raise exception 'The original label must be kept.'; end if;
   -- Withdrawing a step invalidates every dependent step and retires any attached public or private proof.
   with gone as (
     update public.tracking_events set superseded_at=at_time where shipment_id=s.id and superseded_at is null and
       (occurred_at,recorded_at,id)>=(old.occurred_at,old.recorded_at,old.id) returning id,status,occurred_at,recorded_at
   ) select jsonb_agg(to_jsonb(gone) order by occurred_at,recorded_at,id) into affected from gone;
   with hidden as (
     update public.delivery_photos set retired_at=at_time,published=false where shipment_id=s.id and retired_at is null returning id
   ) select coalesce(jsonb_agg(hidden.id),'[]') into old_photos from hidden;
   after_json:=jsonb_build_object('status',prior.status,'event',prior.id,'retired_photos',old_photos);
   update public.shipments set status=prior.status,updated_at=at_time where id=s.id;
 else
   if char_length(btrim(coalesce(p_location,''))) not between 2 and 120 or char_length(btrim(coalesce(p_note,''))) not between 3 and 500 then raise exception 'Enter the facility or city and a public update.'; end if;
   if old.status='delivered' and coalesce(p_delivery_method,'') not in ('Handed to recipient','Left in a safe place','Reception or mailroom','Collected at facility') then raise exception 'Select how the package was delivered.'; end if;
   select occurred_at into following from public.tracking_events where shipment_id=s.id and superseded_at is null and
     (occurred_at,recorded_at,id)>(old.occurred_at,old.recorded_at,old.id) order by occurred_at,recorded_at,id limit 1;
   if p_occurred_at is null or not isfinite(p_occurred_at) or (old.status='label_created' and p_occurred_at<>old.occurred_at)
      or p_occurred_at<coalesce(prior.occurred_at,s.created_at) or p_occurred_at>=following or p_occurred_at>at_time
      then raise exception 'Use the actual time between the surrounding events, no later than now. Label creation time is fixed.'; end if;
   affected:=jsonb_build_array(jsonb_build_object('id',old.id,'status',old.status,'occurred_at',old.occurred_at));
   update public.tracking_events set superseded_at=at_time where id=old.id;
   insert into public.tracking_events(shipment_id,status,location,public_note,actor_id,occurred_at,recorded_at,request_id,delivery_method)
   values(s.id,old.status,btrim(p_location),case when s.is_test and left(btrim(p_note),6)<>'[TEST]' then '[TEST] ' else '' end||btrim(p_note),auth.uid(),p_occurred_at,at_time,p_request_id,case when old.status='delivered' then p_delivery_method end) returning * into fresh;
   after_json:=jsonb_build_object('status',fresh.status,'event',fresh.id);
   update public.shipments set updated_at=at_time where id=s.id;
 end if;
 insert into fulfillment_private.revisions(shipment_id,action,actor_id,reason,before_state,after_state,request_id)
 values(s.id,p_action,auth.uid(),btrim(p_reason),jsonb_build_object('event',old.id,'status',old.status,'withdrawn',affected),after_json,p_request_id);
 return after_json;
end $$;

create function fulfillment_private.revision_log(p_shipment uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') from (
   select r.id,r.action,r.changed_at,r.reason,r.before_state->>'status' as old_status,r.after_state->>'status' as new_status,
     coalesce(nullif(left(u.raw_user_meta_data->>'full_name',80),''), 'Administrator') as reviewer,
     jsonb_array_length(coalesce(r.before_state->'withdrawn','[]'::jsonb)) as affected,
     e.location as old_location,e.occurred_at as old_time,e.public_note as old_note,e.delivery_method as old_method
   from fulfillment_private.revisions r left join auth.users u on u.id=r.actor_id
   left join public.tracking_events e on e.id=(r.before_state->>'event')::uuid and e.shipment_id=r.shipment_id
   where r.shipment_id=p_shipment order by r.id desc limit 100) x);
end $$;
-- Upload to a new authenticated storage path first. One transaction then swaps the proof.
create function fulfillment_private.proof_change(p_shipment uuid,p_action text,p_previous uuid,p_path text,p_publish boolean,p_reason text,p_request_id uuid,p_last uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.shipments; current_event uuid; prev public.delivery_photos; fresh public.delivery_photos; result jsonb;
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 if p_request_id is null or p_action is null or p_action not in ('attach','replace','share','hide','retire') or char_length(btrim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'Explain the change in 3–300 characters.'; end if;
 select * into s from public.shipments where id=p_shipment for update;
 if not found then raise exception 'Shipment not found'; end if;
 select after_state into result from fulfillment_private.revisions r where r.request_id=p_request_id and r.actor_id=auth.uid() and r.shipment_id=s.id and r.action=p_action and (r.before_state->>'photo') is not distinct from p_previous::text;
 if found then return result; end if;
 if s.status<>'delivered' then raise exception 'Record the delivery before attaching a photo.'; end if;
 select id into current_event from public.tracking_events where shipment_id=s.id and superseded_at is null order by occurred_at desc,recorded_at desc,id desc limit 1;
 if current_event is null or p_last is distinct from current_event then raise exception 'The delivery event changed. Reload before changing photos.'; end if;
 if (p_action='share' or (p_action in ('attach','replace') and coalesce(p_publish,false))) and s.is_test then raise exception 'Trial photos can only be viewed by the owner and administrator.'; end if;
 if p_action<>'attach' then
   select * into prev from public.delivery_photos where id=p_previous and shipment_id=s.id and retired_at is null for update;
   if not found then raise exception 'Photo changed. Reload before trying again.'; end if;
 elsif p_previous is not null then raise exception 'Choose Replace to change an existing photo.';
 end if;
 if p_action in ('replace','attach') then
   if p_path is null or split_part(p_path,'/',1)<>s.id::text or split_part(p_path,'/',2) !~ '^[a-f0-9-]{36}\.(jpg|png|webp)$' or array_length(string_to_array(p_path,'/'),1)<>2 or not exists (
     select 1 from storage.objects o where o.bucket_id='delivery-proof' and o.name=p_path
       and o.owner_id=auth.uid()::text and (o.metadata->>'mimetype') in ('image/jpeg','image/png','image/webp')
       and (o.metadata->>'size')::bigint between 1 and 5242880) then raise exception 'Choose a new JPG, PNG or WebP up to 5 MB.'; end if;
   if exists(select 1 from public.delivery_photos where object_path=p_path) then raise exception 'This photo path has already been used. Choose the file again.'; end if;
   if p_action='attach' and (select count(*) from public.delivery_photos where shipment_id=s.id and retired_at is null)>=5 then raise exception 'Maximum five active photos. Replace or remove one first.'; end if;
   insert into public.delivery_photos(shipment_id,object_path,uploaded_by,published)
    values(s.id,p_path,auth.uid(),coalesce(p_publish,false)) returning * into fresh;
 end if;
 if p_action in ('replace','retire') then
   update public.delivery_photos set retired_at=clock_timestamp(),published=false where id=prev.id;
 elsif p_action in ('share','hide') then
   update public.delivery_photos set published=(p_action='share') where id=prev.id returning * into fresh;
 end if;
 result:=jsonb_build_object('photo',fresh.id,'published',coalesce(fresh.published,false),'status',s.status);
 insert into fulfillment_private.revisions(shipment_id,action,actor_id,reason,before_state,after_state,request_id)
  values(s.id,p_action,auth.uid(),btrim(p_reason),jsonb_build_object('photo',prev.id,'published',prev.published,'status',s.status),result,p_request_id);
 update public.shipments set updated_at=clock_timestamp() where id=s.id;
 return result;
end $$;

-- Keep previously loaded clients working, using the same action checks.
create or replace function public.fulfillment_attach_delivery_photo(p_id uuid,p_path text) returns void
 language plpgsql security definer set search_path='' as $$
declare last_id uuid;
begin
 if public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 if exists(select 1 from public.delivery_photos where shipment_id=p_id and object_path=p_path and retired_at is null) then return; end if;
 select id into last_id from public.tracking_events where shipment_id=p_id and superseded_at is null order by occurred_at desc,recorded_at desc,id desc limit 1;
 perform fulfillment_private.proof_change(p_id,'attach',null,p_path,false,'Attached delivery photo',gen_random_uuid(),last_id);
end $$;
create or replace function public.fulfillment_publish_delivery_photo(p_path text,p_published boolean) returns void
 language plpgsql security definer set search_path='' as $$
declare p public.delivery_photos; last_id uuid;
begin
 if public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 select * into p from public.delivery_photos where object_path=p_path and retired_at is null;
 if not found or p_published is null then raise exception 'Active photo required'; end if;
 select id into last_id from public.tracking_events where shipment_id=p.shipment_id and superseded_at is null order by occurred_at desc,recorded_at desc,id desc limit 1;
 perform fulfillment_private.proof_change(p.shipment_id,case when p_published then 'share' else 'hide' end,p.id,null,p_published,'Updated proof visibility',gen_random_uuid(),last_id);
end $$;

-- Invoker wrappers for PostgREST. Private workers do the role/ownership checks.
revoke all on function fulfillment_private.is_trial() from public, anon, authenticated;
grant execute on function fulfillment_private.is_trial() to authenticated;
create function public.fulfillment_is_trial() returns boolean language sql security invoker set search_path='' as $$ select fulfillment_private.is_trial() $$;
revoke all on function public.fulfillment_is_trial() from public, anon, authenticated;
grant execute on function public.fulfillment_is_trial() to authenticated;

revoke all on function fulfillment_private.workspace(boolean,text,text,integer,boolean) from public, anon, authenticated;
grant execute on function fulfillment_private.workspace(boolean,text,text,integer,boolean) to authenticated;
create function public.fulfillment_workspace(p_ops boolean,p_search text,p_status text,p_offset integer,p_trial boolean) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.workspace(p_ops,p_search,p_status,p_offset,p_trial) $$;
revoke all on function public.fulfillment_workspace(boolean,text,text,integer,boolean) from public, anon, authenticated;
grant execute on function public.fulfillment_workspace(boolean,text,text,integer,boolean) to authenticated;

revoke all on function fulfillment_private.save_scan(uuid,text,text,text,uuid,text,timestamptz,text,uuid) from public, anon, authenticated;
grant execute on function fulfillment_private.save_scan(uuid,text,text,text,uuid,text,timestamptz,text,uuid) to authenticated;
create function public.fulfillment_save_scan(p_shipment uuid,p_status text,p_location text,p_note text,
 p_request_id uuid,p_expected_status text,p_occurred_at timestamptz,p_delivery_method text,p_previous_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.save_scan(p_shipment,p_status,p_location,p_note,p_request_id,p_expected_status,p_occurred_at,p_delivery_method,p_previous_id) $$;
revoke all on function public.fulfillment_save_scan(uuid,text,text,text,uuid,text,timestamptz,text,uuid) from public, anon, authenticated;
grant execute on function public.fulfillment_save_scan(uuid,text,text,text,uuid,text,timestamptz,text,uuid) to authenticated;

revoke all on function fulfillment_private.correct_event(uuid,uuid,uuid,text,text,uuid,text,text,timestamptz,text) from public, anon, authenticated;
grant execute on function fulfillment_private.correct_event(uuid,uuid,uuid,text,text,uuid,text,text,timestamptz,text) to authenticated;
create function public.fulfillment_correct_event(
 p_shipment uuid,p_event uuid,p_last uuid,p_action text,p_reason text,p_request_id uuid,
 p_location text,p_note text,p_occurred_at timestamptz,p_delivery_method text) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.correct_event(p_shipment,p_event,p_last,p_action,p_reason,p_request_id,p_location,p_note,p_occurred_at,p_delivery_method) $$;
revoke all on function public.fulfillment_correct_event(uuid,uuid,uuid,text,text,uuid,text,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.fulfillment_correct_event(uuid,uuid,uuid,text,text,uuid,text,text,timestamptz,text) to authenticated;

revoke all on function fulfillment_private.revision_log(uuid) from public, anon, authenticated;
grant execute on function fulfillment_private.revision_log(uuid) to authenticated;
create function public.fulfillment_revision_log(p_shipment uuid) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.revision_log(p_shipment) $$;
revoke all on function public.fulfillment_revision_log(uuid) from public, anon, authenticated;
grant execute on function public.fulfillment_revision_log(uuid) to authenticated;

revoke all on function fulfillment_private.proof_change(uuid,text,uuid,text,boolean,text,uuid,uuid) from public, anon, authenticated;
grant execute on function fulfillment_private.proof_change(uuid,text,uuid,text,boolean,text,uuid,uuid) to authenticated;
create function public.fulfillment_proof_change(p_shipment uuid,p_action text,p_previous uuid,p_path text,p_publish boolean,p_reason text,p_request_id uuid,p_last uuid) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.proof_change(p_shipment,p_action,p_previous,p_path,p_publish,p_reason,p_request_id,p_last) $$;
revoke all on function public.fulfillment_proof_change(uuid,text,uuid,text,boolean,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.fulfillment_proof_change(uuid,text,uuid,text,boolean,text,uuid,uuid) to authenticated;

notify pgrst,'reload schema';
