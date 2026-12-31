-- Provider credentials live in Vault. Only the edge runtime can retrieve one.
-- No street, email address, customer ID or plain network address is stored here.
create table if not exists fulfillment_private.address_budget (
   bucket text primary key,
   started_at timestamptz not null,
   hits integer not null check(hits>0)
);
alter table fulfillment_private.address_budget enable row level security;
revoke all on fulfillment_private.address_budget from public, anon, authenticated;
create or replace function public.fulfillment_address_token(p_client text)
returns text
language plpgsql volatile security definer set search_path=''
as $$
declare slot record; used integer; stamp timestamptz=clock_timestamp(); key_text text;
begin
 if auth.role() is distinct from 'service_role' or coalesce(p_client,'') !~ '^[0-9a-f]{64}$' then raise exception 'Carrier service access required.' using errcode='42501'; end if;
 -- Share the free-tier allowance with the originating store.
 for slot in
 select * from (values
   ('global:second',date_trunc('second',stamp),4),
   ('client:'||p_client,date_trunc('minute',stamp),24),
   ('global:day',date_trunc('day',stamp,'UTC'),1400)
 ) as slots(k,starts,lim)
 loop
  insert into fulfillment_private.address_budget as b(bucket,started_at,hits) values(slot.k,slot.starts,1)
  on conflict (bucket) do update set started_at=excluded.started_at, hits=case when b.started_at<excluded.started_at then 1 else b.hits+1 end
   where b.started_at<excluded.started_at or b.hits<slot.lim returning hits into used;
  if not found then return 'limit';end if;
 end loop;
 if used%40=1 then delete from fulfillment_private.address_budget where started_at < stamp-interval '25 hours'; end if;
 select decrypted_secret into key_text from vault.decrypted_secrets where name='fulfillment_address_provider' limit 1;
 return key_text;
end $$;
revoke all on function public.fulfillment_address_token(text) from public,anon,authenticated;
grant execute on function public.fulfillment_address_token(text) to service_role;
notify pgrst, 'reload schema';
