-- Run after comment-management.sql, comment-replies.sql and notifications.sql.
begin;
alter table public.farm_notifications drop constraint if exists farm_notifications_kind_check;
alter table public.farm_notifications add constraint farm_notifications_kind_check
 check(kind in ('like','comment','reply','helpful','solution'));

create table if not exists public.farm_helpful (
 comment_id uuid references public.farm_comments(id) on delete cascade,
 voter uuid references public.farm_profiles(id) on delete cascade,
 primary key(comment_id,voter)
);
create table if not exists public.farm_solutions (
 report_id uuid primary key references public.farm_reports(id) on delete cascade,
 comment_id uuid unique not null references public.farm_comments(id) on delete cascade,
 accepted_at timestamptz not null default now()
);
alter table public.farm_helpful enable row level security;
alter table public.farm_solutions enable row level security;
revoke all on public.farm_helpful, public.farm_solutions from public,anon,authenticated;

-- All writes go through this function. Lock the report so concurrent decisions
-- cannot leave multiple accepted answers or race a change in visibility.
create or replace function public.farm_feedback(target uuid, decision text)
returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 owner_id uuid;
 writer uuid;
 report uuid;
 event_kind text;
begin
 select r.id,r.author_id,c.author_id into report,owner_id,writer
 from public.farm_comments c join public.farm_reports r on r.id=c.report_id
 where c.id=target and r.shared for update of r,c;
 if actor is null or report is null then raise exception 'Report unavailable'; end if;
 if decision='vote' then
   insert into public.farm_helpful values(target,actor) on conflict do nothing;
   if found then event_kind:='helpful'; end if;
 elsif decision='unvote' then
   delete from public.farm_helpful where comment_id=target and voter=actor;
 elsif actor=owner_id and decision='accept' then
   insert into public.farm_solutions as s(report_id,comment_id) values(report,target)
   on conflict(report_id) do update set comment_id=excluded.comment_id,accepted_at=now()
   where s.comment_id<>excluded.comment_id;
   if found then event_kind:='solution'; end if;
 elsif actor=owner_id and decision='reopen' then
   delete from public.farm_solutions where report_id=report and comment_id=target;
 else raise exception 'Invalid action or permission denied';
 end if;
 if event_kind is not null and actor<>writer then
   insert into public.farm_notifications(recipient_id,actor_id,actor_name,kind,report_id)
   select writer,actor,coalesce(nullif(full_name,''),'Farmer'),event_kind,report
   from public.farm_profiles where id=actor;
 end if;
end $$;

-- Do not carry an endorsement over to a rewritten answer.
create or replace function public.farm_reset_feedback() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.farm_solutions where comment_id=new.id;
 delete from public.farm_helpful where comment_id=new.id;
 return new;
end $$;
drop trigger if exists reset_feedback on public.farm_comments;
create trigger reset_feedback after update of body on public.farm_comments
 for each row when(old.body is distinct from new.body) execute function public.farm_reset_feedback();

create or replace function public.farm_comment_feedback(report uuid)
returns table(comment_id uuid,votes bigint,voted boolean,accepted boolean)
language sql stable security definer set search_path='' as $$
 select c.id,count(h.voter),coalesce(bool_or(h.voter=auth.uid()),false),s.comment_id is not null
 from public.farm_comments c join public.farm_reports r on r.id=c.report_id
 left join public.farm_helpful h on h.comment_id=c.id
 left join public.farm_solutions s on s.comment_id=c.id
 where r.shared and r.id=report and auth.uid() is not null
 group by c.id,s.comment_id
$$;

-- Guests may see public report metadata and totals, never the comment text or author.
create or replace function public.farm_verified(ids uuid[] default null)
returns table(report_id uuid,title text,region text,category text,answer text,farmer text,votes bigint)
language sql stable security definer set search_path='' as $$
 select r.id,r.title,r.region,r.category::text,
 case when auth.uid() is not null then c.body end,
 case when auth.uid() is not null then c.display_name end,
 (select count(*) from public.farm_helpful h where h.comment_id=c.id) as votes
 from public.farm_solutions s join public.farm_reports r on r.id=s.report_id
 join public.farm_comments c on c.id=s.comment_id and c.report_id=r.id
 where r.shared and (ids is null or r.id=any(ids))
 order by votes desc,s.accepted_at desc,r.id
$$;
revoke execute on function public.farm_feedback(uuid,text),public.farm_comment_feedback(uuid),
 public.farm_verified(uuid[]),public.farm_reset_feedback() from public,anon,authenticated;
grant execute on function public.farm_feedback(uuid,text),public.farm_comment_feedback(uuid) to authenticated;
grant execute on function public.farm_verified(uuid[]) to anon,authenticated;
notify pgrst,'reload schema';
commit;
