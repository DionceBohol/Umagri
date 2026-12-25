begin;
create or replace function public.farm_update_profile(given text, family text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); g text:=trim(given); f text:=trim(family);
begin
 if uid is null then raise exception 'Authentication required'; end if;
 if g is null or f is null or length(g) not between 1 and 50 or length(f) not between 1 and 50 then
   raise exception 'Invalid name';
 end if;
 update public.farm_profiles set first_name=g,last_name=f,full_name=g||' '||f where id=uid;
 if not found then raise exception 'Profile not found'; end if;
 update public.farm_reports set display_name=g||' '||f where author_id=uid;
 update public.farm_comments set display_name=g||' '||f where author_id=uid;
end $$;
revoke execute on function public.farm_update_profile(text,text) from public,anon;
grant execute on function public.farm_update_profile(text,text) to authenticated;
notify pgrst,'reload schema';
commit;

