-- Set qa.customer to a verified trial-user UUID within the test session.
begin;
set local plpgsql.check_asserts=on;
-- This entire script is rolled back, with no external fulfillment or delivery.
do $label_changes$
declare
 c uuid:=current_setting('qa.customer')::uuid;
 a uuid:=(select user_id from public.operators where role='admin' limit 1);
 origin jsonb:='{"name":"Sample sender","city":"Brooklyn","region":"NY","phone":"2125550103","country":"United States","postal_code":"11201","address":"101 Example Road","email":"test@example.com"}';
 dest jsonb:=origin||'{"name":"Sample Recipient","address":"2 Sample Ave","reference":"Trial","email":"customer@example.com"}';
 key uuid:=gen_random_uuid(); r jsonb; sid uuid; num text; original uuid; created timestamptz; stamp timestamptz; next_id uuid; processed timestamptz; patch jsonb; result jsonb; before_utc timestamptz;
begin
 assert c is not null and a is not null and c<>a;
 insert into fulfillment_private.trial_accounts(owner_id) values(c) on conflict do nothing;
 perform set_config('request.jwt.claim.sub',c::text,true);
 r:=public.fulfillment_book(origin,dest,1,12,18,10,'standard',gen_random_uuid(),false);
 sid:=(r->>'id')::uuid; num:=r->>'tracking_number'; stamp:=(r->>'updated_at')::timestamptz;
 select id,occurred_at into original,created from public.tracking_events where shipment_id=sid;
 begin
   perform public.fulfillment_amend_label(sid,original,stamp,'{}','{"name":"Customer change"}','No access',key);
   raise exception 'Customer edit was allowed';
 exception when others then if sqlerrm not like 'Administrator access required%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 foreach patch in array array['{"postal_code":"123"}'::jsonb,'{"name":""}','{"region":"ZZ"}','{"country":"Unknown"}','{"phone":"4"}','{"email":"malformed"}','{"weight":"15"}','{"sender":null}','{"city":true}','{"reference":"11-11111-22222"}','{"address":" "}','{}'] loop
  begin
    perform public.fulfillment_amend_label(sid,original,stamp,patch,'{}','Negative check',gen_random_uuid());
    raise exception 'unexpectedly succeeded %',patch;
  exception when others then if sqlerrm like 'unexpectedly succeeded%' then raise;end if;end;
 end loop;
 result:=public.fulfillment_amend_label(sid,original,stamp,'{"city":"New York","postal_code":"10001","reference":"Trial corrected"}','{"address2":"Studio 1"}','Trial label correction',key);
 next_id:=(result->>'event')::uuid;
 assert next_id is not null and next_id<>original and jsonb_array_length(result->'fields')=4;
 assert (public.fulfillment_amend_label(sid,original,stamp,'{"city":"New York","postal_code":"10001","reference":"Trial corrected"}','{"address2":"Studio 1"}','Trial label correction',key)->>'replayed')::boolean;
 r:=public.fulfillment_shipment(sid);
 assert (r#>>'{history,0,occurred_at}')::timestamptz=created;
 assert r->>'tracking_number'=num and r#>>'{sender,reference}'='Trial corrected' and r#>>'{recipient,address2}'='Studio 1';
 assert r#>>'{history,0,location}'='New York, NY' and jsonb_array_length(r->'history')=1;
 assert public.fulfillment_track(num)::text not like '%Studio 1%';
 assert jsonb_array_length(public.fulfillment_revision_log(sid)#>'{0,fields}')=4;
 begin
  perform public.fulfillment_amend_label(sid,original,stamp,'{}','{"address2":"Studio 2"}','Edited twice',gen_random_uuid());
  raise exception 'missed version conflict';
 exception when others then if sqlerrm not like 'Shipment changed%' then raise;end if;end;
 before_utc:=clock_timestamp();
 perform public.fulfillment_submit_event(sid,'picked_up','New York, NY','Example pickup',gen_random_uuid(),'label_created',null,null,next_id,null,false,null);
 select id,occurred_at into next_id,processed from public.tracking_events where shipment_id=sid and status='picked_up';
 assert processed is not null and processed>=created and processed<=clock_timestamp();
 begin
  perform public.fulfillment_amend_label(sid,next_id,(select updated_at from public.shipments where id=sid),'{}','{"city":"Queens"}','After pickup',gen_random_uuid());
  raise exception 'changed recipient after pickup';
 exception when others then if sqlerrm not like 'Only uncollected%' then raise;end if;end;
end $label_changes$;
rollback;
