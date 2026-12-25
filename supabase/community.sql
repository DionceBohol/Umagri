-- Apply after setup.sql, including for existing installations.
begin;
alter table public.farm_reports
  add column if not exists shared boolean not null default false,
  add column if not exists region text check (length(region) between 1 and 60),
  add column if not exists display_name text;
create index if not exists shared_reports on public.farm_reports(created_at desc,id desc) where shared;
grant insert (shared,region), update (shared) on public.farm_reports to authenticated;
drop policy if exists farm_shared on public.farm_reports;
create policy farm_shared on public.farm_reports for select to authenticated using (shared);
drop policy if exists farm_visibility on public.farm_reports;
create policy farm_visibility on public.farm_reports for update to authenticated
 using (author_id=auth.uid()) with check (author_id=auth.uid());
drop policy if exists farm_shared_media on storage.objects;
create policy farm_shared_media on storage.objects for select to authenticated using (
 bucket_id='farmsense-reports' and exists (
 select 1 from public.farm_reports r where r.shared and r.media_path=storage.objects.name));

create table if not exists public.farm_comments (
 id uuid primary key default gen_random_uuid(),
 report_id uuid not null references public.farm_reports(id) on delete cascade,
 author_id uuid not null default auth.uid() references public.farm_profiles(id) on delete cascade,
 display_name text not null,
 body text not null check(length(trim(body)) between 1 and 800),
 created_at timestamptz not null default now()
);
create index if not exists report_comments on public.farm_comments(report_id,created_at);
alter table public.farm_comments enable row level security;
revoke all on public.farm_comments from public,anon,authenticated;
grant select,insert(report_id,body) on public.farm_comments to authenticated;
drop policy if exists comment_read on public.farm_comments;
create policy comment_read on public.farm_comments for select to authenticated using
 (exists(select 1 from public.farm_reports r where r.id=report_id and r.shared));
drop policy if exists comment_write on public.farm_comments;
create policy comment_write on public.farm_comments for insert to authenticated with check
 (author_id=auth.uid() and exists(select 1 from public.farm_reports r where r.id=report_id and r.shared));

-- Capture the author's own display name without exposing the profiles table.
create or replace function public.farm_set_name() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
 select full_name into new.display_name from public.farm_profiles where id=new.author_id;
 return new;
end $$;
drop trigger if exists report_name on public.farm_reports;
create trigger report_name before insert or update of shared on public.farm_reports
 for each row execute function public.farm_set_name();
drop trigger if exists comment_name on public.farm_comments;
create trigger comment_name before insert on public.farm_comments
 for each row execute function public.farm_set_name();

-- Each query concept contains equivalent terms. Count each concept once per field.
create or replace function public.farm_feed(concepts jsonb, area text, skip_count integer)
returns setof public.farm_reports language sql stable security invoker set search_path='' as $$
 with terms as materialized (
   select array(select jsonb_array_elements_text(g)) words
   from jsonb_array_elements(concepts) g limit 16
 )
 select r.* from public.farm_reports r
 cross join lateral (
   select sum(case
     when words && regexp_split_to_array(lower(r.title),'[^a-z0-9]+') then 5
     when words && regexp_split_to_array(lower(r.crop),'[^a-z0-9]+') then 4
     when words && regexp_split_to_array(lower(r.details),'[^a-z0-9]+') then 3
     when words && regexp_split_to_array(lower(concat_ws(' ',r.place,r.region,r.display_name)),'[^a-z0-9]+') then 2
     else 0 end) score from terms
 ) ranker
 where r.shared and (area='' or r.region=area or (area='-' and r.region is null))
 and (concepts='[]'::jsonb or score>0)
 order by score desc,r.created_at desc,r.id desc limit 11 offset greatest(0,skip_count)
$$;
revoke execute on function public.farm_feed(jsonb,text,integer) from public,anon;
grant execute on function public.farm_feed(jsonb,text,integer) to authenticated;
commit;
