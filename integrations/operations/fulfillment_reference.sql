-- Owner-only exact reference search over the entire shipment history, in US Eastern calendar dates.
create index fulfillment_reference_lookup on public.shipments(owner_id,lower(btrim(sender->>'reference')),created_at desc);
create function fulfillment_private.reference_search(p_reference text,p_start date,p_end date,p_postal text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); ref text:=lower(btrim(p_reference)); zip text:=btrim(coalesce(p_postal,''));
begin
 if who is null then raise exception 'Sign in required'; end if;
 if ref is null or char_length(ref) not between 1 and 300 or p_start is null or p_end is null or
  p_start>p_end or not isfinite(p_start) or not isfinite(p_end) or (zip<>'' and zip !~ '^[0-9]{5}(-[0-9]{4})?$') then raise exception 'Check your reference, dates and ZIP code.';end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc),'[]') from (
   select s.tracking_number,s.created_at,s.status from public.shipments s
   where s.owner_id=who and lower(btrim(s.sender->>'reference'))=ref
    and s.created_at>=(p_start::timestamp at time zone 'America/New_York')
    and s.created_at<((p_end+1)::timestamp at time zone 'America/New_York')
    and (zip='' or left(s.recipient->>'postal_code',length(zip))=zip)
   order by s.created_at desc,s.id limit 51) x);
end $$;
create index fulfillment_revision_actor on fulfillment_private.revisions(actor_id);

-- Invoker wrappers for PostgREST. Private workers do the role/ownership checks.
revoke all on function fulfillment_private.reference_search(text,date,date,text) from public, anon, authenticated;
grant execute on function fulfillment_private.reference_search(text,date,date,text) to authenticated;
create function public.fulfillment_reference_search(p_reference text,p_start date,p_end date,p_postal text) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.reference_search(p_reference,p_start,p_end,p_postal) $$;
revoke all on function public.fulfillment_reference_search(text,date,date,text) from public, anon, authenticated;
grant execute on function public.fulfillment_reference_search(text,date,date,text) to authenticated;

notify pgrst,'reload schema';
