-- ============================================================================
--  0009: блокировка персон, модерация правок, источники, бэкапы, поиск по деревьям
-- ============================================================================

alter table public.persons add column if not exists locked boolean not null default false;
alter table public.trees add column if not exists moderate boolean not null default false;

create table if not exists public.person_sources (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  person_id text not null,
  title text not null default '',
  url text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists person_sources_idx on public.person_sources(tree_id, person_id);

create table if not exists public.pending_changes (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  person_id text not null,
  kind text not null default 'update',
  payload jsonb not null default '{}'::jsonb,
  author_id uuid default auth.uid(),
  author_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists pending_changes_idx on public.pending_changes(tree_id, created_at desc);

create table if not exists public.tree_backups (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees(id) on delete cascade,
  author_id uuid default auth.uid(),
  author_name text not null default '',
  title text not null default '',
  persons jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists tree_backups_idx on public.tree_backups(tree_id, created_at desc);

alter table public.person_sources enable row level security;
alter table public.pending_changes enable row level security;
alter table public.tree_backups enable row level security;

drop policy if exists person_sources_read on public.person_sources;
create policy person_sources_read on public.person_sources for select
  using (public.tree_role(tree_id) is not null);

drop policy if exists pending_read on public.pending_changes;
create policy pending_read on public.pending_changes for select
  using (public.tree_role(tree_id) = 'owner' or author_id = auth.uid());

drop policy if exists backups_read on public.tree_backups;
create policy backups_read on public.tree_backups for select
  using (public.tree_role(tree_id) is not null);

create or replace function public.tree_snapshot(p_tree uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with p as (
    select id, first, middle_name, last, maiden, sex, birth, birth_place, death, death_place, residence, burial_place, note, life_status, locked, bio, offset_x, offset_y
    from public.persons where tree_id = p_tree
  ),
  parents as (
    select person_id, jsonb_agg(relative_id order by relative_id) as ids
    from public.relations where tree_id = p_tree and kind = 'parent'
    group by person_id
  ),
  spouses as (
    select person_id, jsonb_agg(relative_id order by relative_id) as ids
    from public.relations where tree_id = p_tree and kind = 'spouse'
    group by person_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'first', p.first,
    'middle', coalesce(p.middle_name, ''),
    'last', p.last,
    'maiden', p.maiden,
    'sex', p.sex,
    'birth', p.birth,
    'birthPlace', p.birth_place,
    'death', p.death,
    'deathPlace', p.death_place,
    'residence', coalesce(p.residence, ''),
    'burialPlace', coalesce(p.burial_place, ''),
    'note', coalesce(p.note, ''),
    'lifeStatus', coalesce(p.life_status, ''),
    'locked', coalesce(p.locked, false),
    'bio', p.bio,
    'offsetX', p.offset_x,
    'offsetY', p.offset_y,
    'parents', coalesce(parents.ids, '[]'::jsonb),
    'spouses', coalesce(spouses.ids, '[]'::jsonb)
  ) order by p.id), '[]'::jsonb)
  from p
  left join parents on parents.person_id = p.id
  left join spouses on spouses.person_id = p.id
$$;

-- ── Запись содержимого (общая для сохранения и восстановления версии) ───────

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
    (tree_id, id, first, middle_name, last, maiden, sex, birth, birth_place, death, death_place, residence, burial_place, note, life_status, locked, bio, position, offset_x, offset_y)
  select
    p_tree,
    left(coalesce(p->>'id', gen_random_uuid()::text), 64),
    left(coalesce(p->>'first', ''), 120),
    left(coalesce(p->>'middle', ''), 120),
    left(coalesce(p->>'last', ''), 120),
    left(coalesce(p->>'maiden', ''), 120),
    case when p->>'sex' in ('f', 'u') then p->>'sex' else 'm' end,
    left(coalesce(p->>'birth', ''), 60),
    left(coalesce(p->>'birthPlace', ''), 200),
    left(coalesce(p->>'death', ''), 60),
    left(coalesce(p->>'deathPlace', ''), 200),
    left(coalesce(p->>'residence', ''), 200),
    left(coalesce(p->>'burialPlace', ''), 200),
    left(coalesce(p->>'note', ''), 140),
    left(coalesce(p->>'lifeStatus', ''), 16),
    coalesce((p->>'locked')::boolean, false),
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

select
  (select count(*) from information_schema.columns
     where table_schema='public' and table_name='persons' and column_name='life_status') as колонка_статуса;


-- ── Блокировка персоны и режим модерации ───────────────────────────────────

create or replace function public.person_set_locked(p_tree uuid, p_person text, p_locked boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.tree_role(p_tree) <> 'owner' then
    raise exception 'Только владелец может блокировать персону' using errcode = 'PT403';
  end if;
  update public.persons set locked = p_locked
   where tree_id = p_tree and id = p_person;
end;
$$;

create or replace function public.tree_set_moderate(p_tree uuid, p_moderate boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.tree_role(p_tree) <> 'owner' then
    raise exception 'Только владелец может включать проверку правок' using errcode = 'PT403';
  end if;
  update public.trees set moderate = p_moderate where id = p_tree;
  return p_moderate;
end;
$$;

-- ── Источники и документы ──────────────────────────────────────────────────

create or replace function public.sources_list(p_tree uuid)
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(json_agg(json_build_object(
    'id', s.id, 'personId', s.person_id, 'title', s.title,
    'url', s.url, 'note', s.note, 'createdAt', s.created_at
  ) order by s.created_at), '[]'::json)
  from public.person_sources s
  where s.tree_id = p_tree and public.tree_role(p_tree) is not null
$$;

create or replace function public.source_add(p_tree uuid, p_person text, p_title text, p_url text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_role text := public.tree_role(p_tree);
begin
  if v_role is null or v_role = 'viewer' then
    raise exception 'Добавлять источники может редактор' using errcode = 'PT403';
  end if;
  insert into public.person_sources(tree_id, person_id, title, url, note)
  values (p_tree, p_person, left(coalesce(p_title, ''), 200), left(coalesce(p_url, ''), 500), left(coalesce(p_note, ''), 1000))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.source_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tree uuid;
begin
  select tree_id into v_tree from public.person_sources where id = p_id;
  if v_tree is null then return; end if;
  if public.tree_role(v_tree) not in ('owner', 'editor') then
    raise exception 'Удалять источники может редактор' using errcode = 'PT403';
  end if;
  delete from public.person_sources where id = p_id;
end;
$$;

-- ── Правки на подтверждение ────────────────────────────────────────────────

create or replace function public.pending_submit(p_tree uuid, p_person text, p_kind text, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_role text := public.tree_role(p_tree);
  v_name text;
begin
  if v_role is null or v_role = 'viewer' then
    raise exception 'Предлагать правки может редактор' using errcode = 'PT403';
  end if;
  v_name := coalesce((select coalesce(u.raw_user_meta_data->>'display_name', u.email) from auth.users u where u.id = auth.uid()), '');
  insert into public.pending_changes(tree_id, person_id, kind, payload, author_id, author_name)
  values (p_tree, p_person, coalesce(p_kind, 'update'), coalesce(p_payload, '{}'::jsonb), auth.uid(), v_name)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.pending_list(p_tree uuid)
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(json_agg(json_build_object(
    'id', c.id, 'personId', c.person_id, 'kind', c.kind, 'payload', c.payload,
    'authorName', c.author_name, 'createdAt', c.created_at
  ) order by c.created_at desc), '[]'::json)
  from public.pending_changes c
  where c.tree_id = p_tree
    and (public.tree_role(p_tree) = 'owner' or c.author_id = auth.uid())
$$;

create or replace function public.pending_drop(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tree uuid;
  v_author uuid;
begin
  select tree_id, author_id into v_tree, v_author from public.pending_changes where id = p_id;
  if v_tree is null then return; end if;
  if public.tree_role(v_tree) <> 'owner' and v_author <> auth.uid() then
    raise exception 'Нет прав на эту правку' using errcode = 'PT403';
  end if;
  delete from public.pending_changes where id = p_id;
end;
$$;

-- ── Резервные копии в облаке ───────────────────────────────────────────────

create or replace function public.backup_create(p_tree uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_role text := public.tree_role(p_tree);
  v_name text;
begin
  if v_role is null or v_role = 'viewer' then
    raise exception 'Делать копию может редактор' using errcode = 'PT403';
  end if;
  v_name := coalesce((select coalesce(u.raw_user_meta_data->>'display_name', u.email) from auth.users u where u.id = auth.uid()), '');
  insert into public.tree_backups(tree_id, title, persons, author_id, author_name)
  values (p_tree, left(coalesce(p_title, ''), 200), public.tree_snapshot(p_tree), auth.uid(), v_name)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.backup_list(p_tree uuid)
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(json_agg(json_build_object(
    'id', b.id, 'title', b.title, 'authorName', b.author_name,
    'createdAt', b.created_at, 'count', jsonb_array_length(b.persons)
  ) order by b.created_at desc), '[]'::json)
  from public.tree_backups b
  where b.tree_id = p_tree and public.tree_role(p_tree) is not null
$$;

create or replace function public.backup_get(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_persons jsonb;
  v_tree uuid;
begin
  select persons, tree_id into v_persons, v_tree from public.tree_backups where id = p_id;
  if v_tree is null then return null; end if;
  if public.tree_role(v_tree) is null then
    raise exception 'Нет доступа к копии' using errcode = 'PT403';
  end if;
  return v_persons;
end;
$$;

-- ── Поиск по всем деревьям пользователя ────────────────────────────────────

create or replace function public.search_persons(p_term text)
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(json_agg(row_to_json(found)), '[]'::json)
  from (
    select p.tree_id as "treeId", t.id as "treeId2", t.title as "treeTitle", p.id as "personId",
           p.first, p.middle_name as middle, p.last, p.birth, p.death
    from public.persons p
    join public.trees t on t.id = p.tree_id
    join public.tree_members m on m.tree_id = p.tree_id and m.user_id = auth.uid()
    where p_term is not null and length(trim(p_term)) >= 2
      and (p.first || ' ' || coalesce(p.middle_name, '') || ' ' || p.last) ilike '%' || trim(p_term) || '%'
    order by p.last, p.first
    limit 30
  ) found
$$;

-- ── Выдача прав ────────────────────────────────────────────────────────────

revoke all on function public.person_set_locked(uuid, text, boolean) from public;
revoke all on function public.tree_set_moderate(uuid, boolean) from public;
revoke all on function public.sources_list(uuid) from public;
revoke all on function public.source_add(uuid, text, text, text, text) from public;
revoke all on function public.source_delete(uuid) from public;
revoke all on function public.pending_submit(uuid, text, text, jsonb) from public;
revoke all on function public.pending_list(uuid) from public;
revoke all on function public.pending_drop(uuid) from public;
revoke all on function public.backup_create(uuid, text) from public;
revoke all on function public.backup_list(uuid) from public;
revoke all on function public.backup_get(uuid) from public;
revoke all on function public.search_persons(text) from public;

grant execute on function public.person_set_locked(uuid, text, boolean) to authenticated;
grant execute on function public.tree_set_moderate(uuid, boolean) to authenticated;
grant execute on function public.sources_list(uuid) to authenticated;
grant execute on function public.source_add(uuid, text, text, text, text) to authenticated;
grant execute on function public.source_delete(uuid) to authenticated;
grant execute on function public.pending_submit(uuid, text, text, jsonb) to authenticated;
grant execute on function public.pending_list(uuid) to authenticated;
grant execute on function public.pending_drop(uuid) to authenticated;
grant execute on function public.backup_create(uuid, text) to authenticated;
grant execute on function public.backup_list(uuid) to authenticated;
grant execute on function public.backup_get(uuid) to authenticated;
grant execute on function public.search_persons(text) to authenticated;

-- ── Самопроверка ────────────────────────────────────────────────────────────

select
  (select count(*) from pg_tables where schemaname = 'public'
     and tablename in ('person_sources', 'pending_changes', 'tree_backups')) as новых_таблиц,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'persons' and column_name = 'locked') as колонка_locked,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'trees' and column_name = 'moderate') as колонка_moderate;
