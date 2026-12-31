-- Public service information is distinct from support messages and package history.
create table fulfillment_private.notices (
 id uuid primary key default gen_random_uuid(),
 headline text not null check(length(headline) between 4 and 110),
 area text not null check(length(area) between 2 and 90),
 body text not null check(length(body) between 5 and 1000),
 published_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 retired_at timestamptz,
 author uuid references auth.users on delete set null
);
create index notices_recent on fulfillment_private.notices(published_at desc);
alter table fulfillment_private.notices enable row level security;
revoke all on fulfillment_private.notices from public,anon,authenticated;
create function public.fulfillment_notices()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('title',headline,'body',body,'area',area,'published',published_at,'expires',expires_at)
 order by published_at desc),'[]') from fulfillment_private.notices where retired_at is null and expires_at>now()
$$;
revoke all on function public.fulfillment_notices() from public,anon,authenticated;
grant execute on function public.fulfillment_notices() to anon,authenticated;
create function fulfillment_private.manage_notice(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare key_id uuid:=(p_data->>'id')::uuid; until_when timestamptz;
begin
 if auth.uid() is null or public.fulfillment_operator_role() is distinct from 'admin' then raise exception 'Administrator access required.';end if;
 if p_action='publish' then
  until_when:=(p_data->>'expires')::timestamptz;
  if until_when is null or until_when<=clock_timestamp() or until_when>now()+interval '90 days' then raise exception 'Set an expiry within the next 90 days.';end if;
  if (select count(*) from fulfillment_private.notices where retired_at is null and expires_at>now())>=25 then raise exception 'Retire an existing notice before publishing another.';end if;
  insert into fulfillment_private.notices(id,headline,area,body,expires_at,author)
   values(key_id,btrim(p_data->>'title'),btrim(p_data->>'area'),btrim(p_data->>'body'),until_when,auth.uid()) on conflict(id) do nothing;
 elsif p_action='retire' then
   update fulfillment_private.notices set retired_at=clock_timestamp() where id=key_id and retired_at is null;
 elsif p_action is distinct from 'list' then raise exception 'Choose a valid notice action.';
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(n)-'author' order by n.published_at desc),'[]')
   from (select *,retired_at is null and expires_at>clock_timestamp() as active from fulfillment_private.notices order by (retired_at is null and expires_at>clock_timestamp()) desc,published_at desc limit 75) n);
end$$;
create function public.fulfillment_manage_notice(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select fulfillment_private.manage_notice(p_action,p_data) $$;
revoke all on function fulfillment_private.manage_notice(text,jsonb),public.fulfillment_manage_notice(text,jsonb) from public,anon,authenticated;
grant execute on function fulfillment_private.manage_notice(text,jsonb),public.fulfillment_manage_notice(text,jsonb) to authenticated;
notify pgrst,'reload schema';
