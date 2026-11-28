-- Nickname + password accounts without Supabase Auth emails.
-- Run once in Supabase SQL Editor. Safe to run again.

create extension if not exists pgcrypto;

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  nickname text not null unique,
  password_hash text not null,
  role text not null default 'user' check (role in ('user', 'mod', 'admin')),
  title text not null default '',
  title_color text not null default '',
  can_add_games boolean not null default false,
  can_delete_comments boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  token text primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.accounts enable row level security;
alter table public.sessions enable row level security;

alter table public.comments drop constraint if exists comments_user_id_fkey;
alter table public.comments add constraint comments_user_id_fkey
  foreign key (user_id) references public.accounts(id) on delete cascade;

alter table public.games drop constraint if exists games_created_by_fkey;
alter table public.games add constraint games_created_by_fkey
  foreign key (created_by) references public.accounts(id) on delete set null;

create or replace function public.register_account(p_nickname text, p_hash text)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_role text; v_nick text;
begin
  v_nick := btrim(p_nickname);
  if length(v_nick) < 2 then raise exception 'Ник — минимум 2 символа'; end if;
  if exists (select 1 from public.accounts where nickname = v_nick) then
    raise exception 'Такой ник уже занят';
  end if;
  select case when count(*) = 0 then 'admin' else 'user' end into v_role from public.accounts;
  insert into public.accounts (nickname, password_hash, role)
  values (v_nick, p_hash, v_role) returning id into v_id;
  return json_build_object('id', v_id, 'nickname', v_nick, 'role', v_role);
end; $$;

create or replace function public.login_account(p_nickname text, p_hash text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_role text; v_nick text; v_token text;
begin
  v_nick := btrim(p_nickname);
  select id, role into v_id, v_role
  from public.accounts where nickname = v_nick and password_hash = p_hash;
  if v_id is null then raise exception 'Неправильный ник или пароль'; end if;
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.sessions (token, account_id) values (v_token, v_id);
  return json_build_object('token', v_token, 'id', v_id, 'nickname', v_nick, 'role', v_role);
end; $$;

create or replace function public.account_from_token(p_token text)
returns json language plpgsql security definer set search_path = public as $$
declare v json;
begin
  select json_build_object(
    'id', a.id, 'nickname', a.nickname, 'role', a.role, 'title', a.title,
    'title_color', a.title_color,
    'can_add_games', a.can_add_games, 'can_delete_comments', a.can_delete_comments
  ) into v
  from public.sessions s join public.accounts a on a.id = s.account_id
  where s.token = p_token;
  return v;
end; $$;

create or replace function public.logout_account(p_token text)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.sessions where token = p_token;
end; $$;

create or replace function public.set_my_nickname_token(p_token text, p_new text)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_nick text;
begin
  v_nick := btrim(p_new);
  if length(v_nick) < 2 then raise exception 'Ник — минимум 2 символа'; end if;
  select account_id into v_id from public.sessions where token = p_token;
  if v_id is null then raise exception 'Вы не вошли'; end if;
  update public.accounts set nickname = v_nick where id = v_id;
end; $$;

create or replace function public.get_accounts(p_token text)
returns json language plpgsql security definer set search_path = public as $$
declare v_caller json; v_role text;
begin
  v_caller := public.account_from_token(p_token);
  if v_caller is null or v_caller->>'role' <> 'admin' then
    raise exception 'Нет прав';
  end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', id, 'login', nickname, 'role', role, 'title', title,
      'title_color', title_color,
      'can_add_games', can_add_games, 'can_delete_comments', can_delete_comments,
      'created_at', created_at
    ) order by created_at)
    from public.accounts
  ), '[]'::json);
end; $$;

create or replace function public.admin_update_account(
  p_token text, p_id uuid, p_nickname text, p_role text, p_title text,
  p_title_color text, p_can_add boolean, p_can_mod boolean
)
returns void language plpgsql security definer set search_path = public as $$
declare v_caller json;
begin
  v_caller := public.account_from_token(p_token);
  if v_caller is null or v_caller->>'role' <> 'admin' then
    raise exception 'Нет прав';
  end if;
  update public.accounts
  set nickname = btrim(p_nickname), role = p_role, title = btrim(p_title),
      title_color = p_title_color,
      can_add_games = p_can_add, can_delete_comments = p_can_mod
  where id = p_id;
