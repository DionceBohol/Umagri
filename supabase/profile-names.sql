-- Existing Umagri projects with the farm_profile_created trigger
begin;
alter table public.farm_profiles
  add column if not exists first_name text,
  add column if not exists last_name text;

create or replace function public.farm_create_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  given text := nullif(left(trim(new.raw_user_meta_data ->> 'first_name'), 50), '');
  family text := nullif(left(trim(new.raw_user_meta_data ->> 'last_name'), 50), '');
begin
  insert into public.farm_profiles (id, first_name, last_name, full_name)
  values (new.id, given, family, left(coalesce(
    nullif(concat_ws(' ', given, family), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Farmer'
  ), 100));
  return new;
end;
$$;
revoke execute on function public.farm_create_profile() from public, anon, authenticated;

-- Only use names actually supplied separately. Preserve legacy full names.
update public.farm_profiles p
set first_name = coalesce(p.first_name, nullif(left(trim(u.raw_user_meta_data ->> 'first_name'), 50), '')),
    last_name = coalesce(p.last_name, nullif(left(trim(u.raw_user_meta_data ->> 'last_name'), 50), ''))
from auth.users u
where p.id = u.id and (
  (p.first_name is null and u.raw_user_meta_data ? 'first_name') or
  (p.last_name is null and u.raw_user_meta_data ? 'last_name')
);
commit;
