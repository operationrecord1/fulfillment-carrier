-- Keep the existing owner/admin boundary, active trial allow-list and 25-row page size.
-- All pickup windows below are calculated in the timezone selected by the sender.
create or replace function fulfillment_private.workspace(
  p_ops boolean,p_search text,p_status text,p_offset integer,p_trial boolean
) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
      t.id as pickup_id,t.state as pickup_state,t.rev,t.time_zone,t.preferred_day,t.preferred_window,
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
      or (choice='pickup_requested' and pickup_state='open')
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
        'id',f.pickup_id,'state',f.pickup_state,'rev',f.rev,'time_zone',f.time_zone,'preferred_day',f.preferred_day,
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
      'needs_quote',count(*) filter(where needs_quote),'pickup_requested',count(*) filter(where pickup_state='open'),
      'pickup_today',count(*) filter(where local_today),'pickup_confirmed',count(*) filter(where pickup_state='confirmed'),
      'pickup_overdue',count(*) filter(where ends<=statement_timestamp())) from pool),
    'items',(select coalesce(jsonb_agg(to_jsonb(page)-'planning' order by planning,created_at desc,id),'[]'::jsonb) from page))
    into data;
  return data;
end $$;
revoke all on function fulfillment_private.workspace(boolean,text,text,integer,boolean) from public,anon;
grant execute on function fulfillment_private.workspace(boolean,text,text,integer,boolean) to authenticated;

-- One request for a multi-label lookup. Keep the exact single-label visibility rules.
-- Private photo paths, pickup conversations, contacts and pricing are never included.
create function public.fulfillment_track_packages(p_numbers text[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if p_numbers is null or cardinality(p_numbers) not between 1 and 25 or array_ndims(p_numbers)<>1 or
     exists(select from unnest(p_numbers) as n where n is null or n !~ '^F[0-9A-F]{20}$') then
    raise exception 'Enter 1 to 25 valid tracking numbers.';
  end if;
  with wanted as materialized (
    select distinct n from unnest(p_numbers) as x(n)
  ), snapshots as materialized (
    select n,public.fulfillment_track(n) parcel from wanted
  )
  select jsonb_agg(s.parcel order by t.pos) into result from unnest(p_numbers) with ordinality t(n,pos)
  join snapshots s using(n);
  return result;
end $$;
revoke all on function public.fulfillment_track_packages(text[]) from public,anon,authenticated;
grant execute on function public.fulfillment_track_packages(text[]) to anon,authenticated;

-- A lost HTTP response must not require a second reservation. Only the owner and key
-- together can resolve this, and no sender or recipient fields leave this function.
create function fulfillment_private.reservation_status(p_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); receipt jsonb;
begin
  if who is null or p_key is null then raise exception 'Sign in and use a valid booking request.'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended(p_key::text,0)) then
    return jsonb_build_object('state','processing');
  end if;
  select jsonb_build_object('state','found','id',s.id,'tracking_number',s.tracking_number,'is_test',s.is_test)
    into receipt from public.shipments s
    where s.owner_id=who and s.idempotency_key=p_key and s.is_test=fulfillment_private.is_trial();
  return coalesce(receipt,jsonb_build_object('state','missing'));
end $$;
revoke all on function fulfillment_private.reservation_status(uuid) from public,anon,authenticated;
grant execute on function fulfillment_private.reservation_status(uuid) to authenticated;
create function public.fulfillment_reservation_status(p_key uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select fulfillment_private.reservation_status(p_key)
$$;
revoke all on function public.fulfillment_reservation_status(uuid) from public,anon,authenticated;
grant execute on function public.fulfillment_reservation_status(uuid) to authenticated;

-- A price entered from an old admin screen cannot overwrite a newer quote or scan.
create function fulfillment_private.review_charge(p_id uuid,p_amount numeric,p_updated_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare stamp timestamptz;
begin
  if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then
    raise exception 'Administrator access required';
  end if;
  if p_amount is null or p_amount<0 or p_amount>100000 or round(p_amount,2) is distinct from p_amount then
    raise exception 'Use a USD amount with up to two decimal places.';
  end if;
  select s.updated_at into stamp from public.shipments s
    where s.id=p_id and not s.is_test and s.status not in ('returned','cancelled') for update;
  if not found or p_updated_at is null or stamp is distinct from p_updated_at then
    raise exception 'This shipment changed. Refresh and review the current price before saving.';
  end if;
  perform public.fulfillment_confirm_charge(p_id,p_amount);
end $$;
revoke all on function fulfillment_private.review_charge(uuid,numeric,timestamptz) from public,anon,authenticated;
grant execute on function fulfillment_private.review_charge(uuid,numeric,timestamptz) to authenticated;
create function public.fulfillment_review_charge(p_id uuid,p_amount numeric,p_updated_at timestamptz)
returns void language sql security invoker set search_path='' as $$
  select fulfillment_private.review_charge(p_id,p_amount,p_updated_at)
$$;
revoke all on function public.fulfillment_review_charge(uuid,numeric,timestamptz) from public,anon,authenticated;
grant execute on function public.fulfillment_review_charge(uuid,numeric,timestamptz) to authenticated;
notify pgrst,'reload schema';
