-- Customer support and collection planning share a thread. They never write scans.
create table fulfillment_private.desk_threads (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users on delete cascade,
 trial boolean not null,
 category text not null check(category in ('pickup','redelivery','change','claim','missing','returns','billing','coverage','contents','business','other')),
 topic text not null check(length(topic) between 3 and 110),
 tracking text check(tracking ~ '^F[A-F0-9]{20}$'),
 preferred_day date,
 preferred_window text,
 time_zone text,
 state text not null default 'open' check(state in ('open','responded','confirmed','declined','resolved','cancelled','collected')),
 rev integer not null default 1,
 updated_at timestamptz not null default clock_timestamp(),
 created_at timestamptz not null default clock_timestamp()
);
create index desk_threads_by_owner on fulfillment_private.desk_threads(owner_id,updated_at desc,id);
create index desk_threads_inbox on fulfillment_private.desk_threads(trial,updated_at desc,id);
create unique index desk_active_pickup on fulfillment_private.desk_threads(tracking)
 where category='pickup' and state in ('open','responded','confirmed');
create table fulfillment_private.desk_replies (
 id uuid primary key,
 thread_id uuid not null references fulfillment_private.desk_threads on delete cascade,
 actor uuid references auth.users on delete set null,
 from_team boolean not null,
 body text not null check(length(body) between 1 and 2000),
 new_state text not null,
 created_at timestamptz not null default clock_timestamp()
);
create index desk_replies_thread on fulfillment_private.desk_replies(thread_id,created_at,id);
alter table fulfillment_private.desk_threads enable row level security;
alter table fulfillment_private.desk_replies enable row level security;
revoke all on fulfillment_private.desk_threads,fulfillment_private.desk_replies from public,anon,authenticated;

create or replace function fulfillment_private.notify_desk() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform realtime.send('{"refresh":true}'::jsonb,'desk_changed','fulfillment-owner:'||new.owner_id::text,true);
 perform realtime.send('{"refresh":true}'::jsonb,'desk_changed','fulfillment-ops',true);
 return new;
exception when others then
 raise warning 'Service request refresh delayed, SQLSTATE %',sqlstate;return new;
end$$;
revoke all on function fulfillment_private.notify_desk() from public,anon,authenticated;
create trigger fulfillment_desk_broadcast after insert or update on fulfillment_private.desk_threads
 for each row execute function fulfillment_private.notify_desk();

-- Close the collection request when the parcel leaves the awaiting-pickup state.
create or replace function fulfillment_private.finish_collection() returns trigger language plpgsql security definer set search_path='' as $$
declare dest text:=case when new.status='cancelled' then 'cancelled' when new.status='picked_up' then 'collected' else 'resolved' end;
begin
 with changed as (
   update fulfillment_private.desk_threads set state=dest,updated_at=clock_timestamp(),rev=rev+1
   where tracking=new.tracking_number and category='pickup' and state in ('open','responded','confirmed') returning id
 )
 insert into fulfillment_private.desk_replies(id,thread_id,actor,from_team,body,new_state)
 select gen_random_uuid(),id,null,true,case dest when 'cancelled' then 'The sender or carrier cancelled the label. This pickup request is closed.'
 when 'collected' then 'A pickup was recorded. Follow the shipment in tracking.' else 'The shipment status changed. See tracking for details.' end,dest from changed;
 return new;
end $$;
revoke all on function fulfillment_private.finish_collection() from public,anon,authenticated;
create trigger fulfillment_close_pickup after update of status on public.shipments
 for each row when(old.status='label_created' and new.status<>'label_created') execute function fulfillment_private.finish_collection();

create or replace function fulfillment_private.service_desk(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); admin_mode boolean:=coalesce((p_data->>'admin')::boolean,false);is_trial boolean;
 kind text:=p_data->>'category'; title text:=btrim(p_data->>'topic');msg text:=btrim(p_data->>'message');
 code text:=nullif(upper(btrim(p_data->>'tracking')),'');thread uuid:=(p_data->>'id')::uuid;
 receipt uuid:=(p_data->>'receipt')::uuid; t fulfillment_private.desk_threads;
 d date; preference text; tz text; local_now timestamp; new_state text:=p_data->>'state'; related uuid;
 result jsonb; q text:=lower(left(btrim(coalesce(p_data->>'search','')),100));off integer:=greatest(coalesce((p_data->>'offset')::integer,0),0);
 mode text:=coalesce(p_data->>'filter','all'); response_id uuid; lastrev int;
