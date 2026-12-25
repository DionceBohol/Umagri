-- Apply after settings.sql and solutions.sql.
begin;
alter table public.farm_profiles
 add column if not exists experience_years smallint check(experience_years between 0 and 100),
 add column if not exists specialization text check(length(specialization)<=80),
 add column if not exists farm_region text check(farm_region in (
    'NCR','CAR','Ilocos Region','Cagayan Valley','Central Luzon','CALABARZON','MIMAROPA',
    'Bicol Region','Western Visayas','Negros Island Region','Central Visayas','Eastern Visayas',
    'Zamboanga Peninsula','Northern Mindanao','Davao Region','SOCCSKSARGEN','Caraga','BARMM'));
create index if not exists farm_comments_by_author on public.farm_comments(author_id,report_id);

create or replace function public.farm_save_farmer(given text,family text,years integer,focus_area text,area text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.farm_update_profile(given,family);
 update public.farm_profiles set experience_years=years,specialization=nullif(trim(focus_area),''),
   farm_region=nullif(trim(area),'') where id=auth.uid();
end $$;

-- Identify authors by visible posts/comments. Never return account IDs or email.
create or replace function public.farm_reputation(source_type text,items uuid[])
returns table(item_id uuid,farmer text,experience_years smallint,specialization text,
 farm_region text,helpful bigint,solutions bigint)
language sql stable security definer set search_path='' as $$
 with visible as (
   select r.id,r.author_id from public.farm_reports r
    where source_type='report' and r.id=any(items) and (r.shared or r.author_id=auth.uid())
   union all
   select c.id,c.author_id from public.farm_comments c join public.farm_reports r on r.id=c.report_id
    where source_type='comment' and c.id=any(items) and r.shared and auth.uid() is not null
   union all
   select auth.uid(),auth.uid() where source_type='self' and auth.uid() is not null
 ), totals as (
   select c.author_id,count(h.voter) as votes,count(distinct s.comment_id) as accepted
   from public.farm_comments c join public.farm_reports r on r.id=c.report_id and r.shared
   left join public.farm_helpful h on h.comment_id=c.id and h.voter<>c.author_id
   left join public.farm_solutions s on s.comment_id=c.id and r.author_id<>c.author_id
   where c.author_id in (select author_id from visible)
   group by c.author_id
 )
 select v.id,p.full_name,p.experience_years,p.specialization,p.farm_region,
 coalesce(t.votes,0),coalesce(t.accepted,0)
 from visible v join public.farm_profiles p on p.id=v.author_id
 left join totals t on t.author_id=v.author_id
$$;
revoke execute on function public.farm_save_farmer(text,text,integer,text,text),public.farm_reputation(text,uuid[]) from public,anon,authenticated;
grant execute on function public.farm_save_farmer(text,text,integer,text,text) to authenticated;
grant execute on function public.farm_reputation(text,uuid[]) to anon,authenticated;
notify pgrst,'reload schema';
commit;
