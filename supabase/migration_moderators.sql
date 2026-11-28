-- Run this once in Supabase SQL Editor for the existing project.
-- Adds moderator rights, custom titles and editable permissions.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('user', 'mod', 'admin'));

alter table public.profiles
  add column if not exists title text not null default '',
  add column if not exists can_add_games boolean not null default false,
  add column if not exists can_delete_comments boolean not null default false;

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

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "games_insert_admin" on public.games;
drop policy if exists "games_insert_allowed" on public.games;
create policy "games_insert_allowed" on public.games for insert with check (public.can_add_games());

drop policy if exists "comments_delete_own_or_admin" on public.comments;
drop policy if exists "comments_delete_allowed" on public.comments;
create policy "comments_delete_allowed" on public.comments for delete using (
  auth.uid() = user_id or public.is_admin() or public.can_moderate()
);
