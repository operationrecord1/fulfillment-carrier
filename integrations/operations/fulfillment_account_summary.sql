-- Four aggregate links on the account page. No address, contact or parcel identifiers.
create function fulfillment_private.account_summary(p_ops boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); trial_scope boolean; summary jsonb; tasks bigint;
begin
 if who is null or p_ops is null then raise exception 'Sign in required.';end if;
 if p_ops and public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required.';end if;
 trial_scope:=not p_ops and fulfillment_private.is_trial();
 select jsonb_build_object(
  'ready',count(*) filter(where s.status='label_created'),
  'moving',count(*) filter(where s.status in ('picked_up','in_transit','out_for_delivery')),
  'delivered',count(*) filter(where s.status='delivered'),
  'exception',count(*) filter(where s.status='exception')
 ) into summary from public.shipments s where (p_ops or s.owner_id=who) and s.is_test=trial_scope;
 select count(*) into tasks from fulfillment_private.desk_threads t
 where t.trial=trial_scope and ((p_ops and t.state='open') or
   (not p_ops and t.owner_id=who and t.state in ('open','responded','confirmed')));
 return summary||jsonb_build_object('requests',tasks,'scope',case when p_ops then 'operations' when trial_scope then 'trial' else 'owner' end);
end $$;
create function public.fulfillment_account_summary(p_ops boolean default false)
returns jsonb language sql stable security invoker set search_path='' as $$select fulfillment_private.account_summary(p_ops)$$;
revoke all on function public.fulfillment_account_summary(boolean),fulfillment_private.account_summary(boolean) from public,anon,authenticated;
grant execute on function public.fulfillment_account_summary(boolean),fulfillment_private.account_summary(boolean) to authenticated;
notify pgrst,'reload schema';
