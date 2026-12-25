begin;
-- community.sql already restricts updates to the author via farm_visibility.
do $$ begin
 if not exists (select 1 from pg_policies where schemaname='public' and tablename='farm_reports' and policyname='farm_visibility' and cmd='UPDATE')
 or not (select relrowsecurity from pg_class where oid='public.farm_reports'::regclass)
 then raise exception 'Apply community.sql first'; end if;
end $$;
grant update(title,crop,place,region,details),delete on public.farm_reports to authenticated;
create policy farm_owner_delete on public.farm_reports for delete to authenticated using(author_id=(select auth.uid()));
notify pgrst,'reload schema';
commit;
