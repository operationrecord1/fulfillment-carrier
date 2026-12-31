-- Only verified administrators can correct an uncollected label. The original
-- event, tracking number and creation time are preserved. A lock and two
-- expected-version checks protect against an intervening pickup or quote.
create function fulfillment_private.amend_label(p_shipment uuid,p_last uuid,p_updated_at timestamptz,
 p_sender jsonb,p_recipient jsonb,p_reason text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.shipments; original public.tracking_events; changed public.tracking_events;
 patch jsonb; previous jsonb; party text; field text; value text; display_key text;
 delta jsonb:='{}'::jsonb; old_values jsonb:='{}'::jsonb; new_values jsonb:='{}'::jsonb;
 destination text; result jsonb; edited timestamptz; view_names text[]:=array[]::text[];
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 if p_request_id is null or char_length(btrim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'Explain this label correction in 3–300 characters.'; end if;
 select * into s from public.shipments where id=p_shipment for update;
 if not found then raise exception 'Shipment not found.'; end if;
 if exists(select 1 from fulfillment_private.revisions r where r.request_id=p_request_id and r.shipment_id=s.id and r.actor_id=auth.uid() and r.action='edit'
   and r.before_state ? 'label_changes' and r.before_state->>'event'=p_last::text) then
  return jsonb_build_object('replayed',true,'status',s.status);
 end if;
 if s.status is distinct from 'label_created' or exists(select 1 from public.tracking_events where shipment_id=s.id and status<>'label_created') then
   raise exception 'Only uncollected, original labels can be corrected. Review the activity history.';
 end if;
 if exists(select 1 from public.ebay_submissions where shipment_id=s.id) or exists(select 1 from public.ebay_package_observations where shipment_id=s.id) then
   raise exception 'This label already has a marketplace record. Verify the order mapping before requesting a change.';
 end if;
 select * into original from public.tracking_events where shipment_id=s.id and superseded_at is null and status='label_created';
 if not found or p_last is distinct from original.id or p_updated_at is distinct from s.updated_at then raise exception 'Shipment changed. Reload the details and check the latest label.'; end if;
 foreach party in array array['sender','recipient'] loop
   patch:=case when party='sender' then p_sender else p_recipient end;
   previous:=case when party='sender' then s.sender else s.recipient end;
   if patch is null or jsonb_typeof(patch)<>'object' or octet_length(patch::text)>12000 then raise exception 'Check both addresses.'; end if;
   delta:='{}'::jsonb;
   for field,value in select key,btrim(j.value) from jsonb_each_text(patch) j loop
    if not (field in ('name','contact_name','address','address2','city','region','postal_code','phone','email') or (party='sender' and field in ('reference','delivery_instructions'))) or jsonb_typeof(patch->field)<>'string' then raise exception 'Unknown or invalid label field.'; end if;
    if length(value)>(case when field='delivery_instructions' then 500 when field='city' then 100 else 300 end) then raise exception 'Field too long. Check the label details.'; end if;
    if coalesce(previous->>field,'') is distinct from value then
      if field='reference' and (coalesce(previous->>'reference','') ~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$' or value ~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$') then raise exception 'Marketplace order numbers cannot be changed in this form.'; end if;
      if s.price is not null and field in ('address','address2','city','region','postal_code') then raise exception 'A charge has already been quoted. Review the rate and create a new label for a different address.';end if;
      display_key:=party||'.'||field;
      view_names:=array_append(view_names,display_key);
      delta:=delta||jsonb_build_object(field,value);
      old_values:=old_values||jsonb_build_object(display_key,previous->field);
      new_values:=new_values||jsonb_build_object(display_key,value);
    end if;
   end loop;
   previous:=previous||delta;
   foreach field in array array['name','address','city','phone','region','postal_code'] loop
    if nullif(btrim(previous->>field),'') is null then raise exception 'Name, street, city, phone, state and ZIP are required for both addresses.'; end if;
   end loop;
   if previous->>'country' is distinct from 'United States' or previous->>'region' !~ '^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$' or previous->>'postal_code' !~ '^[0-9]{5}(-[0-9]{4})?$' then raise exception 'Check the US state and ZIP code.'; end if;
   if delta ? 'phone' and regexp_replace(regexp_replace(previous->>'phone','\s*(x|ext\.?)\s*[0-9]+\s*$','','i'),'[^0-9]','','g') !~ '^1?[0-9]{10}$' then raise exception 'Enter a 10-digit US phone number.';end if;
   if delta ? 'email' and (party='sender' or previous->>'email'<>'') and previous->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address.';end if;
   if octet_length(previous::text)>12000 then raise exception 'Address too long.';end if;
   if party='sender' then s.sender:=previous;else s.recipient:=previous;end if;
 end loop;
 if cardinality(view_names)=0 then raise exception 'Change at least one field before saving.'; end if;
 destination:=concat_ws(', ',s.sender->>'city',s.sender->>'region');
 edited:=clock_timestamp();
 update public.tracking_events set superseded_at=edited where id=original.id;
 insert into public.tracking_events(shipment_id,status,location,public_note,actor_id,occurred_at,recorded_at,request_id)
 values(s.id,'label_created',destination,original.public_note,auth.uid(),original.occurred_at,edited,p_request_id) returning * into changed;
 update public.shipments set sender=s.sender,recipient=s.recipient,updated_at=edited where id=s.id;
 result:=jsonb_build_object('event',changed.id,'status','label_created','fields',view_names);
 insert into fulfillment_private.revisions(shipment_id,action,actor_id,reason,before_state,after_state,request_id)
 values(s.id,'edit',auth.uid(),btrim(p_reason),jsonb_build_object('status',original.status,'event',original.id,'label_changes',old_values),result||jsonb_build_object('label_changes',new_values),p_request_id);
 return result;
end $$;

-- Keep label corrections private. Show only changed field names in the activity log.
-- A null occurrence time on a new event means the current server time.
CREATE OR REPLACE FUNCTION fulfillment_private.revision_log(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') from (
   select r.id,r.action, r.after_state->'fields' as fields,r.changed_at,r.reason,r.before_state->>'status' as old_status,r.after_state->>'status' as new_status,
     coalesce(nullif(left(u.raw_user_meta_data->>'full_name',80),''), 'Administrator') as reviewer,
     jsonb_array_length(coalesce(r.before_state->'withdrawn','[]'::jsonb)) as affected,
     e.location as old_location,e.occurred_at as old_time,e.public_note as old_note,e.delivery_method as old_method
   from fulfillment_private.revisions r left join auth.users u on u.id=r.actor_id
   left join public.tracking_events e on e.id=(r.before_state->>'event')::uuid and e.shipment_id=r.shipment_id
   where r.shipment_id=p_shipment order by r.id desc limit 100) x);
end $function$;
CREATE OR REPLACE FUNCTION fulfillment_private.submit_event(p_shipment uuid, p_status text, p_location text, p_note text, p_request_id uuid, p_expected_status text, p_occurred_at timestamp with time zone, p_delivery_method text, p_previous_id uuid, p_upload text, p_publish boolean, p_proof_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare res jsonb; scan_id uuid;
begin
 if public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
 if p_upload is not null and (p_status<>'delivered' or p_proof_request is null) then raise exception 'Delivery is required for a proof photo.'; end if;
 res:=fulfillment_private.save_scan(p_shipment,p_status,p_location,p_note,p_request_id,p_expected_status,coalesce(p_occurred_at,clock_timestamp()),p_delivery_method,p_previous_id);
 if p_upload is not null then
  select id into scan_id from public.tracking_events where shipment_id=p_shipment and request_id=p_request_id and superseded_at is null;
  perform fulfillment_private.proof_change(p_shipment,'attach',null,p_upload,p_publish,'Delivery photo attached at delivery',p_proof_request,scan_id);
 end if;
 return jsonb_build_object('status',res->>'status','tracking_number',res->>'tracking_number');
end $function$;

-- Invoker wrappers for PostgREST. Private workers do the role/ownership checks.
revoke all on function fulfillment_private.amend_label(uuid,uuid,timestamptz,jsonb,jsonb,text,uuid) from public, anon, authenticated;
grant execute on function fulfillment_private.amend_label(uuid,uuid,timestamptz,jsonb,jsonb,text,uuid) to authenticated;
create function public.fulfillment_amend_label(p_shipment uuid,p_last uuid,p_updated_at timestamptz,
 p_sender jsonb,p_recipient jsonb,p_reason text,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.amend_label(p_shipment,p_last,p_updated_at,p_sender,p_recipient,p_reason,p_request_id) $$;
revoke all on function public.fulfillment_amend_label(uuid,uuid,timestamptz,jsonb,jsonb,text,uuid) from public, anon, authenticated;
grant execute on function public.fulfillment_amend_label(uuid,uuid,timestamptz,jsonb,jsonb,text,uuid) to authenticated;

notify pgrst,'reload schema';
