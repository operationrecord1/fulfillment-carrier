-- The scheduled pickup and the party expected to answer are independent.
-- No history or appointment is rewritten. Use the latest existing reply index.
create function fulfillment_private.reply_due(p_thread uuid,p_state text)
returns boolean language sql stable security invoker set search_path='' as $$
 select case when p_state='open' then true when p_state='confirmed' then
   coalesce((select not r.from_team from fulfillment_private.desk_replies r
     where r.thread_id=p_thread order by r.created_at desc,r.id desc limit 1),false)
   else false end
$$;
revoke all on function fulfillment_private.reply_due(uuid,text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION fulfillment_private.service_desk(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   select t1.id,t1.owner_id,t1.topic,t1.category,t1.tracking,t1.preferred_day,t1.preferred_window,t1.time_zone,t1.updated_at,t1.state,t1.rev,t1.trial,
    fulfillment_private.reply_due(t1.id,t1.state) as needs_reply
   from fulfillment_private.desk_threads t1
   where (admin_mode or t1.owner_id=who) and t1.trial=is_trial
  ), picked as (
    select * from scoped s where
      (mode='all' or (mode='pending' and s.needs_reply) or (mode='active' and s.state in ('open','responded','confirmed')) or (mode='pickups' and s.category='pickup') or (mode='closed' and s.state in ('cancelled','resolved','declined','collected')))
      and (q='' or strpos(lower(concat_ws(' ',s.topic,s.tracking,s.category,left(s.id::text,8))),q)>0)
  ) select jsonb_build_object('items',(select coalesce(jsonb_agg(to_jsonb(z)-'owner_id' order by z.updated_at desc,z.id),'[]') from (select * from picked order by updated_at desc,id limit 20 offset off) z),
    'total',(select count(*) from picked),'open',(select count(*) from scoped where needs_reply),
    'confirmed',(select count(*) from scoped where category='pickup' and state='confirmed'),
    'pending_pickups',(select count(*) from scoped where category='pickup' and needs_reply)) into result;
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
       if not exists(select 1 from public.shipments s where s.tracking_number=t.tracking and s.owner_id=t.owner_id and s.is_test=is_trial and s.status='label_created') or
          ((t.preferred_day+case when t.preferred_window='am' then time '12:00' else time '17:00' end)
            at time zone t.time_zone)<=clock_timestamp()
          then raise exception 'The label or collection date is no longer eligible.';end if;
      end if;
      -- A plain follow-up message must never unconfirm or reschedule a window.
      if t.category='pickup' and t.state='confirmed' and new_state='responded' then
        new_state:='confirmed';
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
  return (to_jsonb(t)-'owner_id')||jsonb_build_object('messages',result,'needs_reply',fulfillment_private.reply_due(t.id,t.state),'shipment',related,'owner_email',case when admin_mode then (select email from auth.users where id=t.owner_id) else null end);
 end if;
 raise exception 'Unknown request action.';
exception when unique_violation then raise exception 'This request already exists. Check your requests before trying again.';
end $function$;

CREATE OR REPLACE FUNCTION fulfillment_private.workspace(p_ops boolean, p_search text, p_status text, p_offset integer, p_trial boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  who uuid:=auth.uid();
  q text:=lower(btrim(coalesce(p_search,'')));
  choice text:=coalesce(p_status,'');
  demo boolean; data jsonb;
begin
  if who is null or p_ops is null then raise exception 'Sign in required'; end if;
  if p_ops and public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
  if length(q)>100 or p_offset is null or p_offset not between 0 and 100000 then raise exception 'Invalid search'; end if;
  demo:=case when p_ops then coalesce(p_trial,false) else fulfillment_private.is_trial() end;

  with pool as materialized (
    select s.id,s.created_at,s.status,
      (not s.is_test and s.charge_status='pending_quote' and s.status not in ('cancelled','returned')) as needs_quote,
      t.id as pickup_id,t.state as pickup_state,fulfillment_private.reply_due(t.id,t.state) as needs_reply,t.rev,t.time_zone,t.preferred_day,t.preferred_window,
      coalesce(t.preferred_day=(statement_timestamp() at time zone t.time_zone)::date,false) as local_today,
      (t.preferred_day+case when t.preferred_window='pm' then time '12:00' else time '09:00' end) at time zone t.time_zone as begins,
      (t.preferred_day+case when t.preferred_window='am' then time '12:00' else time '17:00' end) at time zone t.time_zone as ends
    from public.shipments s
    left join fulfillment_private.desk_threads t on s.status='label_created'
      and t.tracking=s.tracking_number and t.owner_id=s.owner_id and t.trial=s.is_test
      and t.category='pickup' and t.state in ('open','responded','confirmed')
    where s.is_test=demo and (p_ops or s.owner_id=who)
      and (not demo or exists(select 1 from fulfillment_private.trial_accounts a where a.owner_id=s.owner_id))
      and (q='' or position(q in lower(concat_ws(' ',s.tracking_number,s.sender->>'name',s.recipient->>'name',
        s.sender->>'reference',s.sender->>'city',s.sender->>'region',s.sender->>'postal_code',
        s.recipient->>'city',s.recipient->>'region',s.recipient->>'postal_code',replace(s.status,'_',' '),s.service_code)))>0)
  ), filtered as (
    select *,case when choice in ('pickup_requested','pickup_confirmed','pickup_today','pickup_overdue') then begins end as planning
    from pool where choice='' or status=choice
      or (choice='moving' and status in ('picked_up','in_transit','out_for_delivery'))
      or (choice='needs_quote' and needs_quote)
      or (choice='pickup_requested' and needs_reply)
      or (choice='pickup_confirmed' and pickup_state='confirmed')
      or (choice='pickup_today' and local_today)
      or (choice='pickup_overdue' and ends<=statement_timestamp())
  ), page as (
    select f.planning, s.id,s.tracking_number,s.status,s.service_code,s.created_at,s.updated_at,s.price,s.currency,
      s.is_test,s.charge_status,f.needs_quote,
      jsonb_build_object('name',s.sender->>'name','city',s.sender->>'city','region',s.sender->>'region','reference',s.sender->>'reference') sender,
      jsonb_build_object('name',s.recipient->>'name','city',s.recipient->>'city','region',s.recipient->>'region') recipient,
      last_event.location last_location,last_event.occurred_at last_event_at,
      case when f.pickup_id is not null then jsonb_build_object(
        'id',f.pickup_id,'state',f.pickup_state,'needs_reply',f.needs_reply,'rev',f.rev,'time_zone',f.time_zone,'preferred_day',f.preferred_day,
        'preferred_window',f.preferred_window,'today',f.local_today,'elapsed',f.ends<=statement_timestamp()) end pickup,
      (select count(*) from public.delivery_photos p where p.shipment_id=s.id and p.retired_at is null) photos
    from (select * from filtered order by planning,created_at desc,id limit 25 offset p_offset) f
    join public.shipments s on s.id=f.id
    left join lateral (select e.location,e.occurred_at from public.tracking_events e where e.shipment_id=s.id
      and e.superseded_at is null order by e.occurred_at desc,e.recorded_at desc,e.id desc limit 1) last_event on true
  )
  select jsonb_build_object('total',(select count(*) from filtered),'trial',demo,
    'counts',(select jsonb_build_object('all',count(*),'label_created',count(*) filter(where status='label_created'),
      'moving',count(*) filter(where status in ('picked_up','in_transit','out_for_delivery')),
      'delivered',count(*) filter(where status='delivered'),'exception',count(*) filter(where status='exception'),
      'needs_quote',count(*) filter(where needs_quote),'pickup_requested',count(*) filter(where needs_reply),
      'pickup_today',count(*) filter(where local_today),'pickup_confirmed',count(*) filter(where pickup_state='confirmed'),
      'pickup_overdue',count(*) filter(where ends<=statement_timestamp())) from pool),
    'items',(select coalesce(jsonb_agg(to_jsonb(page)-'planning' order by planning,created_at desc,id),'[]'::jsonb) from page))
    into data;
  return data;
end $function$;

CREATE OR REPLACE FUNCTION fulfillment_private.account_summary(p_ops boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare who uuid:=auth.uid(); trial_scope boolean; summary jsonb; tasks bigint;
begin
 if who is null or p_ops is null then raise exception 'Sign in required.';end if;
 if p_ops and public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required.';end if;
 trial_scope:=not p_ops and fulfillment_private.is_trial();
 select jsonb_build_object(
  'ready',count(*) filter(where s.status='label_created'),
  'moving',count(*) filter(where s.status in ('picked_up','in_transit','out_for_delivery')),
  'delivered',count(*) filter(where s.status='delivered'),
  'exception',count(*) filter(where s.status='exception')
 ) into summary from public.shipments s where (p_ops or s.owner_id=who) and s.is_test=trial_scope;
 select count(*) into tasks from fulfillment_private.desk_threads t
 where t.trial=trial_scope and ((p_ops and fulfillment_private.reply_due(t.id,t.state)) or
   (not p_ops and t.owner_id=who and t.state in ('open','responded','confirmed')));
 return summary||jsonb_build_object('requests',tasks,'scope',case when p_ops then 'operations' when trial_scope then 'trial' else 'owner' end);
end $function$;

-- CREATE OR REPLACE preserves the existing execution grants for the three private entry points.
notify pgrst,'reload schema';
