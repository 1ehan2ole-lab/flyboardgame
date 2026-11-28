-- Colored [title] badges for nicknames. Safe to run more than once.

alter table public.accounts
  add column if not exists title_color text not null default '';

create or replace function public.account_from_token(p_token text)
returns json language plpgsql security definer set search_path = public, extensions as $$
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

create or replace function public.get_accounts(p_token text)
returns json language plpgsql security definer set search_path = public, extensions as $$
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

create or replace function public.get_comments(p_game_id text)
returns json language sql security definer set search_path = public, extensions as $$
  select coalesce(json_agg(json_build_object(
    'id', c.id, 'user_login', a.nickname, 'user_id', c.user_id,
    'title', a.title, 'title_color', a.title_color,
    'text', c.text, 'created_at', c.created_at
  ) order by c.created_at), '[]'::json)
  from public.comments c join public.accounts a on a.id = c.user_id
  where c.game_id = p_game_id;
$$;

drop function if exists public.admin_update_account(text, uuid, text, text, text, boolean, boolean);
create or replace function public.admin_update_account(
  p_token text, p_id uuid, p_nickname text, p_role text, p_title text,
  p_title_color text, p_can_add boolean, p_can_mod boolean
)
returns void language plpgsql security definer set search_path = public, extensions as $$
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

revoke all on function public.account_from_token(text) from public;
revoke all on function public.get_accounts(text) from public;
revoke all on function public.get_comments(text) from public;
revoke all on function public.admin_update_account(text, uuid, text, text, text, text, boolean, boolean) from public;

grant execute on function public.account_from_token(text) to anon, authenticated;
grant execute on function public.get_accounts(text) to anon, authenticated;
grant execute on function public.get_comments(text) to anon, authenticated;
grant execute on function public.admin_update_account(text, uuid, text, text, text, text, boolean, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
