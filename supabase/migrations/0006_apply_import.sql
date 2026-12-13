-- 0006: apply a previewed import in one transaction (all or nothing), called by the app's server.
-- The app computes what to change with @steady/core (previewWeek + resolveWeekImport); these
-- functions write it, and refuse on their own to change or remove a logged session.
-- Session JSON uses the core ImportSession shape (camelCase), plus "position".

-- Optional rest: an import that gives no rest time stores none (so re-imports compare equal).
alter table public.planned_exercises alter column rest_s drop not null, alter column rest_s drop default;

create or replace function public.steady_session_is_logged(p_session uuid) returns boolean
language sql stable set search_path = public as $$
  select exists (select 1 from planned_sessions where id = p_session and status in ('done', 'partial', 'skipped'))
      or exists (select 1 from workout_logs where planned_session_id = p_session);
$$;

create or replace function public.steady_write_session(p_plan uuid, p_athlete uuid, p_id uuid, s jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id uuid := p_id;
  e jsonb;
  i int := 0;
begin
  if v_id is null then
    insert into planned_sessions (plan_id, athlete_id, date, title, duration_min, source)
    values (p_plan, p_athlete, (s->>'date')::date, s->>'title', (s->>'durationMin')::int, 'import')
    returning id into v_id;
  elsif steady_session_is_logged(v_id) then
    raise exception 'session % is already logged; an import cannot change it', v_id using errcode = 'P0001';
  end if;

  update planned_sessions set
    date = (s->>'date')::date,
    type = s->>'type',
    title = s->>'title',
    duration_min = (s->>'durationMin')::int,
    planned_start = (s->>'startTime')::time,
    intensity = s->>'intensity',
    notes = s->>'notes',
    run_type = s->'run'->>'kind',
    distance_km = (s->'run'->>'distanceKm')::numeric,
    target_effort = s->'run'->>'target',
    structure = s->'run'->>'structure',
    external_id = s->>'id',
    position = coalesce((s->>'position')::int, 0),
    source = 'import',
    edited_at = null
  where id = v_id and plan_id = p_plan and athlete_id = p_athlete;
  if not found then raise exception 'session % is not in this week', v_id using errcode = 'P0001'; end if;

  delete from planned_exercises where session_id = v_id;
  for e in select * from jsonb_array_elements(coalesce(s->'exercises', '[]'::jsonb)) loop
    insert into planned_exercises (session_id, exercise_id, name, position, sets, rep_min, rep_max, duration_s, load_kg, rest_s, notes)
    values (
      v_id,
      (select x.id from exercises x where lower(regexp_replace(trim(x.name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(e->>'name'), '\s+', ' ', 'g')) limit 1),
      e->>'name', i, (e->>'sets')::int, (e->>'repsMin')::int, (e->>'repsMax')::int, (e->>'durationS')::int,
      (e->>'loadKg')::numeric, (e->>'restS')::int, e->>'notes');
    i := i + 1;
  end loop;
  return v_id;
end $$;

-- p_week: null, or { start, summary, insert: [session], update: [{dbId, session}], remove: [uuid], link: [{dbId, externalId}] }
-- p_notes: [ImportNote] (already filtered to new ones; duplicates are skipped anyway)
create or replace function public.steady_apply_import(p_athlete uuid, p_import uuid, p_week jsonb, p_notes jsonb, p_result jsonb)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_plan uuid;
  v_id uuid;
  x jsonb;
  n jsonb;
  v_session uuid;
  v_notes int := 0;
begin
  update plan_imports set status = 'applied', applied_at = now(), result = p_result
  where id = p_import and athlete_id = p_athlete and status = 'previewed';
  if not found then raise exception 'this import was already applied or discarded' using errcode = 'P0001'; end if;

  if p_week is not null then
    select id into v_plan from plans
    where athlete_id = p_athlete and week_start = (p_week->>'start')::date and status = 'published';
    if v_plan is null then
      insert into plans (athlete_id, week_start, status, source, summary, published_at)
      values (p_athlete, (p_week->>'start')::date, 'published', 'import', p_week->>'summary', now())
      returning id into v_plan;
    else
      update plans set summary = coalesce(p_week->>'summary', summary) where id = v_plan;
    end if;

    for x in select * from jsonb_array_elements(coalesce(p_week->'remove', '[]'::jsonb)) loop
      v_id := (x #>> '{}')::uuid;
      if steady_session_is_logged(v_id) then
        raise exception 'session % is already logged; an import cannot remove it', v_id using errcode = 'P0001';
      end if;
      delete from planned_sessions where id = v_id and plan_id = v_plan and athlete_id = p_athlete;
      if not found then raise exception 'session % is not in this week', v_id using errcode = 'P0001'; end if;
    end loop;
    for x in select * from jsonb_array_elements(coalesce(p_week->'update', '[]'::jsonb)) loop
      perform steady_write_session(v_plan, p_athlete, (x->>'dbId')::uuid, x->'session');
    end loop;
    for x in select * from jsonb_array_elements(coalesce(p_week->'insert', '[]'::jsonb)) loop
      perform steady_write_session(v_plan, p_athlete, null, x);
    end loop;
    for x in select * from jsonb_array_elements(coalesce(p_week->'link', '[]'::jsonb)) loop
      update planned_sessions set external_id = x->>'externalId'
      where id = (x->>'dbId')::uuid and plan_id = v_plan and athlete_id = p_athlete;
    end loop;
  end if;

  for n in select * from jsonb_array_elements(coalesce(p_notes, '[]'::jsonb)) loop
    select ps.id into v_session
    from planned_sessions ps join plans p on p.id = ps.plan_id
    where ps.athlete_id = p_athlete and p.status = 'published'
      and ps.external_id = n->'about'->>'sessionId' and ps.date = (n->'about'->>'date')::date
    limit 1;
    insert into coach_notes (athlete_id, import_id, external_id, about_date, about_external_session_id, about_type,
                             planned_session_id, workout_log_id, language, feedback, suggestion, suggestion_status)
    values (p_athlete, p_import, n->>'id', (n->'about'->>'date')::date, n->'about'->>'sessionId', n->'about'->>'type',
            v_session,
            (select w.id from workout_logs w where w.planned_session_id = v_session order by w.started_at desc limit 1),
            n->>'language', n->>'feedback', n->'suggestion',
            case when jsonb_typeof(n->'suggestion') = 'object' then 'proposed' end)
    on conflict (athlete_id, external_id) do nothing;
    if found then v_notes := v_notes + 1; end if;
  end loop;

  return jsonb_build_object('plan_id', v_plan, 'notes_added', v_notes);
end $$;

-- Only the app's server may call these.
revoke execute on function public.steady_session_is_logged(uuid) from public, anon, authenticated;
revoke execute on function public.steady_write_session(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.steady_apply_import(uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.steady_session_is_logged(uuid) to service_role;
grant execute on function public.steady_write_session(uuid, uuid, uuid, jsonb) to service_role;
grant execute on function public.steady_apply_import(uuid, uuid, jsonb, jsonb, jsonb) to service_role;
