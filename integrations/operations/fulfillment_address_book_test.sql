-- Run with qa.customer set to an existing private trial account.
begin;
set local plpgsql.check_asserts=on;
do $test$
declare who uuid:=current_setting('qa.customer')::uuid; id1 uuid:=gen_random_uuid(); r jsonb; ok boolean:=false; rev integer;
 a jsonb:='{"name":"QA sender","address":"100 Example Avenue","city":"Upper Darby","region":"PA","postal_code":"19082","country":"United States","phone":"+1 (215) 555-0199 ext 5","residential":true,"reference":"Do not save"}';
begin
 assert exists(select 1 from fulfillment_private.trial_accounts where owner_id=who);
 perform set_config('request.jwt.claim.sub',who::text,true);
 assert not has_function_privilege('anon','public.fulfillment_saved_contacts(text,uuid,integer,text,jsonb)','execute');
 assert not has_table_privilege('authenticated','fulfillment_private.address_book','select');
 r:=public.fulfillment_saved_contacts('add',id1,null,'QA return',a);
 assert r=public.fulfillment_saved_contacts('add',id1,null,'QA return',a);
 assert (select count(*)=1 from fulfillment_private.address_book where owner_id=who and id=id1 and not (entry?'reference'));
 begin perform public.fulfillment_saved_contacts('edit',id1,1,'Bad',a||'{"phone":"555"}');exception when others then ok:=position('US phone' in sqlerrm)>0;end;
 assert ok;
 r:=public.fulfillment_saved_contacts('edit',id1,1,'New label',a);
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.operators where role='admin' limit 1),true);
 assert not exists(select from jsonb_array_elements(public.fulfillment_saved_contacts()) e where e->>'id'=id1::text);
 begin ok:=false;perform public.fulfillment_saved_contacts('remove',id1,2);exception when others then ok:=true;end;
 assert ok;
 perform set_config('request.jwt.claim.sub',who::text,true);
 begin ok:=false;perform public.fulfillment_saved_contacts('remove',id1,1);exception when others then ok:=true;end;
 assert ok;
 perform public.fulfillment_saved_contacts('remove',id1,2);
 assert not exists(select from fulfillment_private.address_book where id=id1);
end $test$;
rollback;
