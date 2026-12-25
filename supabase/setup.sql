-- Umagri, for a new Supabase project. Run the entire script in SQL Editor.
begin;

create table if not exists public.farm_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 100),
  created_at timestamptz not null default now()
);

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
drop trigger if exists farm_profile_created on auth.users;
create trigger farm_profile_created after insert on auth.users
  for each row execute function public.farm_create_profile();

insert into public.farm_profiles (id, full_name)
select id, coalesce(nullif(left(trim(raw_user_meta_data ->> 'full_name'), 100), ''), 'Farmer')
from auth.users on conflict (id) do nothing;

-- Only use names actually supplied separately. Preserve legacy full names.
update public.farm_profiles p
set first_name = coalesce(p.first_name, nullif(left(trim(u.raw_user_meta_data ->> 'first_name'), 50), '')),
    last_name = coalesce(p.last_name, nullif(left(trim(u.raw_user_meta_data ->> 'last_name'), 50), ''))
from auth.users u
where p.id = u.id and (
  (p.first_name is null and u.raw_user_meta_data ? 'first_name') or
  (p.last_name is null and u.raw_user_meta_data ? 'last_name')
);

create table if not exists public.farm_reports (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.farm_profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 100),
  crop text not null check (char_length(trim(crop)) between 1 and 60),
  place text not null check (char_length(trim(place)) between 1 and 80),
  details text not null check (char_length(trim(details)) between 1 and 2500),
  media_path text unique,
  created_at timestamptz not null default now(),
  constraint farm_media_path check (media_path is null or
    media_path ~ ('^' || author_id::text || '/[0-9a-f]{32}[.](jpg|png|webp|mp4|webm|mov)$'))
);
create index if not exists farm_reports_feed on public.farm_reports(author_id, created_at desc, id desc);

alter table public.farm_profiles enable row level security;
alter table public.farm_reports enable row level security;
revoke all on public.farm_profiles, public.farm_reports from public, anon, authenticated;
grant select on public.farm_profiles, public.farm_reports to authenticated;
grant insert (title,crop,place,details,media_path) on public.farm_reports to authenticated;

drop policy if exists farm_profile_read on public.farm_profiles;
create policy farm_profile_read on public.farm_profiles for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists farm_report_read on public.farm_reports;
create policy farm_report_read on public.farm_reports for select to authenticated
  using (author_id = (select auth.uid()));
drop policy if exists farm_report_create on public.farm_reports;
create policy farm_report_create on public.farm_reports for insert to authenticated
  with check (author_id = (select auth.uid()));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('farmsense-reports','farmsense-reports',false,26214400,
  array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists farm_media_upload on storage.objects;
create policy farm_media_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'farmsense-reports' and
    name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{32}[.](jpg|png|webp|mp4|webm|mov)$'));
drop policy if exists farm_media_read on storage.objects;
create policy farm_media_read on storage.objects for select to authenticated
  using (bucket_id = 'farmsense-reports' and split_part(name,'/',1) = (select auth.uid())::text);
-- Allow cleanup of failed uploads without deleting attachments from saved reports.
drop policy if exists farm_media_cleanup on storage.objects;
create policy farm_media_cleanup on storage.objects for delete to authenticated
  using (bucket_id = 'farmsense-reports' and split_part(name,'/',1) = (select auth.uid())::text
    and not exists (select 1 from public.farm_reports r where r.media_path = storage.objects.name));
commit;
