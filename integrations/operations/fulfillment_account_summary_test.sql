begin;
set local plpgsql.check_asserts=on;
do $test$
declare c uuid:=current_setting('qa.customer')::uuid; op uuid:=(select user_id from public.operators where role='admin' limit 1);
 before_admin jsonb; prior jsonb; current_info jsonb; rejected boolean:=false;
 addr jsonb:='{"name":"QA","address":"200 Example Way","city":"New York","region":"NY","postal_code":"10001","country":"United States","phone":"2125550105"}';
begin
 assert c<>op and exists(select 1 from fulfillment_private.trial_accounts where owner_id=c);
 assert not has_function_privilege('anon','public.fulfillment_account_summary(boolean)','execute');
 perform set_config('request.jwt.claim.sub',op::text,true);
 before_admin:=public.fulfillment_account_summary(true);
 assert before_admin->>'scope'='operations';
 perform set_config('request.jwt.claim.sub',c::text,true);
 begin perform public.fulfillment_account_summary(true);exception when others then rejected:=position('Administrator' in sqlerrm)>0;end;
 assert rejected;
 prior:=public.fulfillment_account_summary();
 assert prior->>'scope'='trial';
 perform public.fulfillment_book(addr,addr,1,10,10,10,'standard',gen_random_uuid(),false);
 perform public.fulfillment_service_desk('create',jsonb_build_object('id',gen_random_uuid(),'category','billing','topic','Private QA','message','Roll back this check.'));
 current_info:=public.fulfillment_account_summary();
 assert (current_info->>'ready')::int=(prior->>'ready')::int+1;
 assert (current_info->>'requests')::int=(prior->>'requests')::int+1;
 perform set_config('request.jwt.claim.sub',op::text,true);
 assert before_admin=public.fulfillment_account_summary(true);
end $test$;
rollback;
