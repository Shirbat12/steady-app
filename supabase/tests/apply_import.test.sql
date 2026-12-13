-- steady_apply_import (0006): all-or-nothing import, logged sessions protected, notes linked.
begin;
select plan(13);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'owner@test.local');
insert into public.plan_imports (id, athlete_id, file_hash, source, generated_at, week_start, raw)
values ('a0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'h1', 'Instinct', now(), '2026-12-14', '{}'),
       ('a0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'h2', 'Instinct', now(), '2026-12-14', '{}'),
       ('a0000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'h3', 'Instinct', now(), '2026-12-14', '{}');

-- 1. First import: a run and a strength session (one exercise matches the library by name).
select lives_ok($$ select public.steady_apply_import('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001',
  '{"start":"2026-12-14","summary":"Dummy week","insert":[
     {"id":"w51-mon-run","date":"2026-12-14","type":"run","title":"Easy run","durationMin":35,"startTime":null,"intensity":null,"notes":null,
      "run":{"kind":"easy","distanceKm":5,"target":"easy","structure":null},"exercises":[],"position":0},
     {"id":"w51-tue-strength","date":"2026-12-15","type":"strength","title":"Strength","durationMin":45,"startTime":null,"intensity":null,"notes":null,"run":null,
      "exercises":[{"name":"goblet  squat","sets":3,"repsMin":8,"repsMax":10,"durationS":null,"loadKg":12,"restS":null,"notes":null},
                   {"name":"Plank","sets":3,"repsMin":null,"repsMax":null,"durationS":40,"loadKg":null,"restS":45,"notes":null}],"position":1}
   ],"update":[],"remove":[],"link":[]}', null, '{}') $$, 'first import applies');
select is((select count(*)::int from public.planned_sessions ps join public.plans p on p.id = ps.plan_id
           where p.athlete_id = '11111111-1111-1111-1111-111111111111' and p.week_start = '2026-12-14' and p.status = 'published' and p.source = 'import'), 2, 'two sessions in a published imported week');
select is((select distance_km from public.planned_sessions where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'w51-mon-run'), 5.00::numeric(5,2), 'run distance stored');
select is((select pe.exercise_id from public.planned_exercises pe join public.planned_sessions ps on ps.id = pe.session_id where ps.athlete_id = '11111111-1111-1111-1111-111111111111' and pe.name = 'goblet  squat'), 'goblet_squat', 'exercise linked to the library by name');
select is((select pe.duration_s from public.planned_exercises pe join public.planned_sessions ps on ps.id = pe.session_id where ps.athlete_id = '11111111-1111-1111-1111-111111111111' and pe.name = 'Plank'), 40, 'timed exercise stored');

-- 2. The same import cannot be applied twice.
select throws_ok($$ select public.steady_apply_import('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001', null, '[]', '{}') $$,
  'P0001', 'this import was already applied or discarded', 'an import is applied once');

-- 3. A logged session cannot be changed or removed, and a failure changes nothing.
insert into public.workout_logs (athlete_id, planned_session_id, started_at, type, distance_km, rpe)
select '11111111-1111-1111-1111-111111111111', id, now(), 'run', 5.1, 4 from public.planned_sessions where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'w51-mon-run';
select throws_ok(format($$ select public.steady_apply_import('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000002',
  '{"start":"2026-12-14","insert":[],"update":[],"link":[],"remove":["%s","%s"]}', null, '{}') $$,
  (select id from public.planned_sessions where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'w51-tue-strength'),
  (select id from public.planned_sessions where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'w51-mon-run')),
  'P0001', null, 'removing a logged session is refused');
select is((select count(*)::int from public.planned_sessions where athlete_id = '11111111-1111-1111-1111-111111111111'), 2,
  'all or nothing: the strength session was not removed either');
select is((select status from public.plan_imports where id = 'a0000000-0000-0000-0000-000000000002'), 'previewed', 'the failed import stays unapplied');

-- 4. Updating an unlogged session works and clears the hand-edit mark.
update public.planned_sessions set edited_at = now(), title = 'Hand edited' where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'w51-tue-strength';
select lives_ok(format($$ select public.steady_apply_import('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000002',
  '{"start":"2026-12-14","insert":[],"remove":[],"link":[],"update":[{"dbId":"%s","session":
    {"id":"w51-tue-strength","date":"2026-12-15","type":"strength","title":"Strength","durationMin":50,"startTime":null,"intensity":null,"notes":null,"run":null,
     "exercises":[{"name":"Goblet squat","sets":3,"repsMin":8,"repsMax":10,"durationS":null,"loadKg":14,"restS":null,"notes":null}]}}]}', null, '{}') $$,
  (select id from public.planned_sessions where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'w51-tue-strength')), 'updating an unlogged session works');
select ok((select duration_min = 50 and edited_at is null and title = 'Strength' from public.planned_sessions where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'w51-tue-strength'),
  'update applied, hand-edit mark cleared');

-- 5. Notes: linked to the session and its log; the plan is not touched.
select is((select public.steady_apply_import('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000003', null,
  '[{"id":"note-1","about":{"date":"2026-12-14","sessionId":"w51-mon-run","type":"run"},"language":"he","feedback":"ריצה טובה",
     "suggestion":{"id":"w51-wed-alt","date":"2026-12-16","type":"run","title":"Lighter intervals","durationMin":40,"run":{"kind":"intervals","distanceKm":5.5},"exercises":[]}}]',
  '{}')->>'notes_added'), '1', 'one note added');
select ok((select planned_session_id is not null and workout_log_id is not null and suggestion_status = 'proposed'
           from public.coach_notes where athlete_id = '11111111-1111-1111-1111-111111111111' and external_id = 'note-1'), 'note linked to the run and its log; suggestion only proposed');

select * from finish();
rollback;
