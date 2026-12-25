begin;
create table public.farm_likes (
 report_id uuid references public.farm_reports on delete cascade,
 user_id uuid default auth.uid() references public.farm_profiles on delete cascade,
 primary key(report_id,user_id)
);
alter table public.farm_likes enable row level security;
revoke all on public.farm_likes from public,anon,authenticated;
grant select,insert(report_id),delete on public.farm_likes to authenticated;
create policy likes_read on public.farm_likes for select to authenticated
 using (exists(select from public.farm_reports r where r.id=report_id and r.shared));
create policy likes_add on public.farm_likes for insert to authenticated
 with check (user_id=auth.uid() and exists(select from public.farm_reports r where r.id=report_id and r.shared));
create policy likes_remove on public.farm_likes for delete to authenticated
 using (user_id=auth.uid() and exists(select from public.farm_reports r where r.id=report_id and r.shared));
create function public.farm_reactions(ids uuid[])
returns table(report_id uuid, likes bigint, liked boolean, comments bigint)
language sql stable security invoker set search_path='' as $$
 select r.id, (select count(*) from public.farm_likes l where l.report_id=r.id),
 exists(select from public.farm_likes l where l.report_id=r.id and l.user_id=auth.uid()),
 (select count(*) from public.farm_comments c where c.report_id=r.id)
 from public.farm_reports r where r.shared and r.id=any(ids)
$$;
revoke execute on function public.farm_reactions(uuid[]) from public,anon;
grant execute on function public.farm_reactions(uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
