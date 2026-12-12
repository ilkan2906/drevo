-- ============================================================================
--  0002: типы родства, семейные истории, публичные карточки
--  Применить: Supabase → SQL Editor → вставить файл → Run.
--  Файл идемпотентный: можно запускать повторно.
-- ============================================================================

-- ── Типы связей ─────────────────────────────────────────────────────────────
-- parent: blood (кровный) | adoptive (усыновление) | foster (опека/неродной)
-- spouse: married | divorced | partners

alter table public.relations
  add column if not exists relation_type text not null default 'blood';

-- ── Сохранение содержимого: связи с типами ──────────────────────────────────

create or replace function public.save_tree_content(p_tree uuid, p_version integer, p_persons jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_current integer;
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

  delete from public.relations where tree_id = p_tree;
  delete from public.persons   where tree_id = p_tree;

  insert into public.persons
    (tree_id, id, first, last, maiden, sex, birth, birth_place, death, death_place, bio, position)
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
    (ord::integer - 1)
  from jsonb_array_elements(p_persons) with ordinality as t(p, ord)
  where coalesce(p->>'id', '') <> '';

  -- родители: элемент массива — строка id или объект {id, type}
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
    and exists (select 1 from public.persons y where y.tree_id = p_tree and y.id = src.id)
  on conflict (tree_id, person_id, relative_id, kind)
  do update set relation_type = excluded.relation_type;

  -- супруги: строка id или объект {id, type}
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
    and exists (select 1 from public.persons y where y.tree_id = p_tree and y.id = src.id)
  on conflict (tree_id, person_id, relative_id, kind)
  do update set relation_type = excluded.relation_type;

  -- супруги всегда пишутся в обе стороны
  insert into public.relations (tree_id, person_id, relative_id, kind, relation_type)
  select p_tree, r.relative_id, r.person_id, 'spouse', r.relation_type
  from public.relations r
  where r.tree_id = p_tree and r.kind = 'spouse'
  on conflict (tree_id, person_id, relative_id, kind) do nothing;

  update public.trees set version = version + 1, updated_at = now() where id = p_tree;
  return v_current + 1;
end;
$$;

-- ── Семейные истории ────────────────────────────────────────────────────────

create table if not exists public.stories (
  id         uuid primary key default gen_random_uuid(),
  tree_id    uuid not null references public.trees(id) on delete cascade,
  person_id  text null,
  title      text not null default '',
  body       text not null default '',
  author_id  uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stories_tree on public.stories(tree_id);

alter table public.stories enable row level security;

drop policy if exists stories_read on public.stories;
create policy stories_read on public.stories
  for select to authenticated
  using (public.tree_role(tree_id) is not null);

revoke insert, update, delete on public.stories from anon, authenticated;
grant select on public.stories to authenticated;

create or replace function public.save_story(
  p_tree uuid,
  p_id uuid,
  p_title text,
  p_body text,
  p_person text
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
    raise exception 'Недостаточно прав для истории' using errcode = 'PT403';
  end if;
  if coalesce(trim(p_title), '') = '' and coalesce(trim(p_body), '') = '' then
    raise exception 'История пустая: нужен заголовок или текст' using errcode = 'PT400';
  end if;

  if p_id is null then
    insert into public.stories (tree_id, person_id, title, body, author_id)
    values (
      p_tree,
      nullif(p_person, ''),
      left(coalesce(p_title, ''), 200),
      left(coalesce(p_body, ''), 20000),
      auth.uid()
    )
    returning id into v_id;
  else
    update public.stories
      set title = left(coalesce(p_title, ''), 200),
          body = left(coalesce(p_body, ''), 20000),
          person_id = nullif(p_person, ''),
          updated_at = now()
      where id = p_id and tree_id = p_tree
      returning id into v_id;
    if v_id is null then
      raise exception 'История не найдена' using errcode = 'PT404';
    end if;
  end if;

  return json_build_object('id', v_id);
end;
$$;

create or replace function public.delete_story(p_tree uuid, p_id uuid)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null or v_role = 'viewer' then
    raise exception 'Недостаточно прав для удаления истории' using errcode = 'PT403';
  end if;

  delete from public.stories where id = p_id and tree_id = p_tree;
  return json_build_object('ok', true);
end;
$$;

-- ── Публичные карточки людей ────────────────────────────────────────────────

create table if not exists public.public_cards (
  token      uuid primary key default gen_random_uuid(),
  tree_id    uuid not null references public.trees(id) on delete cascade,
  person_id  text not null,
  payload    jsonb not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);

alter table public.public_cards enable row level security;
revoke all on public.public_cards from anon, authenticated;

create or replace function public.share_person(p_tree uuid, p_person text, p_days integer default 30)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_person public.persons;
  v_payload jsonb;
  v_token uuid;
  v_expires timestamptz;
  v_days integer;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null or v_role = 'viewer' then
    raise exception 'Поделиться карточкой может редактор или владелец' using errcode = 'PT403';
  end if;

  select * into v_person from public.persons where tree_id = p_tree and id = p_person;
  if not found then
    raise exception 'Человек не найден' using errcode = 'PT404';
  end if;

  v_payload := jsonb_build_object(
    'person', jsonb_build_object(
      'first', v_person.first,
      'last', v_person.last,
      'maiden', v_person.maiden,
      'sex', v_person.sex,
      'birth', v_person.birth,
      'birthPlace', v_person.birth_place,
      'death', v_person.death,
      'deathPlace', v_person.death_place,
      'bio', v_person.bio
    ),
    'parents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', trim(coalesce(p2.first, '') || ' ' || coalesce(p2.last, '')),
        'years', nullif(p2.birth, ''),
        'sex', p2.sex,
        'type', r.relation_type
      ) order by p2.birth)
      from public.relations r
      join public.persons p2 on p2.tree_id = r.tree_id and p2.id = r.relative_id
      where r.tree_id = p_tree and r.person_id = p_person and r.kind = 'parent'
    ), '[]'::jsonb),
    'spouses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', trim(coalesce(p2.first, '') || ' ' || coalesce(p2.last, '')),
        'years', nullif(p2.birth, ''),
        'sex', p2.sex,
        'type', r.relation_type
      ))
      from public.relations r
      join public.persons p2 on p2.tree_id = r.tree_id and p2.id = r.relative_id
      where r.tree_id = p_tree and r.person_id = p_person and r.kind = 'spouse'
    ), '[]'::jsonb),
    'children', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', trim(coalesce(p2.first, '') || ' ' || coalesce(p2.last, '')),
        'years', nullif(p2.birth, ''),
        'sex', p2.sex
      ) order by p2.birth)
      from public.relations r
      join public.persons p2 on p2.tree_id = r.tree_id and p2.id = r.person_id
      where r.tree_id = p_tree and r.relative_id = p_person and r.kind = 'parent'
    ), '[]'::jsonb),
    'treeTitle', (select title from public.trees where id = p_tree),
    'createdAt', now()
  );

  v_days := greatest(1, least(365, coalesce(p_days, 30)));

  insert into public.public_cards (tree_id, person_id, payload, created_by, expires_at)
  values (p_tree, p_person, v_payload, auth.uid(), now() + make_interval(days => v_days))
  returning token, expires_at into v_token, v_expires;

  return json_build_object('token', v_token, 'expiresAt', v_expires);
