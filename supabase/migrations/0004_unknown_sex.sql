-- ============================================================================
--  0004: пол «не указан»
--  Применить: Supabase → SQL Editor → вставить → Run (идемпотентно).
-- ============================================================================

-- в базе теперь допустимо 'm' (муж), 'f' (жен), 'u' (не указан)
alter table public.persons drop constraint if exists persons_sex_check;
alter table public.persons
  add constraint persons_sex_check check (sex in ('m', 'f', 'u'));

create or replace function public.apply_persons(p_tree uuid, p_persons jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  delete from public.relations where tree_id = p_tree;
  delete from public.persons   where tree_id = p_tree;

  insert into public.persons
    (tree_id, id, first, last, maiden, sex, birth, birth_place, death, death_place, bio, position, offset_x, offset_y)
  select
    p_tree,
    left(coalesce(p->>'id', gen_random_uuid()::text), 64),
    left(coalesce(p->>'first', ''), 120),
    left(coalesce(p->>'last', ''), 120),
    left(coalesce(p->>'maiden', ''), 120),
    case when p->>'sex' in ('f', 'u') then p->>'sex' else 'm' end,
    left(coalesce(p->>'birth', ''), 60),
    left(coalesce(p->>'birthPlace', ''), 200),
    left(coalesce(p->>'death', ''), 60),
    left(coalesce(p->>'deathPlace', ''), 200),
    left(coalesce(p->>'bio', ''), 5000),
    (ord::integer - 1),
    case when (p->>'offsetX') ~ '^-?\d+$' then (p->>'offsetX')::integer else 0 end,
    case when (p->>'offsetY') ~ '^-?\d+$' then (p->>'offsetY')::integer else 0 end
  from jsonb_array_elements(p_persons) with ordinality as t(p, ord)
  where coalesce(p->>'id', '') <> '';

  insert into public.relations (tree_id, person_id, relative_id, kind, relation_type)
  select distinct p_tree, src.id, rel.id, 'parent', rel.type
  from (
    select left(coalesce(p->>'id', ''), 64) as id, p as raw
    from jsonb_array_elements(p_persons) p
    where coalesce(p->>'id', '') <> ''
  ) src
  cross join lateral (
    select
      case when jsonb_typeof(item) = 'object'
           then left(coalesce(item->>'id', ''), 64)
           else left(item #>> '{}', 64) end as id,
      case when jsonb_typeof(item) = 'object'
           then case when item->>'type' in ('blood', 'adoptive', 'foster') then item->>'type' else 'blood' end
           else 'blood' end as type
    from jsonb_array_elements(coalesce(src.raw->'parents', '[]'::jsonb)) item
  ) rel
  where rel.id <> '' and rel.id <> src.id
    and exists (select 1 from public.persons x where x.tree_id = p_tree and x.id = rel.id)
  on conflict (tree_id, person_id, relative_id, kind) do update set relation_type = excluded.relation_type;

  insert into public.relations (tree_id, person_id, relative_id, kind, relation_type)
  select distinct p_tree, src.id, rel.id, 'spouse', rel.type
  from (
    select left(coalesce(p->>'id', ''), 64) as id, p as raw
    from jsonb_array_elements(p_persons) p
    where coalesce(p->>'id', '') <> ''
  ) src
  cross join lateral (
    select
      case when jsonb_typeof(item) = 'object'
           then left(coalesce(item->>'id', ''), 64)
           else left(item #>> '{}', 64) end as id,
      case when jsonb_typeof(item) = 'object'
           then case when item->>'type' in ('married', 'divorced', 'partners') then item->>'type' else 'married' end
           else 'married' end as type
    from jsonb_array_elements(coalesce(src.raw->'spouses', '[]'::jsonb)) item
  ) rel
  where rel.id <> '' and rel.id <> src.id
    and exists (select 1 from public.persons x where x.tree_id = p_tree and x.id = rel.id)
  on conflict (tree_id, person_id, relative_id, kind) do update set relation_type = excluded.relation_type;

  insert into public.relations (tree_id, person_id, relative_id, kind, relation_type)
  select p_tree, r.relative_id, r.person_id, 'spouse', r.relation_type
  from public.relations r
  where r.tree_id = p_tree and r.kind = 'spouse'
  on conflict (tree_id, person_id, relative_id, kind) do nothing;

  select count(*) into v_count from public.persons where tree_id = p_tree;
  return v_count;
end;
$$;


-- ── Самопроверка ────────────────────────────────────────────────────────────

select
  (select pg_get_constraintdef(oid) from pg_constraint
     where conrelid = 'public.persons'::regclass and conname = 'persons_sex_check') as пол_в_ограничении,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'persons' and column_name = 'sex') as колонка_пола;
