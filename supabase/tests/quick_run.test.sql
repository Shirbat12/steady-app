-- One-tap runs (0009): a run the owner adds may come without distance or kind (Garmin or the
-- owner fills them in later); a planned run still needs both. Plus the gym machines (0008).
begin;
select plan(5);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'owner@test.local');
insert into public.plans (id, athlete_id, week_start, status, source)
values ('b0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-12-14', 'published', 'manual');

select lives_ok($$ insert into public.planned_sessions (plan_id, athlete_id, date, type, title, duration_min, source, status)
  values ('b0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-12-14', 'run', 'Run', 30, 'manual', 'done') $$,
  'a run the owner added can be saved without distance or kind');
select throws_ok($$ insert into public.planned_sessions (plan_id, athlete_id, date, type, title, duration_min, source)
  values ('b0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-12-15', 'run', 'Run', 30, 'import') $$,
  '23514', null, 'a planned run still needs distance and kind');
select throws_ok($$ insert into public.planned_sessions (plan_id, athlete_id, date, type, title, duration_min, source, run_type)
  values ('b0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-12-15', 'yoga', 'Yoga', 30, 'manual', 'easy') $$,
  '23514', null, 'non-runs still cannot carry run fields');
select is((select count(*)::int from public.exercises where id in ('leg_press','leg_curl','leg_extension','chest_press_machine','machine_shoulder_press','seated_cable_row','face_pull')), 7, 'the gym machines are in the library');
select is((select count(*)::int from public.exercises where cardinality(cues) <> 3), 0, 'every exercise has three cues');

select * from finish();
rollback;
