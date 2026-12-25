-- Run after community.sql, report-categories.sql and likes.sql.
begin;
create or replace view public.farm_public_reports with (security_barrier=true) as
select r.id,r.title,r.details,r.category,r.region,r.crop,r.created_at,r.display_name,
       r.media_path,r.shared,
       (select count(*) from public.farm_likes l where l.report_id=r.id) as likes,
       (select count(*) from public.farm_comments c where c.report_id=r.id) as comments
from public.farm_reports r where r.shared;
revoke all on public.farm_public_reports from public;
grant select on public.farm_public_reports to anon,authenticated;
drop policy if exists farm_public_media on storage.objects;
create policy farm_public_media on storage.objects for select to anon
using (bucket_id='farmsense-reports' and exists (
  select 1 from public.farm_public_reports r where r.media_path=storage.objects.name
));
notify pgrst,'reload schema';
commit;