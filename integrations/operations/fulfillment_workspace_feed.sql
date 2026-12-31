-- Concurrent owner/admin screens receive a private invalidation without any customer details.
create policy fulfillment_dashboard_feed on realtime.messages for select to authenticated
using (extension='broadcast' and ((select realtime.topic())='fulfillment-owner:'||(select auth.uid())::text
  or ((select realtime.topic())='fulfillment-ops' and (select public.fulfillment_operator_role())='admin')));
create function fulfillment_private.notify_workspace() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform realtime.send('{"refresh":true}'::jsonb,'workspace_changed','fulfillment-owner:'||new.owner_id::text,true);
  perform realtime.send('{"refresh":true}'::jsonb,'workspace_changed','fulfillment-ops',true);
  return new;
exception when others then
  raise warning 'Shipment list signal unavailable, SQLSTATE %',sqlstate;return new;
end $$;
revoke all on function fulfillment_private.notify_workspace() from public,anon,authenticated;
create trigger fulfillment_dashboard_broadcast after insert or update of status,updated_at on public.shipments
for each row execute function fulfillment_private.notify_workspace();

-- Single read interface for the tracking page. Signed-in owners can open their private proofs.
create function fulfillment_private.member_proof(p_tracking text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.shipments;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into s from public.shipments where tracking_number=upper(btrim(p_tracking))
   and status='delivered' and (owner_id=auth.uid() or public.fulfillment_operator_role()='admin');
 if not found then return public.fulfillment_public_delivery_photos(p_tracking); end if;
 return public.fulfillment_delivery_photos(s.id);
end $$;
-- If a proof was selected, save it in the same transaction as the new event.
create function fulfillment_private.submit_event(p_shipment uuid,p_status text,p_location text,p_note text,p_request_id uuid,p_expected_status text,
 p_occurred_at timestamptz,p_delivery_method text,p_previous_id uuid,p_upload text,p_publish boolean,p_proof_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare res jsonb; scan_id uuid;
begin
 if public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 if p_upload is not null and (p_status<>'delivered' or p_proof_request is null) then raise exception 'Delivery is required for a proof photo.'; end if;
 res:=fulfillment_private.save_scan(p_shipment,p_status,p_location,p_note,p_request_id,p_expected_status,p_occurred_at,p_delivery_method,p_previous_id);
 if p_upload is not null then
  select id into scan_id from public.tracking_events where shipment_id=p_shipment and request_id=p_request_id and superseded_at is null;
  perform fulfillment_private.proof_change(p_shipment,'attach',null,p_upload,p_publish,'Delivery photo attached at delivery',p_proof_request,scan_id);
 end if;
 return jsonb_build_object('status',res->>'status','tracking_number',res->>'tracking_number');
end $$;

-- Invoker wrappers for PostgREST. Private workers do the role/ownership checks.
revoke all on function fulfillment_private.member_proof(text) from public, anon, authenticated;
grant execute on function fulfillment_private.member_proof(text) to authenticated;
create function public.fulfillment_member_proof(p_tracking text) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.member_proof(p_tracking) $$;
revoke all on function public.fulfillment_member_proof(text) from public, anon, authenticated;
grant execute on function public.fulfillment_member_proof(text) to authenticated;

revoke all on function fulfillment_private.submit_event(uuid,text,text,text,uuid,text,timestamptz,text,uuid,text,boolean,uuid) from public, anon, authenticated;
grant execute on function fulfillment_private.submit_event(uuid,text,text,text,uuid,text,timestamptz,text,uuid,text,boolean,uuid) to authenticated;
create function public.fulfillment_submit_event(p_shipment uuid,p_status text,p_location text,p_note text,p_request_id uuid,p_expected_status text,
 p_occurred_at timestamptz,p_delivery_method text,p_previous_id uuid,p_upload text,p_publish boolean,p_proof_request uuid) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.submit_event(p_shipment,p_status,p_location,p_note,p_request_id,p_expected_status,p_occurred_at,p_delivery_method,p_previous_id,p_upload,p_publish,p_proof_request) $$;
revoke all on function public.fulfillment_submit_event(uuid,text,text,text,uuid,text,timestamptz,text,uuid,text,boolean,uuid) from public, anon, authenticated;
grant execute on function public.fulfillment_submit_event(uuid,text,text,text,uuid,text,timestamptz,text,uuid,text,boolean,uuid) to authenticated;

notify pgrst,'reload schema';
