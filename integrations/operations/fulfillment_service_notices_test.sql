begin;
set local plpgsql.check_asserts=on;
do $notices$
declare c uuid:=current_setting('qa.customer')::uuid; init int:=jsonb_array_length(public.fulfillment_notices()); obj jsonb:=jsonb_build_object('id',gen_random_uuid(),'title','QA review','area','Private test','body','Rolled back in the same transaction.','expires',now()+interval '2 hours');ok boolean:=false;
begin
 assert not has_function_privilege('anon','public.fulfillment_manage_notice(text,jsonb)','execute');
 perform set_config('request.jwt.claim.sub',c::text,true);
 begin perform public.fulfillment_manage_notice('publish',obj);exception when others then ok:=position('Administrator' in sqlerrm)>0;end;
 assert ok;
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.operators where role='admin' limit 1),true);
 assert public.fulfillment_manage_notice('list') is not null;
 perform public.fulfillment_manage_notice('publish',obj);
 perform public.fulfillment_manage_notice('publish',obj);
 assert jsonb_array_length(public.fulfillment_notices())=init+1;
 assert not (public.fulfillment_notices()->0?'author');
 perform public.fulfillment_manage_notice('retire',obj);
 assert jsonb_array_length(public.fulfillment_notices())=init;
end $notices$;
rollback;
