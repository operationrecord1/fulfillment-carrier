begin;
set local plpgsql.check_asserts=on;
do $test$
declare c uuid:=current_setting('qa.customer')::uuid; parcel jsonb; q jsonb;
 addr jsonb:='{"name":"QA","address":"200 Example Way","city":"New York","region":"NY","postal_code":"10001","country":"United States","phone":"2125550105"}';
begin
 assert exists(select 1 from fulfillment_private.trial_accounts where owner_id=c);
 assert not has_function_privilege('anon','fulfillment_private.reserve_parcel(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid,bigint,numeric)','execute');
 assert not has_function_privilege('anon','public.fulfillment_reserve(jsonb,jsonb,numeric,numeric,numeric,numeric,text,uuid,bigint,numeric)','execute');
 perform set_config('request.jwt.claim.sub',c::text,true);
 q:=public.fulfillment_quote(.90718474,30.48,25.4,20.32,'standard');
 parcel:=public.fulfillment_reserve(addr,addr,.90718474,30.48,25.4,20.32,'standard',gen_random_uuid(),(q->>'revision')::bigint,(q->>'amount')::numeric);
 assert (parcel->>'weight_kg')::numeric=.90718474;
 assert (parcel->>'billable_weight_kg')::numeric=7*.45359237;
 assert (parcel->>'is_test')::boolean;
 q:=public.fulfillment_quote(.00045359237,.01,.01,.01,'standard');
 assert (q->>'billable_weight_lb')::numeric=1;
 assert (q->>'actual_weight_lb')::numeric=.001;
 q:=public.fulfillment_quote(1.41747615625,30.1625,25.4,20.32,'standard');
 parcel:=public.fulfillment_reserve(addr,addr,1.41747615625,30.1625,25.4,20.32,'standard',gen_random_uuid(),(q->>'revision')::bigint,(q->>'amount')::numeric);
 assert (parcel->>'weight_kg')::numeric/.45359237=3.125;
 assert (parcel->>'length_cm')::numeric/2.54=11.875;
end $test$;
rollback;
