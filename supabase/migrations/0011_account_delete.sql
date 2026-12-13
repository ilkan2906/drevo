-- 0011: удаление аккаунта пользователем
create or replace function public.account_delete()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Нужно войти в аккаунт' using errcode = 'PT401';
  end if;

  -- удаляем деревья, где пользователь владелец (участники уйдут каскадом)
  delete from public.trees t
   using public.tree_members m
   where m.tree_id = t.id and m.user_id = v_uid and m.role = 'owner';

  -- убираем участие в чужих деревьях
  delete from public.tree_members where user_id = v_uid;

  -- и сам аккаунт
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.account_delete() from public;
grant execute on function public.account_delete() to authenticated;
