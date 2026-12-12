-- ============================================================================
--  0003: события, комментарии, история версий, позиции карточек,
--        приватность живых, публичная ссылка на всё древо
--  Применить: Supabase → SQL Editor → вставить файл → Run (идемпотентно).
-- ============================================================================

-- ── Новые поля ──────────────────────────────────────────────────────────────

alter table public.persons
  add column if not exists offset_x integer not null default 0,
  add column if not exists offset_y integer not null default 0;

alter table public.trees
  add column if not exists hide_living boolean not null default false;

-- ── События ─────────────────────────────────────────────────────────────────

create table if not exists public.events (
  id         uuid primary key default gen_random_uuid(),
  tree_id    uuid not null references public.trees(id) on delete cascade,
  person_id  text not null,
  kind       text not null default 'other',
  date_text  text not null default '',
  place      text not null default '',
  note       text not null default '',
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists events_tree on public.events(tree_id);
create index if not exists events_person on public.events(tree_id, person_id);

alter table public.events enable row level security;

drop policy if exists events_read on public.events;
create policy events_read on public.events
  for select to authenticated
  using (public.tree_role(tree_id) is not null);

revoke insert, update, delete on public.events from anon, authenticated;
grant select on public.events to authenticated;

-- ── Комментарии ─────────────────────────────────────────────────────────────

create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  tree_id    uuid not null references public.trees(id) on delete cascade,
  person_id  text not null,
  body       text not null,
  author_id  uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists comments_tree on public.comments(tree_id, person_id);

alter table public.comments enable row level security;

drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments
  for select to authenticated
  using (public.tree_role(tree_id) is not null);

revoke insert, update, delete on public.comments from anon, authenticated;
grant select on public.comments to authenticated;

-- ── История версий ──────────────────────────────────────────────────────────

create table if not exists public.tree_history (
  id         bigserial primary key,
  tree_id    uuid not null references public.trees(id) on delete cascade,
  author_id  uuid,
  version    integer not null default 0,
  persons    integer not null default 0,
  payload    jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists tree_history_tree on public.tree_history(tree_id, id desc);

alter table public.tree_history enable row level security;

drop policy if exists history_read on public.tree_history;
create policy history_read on public.tree_history
  for select to authenticated
  using (public.tree_role(tree_id) is not null);

revoke insert, update, delete on public.tree_history from anon, authenticated;
grant select on public.tree_history to authenticated;

-- ── Снимок древа в формате клиента ──────────────────────────────────────────

create or replace function public.tree_snapshot(p_tree uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with p as (
    select id, first, last, maiden, sex, birth, birth_place, death, death_place, bio, offset_x, offset_y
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
    'last', p.last,
    'maiden', p.maiden,
    'sex', p.sex,
    'birth', p.birth,
    'birthPlace', p.birth_place,
    'death', p.death,
    'deathPlace', p.death_place,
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
    (tree_id, id, first, last, maiden, sex, birth, birth_place, death, death_place, bio, position, offset_x, offset_y)
  select
    p_tree,
    left(coalesce(p->>'id', gen_random_uuid()::text), 64),
    left(coalesce(p->>'first', ''), 120),
    left(coalesce(p->>'last', ''), 120),
    left(coalesce(p->>'maiden', ''), 120),
    case when p->>'sex' = 'f' then 'f' else 'm' end,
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

create or replace function public.save_tree_content(p_tree uuid, p_version integer, p_persons jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_current integer;
  v_snapshot jsonb;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null then
    raise exception 'Древо не найдено или нет доступа' using errcode = 'PT403';
  end if;
  if v_role = 'viewer' then
    raise exception 'У вас режим «Только просмотр» — изменения недоступны' using errcode = 'PT403';
  end if;

  if p_persons is null or jsonb_typeof(p_persons) <> 'array' then
    raise exception 'Поле persons должно быть массивом' using errcode = 'PT400';
  end if;
  if jsonb_array_length(p_persons) > 5000 then
    raise exception 'В древе может быть не больше 5000 человек' using errcode = 'PT413';
  end if;

  select version into v_current from public.trees where id = p_tree for update;
  if v_current is null then
    raise exception 'Древо не найдено' using errcode = 'PT404';
  end if;
  if p_version is distinct from v_current then
    raise exception 'Конфликт версий: %', v_current using errcode = 'PT409';
  end if;

  -- снимок «до» — из него можно откатиться и восстановить удалённых
  v_snapshot := public.tree_snapshot(p_tree);
  insert into public.tree_history (tree_id, author_id, version, persons, payload)
  values (
    p_tree,
    auth.uid(),
    v_current,
    jsonb_array_length(v_snapshot),
    v_snapshot
  );

  perform public.apply_persons(p_tree, p_persons);

  update public.trees set version = version + 1, updated_at = now() where id = p_tree;
  return v_current + 1;
end;
$$;

create or replace function public.restore_version(p_tree uuid, p_history_id bigint)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_payload jsonb;
  v_version integer;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null or v_role = 'viewer' then
    raise exception 'Недостаточно прав для отката' using errcode = 'PT403';
  end if;

  select payload into v_payload from public.tree_history where id = p_history_id and tree_id = p_tree;
  if v_payload is null then
    raise exception 'Версия не найдена' using errcode = 'PT404';
  end if;

  select version into v_version from public.trees where id = p_tree for update;

  insert into public.tree_history (tree_id, author_id, version, persons, payload)
  values (p_tree, auth.uid(), v_version, jsonb_array_length(public.tree_snapshot(p_tree)), public.tree_snapshot(p_tree));

  perform public.apply_persons(p_tree, v_payload);
  update public.trees set version = version + 1, updated_at = now() where id = p_tree;
  return v_version + 1;
end;
$$;

-- ── События: сохранить и удалить ────────────────────────────────────────────

create or replace function public.save_event(
  p_tree uuid,
  p_id uuid,
  p_person text,
  p_kind text,
  p_date text,
  p_place text,
  p_note text
)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_id uuid;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null or v_role = 'viewer' then
    raise exception 'Недостаточно прав для события' using errcode = 'PT403';
  end if;
  if coalesce(p_person, '') <> '' and not exists (
    select 1 from public.persons where tree_id = p_tree and id = p_person
  ) then
    raise exception 'Человек не найден' using errcode = 'PT404';
  end if;

  if p_id is null then
    insert into public.events (tree_id, person_id, kind, date_text, place, note, created_by)
    values (
      p_tree,
      coalesce(nullif(p_person, ''), ''),
      left(coalesce(p_kind, 'other'), 40),
      left(coalesce(p_date, ''), 60),
      left(coalesce(p_place, ''), 200),
      left(coalesce(p_note, ''), 1000),
      auth.uid()
    )
    returning id into v_id;
  else
    update public.events
      set person_id = coalesce(nullif(p_person, ''), person_id),
          kind = left(coalesce(p_kind, kind), 40),
          date_text = left(coalesce(p_date, ''), 60),
          place = left(coalesce(p_place, ''), 200),
          note = left(coalesce(p_note, ''), 1000)
      where id = p_id and tree_id = p_tree
      returning id into v_id;
    if v_id is null then
      raise exception 'Событие не найдено' using errcode = 'PT404';
    end if;
  end if;

  return json_build_object('id', v_id);
end;
$$;

create or replace function public.delete_event(p_tree uuid, p_id uuid)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.tree_role(p_tree) is null or public.tree_role(p_tree) = 'viewer' then
    raise exception 'Недостаточно прав для удаления события' using errcode = 'PT403';
  end if;
  delete from public.events where id = p_id and tree_id = p_tree;
  return json_build_object('ok', true);
end;
$$;

-- ── Комментарии: оставить и удалить ─────────────────────────────────────────

create or replace function public.save_comment(p_tree uuid, p_person text, p_body text)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_id uuid;
  v_body text;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null then
    raise exception 'Нет доступа к древу' using errcode = 'PT403';
  end if;

  v_body := left(coalesce(trim(p_body), ''), 2000);
  if v_body = '' then
    raise exception 'Пустой комментарий' using errcode = 'PT400';
  end if;
  if not exists (select 1 from public.persons where tree_id = p_tree and id = p_person) then
    raise exception 'Человек не найден' using errcode = 'PT404';
  end if;

  insert into public.comments (tree_id, person_id, body, author_id)
  values (p_tree, p_person, v_body, auth.uid())
  returning id into v_id;

  return json_build_object('id', v_id);
end;
$$;

create or replace function public.delete_comment(p_tree uuid, p_id uuid)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_author uuid;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null then
    raise exception 'Нет доступа к древу' using errcode = 'PT403';
  end if;

  select author_id into v_author from public.comments where id = p_id and tree_id = p_tree;
  if v_author is null then
    raise exception 'Комментарий не найден' using errcode = 'PT404';
  end if;
  if v_author <> auth.uid() and v_role <> 'owner' then
    raise exception 'Удалить может автор или владелец' using errcode = 'PT403';
  end if;

  delete from public.comments where id = p_id;
  return json_build_object('ok', true);
end;
$$;

-- ── Приватность живых ───────────────────────────────────────────────────────

create or replace function public.set_tree_privacy(p_tree uuid, p_hide_living boolean)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.tree_role(p_tree) is distinct from 'owner' then
    raise exception 'Настройку меняет только владелец' using errcode = 'PT403';
  end if;
  update public.trees set hide_living = coalesce(p_hide_living, false), updated_at = now() where id = p_tree;
  return json_build_object('ok', true, 'hide_living', coalesce(p_hide_living, false));
end;
$$;

-- ── Публичная ссылка на всё древо ───────────────────────────────────────────

create or replace function public.share_tree(p_tree uuid, p_days integer default 30)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_token uuid;
  v_expires timestamptz;
  v_days integer;
  v_payload jsonb;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null or v_role = 'viewer' then
    raise exception 'Поделиться древом может редактор или владелец' using errcode = 'PT403';
  end if;

  v_days := greatest(1, least(365, coalesce(p_days, 30)));
  v_payload := jsonb_build_object(
    'kind', 'tree',
    'treeTitle', (select title from public.trees where id = p_tree),
    'persons', public.tree_snapshot(p_tree),
    'createdAt', now()
  );

  insert into public.public_cards (tree_id, person_id, payload, created_by, expires_at)
  values (p_tree, '__tree__', v_payload, auth.uid(), now() + make_interval(days => v_days))
  returning token, expires_at into v_token, v_expires;

  return json_build_object('token', v_token, 'expiresAt', v_expires, 'days', v_days);
end;
$$;

-- ── Права ───────────────────────────────────────────────────────────────────

revoke all on function public.tree_snapshot(uuid) from public;
revoke all on function public.apply_persons(uuid, jsonb) from public;
revoke all on function public.restore_version(uuid, bigint) from public;
revoke all on function public.save_event(uuid, uuid, text, text, text, text, text) from public;
revoke all on function public.delete_event(uuid, uuid) from public;
revoke all on function public.save_comment(uuid, text, text) from public;
revoke all on function public.delete_comment(uuid, uuid) from public;
revoke all on function public.set_tree_privacy(uuid, boolean) from public;
revoke all on function public.share_tree(uuid, integer) from public;

grant execute on function public.restore_version(uuid, bigint) to authenticated;
grant execute on function public.save_event(uuid, uuid, text, text, text, text, text) to authenticated;
grant execute on function public.delete_event(uuid, uuid) to authenticated;
grant execute on function public.save_comment(uuid, text, text) to authenticated;
grant execute on function public.delete_comment(uuid, uuid) to authenticated;
grant execute on function public.set_tree_privacy(uuid, boolean) to authenticated;
grant execute on function public.share_tree(uuid, integer) to authenticated;

-- ── Самопроверка ────────────────────────────────────────────────────────────

select
  (select count(*) from pg_tables where schemaname = 'public'
     and tablename in ('events', 'comments', 'tree_history')) as новых_таблиц,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in (
       'tree_snapshot','apply_persons','restore_version','save_event','delete_event',
       'save_comment','delete_comment','set_tree_privacy','share_tree'
     )) as новых_функций,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'persons' and column_name in ('offset_x','offset_y')) as колонок_смещений;
