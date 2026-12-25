-- Run after outcomes.sql and report-categories.sql.
begin;
create index if not exists uma_resolved on public.farm_solutions(report_id)
 where outcome='Fully resolved';

create or replace function public.uma_cases(terms jsonb)
returns table(report_id uuid,title text,region text,problem text,answer text,note text)
language sql stable security definer set search_path='' as $$
 with groups as materialized (
   select array(select jsonb_array_elements_text(g) limit 20) words
   from jsonb_array_elements(terms) g limit 16
 )
 select r.id,r.title,r.region,left(r.details,900),c.body,s.note
 from public.farm_solutions s
 join public.farm_reports r on r.id=s.report_id
 join public.farm_comments c on c.id=s.comment_id and c.report_id=r.id
 cross join lateral (
   select count(*) hits, count(*) filter(where words && regexp_split_to_array(lower(r.title),'[^a-z0-9]+')) headline
   from groups where words && regexp_split_to_array(lower(concat_ws(' ',r.title,r.crop,r.details)),'[^a-z0-9]+')
 ) ranker
 where auth.uid() is not null and r.shared and s.outcome='Fully resolved'
 and hits>=least(2,greatest(1,jsonb_array_length(terms)))
 order by hits desc,headline desc,s.followed_at desc,r.id limit 3
$$;
revoke all on function public.uma_cases(jsonb) from public,anon;
grant execute on function public.uma_cases(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
