-- 0012: упоминания людей и теги у событий
alter table public.events add column if not exists mentions jsonb not null default '[]'::jsonb;
alter table public.events add column if not exists tags jsonb not null default '[]'::jsonb;

create or replace function public.save_event(
  p_tree uuid,
  p_id uuid,
  p_person text,
  p_kind text,
  p_date text,
  p_place text,
  p_note text,
  p_mentions jsonb default '[]'::jsonb,
  p_tags jsonb default '[]'::jsonb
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
    insert into public.events (tree_id, person_id, kind, date_text, place, note, mentions, tags, created_by)
    values (
      p_tree,
      coalesce(nullif(p_person, ''), ''),
      left(coalesce(p_kind, 'other'), 40),
      left(coalesce(p_date, ''), 60),
      left(coalesce(p_place, ''), 200),
      left(coalesce(p_note, ''), 1000),
      coalesce(p_mentions, '[]'::jsonb),
      coalesce(p_tags, '[]'::jsonb),
      auth.uid()
    )
    returning id into v_id;
  else
    update public.events
      set person_id = coalesce(nullif(p_person, ''), person_id),
          kind = left(coalesce(p_kind, kind), 40),
          date_text = left(coalesce(p_date, ''), 60),
          place = left(coalesce(p_place, ''), 200),
          note = left(coalesce(p_note, ''), 1000),
          mentions = coalesce(p_mentions, mentions),
          tags = coalesce(p_tags, tags)
      where id = p_id and tree_id = p_tree
      returning id into v_id;
    if v_id is null then
      raise exception 'Событие не найдено' using errcode = 'PT404';
    end if;
  end if;

  return json_build_object('id', v_id);
end;
$$;

revoke all on function public.save_event(uuid, uuid, text, text, text, text, text, jsonb, jsonb) from public;
grant execute on function public.save_event(uuid, uuid, text, text, text, text, text, jsonb, jsonb) to authenticated;

select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'events'
       and column_name in ('mentions', 'tags')) as новых_колонок;
