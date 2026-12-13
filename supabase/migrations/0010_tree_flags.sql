-- 0010: чтение флагов древа (модерация)
create or replace function public.tree_flags(p_tree uuid)
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select json_build_object('moderate', coalesce(t.moderate, false), 'hideLiving', coalesce(t.hide_living, false))
  from public.trees t
  where t.id = p_tree and public.tree_role(p_tree) is not null
$$;

revoke all on function public.tree_flags(uuid) from public;
grant execute on function public.tree_flags(uuid) to authenticated;