end; $$;

create or replace function public.get_games()
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(data order by created_at desc), '[]'::json) from public.games;
$$;

create or replace function public.add_game(p_token text, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_caller json; v_id uuid;
begin
  v_caller := public.account_from_token(p_token);
  if v_caller is null or (v_caller->>'role' <> 'admin' and (v_caller->>'can_add_games')::boolean is not true) then
    raise exception 'Нет прав на добавление игр';
  end if;
  v_id := (v_caller->>'id')::uuid;
  insert into public.games (id, title, data, created_by)
  values (p_data->>'id', p_data->>'title', p_data, v_id);
end; $$;

create or replace function public.get_comments(p_game_id text)
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', c.id, 'user_login', a.nickname, 'user_id', c.user_id,
    'title', a.title, 'title_color', a.title_color,
    'text', c.text, 'created_at', c.created_at, 'parent_id', c.parent_id
  ) order by c.created_at), '[]'::json)
  from public.comments c join public.accounts a on a.id = c.user_id
  where c.game_id = p_game_id;
$$;

create or replace function public.add_comment(
  p_token text, p_game_id text, p_text text, p_parent_id uuid default null
)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select account_id into v_id from public.sessions where token = p_token;
  if v_id is null then raise exception 'Вы не вошли'; end if;
  if p_parent_id is not null
     and not exists (select 1 from public.comments where id = p_parent_id and game_id = p_game_id) then
    raise exception 'Комментарий для ответа не найден';
  end if;
  insert into public.comments (game_id, user_id, user_login, text, parent_id)
  values (p_game_id, v_id, (select nickname from public.accounts where id = v_id), btrim(p_text), p_parent_id);
end; $$;

create or replace function public.delete_game(p_token text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_caller json;
begin
  v_caller := public.account_from_token(p_token);
  if v_caller is null or v_caller->>'role' <> 'admin' then
    raise exception 'Нет прав на удаление игр';
  end if;
  delete from public.games where id = p_id;
end; $$;

create or replace function public.delete_comment(p_token text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_caller json; v_uid uuid; v_owner uuid;
begin
  v_caller := public.account_from_token(p_token);
  if v_caller is null then raise exception 'Вы не вошли'; end if;
  v_uid := (v_caller->>'id')::uuid;
  select user_id into v_owner from public.comments where id = p_id;
  if v_owner is null then return; end if;
  if v_owner <> v_uid
     and v_caller->>'role' <> 'admin'
     and (v_caller->>'can_delete_comments')::boolean is not true then
    raise exception 'Нет прав на удаление';
  end if;
  delete from public.comments where id = p_id;
end; $$;

revoke all on function public.register_account(text, text) from public;
revoke all on function public.login_account(text, text) from public;
revoke all on function public.account_from_token(text) from public;
revoke all on function public.logout_account(text) from public;
revoke all on function public.set_my_nickname_token(text, text) from public;
revoke all on function public.get_accounts(text) from public;
revoke all on function public.admin_update_account(text, uuid, text, text, text, text, boolean, boolean) from public;
revoke all on function public.get_games() from public;
revoke all on function public.add_game(text, jsonb) from public;
revoke all on function public.get_comments(text) from public;
revoke all on function public.add_comment(text, text, text, uuid) from public;
revoke all on function public.delete_game(text, text) from public;
revoke all on function public.delete_comment(text, uuid) from public;

grant execute on function public.register_account(text, text) to anon, authenticated;
grant execute on function public.login_account(text, text) to anon, authenticated;
grant execute on function public.account_from_token(text) to anon, authenticated;
grant execute on function public.logout_account(text) to anon, authenticated;
grant execute on function public.set_my_nickname_token(text, text) to anon, authenticated;
grant execute on function public.get_accounts(text) to anon, authenticated;
grant execute on function public.admin_update_account(text, uuid, text, text, text, text, boolean, boolean) to anon, authenticated;
grant execute on function public.get_games() to anon, authenticated;
grant execute on function public.add_game(text, jsonb) to anon, authenticated;
grant execute on function public.get_comments(text) to anon, authenticated;
grant execute on function public.add_comment(text, text, text, uuid) to anon, authenticated;
grant execute on function public.delete_game(text, text) to anon, authenticated;
grant execute on function public.delete_comment(text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
