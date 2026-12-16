-- Transactional regression: all fixtures and settings roll back.
begin;
insert into auth.users(id,aud,role) values('00000000-0000-4000-a000-000000000001','authenticated','authenticated'),('00000000-0000-4000-a000-000000000002','authenticated','authenticated');
insert into public.operators(user_id,role) values('00000000-0000-4000-a000-000000000001','admin');
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000001',true);
select public.fulfillment_save_settings('BDT','Test',array['Test City'],5000,60,20,100,30,true);
do $$
declare s jsonb; s2 jsonb; a jsonb:='{"name":"TRANSACTION TEST","phone":"0000000000","address":"Test fixture, never dispatched","city":"Test City","postal_code":"0000","country":"Test"}'; key uuid:=gen_random_uuid(); blocked boolean:=false; t jsonb;
begin
if has_table_privilege('anon','public.shipments','SELECT') or has_table_privilege('authenticated','public.shipments','SELECT') then raise exception 'Private table exposed'; end if;
if has_function_privilege('anon','public.fulfillment_operations()','EXECUTE') then raise exception 'Anonymous operations permission'; end if;
if not has_function_privilege('anon','public.fulfillment_track(text)','EXECUTE') then raise exception 'Public tracking unavailable'; end if;
s:=public.fulfillment_create_shipment(a,a,2,40,30,20,'standard',key);
s2:=public.fulfillment_create_shipment(a,a,2,40,30,20,'standard',key);
if s->>'id'<>s2->>'id' then raise exception 'Idempotency failed'; end if;
if s->>'tracking_number' !~ '^F[0-9A-F]{20}$' or (s->>'price')::numeric<>160 then raise exception 'Tracking or rate failed'; end if;
begin perform public.fulfillment_create_shipment(a,a||'{"city":"Outside Coverage"}',2,40,30,20,'standard',gen_random_uuid()); exception when others then blocked:=true; end;
if not blocked then raise exception 'Coverage validation failed'; end if;
perform set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000002',true);
if jsonb_array_length(public.fulfillment_my_shipments())<>0 then raise exception 'Owner isolation failed'; end if;
blocked:=false; begin perform public.fulfillment_cancel((s->>'id')::uuid); exception when others then blocked:=true; end;
if not blocked then raise exception 'Cross-customer cancellation accepted'; end if;
blocked:=false; begin perform public.fulfillment_record_event((s->>'id')::uuid,'picked_up','Test','Test'); exception when others then blocked:=true; end;
if not blocked then raise exception 'Customer changed carrier status'; end if;
blocked:=false; begin perform public.fulfillment_settings(); exception when others then blocked:=true; end;
if not blocked then raise exception 'Customer read admin settings'; end if;
perform set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000001',true);
blocked:=false; begin perform public.fulfillment_record_event((s->>'id')::uuid,'delivered','Test','Test'); exception when others then blocked:=true; end;
if not blocked then raise exception 'Impossible status jump accepted'; end if;
perform public.fulfillment_record_event((s->>'id')::uuid,'picked_up','Test','Test fixture');
perform public.fulfillment_record_event((s->>'id')::uuid,'in_transit','Test','Test fixture');
perform public.fulfillment_record_event((s->>'id')::uuid,'out_for_delivery','Test','Test fixture');
perform public.fulfillment_record_event((s->>'id')::uuid,'delivered','Test','Test fixture');
t:=public.fulfillment_track(s->>'tracking_number');
if t->>'status'<>'delivered' or jsonb_array_length(t->'events')<>5 or t ? 'sender' or t ? 'recipient' then raise exception 'Public lifecycle/privacy failed'; end if;
end $$;
do $$
declare a jsonb:='{"name":"TRANSACTION TEST","phone":"0000000000","address":"Test fixture, never dispatched","city":"Test City","postal_code":"0000","country":"Test"}'; s jsonb; k text; dims numeric[]; blocked boolean;
begin
foreach k in array array['tube','pak','large','medium','small'] loop
 dims:=case k when 'tube' then array[99.06,17.78,17.78] when 'pak' then array[43.18,33.02,2.54] when 'large' then array[48.26,33.02,10.16] when 'medium' then array[40.64,30.48,10.16] when 'small' then array[33.02,30.48,7.62] end;
 s:=public.fulfillment_create_shipment(a||jsonb_build_object('package_type',k,'reference','PACK-TEST'),a,0.90718474,dims[1],dims[2],dims[3],'standard',gen_random_uuid());
 if s->'sender'->>'package_type'<>k or s->'sender'->>'reference'<>'PACK-TEST' then raise exception 'Package metadata not saved'; end if;
 blocked:=false; begin perform public.fulfillment_create_shipment(a||jsonb_build_object('package_type',k),a,1,1,1,1,'standard',gen_random_uuid()); exception when others then blocked:=true; end;
 if not blocked then raise exception 'Incorrect preset dimensions accepted'; end if;
end loop;
s:=public.fulfillment_create_shipment(a||'{"package_type":"letter"}',a,0.1,30,20,0.5,'standard',gen_random_uuid());
if s->'sender'->>'package_type'<>'letter' then raise exception 'Letter metadata not saved'; end if;
end $$;
rollback;
select 'PASS: six package types, preset dimensions, metadata, grants, private data, ownership, duplicate prevention, F tracking, rating, coverage, admin authorization, transition rules and delivery lifecycle; fixtures rolled back' as verification,(select count(*) from public.shipments) as persisted_shipments;
