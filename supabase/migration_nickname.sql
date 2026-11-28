-- Lets each logged-in user change their own nickname (login) only.
-- Safe to run more than once.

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
