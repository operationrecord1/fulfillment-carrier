-- Transient trials only. Run in one connection. Do not remove the rollback.
begin;
set local plpgsql.check_asserts=on;
set local statement_timeout='15s';
do $check$
declare
  cust uuid:=(select t.owner_id from fulfillment_private.trial_accounts t join auth.users u on u.id=t.owner_id
    where u.email_confirmed_at is not null and not exists(select from public.operators o where o.user_id=t.owner_id)
    order by t.added_at limit 1);
  op uuid:=(select user_id from public.operators where role='admin' limit 1);
  addr jsonb:='{"name":"Private sample","phone":"2125550103","region":"NY","address":"11 Example Way","postal_code":"10001","country":"United States","city":"New York"}';
  k uuid:=gen_random_uuid(); thread uuid:=gen_random_uuid(); s jsonb; q jsonb; a jsonb; rowdata jsonb; r jsonb;
  code text; id0 uuid; req uuid; prev uuid; st text:='label_created'; nxt text; ok boolean; tm timestamptz; count0 int;
begin
  assert cust is not null and op is not null and cust<>op;
  assert has_function_privilege('anon','public.fulfillment_track_packages(text[])','execute');
  assert not has_function_privilege('anon','public.fulfillment_reservation_status(uuid)','execute');
  assert not has_function_privilege('anon','public.fulfillment_review_charge(uuid,numeric,timestamptz)','execute');
  perform set_config('request.jwt.claim.sub',cust::text,true);
  assert public.fulfillment_is_trial();
  assert public.fulfillment_reservation_status(k)->>'state'='missing';
  q:=public.fulfillment_quote(.90718474,30.48,20.32,15.24,'express');
  assert (q->>'billable_weight_lb')::int=5;
  s:=public.fulfillment_reserve(addr,addr,.90718474,30.48,20.32,15.24,'express',k,(q->>'revision')::bigint,(q->>'amount')::numeric);
  assert s->>'is_test'='true' and s->>'price' is null;
  id0:=(s->>'id')::uuid;code:=s->>'tracking_number';
  assert public.fulfillment_reserve(addr,addr,.90718474,30.48,20.32,15.24,'express',k,(q->>'revision')::bigint,(q->>'amount')::numeric)->>'id'=id0::text;
  assert (select count(*) from public.shipments where idempotency_key=k)=1;
  a:=public.fulfillment_reservation_status(k);
  assert a->>'state'='found' and a->>'id'=id0::text and a->>'tracking_number'=code and not a ? 'recipient';
  ok:=false;begin perform public.fulfillment_review_charge(id0,1,now());exception when others then ok:=sqlerrm like 'Administrator%';end;assert ok;
  ok:=false;begin perform public.fulfillment_workspace(true,code,'',0,true);exception when others then ok:=sqlerrm like 'Administrator%';end;assert ok;
  perform public.fulfillment_service_desk('create',jsonb_build_object('id',thread,'category','pickup','topic','Private QA window','tracking',code,
    'day',current_date+5,'window','pm','zone','America/Los_Angeles','message','Private queue test. No physical collection.'));
  a:=public.fulfillment_workspace(false,code,'pickup_requested',0,false);
  assert a->>'total'='1' and a#>>'{counts,pickup_requested}'='1' and a#>>'{counts,needs_quote}'='0';
  rowdata:=a#>'{items,0}';
  assert rowdata#>>'{pickup,id}'=thread::text and rowdata#>>'{pickup,state}'='open' and rowdata#>>'{pickup,time_zone}'='America/Los_Angeles';
  assert rowdata#>>'{last_event_at}' is not null and not rowdata->'pickup' ? 'messages' and not rowdata->'recipient' ? 'address';
  a:=public.fulfillment_track_packages(array[code,'F00000000000000000001',code]);
  assert jsonb_array_length(a)=3 and a->0=a->2 and a->1='null'::jsonb and not (a->0 ?| array['pickup','sender','recipient','price']);
  ok:=false;begin perform public.fulfillment_track_packages(array_fill(code,array[26]));exception when others then ok:=sqlerrm like 'Enter 1%';end;assert ok;
  assert jsonb_array_length(public.fulfillment_track_packages(array_fill(code,array[25])))=25;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  assert public.fulfillment_reservation_status(k)->>'state'='missing';
  assert public.fulfillment_workspace(false,code,'',0,true)->>'total'='0';
  assert public.fulfillment_track_packages(array[code])->0='null'::jsonb;
  perform set_config('request.jwt.claim.sub','',true);
  assert public.fulfillment_track_packages(array[code])->0='null'::jsonb;
  assert public.fulfillment_tracking_v1(code) is null;
  perform set_config('request.jwt.claim.sub',op::text,true);
  assert public.fulfillment_workspace(true,code,'',0,false)->>'total'='0';
  assert public.fulfillment_reservation_status(k)->>'state'='missing';
  assert public.fulfillment_workspace(true,code,'pickup_requested',0,true)->>'total'='1';
  perform public.fulfillment_service_desk('reply',jsonb_build_object('admin',true,'trial',true,'id',thread,'receipt',gen_random_uuid(),'rev',1,'state','confirmed','message','Private test window.'));
  assert public.fulfillment_workspace(true,code,'pickup_confirmed',0,true)->>'total'='1';
  assert public.fulfillment_workspace(true,code,'pickup_requested',0,true)->>'total'='0';
  assert public.fulfillment_track(code)->>'status'='label_created';
  -- A customer follow-up stays visible to the team while preserving the confirmed slot.
  assert not has_function_privilege('authenticated','fulfillment_private.reply_due(uuid,text)','execute');
  perform set_config('request.jwt.claim.sub',cust::text,true);
  perform public.fulfillment_service_desk('reply',jsonb_build_object('id',thread,'receipt',gen_random_uuid(),'rev',2,'state','open','message','Private follow-up.'));
  a:=public.fulfillment_workspace(false,code,'pickup_requested',0,false);
  assert a->>'total'='1' and a#>>'{items,0,pickup,needs_reply}'='true' and a#>>'{items,0,pickup,state}'='confirmed';
  perform set_config('request.jwt.claim.sub',op::text,true);
  a:=public.fulfillment_service_desk('list',jsonb_build_object('search',code,'filter','pending','admin',true,'trial',true));
  assert a->>'total'='1' and a#>>'{items,0,state}'='confirmed' and a#>>'{items,0,needs_reply}'='true';
  req:=gen_random_uuid();
  foreach nxt in array array['responded','responded'] loop
    perform public.fulfillment_service_desk('reply',jsonb_build_object('admin',true,'trial',true,'id',thread,'receipt',req,'rev',3,'state',nxt,'message','Private team answer.'));
  end loop;
  a:=public.fulfillment_service_desk('read',jsonb_build_object('admin',true,'trial',true,'id',thread));
  assert a->>'state'='confirmed' and a->>'rev'='4' and a->>'needs_reply'='false' and jsonb_array_length(a->'messages')=4;
  assert public.fulfillment_workspace(true,code,'pickup_requested',0,true)->>'total'='0';
  assert public.fulfillment_workspace(true,code,'pickup_confirmed',0,true)->>'total'='1';
  assert public.fulfillment_track(code)->>'status'='label_created';
  -- Only this new trial thread, only within this rollback: validate local calendar boundaries.
  update fulfillment_private.desk_threads set preferred_day=(statement_timestamp() at time zone time_zone)::date
    where id=thread and trial and tracking=code;
  assert public.fulfillment_workspace(true,code,'pickup_today',0,true)->>'total'='1';
  update fulfillment_private.desk_threads set preferred_day=preferred_day-1 where id=thread and trial and tracking=code;
  assert public.fulfillment_workspace(true,code,'pickup_overdue',0,true)->>'total'='1';
  ok:=false;
  begin
    perform public.fulfillment_service_desk('reply',jsonb_build_object('admin',true,'trial',true,'id',thread,'receipt',gen_random_uuid(),'rev',4,'state','confirmed','message','Expired private slot.'));
  exception when others then ok:=sqlerrm like 'The label or collection date%';end;assert ok;
  assert public.fulfillment_account_summary(true)->>'scope'='operations';
  prev:=(public.fulfillment_shipment(id0)#>>'{history,0,id}')::uuid;
  foreach nxt in array array['picked_up','in_transit','out_for_delivery','delivered'] loop
    req:=gen_random_uuid();tm:=clock_timestamp();
    r:=public.fulfillment_submit_event(id0,nxt,'New York, NY','Private transaction only',req,st,tm,
      case when nxt='delivered' then 'Handed to recipient' end,prev,null,false,null);
    assert r->>'status'=nxt;
    r:=public.fulfillment_shipment(id0);
    assert r->>'status'=nxt and r->>'pickup' is null;
    assert public.fulfillment_workspace(true,code,'pickup_overdue',0,true)->>'total'='0';
    assert public.fulfillment_workspace(true,code,nxt,0,true)->>'total'='1';
    assert public.fulfillment_track_packages(array[code])#>>'{0,status}'=nxt;
    prev:=(r#>>'{history,-1,id}')::uuid;st:=nxt;
  end loop;
  assert (select state from fulfillment_private.desk_threads where id=thread)='collected';
  perform set_config('request.jwt.claim.sub',cust::text,true);
  assert jsonb_array_length(public.fulfillment_track_packages(array[code])#>'{0,events}')=5;
  assert public.fulfillment_workspace(false,code,'delivered',0,true)->>'total'='1';
  perform set_config('request.jwt.claim.sub','',true);
  assert public.fulfillment_track_packages(array[code])->0='null'::jsonb;
end $check$;
-- Isolated label for price concurrency. It is never collected or sent anywhere.
-- The transaction is rolled back before the caller gets a result. No payment operation.
do $price$
declare
 op uuid:=(select user_id from public.operators where role='admin' limit 1);
 addr jsonb:='{"name":"Isolated price check","phone":"2125550134","region":"NY","address":"50 Example Way","postal_code":"10001","country":"United States","city":"New York"}';
 s jsonb; cfg jsonb; k uuid:=gen_random_uuid(); ticket uuid; v timestamptz; ok boolean:=false;
begin
 perform set_config('request.jwt.claim.sub',op::text,true);
 cfg:=public.fulfillment_quote(1,18,10,10,'standard');
 if cfg->>'booking_enabled'='true' and cfg->>'amount' is null and not public.fulfillment_is_trial() then
   s:=public.fulfillment_reserve(addr,addr,1,18,10,10,'standard',k,(cfg->>'revision')::bigint,null);
   ticket:=(s->>'id')::uuid;v:=(s->>'updated_at')::timestamptz;
   assert s->>'is_test'='false' and s->>'charge_status'='pending_quote';
   assert public.fulfillment_workspace(true,s->>'tracking_number','needs_quote',0,false)->>'total'='1';
   perform public.fulfillment_review_charge(ticket,19.95,v);
   assert public.fulfillment_workspace(true,s->>'tracking_number','needs_quote',0,false)->>'total'='0';
   assert public.fulfillment_shipment(ticket)->>'charge_status'='quoted';
   begin perform public.fulfillment_review_charge(ticket,9.95,v);exception when others then ok:=sqlerrm like 'This shipment changed%';end;
   assert ok;
   assert (public.fulfillment_shipment(ticket)->>'price')::numeric=19.95;
   assert (public.fulfillment_shipment(ticket)->>'status')='label_created';
   assert jsonb_array_length(public.fulfillment_track(s->>'tracking_number')->'events')=1;
   assert not (public.fulfillment_track_packages(array[s->>'tracking_number'])->0 ? 'price');
 else
   raise exception 'Run this pricing check against a review-mode project with a verified administrator.';
 end if;
end $price$;
select 'rollback only' as scope,'pass' as dispatch_checks;
rollback;
