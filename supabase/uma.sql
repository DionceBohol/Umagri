-- Run once in the Umagri Supabase SQL Editor. Safe to rerun.
begin;
create table if not exists public.uma_chats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  messages jsonb not null check (jsonb_typeof(messages) = 'array'
    and jsonb_array_length(messages) between 2 and 60 and octet_length(messages::text) <= 512000),
  saved_at timestamptz not null default now()
);
create index if not exists uma_owner_saved on public.uma_chats(owner_id, saved_at desc);
alter table public.uma_chats enable row level security;
revoke all on public.uma_chats from public, anon, authenticated;
grant select, delete on public.uma_chats to authenticated;
grant insert (title, messages), update (messages) on public.uma_chats to authenticated;
drop policy if exists uma_own_chats on public.uma_chats;
create policy uma_own_chats on public.uma_chats for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create or replace function public.uma_saved_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.saved_at := now();
  return new;
end;
$$;
drop trigger if exists uma_updated on public.uma_chats;
create trigger uma_updated before update on public.uma_chats
  for each row execute function public.uma_saved_at();

-- Only a daily count, never prompts or responses. One rolling row per user.
create table if not exists public.uma_usage (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  day date not null,
  requests int not null
);
alter table public.uma_usage enable row level security;
revoke all on public.uma_usage from public, anon, authenticated;
create or replace function public.uma_take_request() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.uma_usage as u values (auth.uid(),current_date,1)
  on conflict (owner_id) do update
    set day=current_date, requests=case when u.day=current_date then u.requests+1 else 1 end
    where u.day<>current_date or u.requests<20;
  return found;
end;
$$;
revoke execute on function public.uma_take_request() from public,anon;
grant execute on function public.uma_take_request() to authenticated;
commit;
