-- Run after solutions.sql. An outcome belongs to one acceptance, not the entire report.
begin;
alter table public.farm_solutions
 add column if not exists outcome text check(outcome in ('Fully resolved','Improved','No improvement','Condition worsened')),
 add column if not exists note text check(length(note)<=800),
 add column if not exists followed_at timestamptz,
 add column if not exists before_path text,
 add column if not exists after_path text;

create or replace function public.farm_clear_outcome() returns trigger
 language plpgsql set search_path='' as $$
begin
 new.outcome=null; new.note=null; new.followed_at=null;
 new.before_path=null; new.after_path=null;
 return new;
end $$;
drop trigger if exists clear_outcome on public.farm_solutions;
create trigger clear_outcome before update of comment_id on public.farm_solutions
 for each row when(old.comment_id is distinct from new.comment_id)
 execute function public.farm_clear_outcome();

create or replace function public.farm_outcomes(ids uuid[])
returns table(report_id uuid,comment_id uuid,accepted_at timestamptz,outcome text,
 note text,followed_at timestamptz,before_path text,after_path text)
 language sql stable security definer set search_path='' as $$
 select s.report_id,s.comment_id,s.accepted_at,s.outcome,s.note,s.followed_at,
 coalesce(s.before_path,case when r.media_path ~ '[.](jpg|png|webp)$' then r.media_path end),s.after_path
 from public.farm_solutions s join public.farm_reports r on r.id=s.report_id
 where auth.uid() is not null and r.shared and r.id=any(ids)
$$;

create or replace function public.farm_save_outcome(target uuid, accepted timestamptz,
 result text, details text, photo_before text, photo_after text)
returns void language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid;
 report uuid;
 path text;
begin
 select r.author_id,r.id into owner_id,report from public.farm_reports r
 join public.farm_solutions s on s.report_id=r.id
 where r.shared and s.comment_id=target and s.accepted_at=accepted and r.author_id=auth.uid()
 for update of r,s;
 if report is null or result is null then raise exception 'Solution unavailable'; end if;
 foreach path in array array[photo_before,photo_after] loop
   if path is not null and (path !~ ('^'||owner_id::text||'/[0-9a-f]{32}[.](jpg|png|webp)$')
     or not exists(select 1 from storage.objects o where o.bucket_id='farmsense-reports' and o.name=path)
     or exists(select 1 from public.farm_reports r where r.media_path=path)) then
     raise exception 'Invalid follow-up photo';
   end if;
 end loop;
 update public.farm_solutions set outcome=result,note=trim(details),followed_at=now(),
 before_path=coalesce(photo_before,before_path),after_path=coalesce(photo_after,after_path)
 where report_id=report;
end $$;

create or replace function public.farm_shared_outcome_photo(path text) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.farm_solutions s join public.farm_reports r on r.id=s.report_id
 where r.shared and path in (s.before_path,s.after_path))
$$;
drop policy if exists outcome_photo_read on storage.objects;
create policy outcome_photo_read on storage.objects for select to authenticated
 using(bucket_id='farmsense-reports' and public.farm_shared_outcome_photo(name));
revoke execute on function public.farm_clear_outcome(),public.farm_outcomes(uuid[]),
 public.farm_save_outcome(uuid,timestamptz,text,text,text,text),public.farm_shared_outcome_photo(text)
 from public,anon,authenticated;
grant execute on function public.farm_outcomes(uuid[]),
 public.farm_save_outcome(uuid,timestamptz,text,text,text,text),public.farm_shared_outcome_photo(text)
 to authenticated;
notify pgrst,'reload schema';
commit;
