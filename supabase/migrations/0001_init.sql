-- ============================================================================
--  Древо семьи — схема для Supabase (Postgres + RLS + RPC)
--  Как применить: Supabase → SQL Editor → New query → вставить весь файл → Run.
--  Файл можно запускать повторно: используется create ... if not exists
--  и create or replace для функций.
--
--  Принцип безопасности: чтение — напрямую из таблиц под RLS,
--  любые изменения — только через функции (security definer), которые
--  сами проверяют роль пользователя. Поэтому у клиента нет прав на запись.
-- ============================================================================

-- pgcrypto не нужен: gen_random_uuid() встроен в Postgres 13+, а Supabase — 15+

-- ── Таблицы ─────────────────────────────────────────────────────────────────

create table if not exists public.trees (
  id          uuid primary key default gen_random_uuid(),
  title       text not null default 'Семейное древо',
  owner_id    uuid not null references auth.users(id) on delete cascade,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.tree_members (
  tree_id    uuid not null references public.trees(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (tree_id, user_id)
);

create table if not exists public.persons (
  tree_id     uuid not null references public.trees(id) on delete cascade,
  id          text not null,
  first       text not null default '',
  last        text not null default '',
  maiden      text not null default '',
  sex         text not null default 'm' check (sex in ('m', 'f')),
  birth       text not null default '',
  birth_place text not null default '',
  death       text not null default '',
  death_place text not null default '',
  bio         text not null default '',
  position    integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (tree_id, id)
);

create index if not exists persons_tree on public.persons(tree_id);

create table if not exists public.relations (
  tree_id     uuid not null references public.trees(id) on delete cascade,
  person_id   text not null,
  relative_id text not null,
  kind        text not null check (kind in ('parent', 'spouse')),
  primary key (tree_id, person_id, relative_id, kind)
);

create index if not exists relations_tree on public.relations(tree_id);

create table if not exists public.invites (
  token      uuid primary key default gen_random_uuid(),
  tree_id    uuid not null references public.trees(id) on delete cascade,
  role       text not null check (role in ('editor', 'viewer')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

create index if not exists invites_tree on public.invites(tree_id);

-- ── Кто я в этом древе ──────────────────────────────────────────────────────

create or replace function public.tree_role(p_tree uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.role
  from public.tree_members m
  where m.tree_id = p_tree and m.user_id = auth.uid()
$$;

-- ── RLS: только чтение, запись — через функции ниже ─────────────────────────

alter table public.trees        enable row level security;
alter table public.tree_members enable row level security;
alter table public.persons      enable row level security;
alter table public.relations    enable row level security;
alter table public.invites      enable row level security;

drop policy if exists trees_read on public.trees;
create policy trees_read on public.trees
  for select to authenticated
  using (public.tree_role(id) is not null);

drop policy if exists members_read on public.tree_members;
create policy members_read on public.tree_members
  for select to authenticated
  using (public.tree_role(tree_id) is not null);

drop policy if exists persons_read on public.persons;
create policy persons_read on public.persons
  for select to authenticated
  using (public.tree_role(tree_id) is not null);

drop policy if exists relations_read on public.relations;
create policy relations_read on public.relations
  for select to authenticated
  using (public.tree_role(tree_id) is not null);

-- у invites политик нет: напрямую таблицу не читает никто,
-- кроме функций invite_info() / accept_invite() (они security definer).

revoke insert, update, delete on public.trees        from anon, authenticated;
revoke insert, update, delete on public.tree_members from anon, authenticated;
revoke insert, update, delete on public.persons      from anon, authenticated;
revoke insert, update, delete on public.relations    from anon, authenticated;
revoke insert, update, delete on public.invites      from anon, authenticated;
revoke select on public.invites                      from anon, authenticated;

grant select on public.trees, public.tree_members, public.persons, public.relations to authenticated;

-- ── Мои древа ───────────────────────────────────────────────────────────────

create or replace function public.my_trees()
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    json_agg(json_build_object('id', t.id, 'title', t.title, 'role', m.role) order by t.created_at),
    '[]'::json
  )
  from public.trees t
  join public.tree_members m on m.tree_id = t.id
  where m.user_id = auth.uid()
$$;

-- ── Участники древа ─────────────────────────────────────────────────────────

create or replace function public.tree_members_list(p_tree uuid)
returns json
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  v_role := public.tree_role(p_tree);
  if v_role is null then
    raise exception 'Древо не найдено или нет доступа' using errcode = 'PT403';
  end if;

  return coalesce((
    select json_agg(
      json_build_object(
        'id', u.id,
        'name', coalesce(nullif(u.raw_user_meta_data->>'name', ''), split_part(u.email, '@', 1)),
        'email', u.email,
        'role', m.role,
        'since', m.created_at
      )
      order by case m.role when 'owner' then 0 when 'editor' then 1 else 2 end, u.created_at
    )
    from public.tree_members m
    join auth.users u on u.id = m.user_id
    where m.tree_id = p_tree
  ), '[]'::json);
end;
$$;

-- ── Древо: создать / переименовать / удалить ────────────────────────────────

create or replace function public.create_tree(p_title text default 'Семейное древо')
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Нужно войти в аккаунт' using errcode = 'PT401';
  end if;

  insert into public.trees (title, owner_id)
  values (left(coalesce(nullif(p_title, ''), 'Семейное древо'), 120), auth.uid())
  returning id into v_id;

  insert into public.tree_members (tree_id, user_id, role) values (v_id, auth.uid(), 'owner');

  return v_id;
end;
$$;

create or replace function public.rename_tree(p_tree uuid, p_title text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_title text;
begin
  if public.tree_role(p_tree) is distinct from 'owner' then
    raise exception 'Переименовать древо может только владелец' using errcode = 'PT403';
  end if;

  v_title := left(coalesce(nullif(trim(p_title), ''), 'Семейное древо'), 120);
  update public.trees set title = v_title, updated_at = now() where id = p_tree;
  return v_title;
end;
$$;

create or replace function public.delete_tree(p_tree uuid)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.tree_role(p_tree) is distinct from 'owner' then
    raise exception 'Удалить древо может только владелец' using errcode = 'PT403';
  end if;

  delete from public.trees where id = p_tree; -- люди, связи, приглашения — каскадом
  return json_build_object('ok', true);
end;
$$;

-- ── Содержимое: одна транзакция, защита версией ─────────────────────────────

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

  insert into public.relations (tree_id, person_id, relative_id, kind)
  select distinct p_tree, src.id, rel.value, 'parent'
  from (
    select left(coalesce(p->>'id', ''), 64) as id, p as raw
    from jsonb_array_elements(p_persons) p
    where coalesce(p->>'id', '') <> ''
  ) src
  cross join lateral jsonb_array_elements_text(coalesce(src.raw->'parents', '[]'::jsonb)) as rel(value)
  where rel.value <> src.id
    and exists (select 1 from public.persons x where x.tree_id = p_tree and x.id = rel.value)
    and exists (select 1 from public.persons y where y.tree_id = p_tree and y.id = src.id)
  on conflict do nothing;

  insert into public.relations (tree_id, person_id, relative_id, kind)
  select distinct p_tree, src.id, rel.value, 'spouse'
  from (
    select left(coalesce(p->>'id', ''), 64) as id, p as raw
    from jsonb_array_elements(p_persons) p
    where coalesce(p->>'id', '') <> ''
  ) src
  cross join lateral jsonb_array_elements_text(coalesce(src.raw->'spouses', '[]'::jsonb)) as rel(value)
  where rel.value <> src.id
    and exists (select 1 from public.persons x where x.tree_id = p_tree and x.id = rel.value)
    and exists (select 1 from public.persons y where y.tree_id = p_tree and y.id = src.id)
  on conflict do nothing;

  -- супруги всегда пишутся в обе стороны
  insert into public.relations (tree_id, person_id, relative_id, kind)
  select p_tree, r.relative_id, r.person_id, 'spouse'
  from public.relations r
  where r.tree_id = p_tree and r.kind = 'spouse'
  on conflict do nothing;

  update public.trees set version = version + 1, updated_at = now() where id = p_tree;
  return v_current + 1;
end;
$$;

-- ── Участники: смена роли и отзыв доступа ───────────────────────────────────

create or replace function public.member_set_role(p_tree uuid, p_user uuid, p_role text)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target text;
begin
  if public.tree_role(p_tree) is distinct from 'owner' then
    raise exception 'Менять доступ может только владелец древа' using errcode = 'PT403';
  end if;
  if p_role not in ('editor', 'viewer') then
    raise exception 'Роль должна быть editor или viewer' using errcode = 'PT400';
  end if;

  select role into v_target from public.tree_members where tree_id = p_tree and user_id = p_user;
  if v_target is null then
    raise exception 'Участник не найден' using errcode = 'PT404';
  end if;
  if v_target = 'owner' then
    raise exception 'Нельзя изменить владельца древа' using errcode = 'PT400';
  end if;
  if p_user = auth.uid() then
    raise exception 'Нельзя менять свою роль' using errcode = 'PT400';
  end if;

  update public.tree_members set role = p_role where tree_id = p_tree and user_id = p_user;
  return json_build_object('ok', true, 'role', p_role);
end;
$$;

create or replace function public.member_remove(p_tree uuid, p_user uuid)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target text;
begin
  if public.tree_role(p_tree) is distinct from 'owner' then
    raise exception 'Отзывать доступ может только владелец древа' using errcode = 'PT403';
  end if;

  select role into v_target from public.tree_members where tree_id = p_tree and user_id = p_user;
  if v_target is null then
    raise exception 'Участник не найден' using errcode = 'PT404';
  end if;
  if v_target = 'owner' then
    raise exception 'Нельзя удалить владельца древа' using errcode = 'PT400';
  end if;

  delete from public.tree_members where tree_id = p_tree and user_id = p_user;
  return json_build_object('ok', true);
end;
$$;

-- ── Приглашения ─────────────────────────────────────────────────────────────

create or replace function public.create_invite(p_tree uuid, p_role text)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token uuid;
  v_expires timestamptz;
begin
  if public.tree_role(p_tree) is distinct from 'owner' then
    raise exception 'Приглашать может только владелец древа' using errcode = 'PT403';
  end if;
  if p_role not in ('editor', 'viewer') then
    raise exception 'Роль приглашения: editor или viewer' using errcode = 'PT400';
  end if;

  insert into public.invites (tree_id, role, created_by, expires_at)
  values (p_tree, p_role, auth.uid(), now() + interval '7 days')
  returning token, expires_at into v_token, v_expires;

  return json_build_object('token', v_token, 'role', p_role, 'days', 7, 'expiresAt', v_expires);
end;
$$;

create or replace function public.invite_info(p_token uuid)
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select json_build_object(
    'valid', i.expires_at > now(),
    'treeTitle', t.title,
    'role', i.role,
    'expiresAt', i.expires_at
  )
  from public.invites i
  join public.trees t on t.id = i.tree_id
  where i.token = p_token
$$;

create or replace function public.accept_invite(p_token uuid)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invite record;
  v_existing text;
  v_was_member boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Нужно войти в аккаунт' using errcode = 'PT401';
  end if;

  select i.tree_id, i.role, i.expires_at, t.title
  into v_invite
  from public.invites i
  join public.trees t on t.id = i.tree_id
  where i.token = p_token;

  if not found then
    raise exception 'Приглашение не найдено или отозвано' using errcode = 'PT404';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'Срок действия приглашения истёк' using errcode = 'PT410';
  end if;

  v_existing := public.tree_role(v_invite.tree_id);
  if v_existing is null then
    insert into public.tree_members (tree_id, user_id, role)
    values (v_invite.tree_id, auth.uid(), v_invite.role);
    v_existing := v_invite.role;
  else
    v_was_member := true;
  end if;

  return json_build_object(
    'treeId', v_invite.tree_id,
    'treeTitle', v_invite.title,
    'role', v_existing,
    'alreadyMember', v_was_member
  );
end;
$$;

-- ── Права на вызов функций ──────────────────────────────────────────────────

revoke all on function public.my_trees() from public;
revoke all on function public.tree_members_list(uuid) from public;
revoke all on function public.create_tree(text) from public;
revoke all on function public.rename_tree(uuid, text) from public;
revoke all on function public.delete_tree(uuid) from public;
revoke all on function public.save_tree_content(uuid, integer, jsonb) from public;
revoke all on function public.member_set_role(uuid, uuid, text) from public;
revoke all on function public.member_remove(uuid, uuid) from public;
revoke all on function public.create_invite(uuid, text) from public;
revoke all on function public.invite_info(uuid) from public;
revoke all on function public.accept_invite(uuid) from public;
revoke all on function public.tree_role(uuid) from public;

grant execute on function public.my_trees() to authenticated;
grant execute on function public.tree_members_list(uuid) to authenticated;
grant execute on function public.create_tree(text) to authenticated;
grant execute on function public.rename_tree(uuid, text) to authenticated;
grant execute on function public.delete_tree(uuid) to authenticated;
grant execute on function public.save_tree_content(uuid, integer, jsonb) to authenticated;
grant execute on function public.member_set_role(uuid, uuid, text) to authenticated;
grant execute on function public.member_remove(uuid, uuid) to authenticated;
grant execute on function public.create_invite(uuid, text) to authenticated;
grant execute on function public.accept_invite(uuid) to authenticated;

-- по ссылке-приглашению смотрит ещё не вошедший человек
grant execute on function public.invite_info(uuid) to anon, authenticated;
grant execute on function public.tree_role(uuid) to authenticated;

-- ── Самопроверка: сколько чего создалось ────────────────────────────────────

select
  (select count(*) from pg_tables where schemaname = 'public') as таблиц_в_public,
  (select count(*) from pg_policies where schemaname = 'public') as политик_RLS,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in (
       'tree_role','my_trees','tree_members_list','create_tree','rename_tree','delete_tree',
       'save_tree_content','member_set_role','member_remove','create_invite','invite_info','accept_invite'
     )) as функций;
