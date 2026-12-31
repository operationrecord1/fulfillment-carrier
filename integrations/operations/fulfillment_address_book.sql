-- Saved addresses never mutate labels. Explicit owner-scoped access only.
create table if not exists fulfillment_private.address_book (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check(length(nickname) between 1 and 48),
  entry jsonb not null check(jsonb_typeof(entry)='object'),
  rev integer not null default 1,
  updated_at timestamptz not null default clock_timestamp()
);
alter table fulfillment_private.address_book enable row level security;
revoke all on fulfillment_private.address_book from public,anon,authenticated;
create unique index if not exists address_book_name on fulfillment_private.address_book(owner_id,lower(nickname));
create or replace function fulfillment_private.check_contact(a jsonb) returns void language plpgsql immutable set search_path='' as $$
declare k text; v text;
begin
 if a is null or jsonb_typeof(a)<>'object' or octet_length(a::text)>12000 then raise exception 'Review this address.';end if;
 foreach k in array array['name','address','city','region','postal_code','phone'] loop
   if length(trim(coalesce(a->>k,'')))<1 or length(a->>k)>300 or jsonb_typeof(a->k)<>'string' then raise exception 'Check the required contact and address fields.';end if;
 end loop;
 if coalesce(a->>'country','')<>'United States' or a->>'region' !~ '^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$' then raise exception 'Choose a US state or Washington, DC.';end if;
 if a->>'postal_code' !~ '^[0-9]{5}(-[0-9]{4})?$' or left(a->>'postal_code',5)='00000' then raise exception 'Check the US ZIP code.';end if;
 v:=regexp_replace(trim(a->>'phone'),'\s*(ext\.?|x)\s*[0-9]{1,7}\s*$','','i');
 if v !~ '^\+?[0-9(). -]+$' or regexp_replace(v,'[^0-9]','','g') !~ '^1?[2-9][0-9]{2}[2-9][0-9]{6}$' then raise exception 'Use a US phone number with area code.';end if;
 if coalesce(a->>'email','')<>'' and (length(a->>'email')>254 or a->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'Check the email address.';end if;
end$$;
revoke all on function fulfillment_private.check_contact(jsonb) from public,anon,authenticated;
create or replace function fulfillment_private.check_new_booking_contact() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or new.sender is distinct from old.sender then perform fulfillment_private.check_contact(new.sender);end if;
 if tg_op='INSERT' or new.recipient is distinct from old.recipient then perform fulfillment_private.check_contact(new.recipient);end if;
 return new;
end $$;
revoke all on function fulfillment_private.check_new_booking_contact() from public,anon,authenticated;
create trigger fulfillment_check_new_booking_contacts before insert or update of sender,recipient on public.shipments
for each row execute function fulfillment_private.check_new_booking_contact();
create or replace function fulfillment_private.saved_contacts(p_action text,p_id uuid,p_rev integer,p_nickname text,p_entry jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); v jsonb; nick text:=btrim(p_nickname); result jsonb;
begin
 if who is null or not exists(select 1 from auth.users where id=who and email_confirmed_at is not null) then raise exception 'Sign in to a verified account.';end if;
 if coalesce(p_action,'') not in ('list','add','edit','remove') then raise exception 'Choose an address action.';end if;
 if p_action<>'list' then perform pg_advisory_xact_lock(hashtextextended('addresses:'||who::text,0));end if;
 if p_action='remove' then
   delete from fulfillment_private.address_book where owner_id=who and id=p_id and rev=p_rev;
   if not found then raise exception 'Address changed or unavailable. Refresh your address book.';end if;
 elsif p_action in ('add','edit') then
   if coalesce(length(nick),0) not between 1 and 48 or nick ~ '[[:cntrl:]]' then raise exception 'Enter a short label for this address.';end if;
   if p_id is null then raise exception 'Missing address ID.';end if;
   perform fulfillment_private.check_contact(p_entry);
   select jsonb_object_agg(k,btrim(p_entry->>k)) into v from unnest(array['name','contact_name','address','address2','city','region','postal_code','country','phone','email']) as fields(k)
    where jsonb_typeof(p_entry->k)='string' and length(p_entry->>k)<=300;
   v:=v||jsonb_build_object('residential',coalesce((p_entry->'residential')='true'::jsonb,false));
   if p_action='add' then
     if not exists(select 1 from fulfillment_private.address_book where id=p_id and owner_id=who and entry=v and nickname=nick) then
       if (select count(*) from fulfillment_private.address_book where owner_id=who)>=100 then raise exception 'Your address book has 100 entries. Remove an old address to add another.';end if;
       insert into fulfillment_private.address_book(id,owner_id,nickname,entry) values (p_id,who,nick,v);
     end if;
   else
     update fulfillment_private.address_book set nickname=nick,entry=v,rev=rev+1,updated_at=clock_timestamp() where id=p_id and owner_id=who and rev=p_rev;
     if not found then raise exception 'Address changed or unavailable. Refresh your address book.';end if;
   end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'nickname',nickname,'address',entry,'rev',rev) order by lower(nickname)),'[]') into result
 from fulfillment_private.address_book where owner_id=who;
 return result;
exception when unique_violation then raise exception 'This address label is already in use. Choose another label.';
end$$;
revoke all on function fulfillment_private.saved_contacts(text,uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function fulfillment_private.saved_contacts(text,uuid,integer,text,jsonb) to authenticated;
create or replace function public.fulfillment_saved_contacts(p_action text default 'list',p_id uuid default null,p_rev integer default null,p_nickname text default null,p_entry jsonb default null)
returns jsonb language sql security invoker set search_path='' as $$
 select fulfillment_private.saved_contacts(p_action,p_id,p_rev,p_nickname,p_entry)
$$;
revoke all on function public.fulfillment_saved_contacts(text,uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.fulfillment_saved_contacts(text,uuid,integer,text,jsonb) to authenticated;
notify pgrst,'reload schema';
