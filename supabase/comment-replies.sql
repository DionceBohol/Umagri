-- Run after community.sql and comment-management.sql.
begin;
alter table public.farm_comments add column if not exists parent_id uuid
 references public.farm_comments(id) on delete set null;
create index if not exists farm_comment_parent on public.farm_comments(parent_id);
grant insert(parent_id) on public.farm_comments to authenticated;
create or replace function public.farm_validate_reply() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.parent_id is not null and not exists (
   select 1 from public.farm_comments c
   where c.id=new.parent_id and c.report_id=new.report_id and c.parent_id is null
 ) then raise exception 'Reply must belong to a top-level comment on the same report'; end if;
 return new;
end $$;
drop trigger if exists farm_validate_reply on public.farm_comments;
create trigger farm_validate_reply before insert or update of parent_id,report_id on public.farm_comments
for each row execute function public.farm_validate_reply();
notify pgrst,'reload schema';
commit;

