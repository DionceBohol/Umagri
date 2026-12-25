-- Run after community.sql, likes.sql and comment-replies.sql.
begin;
create table if not exists public.farm_notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references public.farm_profiles(id) on delete cascade,
 actor_id uuid not null references public.farm_profiles(id) on delete cascade,
 actor_name text not null,
 kind text not null check(kind in ('like','comment','reply')),
 report_id uuid not null references public.farm_reports(id) on delete cascade,
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create index if not exists farm_notifications_recipient on public.farm_notifications(recipient_id,created_at desc);
alter table public.farm_notifications enable row level security;
revoke all on public.farm_notifications from public,anon,authenticated;
grant select,update(read_at) on public.farm_notifications to authenticated;
drop policy if exists notification_read on public.farm_notifications;
create policy notification_read on public.farm_notifications for select to authenticated using(recipient_id=auth.uid());
drop policy if exists notification_update on public.farm_notifications;
create policy notification_update on public.farm_notifications for update to authenticated
 using(recipient_id=auth.uid()) with check(recipient_id=auth.uid());

create or replace function public.farm_notify_interaction() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid;
 actor uuid;
 actor_label text;
 reply_author uuid;
begin
 actor:=new.author_id;
 select r.author_id into owner_id from public.farm_reports r where r.id=new.report_id and r.shared;
 if owner_id is null then return new; end if;
 select coalesce(nullif(p.full_name,''),'Farmer') into actor_label from public.farm_profiles p where p.id=actor;
 actor_label:=coalesce(actor_label,'Farmer');
 if new.parent_id is not null then
     select c.author_id into reply_author from public.farm_comments c where c.id=new.parent_id and c.report_id=new.report_id;
   end if;
   if owner_id<>actor then
     insert into public.farm_notifications(recipient_id,actor_id,actor_name,kind,report_id)
     values(owner_id,actor,actor_label,case when reply_author=owner_id then 'reply' else 'comment' end,new.report_id);
   end if;
   if reply_author is not null and reply_author<>actor and reply_author<>owner_id then
     insert into public.farm_notifications(recipient_id,actor_id,actor_name,kind,report_id)
     values(reply_author,actor,actor_label,'reply',new.report_id);
   end if;
 return new;
end $$;
revoke execute on function public.farm_notify_interaction() from public,anon,authenticated;

create or replace function public.farm_notify_like() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.farm_notifications(recipient_id,actor_id,actor_name,kind,report_id)
 select r.author_id,new.user_id,coalesce(nullif(p.full_name,''),'Farmer'),'like',r.id
 from public.farm_reports r join public.farm_profiles p on p.id=new.user_id
 where r.id=new.report_id and r.shared and r.author_id<>new.user_id;
 return new;
end $$;
revoke execute on function public.farm_notify_like() from public,anon,authenticated;
drop trigger if exists notify_farm_like on public.farm_likes;
create trigger notify_farm_like after insert on public.farm_likes for each row execute function public.farm_notify_like();
drop trigger if exists notify_farm_comment on public.farm_comments;
create trigger notify_farm_comment after insert on public.farm_comments for each row execute function public.farm_notify_interaction();
notify pgrst,'reload schema';
commit;

