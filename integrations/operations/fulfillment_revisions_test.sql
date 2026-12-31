-- For isolated QA only. Supply a verified testing user's uuid through the qa.customer setting.
-- Never change the rollback below. No test data should persist.
begin;
set local plpgsql.check_asserts=on;
-- Isolated release checks. Run in a transaction and always roll it back.
-- p_customer must identify an existing verified QA account.
do $checks$
declare
 c uuid:=current_setting('qa.customer')::uuid;
 a uuid:=(select user_id from public.operators where role='admin' limit 1);
 dest jsonb:='{"name":"Sample Recipient","address":"2 Sample Ave","region":"NY","postal_code":"10001","phone":"2125550103","country":"United States","city":"New York"}';
 origin jsonb:=dest||'{"name":"Example sender","reference":"Trial Alpha","postal_code":"10002","address":"1 Example Street"}';
 key uuid:=gen_random_uuid(); record jsonb; parcel uuid; code text; res jsonb; rid uuid; ids uuid[]; n int:=1; dt timestamptz; newer uuid; prev text:='label_created'; nx text; ok boolean;
begin
 assert a is not null and c is not null and a<>c;
 insert into fulfillment_private.trial_accounts(owner_id) values(c) on conflict do nothing;
 perform set_config('request.jwt.claim.sub',c::text,true);
 assert public.fulfillment_is_trial();
 begin
   perform public.fulfillment_book(origin,dest,1,12,18,10,'standard',key,true);
   raise exception 'caller selected test mode';
 exception when others then if sqlerrm not like 'Test shipment creation is disabled%' then raise; end if; end;
 record:=public.fulfillment_book(origin,dest,1,12,18,10,'standard',key,false);
 assert record->>'is_test'='true' and record->>'price' is null;
 code:=record->>'tracking_number'; parcel:=(record->>'id')::uuid;
 assert code ~ '^F[A-F0-9]{20}$';
 assert public.fulfillment_book(origin,dest,1,12,18,10,'standard',key,false)->>'tracking_number'=code;
 assert public.fulfillment_track(code)->>'status'='label_created';
 assert public.fulfillment_tracking_v1(code) is null;
 assert (public.fulfillment_workspace(false,'Trial Alpha','label_created',0,false)->>'total')::int>=1;
 assert public.fulfillment_workspace(false,'never-matches-aaa','',0,false)->>'total'='0';
 ok:=false;begin perform public.fulfillment_workspace(true,'','',0,true);exception when others then ok:=sqlerrm='Administrator access required';end;assert ok;
 ok:=false;begin perform public.fulfillment_revision_log(parcel);exception when others then ok:=sqlerrm='Administrator access required';end;assert ok;
 perform set_config('request.jwt.claim.sub','',true);
 assert public.fulfillment_track(code) is null;
 perform set_config('request.jwt.claim.sub',a::text,true);
 assert public.fulfillment_workspace(true,code,'',0,false)->>'total'='0';
 assert public.fulfillment_workspace(true,code,'',0,true)->>'total'='1';
 assert public.fulfillment_workspace(true,code,'delivered',0,true)->>'total'='0';
 ids[1]:=(public.fulfillment_shipment(parcel)#>>'{history,0,id}')::uuid;
 foreach nx in array array['picked_up','in_transit','out_for_delivery','delivered'] loop
   dt:=clock_timestamp();rid:=gen_random_uuid();
   if nx='delivered' then
    ok:=false;
    begin perform public.fulfillment_submit_event(parcel,nx,'New York, NY','QA event only',rid,prev,dt,'Handed to recipient',ids[n],'does-not-exist',false,gen_random_uuid());exception when others then ok:=sqlerrm like 'Choose a new JPG%';end;
    assert ok;
    assert public.fulfillment_track(code)->>'status'='out_for_delivery';
   end if;
   res:=public.fulfillment_submit_event(parcel,nx,'New York, NY','QA event only',rid,prev,dt,'Handed to recipient',ids[n],null,false,null);
   assert res->>'status'=nx;
   res:=public.fulfillment_save_scan(parcel,nx,'New York, NY','QA event only',rid,prev,dt,'Handed to recipient',ids[n]);
   n:=n+1;ids[n]:=(public.fulfillment_shipment(parcel)#>>'{history,-1,id}')::uuid;
   assert jsonb_array_length(public.fulfillment_track(code)->'events')=n;
   prev:=nx;
 end loop;
 ok:=false;begin perform public.fulfillment_correct_event(parcel,ids[1],ids[5],'withdraw','Cannot withdraw label',gen_random_uuid(),null,null,null,null);exception when others then ok:=sqlerrm like 'The original label%';end;assert ok;
 ok:=false;begin perform public.fulfillment_correct_event(parcel,ids[3],ids[5],'edit','Future event',gen_random_uuid(),'Boston','New note',clock_timestamp()+interval '1 day',null);exception when others then ok:=sqlerrm like 'Use the actual time%';end;assert ok;
 ok:=false;begin perform public.fulfillment_correct_event(parcel,ids[5],ids[4],'withdraw','Stale event',gen_random_uuid(),null,null,null,null);exception when others then ok:=sqlerrm like 'New activity%';end;assert ok;
 rid:=gen_random_uuid();
 res:=public.fulfillment_correct_event(parcel,ids[5],ids[5],'edit','Updated note',rid,'New York, NY','Corrected note',dt,'Reception or mailroom');
 newer:=(res->>'event')::uuid;
 assert newer<>ids[5];
 assert public.fulfillment_track(code)#>>'{events,-1,delivery_method}'='Reception or mailroom';
 assert public.fulfillment_correct_event(parcel,ids[5],ids[5],'edit','Updated note',rid,'New York, NY','Corrected note',dt,'Reception or mailroom')->>'replayed'='true';
 -- A synthetic path is metadata only in this rolled-back transaction. No actual storage object is written.
 insert into public.delivery_photos(shipment_id,uploaded_by,object_path) values(parcel,a,parcel::text||'/'||gen_random_uuid()::text||'.jpg');
 assert jsonb_array_length(public.fulfillment_delivery_photos(parcel))=1;
 res:=public.fulfillment_correct_event(parcel,ids[4],newer,'withdraw','Two incorrect entries',gen_random_uuid(),null,null,null,null);
 assert res->>'status'='in_transit';
 assert (select count(*) from public.delivery_photos where shipment_id=parcel and retired_at is not null)=1;
 assert jsonb_array_length(public.fulfillment_delivery_photos(parcel))=0;
 assert jsonb_array_length(public.fulfillment_track(code)->'events')=3;
 assert jsonb_array_length(public.fulfillment_revision_log(parcel))=2;
 assert public.fulfillment_revision_log(parcel)#>>'{0,affected}'='2';
 assert (select count(*) from public.tracking_events where shipment_id=parcel)=6;
 res:=public.fulfillment_save_scan(parcel,'out_for_delivery','New York, NY','Test return to route',gen_random_uuid(),'in_transit',clock_timestamp(),null,ids[3]);
 assert res->>'status'='out_for_delivery';
 perform set_config('request.jwt.claim.sub',c::text,true);
 ok:=false;begin perform public.fulfillment_correct_event(parcel,ids[3],ids[3],'withdraw','Customer cannot change events',gen_random_uuid(),null,null,null,null);exception when others then ok:=sqlerrm='Administrator access required';end;assert ok;
 ok:=false;begin perform public.fulfillment_save_scan(parcel,'delivered','New York','Test',gen_random_uuid(),'out_for_delivery',clock_timestamp(),'Handed to recipient',ids[3]);exception when others then ok:=sqlerrm='Administrator access required';end;assert ok;
 assert public.fulfillment_tracking_v1(code) is null;
 assert not has_function_privilege('anon','public.fulfillment_revision_log(uuid)','execute');
 assert not has_table_privilege('authenticated','fulfillment_private.revisions','select');
end $checks$;
-- Exercise normal production rules only under BEGIN / ROLLBACK. New synthetic records never commit.
do $normal$
declare c uuid:=current_setting('qa.customer')::uuid; a uuid:=(select user_id from public.operators where role='admin' limit 1);
 data jsonb; addr jsonb:='{"name":"Local QA","address":"1 Example Road","city":"New York","region":"NY","phone":"2125550108","country":"United States","postal_code":"10001"}';
 code text; id0 uuid; prev text:='label_created'; nx text; eid uuid; path text; obj uuid; r jsonb;
begin
 delete from fulfillment_private.trial_accounts where owner_id=c;
 perform set_config('request.jwt.claim.sub',c::text,true);
 data:=public.fulfillment_book(addr,addr,1,20,20,20,'standard',gen_random_uuid(),false);
 assert data->>'is_test'='false';
 code:=data->>'tracking_number'; id0:=(data->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',a::text,true);
 foreach nx in array array['picked_up','in_transit','out_for_delivery','delivered'] loop
   perform public.fulfillment_event(id0,nx,'Test city','Transaction test',gen_random_uuid(),prev,clock_timestamp(),'Handed to recipient');
   prev:=nx;
 end loop;
 eid:=(public.fulfillment_track(code)#>>'{events,-1,id}')::uuid;
 path:=id0::text||'/'||gen_random_uuid()::text||'.png';
 insert into public.delivery_photos(shipment_id,uploaded_by,object_path) values(id0,a,path) returning id into obj;
 assert jsonb_array_length(public.fulfillment_public_delivery_photos(code))=0;
 perform public.fulfillment_proof_change(id0,'share',obj,null,true,'Public test',gen_random_uuid(),eid);
 perform set_config('request.jwt.claim.sub','',true);
 assert public.fulfillment_public_photo_access(path);
 assert jsonb_array_length(public.fulfillment_public_delivery_photos(code))=1;
 assert public.fulfillment_tracking_v1(code)->>'local_status'='delivered';
 assert public.fulfillment_tracking_v1(code)->>'marketplace_recognition'='unverified';
 assert public.fulfillment_track(code)->>'sender' is null;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.fulfillment_proof_change(id0,'hide',obj,null,false,'Private test',gen_random_uuid(),eid);
 assert not public.fulfillment_public_photo_access(path);
 perform public.fulfillment_proof_change(id0,'share',obj,null,true,'Public test',gen_random_uuid(),eid);
 r:=public.fulfillment_correct_event(id0,eid,eid,'withdraw','Withdraw wrong status',gen_random_uuid(),null,null,null,null);
 perform set_config('request.jwt.claim.sub','',true);
 assert not public.fulfillment_public_photo_access(path);
 assert jsonb_array_length(public.fulfillment_public_delivery_photos(code))=0;
 assert public.fulfillment_tracking_v1(code)->>'local_status'='out_for_delivery';
 assert public.fulfillment_tracking_v1(code)#>>'{events,-1,status}'='out_for_delivery';
 assert jsonb_array_length(public.fulfillment_tracking_v1(code)->'events')=4;
end $normal$;
rollback;