end;
$$;

create or replace function public.public_card(p_token uuid)
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when c.expires_at > now() then c.payload || jsonb_build_object('expiresAt', c.expires_at)
    else null
  end
  from public.public_cards c
  where c.token = p_token
$$;

create or replace function public.revoke_person_share(p_tree uuid, p_token uuid)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.tree_role(p_tree) is distinct from 'owner'
     and public.tree_role(p_tree) is distinct from 'editor' then
    raise exception 'Недостаточно прав' using errcode = 'PT403';
  end if;
  delete from public.public_cards where token = p_token and tree_id = p_tree;
  return json_build_object('ok', true);
end;
$$;

-- ── Права на вызов ─────────────────────────────────────────────────────────

revoke all on function public.save_story(uuid, uuid, text, text, text) from public;
revoke all on function public.delete_story(uuid, uuid) from public;
revoke all on function public.share_person(uuid, text, integer) from public;
revoke all on function public.public_card(uuid) from public;
revoke all on function public.revoke_person_share(uuid, uuid) from public;

grant execute on function public.save_story(uuid, uuid, text, text, text) to authenticated;
grant execute on function public.delete_story(uuid, uuid) to authenticated;
grant execute on function public.share_person(uuid, text, integer) to authenticated;
grant execute on function public.revoke_person_share(uuid, uuid) to authenticated;

-- ссылку открывает человек без аккаунта
grant execute on function public.public_card(uuid) to anon, authenticated;

-- ── Самопроверка ───────────────────────────────────────────────────────────

select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'relations' and column_name = 'relation_type') as тип_связей,
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('stories', 'public_cards')) as новых_таблиц,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('save_story', 'delete_story', 'share_person', 'public_card', 'revoke_person_share')) as новых_функций;
