-- Set qa.customer to a verified, private trial owner. Run in a rollback only.
begin;
set local plpgsql.check_asserts=on;
do $checks$
declare c uuid:=current_setting('qa.customer')::uuid; op uuid:=(select user_id from public.operators where role='admin' limit 1);
 addr jsonb:='{"name":"QA","address":"200 Example Way","city":"New York","region":"NY","postal_code":"10001","country":"United States","phone":"2125550105"}';
 s jsonb; track text; parcel uuid; t uuid:=gen_random_uuid(); ok boolean; item jsonb;
begin
 assert c<>op and exists(select 1 from fulfillment_private.trial_accounts where owner_id=c);
 assert not has_function_privilege('anon','public.fulfillment_shipment(uuid)','execute');
 assert not has_function_privilege('anon','fulfillment_private.shipment_details(uuid)','execute');
 assert has_function_privilege('authenticated','public.fulfillment_shipment(uuid)','execute');
 perform set_config('request.jwt.claim.sub',c::text,true);
 s:=public.fulfillment_book(addr,addr,1,10,10,10,'standard',gen_random_uuid(),false);
 assert (s->>'is_test')::boolean;
 track:=s->>'tracking_number';parcel:=(s->>'id')::uuid;
 assert public.fulfillment_shipment(parcel)->>'pickup' is null;
 perform public.fulfillment_service_desk('create',jsonb_build_object('id',t,'category','pickup','topic','Private QA collection','day',current_date+5,'zone','America/New_York','window','pm','tracking',track,'message','Test data'));
 item:=public.fulfillment_shipment(parcel);
 assert item#>>'{pickup,state}'='open' and item#>>'{pickup,id}'=t::text and not (item->'pickup' ? 'messages');
 assert item#>>'{pickup,preferred_window}'='pm' and item#>>'{pickup,time_zone}'='America/New_York';
 assert jsonb_array_length(item->'history')=1;
 assert not coalesce(public.fulfillment_track(track)?'pickup',false);
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 ok:=false;begin perform public.fulfillment_shipment(parcel);exception when others then ok:=sqlerrm='Shipment not found';end;assert ok;
 perform set_config('request.jwt.claim.sub',op::text,true);
 assert public.fulfillment_shipment(parcel)#>>'{pickup,id}'=t::text;
 perform public.fulfillment_service_desk('reply',jsonb_build_object('admin',true,'trial',true,'id',t,'receipt',gen_random_uuid(),'rev',1,'state','confirmed','message','Simulate QA collection'));
 perform set_config('request.jwt.claim.sub',c::text,true);
 item:=public.fulfillment_shipment(parcel);
 assert item#>>'{pickup,state}'='confirmed' and item#>>'{pickup,rev}'='2' and item->>'status'='label_created';
 perform public.fulfillment_cancel(parcel);
 assert public.fulfillment_shipment(parcel)->>'pickup' is null;
end $checks$;
rollback;
