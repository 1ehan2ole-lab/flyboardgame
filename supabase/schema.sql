-- FlyBoardGame database schema for Supabase (free plan).
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  login text not null unique,
  role text not null default 'user' check (role in ('user', 'mod', 'admin')),
  title text not null default '',
  can_add_games boolean not null default false,
  can_delete_comments boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.games (
  id text primary key,
  title text not null,
  data jsonb not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references public.games(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_login text not null,
  text text not null,
  parent_id uuid references public.comments(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- First registered user becomes admin, everyone else is a regular user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, login, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'login', split_part(new.email, '@', 1)),
    case when (select count(*) from public.profiles) = 0 then 'admin' else 'user' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.can_add_games()
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and (role = 'admin' or can_add_games));
$$;

create or replace function public.can_moderate()
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and (role = 'admin' or can_delete_comments));
$$;

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.comments enable row level security;

drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select using (true);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "games_read" on public.games;
create policy "games_read" on public.games for select using (true);
drop policy if exists "games_insert_admin" on public.games;
drop policy if exists "games_insert_allowed" on public.games;
create policy "games_insert_allowed" on public.games for insert with check (public.can_add_games());
drop policy if exists "games_update_admin" on public.games;
create policy "games_update_admin" on public.games for update using (public.is_admin());
drop policy if exists "games_delete_admin" on public.games;
create policy "games_delete_admin" on public.games for delete using (public.is_admin());

drop policy if exists "comments_read" on public.comments;
create policy "comments_read" on public.comments for select using (true);
drop policy if exists "comments_insert_own" on public.comments;
create policy "comments_insert_own" on public.comments for insert with check (auth.uid() = user_id);
drop policy if exists "comments_delete_own_or_admin" on public.comments;
drop policy if exists "comments_delete_allowed" on public.comments;
create policy "comments_delete_allowed" on public.comments for delete using (
  auth.uid() = user_id or public.is_admin() or public.can_moderate()
);

create or replace function public.set_my_nickname(new_nickname text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set login = btrim(new_nickname)
  where id = auth.uid();
end;
$$;

revoke all on function public.set_my_nickname(text) from public;
grant execute on function public.set_my_nickname(text) to authenticated;
