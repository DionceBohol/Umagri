-- Umagri: run in Supabase SQL Editor after community.sql and post-owner.sql.
-- Retain legacy values. No reports or columns are deleted.
begin;
alter table public.farm_reports
  alter column place drop not null,
  alter column crop drop not null,
  add column if not exists category text check (category in ('Crop','Livestock'));

grant insert(category,region), update(category,region) on public.farm_reports to authenticated;

-- Only classify exact known names. Never infer geography from a free-form location.
drop trigger if exists farm_require_classification on public.farm_reports;
with known as (
  select id, case
    when lower(btrim(crop)) in ('crop','crops','rice','humay','palay','bugas','corn','maize','mais',
      'tomato','tomatoes','kamatis','banana','bananas','saging','coconut','coconuts','lubi','niyog',
      'eggplant','talong','tarong','squash','kalabasa','mango','mangoes','mangga','cassava','balanghoy',
      'kamotengkahoy','onion','onions','sibuyas','chili','sili','vegetables','utanon','sugarcane') then 'Crop'
    when lower(btrim(crop)) in ('livestock','goat','goats','kanding','kambing','chicken','chickens',
      'hen','hens','manok','pig','pigs','swine','baboy','cow','cows','cattle','baka','duck','ducks',
      'itik','carabao','buffalo','kabaw','kalabaw','sheep','poultry','hog','hogs') then 'Livestock'
  end as kind from public.farm_reports where category is null
)
update public.farm_reports r set category=k.kind from known k
where r.id=k.id and k.kind is not null;

-- Allow visibility changes on old posts even when their classifications are missing.
create or replace function public.farm_require_classification()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.category is null or new.category not in ('Crop','Livestock') then
    raise exception 'Choose Crop or Livestock' using errcode='23514';
  end if;
  if new.region is null or new.region not in (
    'NCR','CAR','Ilocos Region','Cagayan Valley','Central Luzon','CALABARZON','MIMAROPA',
    'Bicol Region','Western Visayas','Negros Island Region','Central Visayas','Eastern Visayas',
    'Zamboanga Peninsula','Northern Mindanao','Davao Region','SOCCSKSARGEN','Caraga','BARMM'
  ) then
    raise exception 'Select a valid region' using errcode='23514';
  end if;
  return new;
end $$;
create trigger farm_require_classification
before insert or update of title,details,region,category,crop,place on public.farm_reports
for each row execute function public.farm_require_classification();

create index if not exists farm_shared_category_region
  on public.farm_reports(category,region,created_at desc,id desc) where shared;

create or replace function public.farm_feed(concepts jsonb, area text, skip_count integer, filter_category text)
returns setof public.farm_reports language sql stable security invoker set search_path='' as $$
  with terms as materialized (
    select array(select jsonb_array_elements_text(g)) words
    from jsonb_array_elements(concepts) g limit 16
  )
  select r.* from public.farm_reports r
  cross join lateral (
    select sum(case
      when words && regexp_split_to_array(lower(r.title),'[^a-z0-9]+') then 5
      when words && regexp_split_to_array(lower(r.crop),'[^a-z0-9]+') then 4
      when words && regexp_split_to_array(lower(r.details),'[^a-z0-9]+') then 3
      when words && regexp_split_to_array(lower(concat_ws(' ',r.region,r.display_name)),'[^a-z0-9]+') then 2
      else 0 end) score from terms
  ) ranker
  where r.shared and (filter_category='' or r.category=filter_category)
    and (area='' or r.region=area or (area='-' and r.region is null))
    and (concepts='[]'::jsonb or score>0)
  order by score desc,r.created_at desc,r.id desc limit 11 offset greatest(0,skip_count)
$$;
-- The existing three-argument call continues to show all categories.
create or replace function public.farm_feed(concepts jsonb, area text, skip_count integer)
returns setof public.farm_reports language sql stable security invoker set search_path='' as $$
  select * from public.farm_feed(concepts,area,skip_count,'')
$$;
revoke execute on function public.farm_feed(jsonb,text,integer,text) from public,anon;
grant execute on function public.farm_feed(jsonb,text,integer,text) to authenticated;
notify pgrst,'reload schema';
commit;
