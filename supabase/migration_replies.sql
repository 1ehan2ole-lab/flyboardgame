-- Replies to comments + game deletion for admins. Safe to run again.

alter table public.comments
  add column if not exists parent_id uuid references public.comments(id) on delete cascade;

create or replace function public.get_comments(p_game_id text)
returns json language sql security definer set search_path = public, extensions as $$
  select coalesce(json_agg(json_build_object(
    'id', c.id, 'user_login', a.nickname, 'user_id', c.user_id,
    'title', a.title, 'title_color', a.title_color,
    'text', c.text, 'created_at', c.created_at, 'parent_id', c.parent_id
  ) order by c.created_at), '[]'::json)
  from public.comments c join public.accounts a on a.id = c.user_id
  where c.game_id = p_game_id;
$$;

drop function if exists public.add_comment(text, text, text);
create or replace function public.add_comment(
  p_token text, p_game_id text, p_text text, p_parent_id uuid default null
)
returns void language plpgsql security definer set search_path = public, extensions as $$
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
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_caller json;
begin
  v_caller := public.account_from_token(p_token);
  if v_caller is null or v_caller->>'role' <> 'admin' then
    raise exception 'Нет прав на удаление игр';
  end if;
  delete from public.games where id = p_id;
end; $$;

revoke all on function public.get_comments(text) from public;
revoke all on function public.add_comment(text, text, text, uuid) from public;
revoke all on function public.delete_game(text, text) from public;

grant execute on function public.get_comments(text) to anon, authenticated;
grant execute on function public.add_comment(text, text, text, uuid) to anon, authenticated;
grant execute on function public.delete_game(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
