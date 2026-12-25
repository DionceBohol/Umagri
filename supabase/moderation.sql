-- Run after community.sql. Assign a reviewer manually using their Auth user UUID:
-- insert into public.farm_reviewers(user_id) values ('REPLACE_WITH_AUTH_UUID') on conflict do nothing;
begin;
create table if not exists public.farm_reviewers(
 user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.farm_flags(
 id uuid primary key default gen_random_uuid(),
 reporter uuid references auth.users(id) on delete set null,
 subject uuid references auth.users(id) on delete set null,
 target_type text not null check(target_type in ('post','comment','account')),
 target_id uuid not null,
 report_id uuid not null,
 reason text not null check(reason in ('Agricultural misinformation','Dangerous advice','Spam','Harassment','Inappropriate content','Fraudulent accounts')),
 details text not null check(length(details)<=1000),
 evidence text not null,
 created_at timestamptz not null default now(),
 status text not null default 'Pending' check(status in ('Pending','Reviewed','Dismissed')),
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz
);
create unique index if not exists farm_pending_flag on public.farm_flags(reporter,target_type,target_id) where status='Pending';
create index if not exists farm_flags_queue on public.farm_flags(status,created_at desc);
alter table public.farm_reviewers enable row level security;
alter table public.farm_flags enable row level security;
revoke all on public.farm_flags,public.farm_reviewers from public,anon,authenticated;
create or replace function public.farm_is_reviewer() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.farm_reviewers where user_id=auth.uid())
$$;
drop policy if exists reviewer_queue on public.farm_flags;
create policy reviewer_queue on public.farm_flags for select to authenticated using ((select public.farm_is_reviewer()));
grant select on public.farm_flags to authenticated;

create or replace function public.farm_flag(origin text,item uuid,account_flag boolean,category text,explanation text)
returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 writer uuid;
 report uuid;
 excerpt text;
begin
 if actor is null then raise exception 'Authentication required'; end if;
 if origin='post' then
  select r.author_id,r.id,concat_ws(E'\n',r.display_name,r.title,r.details) into writer,report,excerpt
  from public.farm_reports r where r.id=item and r.shared;
 elsif origin='comment' then
  select c.author_id,c.report_id,concat_ws(E'\n',c.display_name,c.body) into writer,report,excerpt
  from public.farm_comments c join public.farm_reports r on c.report_id=r.id where c.id=item and r.shared;
 end if;
 if writer is null or actor=writer then raise exception 'Target unavailable'; end if;
 insert into public.farm_flags(reporter,subject,target_type,target_id,report_id,reason,details,evidence)
 values(actor,writer,case when account_flag then 'account' else origin end,
 case when account_flag then writer else item end,report,category,trim(explanation),excerpt)
 on conflict do nothing;
 if not found then raise exception 'Already pending'; end if;
end $$;

create or replace function public.farm_review(flag uuid,decision text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.farm_is_reviewer() or decision not in ('Reviewed','Dismissed') then raise exception 'Not authorized'; end if;
 update public.farm_flags set status=decision,reviewed_by=auth.uid(),reviewed_at=now() where id=flag and status='Pending';
 if not found then raise exception 'Review unavailable'; end if;
end $$;
revoke execute on function public.farm_is_reviewer(),public.farm_flag(text,uuid,boolean,text,text),public.farm_review(uuid,text) from public,anon;
grant execute on function public.farm_is_reviewer(),public.farm_flag(text,uuid,boolean,text,text),public.farm_review(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
