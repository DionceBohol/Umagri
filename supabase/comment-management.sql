-- Run after community.sql. Comment authors may edit their own text.
-- Authors and report owners may delete comments on shared reports.
begin;
alter table public.farm_comments add column if not exists edited_at timestamptz;
create or replace function public.farm_comment_edited() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.body is distinct from old.body then new.edited_at=now(); end if;
  return new;
end $$;
drop trigger if exists farm_comment_edited on public.farm_comments;
create trigger farm_comment_edited before update of body on public.farm_comments
for each row execute function public.farm_comment_edited();
grant update(body),delete on public.farm_comments to authenticated;
drop policy if exists comment_edit on public.farm_comments;
create policy comment_edit on public.farm_comments for update to authenticated
using (author_id=auth.uid())
with check (author_id=auth.uid());
drop policy if exists comment_delete on public.farm_comments;
create policy comment_delete on public.farm_comments for delete to authenticated
using (author_id=auth.uid() or exists (
 select 1 from public.farm_reports r where r.id=report_id and r.author_id=auth.uid()
));
notify pgrst,'reload schema';
commit;

