-- An account watch is an explicit bookmark. Never import browser history automatically.
create table fulfillment_private.watched_shipments(
  user_id uuid not null references auth.users(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (user_id,shipment_id)
);
alter table fulfillment_private.watched_shipments enable row level security;
revoke all on table fulfillment_private.watched_shipments from public,anon,authenticated;
create index fulfillment_watch_shipments on fulfillment_private.watched_shipments(shipment_id);
create policy own_bookmarks on fulfillment_private.watched_shipments for select to authenticated
 using(user_id=(select auth.uid()));

create function fulfillment_private.watchlist()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
 if who is null then raise exception 'Sign in required';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'tracking_number',s.tracking_number,'status',s.status,'updated_at',s.updated_at,'is_test',s.is_test
 ) order by w.added_at desc,s.id),'[]'::jsonb)
 from fulfillment_private.watched_shipments w join public.shipments s on s.id=w.shipment_id
 where w.user_id=who and (not s.is_test or s.owner_id=who or public.fulfillment_operator_role()='admin'));
end$$;
create function fulfillment_private.set_watch(p_tracking text,p_watch boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); parcel uuid;code text:=upper(btrim(p_tracking)); modified boolean:=false;
begin
 if who is null then raise exception 'Sign in required';end if;
 if p_watch is null or code is null or code !~ '^F[0-9A-F]{20}$' then raise exception 'Check the tracking number.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('watch/'||who::text,0));
 if p_watch then
   select id into parcel from public.shipments s where s.tracking_number=code
    and (not s.is_test or s.owner_id=who or public.fulfillment_operator_role()='admin');
   if not found then raise exception 'Shipment unavailable.';end if;
   if not exists(select from fulfillment_private.watched_shipments where user_id=who and shipment_id=parcel) then
     if (select count(*) from fulfillment_private.watched_shipments where user_id=who)>=100
       then raise exception 'Remove a saved package before adding another. The limit is 100.';end if;
     insert into fulfillment_private.watched_shipments(user_id,shipment_id) values(who,parcel) on conflict do nothing;
     modified:=found;
   end if;
 else
   delete from fulfillment_private.watched_shipments w using public.shipments s
    where w.user_id=who and w.shipment_id=s.id and s.tracking_number=code;
   modified:=found;
 end if;
 if modified then
   begin
     perform realtime.send('{"refresh":true}'::jsonb,'watchlist_changed','fulfillment-owner:'||who::text,true);
   exception when others then
     raise warning 'Watchlist refresh signal unavailable. SQLSTATE %',sqlstate;
   end;
 end if;
 return fulfillment_private.watchlist();
end$$;
revoke all on function fulfillment_private.watchlist() from public,anon,authenticated;
revoke all on function fulfillment_private.set_watch(text,boolean) from public,anon,authenticated;
grant execute on function fulfillment_private.watchlist(),fulfillment_private.set_watch(text,boolean) to authenticated;
create function public.fulfillment_watchlist()
 returns jsonb language sql stable security invoker set search_path='' as $$select fulfillment_private.watchlist()$$;
create function public.fulfillment_set_watch(p_tracking text,p_watch boolean)
 returns jsonb language sql security invoker set search_path='' as $$select fulfillment_private.set_watch(p_tracking,p_watch)$$;
revoke all on function public.fulfillment_watchlist(),public.fulfillment_set_watch(text,boolean) from public,anon,authenticated;
grant execute on function public.fulfillment_watchlist(),public.fulfillment_set_watch(text,boolean) to authenticated;
notify pgrst, 'reload schema';
