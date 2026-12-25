-- Replace the placeholder with your registered email before running in SQL Editor.
insert into public.farm_profiles (id, full_name)
select id, coalesce(nullif(left(trim(raw_user_meta_data ->> 'full_name'), 100), ''), 'Farmer')
from auth.users
where lower(email) = lower('YOUR_EMAIL_HERE')
on conflict (id) do nothing
returning id, full_name;