begin
 if who is null or not exists(select 1 from auth.users where id=who and email_confirmed_at is not null) then raise exception 'Sign in to a verified account.';end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>12000 then raise exception 'Review your request.';end if;
 if admin_mode and public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required.' using errcode='42501';end if;
 is_trial:=case when admin_mode then coalesce((p_data->>'trial')::boolean,false) else fulfillment_private.is_trial() end;

 if p_action='list' then
  with scoped as (
   select t1.id,t1.owner_id,t1.topic,t1.category,t1.tracking,t1.preferred_day,t1.preferred_window,t1.time_zone,t1.updated_at,t1.state,t1.rev,t1.trial
   from fulfillment_private.desk_threads t1
   where (admin_mode or t1.owner_id=who) and t1.trial=is_trial
  ), picked as (
    select * from scoped s where
      (mode='all' or (mode='pending' and s.state='open') or (mode='active' and s.state in ('open','responded','confirmed')) or (mode='pickups' and s.category='pickup') or (mode='closed' and s.state in ('cancelled','resolved','declined','collected')))
      and (q='' or strpos(lower(concat_ws(' ',s.topic,s.tracking,s.category,left(s.id::text,8))),q)>0)
  ) select jsonb_build_object('items',(select coalesce(jsonb_agg(to_jsonb(z)-'owner_id' order by z.updated_at desc,z.id),'[]') from (select * from picked order by updated_at desc,id limit 20 offset off) z),
    'total',(select count(*) from picked),'open',(select count(*) from scoped where state='open'),
    'confirmed',(select count(*) from scoped where category='pickup' and state='confirmed'),
    'pending_pickups',(select count(*) from scoped where category='pickup' and state='open')) into result;
  return result;
 elsif p_action='eligible' and not admin_mode then
  select coalesce(jsonb_agg(to_jsonb(z) order by z.created_at desc),'[]') into result from (
    select s.tracking_number,s.created_at,s.sender->>'city' as city,s.sender->>'region' as region,s.recipient->>'city' as destination
    from public.shipments s where s.owner_id=who and s.is_test=is_trial and s.status='label_created'
    and not exists(select 1 from fulfillment_private.desk_threads s1 where s1.tracking=s.tracking_number and s1.category='pickup' and s1.state in ('open','responded','confirmed'))
    order by s.created_at desc limit 100) z;
  return result;
 elsif p_action='create' and not admin_mode then
  if thread is null or coalesce(kind,'') not in ('pickup','redelivery','change','claim','missing','returns','billing','coverage','contents','business','other') then raise exception 'Choose a valid request type.';end if;
  perform pg_advisory_xact_lock(hashtextextended('desk:'||who::text,0));
  if exists(select 1 from fulfillment_private.desk_threads r where r.id=thread and r.owner_id=who and r.trial=is_trial) then return jsonb_build_object('id',thread);end if;
  if (select count(*) from fulfillment_private.desk_threads where owner_id=who and created_at>now()-interval '1 hour')>=50 then raise exception 'Too many new requests. Please wait and try again.';end if;
  if coalesce(length(title),0) not between 3 and 110 or coalesce(length(msg),0) not between 1 and 2000 then raise exception 'Add a subject and a message of up to 2,000 characters.';end if;
  if code is not null and code !~ '^F[A-F0-9]{20}$' then raise exception 'Check your tracking number.';end if;
  if kind in ('pickup','redelivery','change','claim','missing') and code is null then raise exception 'Enter a tracking number for this request.';end if;
  if kind='pickup' then
    select s.id into related from public.shipments s where s.owner_id=who and s.tracking_number=code and s.status='label_created' and s.is_test=is_trial for update;
    if related is null then raise exception 'Choose an active label that belongs to your account and is waiting for pickup.';end if;
    if exists(select 1 from fulfillment_private.desk_threads r where r.tracking=code and r.category='pickup' and r.state in ('open','responded','confirmed')) then raise exception 'An active pickup already exists for this shipment. Open Service requests to follow up.';end if;
    d:=(p_data->>'day')::date; preference:=p_data->>'window';tz:=p_data->>'zone';
    if coalesce(tz,'') not in ('America/New_York','America/Chicago','America/Denver','America/Phoenix','America/Los_Angeles','America/Anchorage','America/Adak','Pacific/Honolulu','America/Indiana/Indianapolis','America/Boise') then raise exception 'Select the time zone at the pickup address.';end if;
    local_now:=clock_timestamp() at time zone tz;
    if d is null or d<=local_now::date or d>local_now::date+30 or coalesce(preference,'') not in ('am','pm','day') then raise exception 'Choose a pickup window within the next 30 days, starting tomorrow at the pickup location.';end if;
  end if;
  insert into fulfillment_private.desk_threads(id,owner_id,trial,category,topic,tracking,preferred_day,preferred_window,time_zone)
  values(thread,who,is_trial,kind,title,code,d,preference,tz);
  insert into fulfillment_private.desk_replies(id,thread_id,actor,from_team,body,new_state) values(thread,thread,who,false,msg,'open');
  return jsonb_build_object('id',thread);
 elsif p_action in ('read','reply') then
  if p_action='reply' then
    -- Always take the parcel lock before the request lock to match shipment status updates.
    select r.tracking into code from fulfillment_private.desk_threads r
      where r.id=thread and (admin_mode or r.owner_id=who) and r.trial=is_trial and r.category='pickup';
    if code is not null then perform 1 from public.shipments s where s.tracking_number=code and s.is_test=is_trial for share;end if;
    select * into t from fulfillment_private.desk_threads r where r.id=thread and (admin_mode or r.owner_id=who) and r.trial=is_trial for update;
  else
    select * into t from fulfillment_private.desk_threads r where r.id=thread and (admin_mode or r.owner_id=who) and r.trial=is_trial;
  end if;
  if t.id is null then raise exception 'Request unavailable.';end if;
  if p_action='reply' then
    if receipt is null or coalesce(length(msg),0) not between 1 and 2000 then raise exception 'Add a reply of up to 2,000 characters.';end if;
    if exists(select 1 from fulfillment_private.desk_replies r where r.id=receipt and r.thread_id=thread and r.actor=who and r.from_team=admin_mode) then return jsonb_build_object('id',thread);end if;
    if (p_data->>'rev')::int is distinct from t.rev then raise exception 'A new update arrived. Check the thread and try again.';end if;
    if t.state in ('cancelled','resolved','declined','collected') then raise exception 'This request is closed. Start a new request.';end if;
    if admin_mode then
      if coalesce(new_state,'') not in ('responded','resolved','declined','confirmed','cancelled') or (new_state='confirmed' and t.category<>'pickup') then raise exception 'Check the reply status.';end if;
      if t.category='pickup' and new_state='confirmed' then
       if not exists(select 1 from public.shipments s where s.tracking_number=t.tracking and s.owner_id=t.owner_id and s.is_test=is_trial and s.status='label_created') or t.preferred_day < (now() at time zone t.time_zone)::date
          then raise exception 'The label or collection date is no longer eligible.';end if;
      end if;
    else
      if coalesce(new_state,'') not in ('open','cancelled') then raise exception 'Only the carrier may confirm a request.';end if;
      if t.state='confirmed' and new_state='open' then new_state:='confirmed';end if;
    end if;
    if (select count(*) from fulfillment_private.desk_replies where actor=who and created_at>now()-interval '1 minute')>=30 then raise exception 'Please wait a minute before sending another reply.';end if;
    insert into fulfillment_private.desk_replies(id,thread_id,actor,from_team,body,new_state) values(receipt,thread,who,admin_mode,msg,new_state);
    update fulfillment_private.desk_threads set state=new_state,updated_at=clock_timestamp(),rev=rev+1 where id=thread;
    return jsonb_build_object('id',thread);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('team',r.from_team,'automated',r.actor is null,'text',r.body,'state',r.new_state,'date',r.created_at) order by r.created_at,r.id),'[]')
    into result from fulfillment_private.desk_replies r where r.thread_id=thread;
  select s.id into related from public.shipments s where s.tracking_number=t.tracking and s.is_test=t.trial and (s.owner_id=who or admin_mode);
  return (to_jsonb(t)-'owner_id')||jsonb_build_object('messages',result,'shipment',related,'owner_email',case when admin_mode then (select email from auth.users where id=t.owner_id) else null end);
 end if;
 raise exception 'Unknown request action.';
exception when unique_violation then raise exception 'This request already exists. Check your requests before trying again.';
end $$;
revoke all on function fulfillment_private.service_desk(text,jsonb) from public,anon,authenticated;
grant execute on function fulfillment_private.service_desk(text,jsonb) to authenticated;
create or replace function public.fulfillment_service_desk(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
select fulfillment_private.service_desk(p_action,p_data) $$;
revoke all on function public.fulfillment_service_desk(text,jsonb) from public,anon,authenticated;
grant execute on function public.fulfillment_service_desk(text,jsonb) to authenticated;
notify pgrst,'reload schema';
