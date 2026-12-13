-- Journal + import tables (0005): who can reach the data, and what the database refuses.
-- Run with: pnpm exec supabase test db
begin;
select plan(12);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'owner@test.local');
insert into public.plans (id, athlete_id, week_start, status, source)
values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '2026-12-14', 'published', 'import');
insert into public.planned_sessions (id, plan_id, athlete_id, date, type, title, duration_min, source, external_id)
values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111',
        '2026-12-15', 'strength', 'Strength for running', 45, 'import', 'w51-tue-strength');
insert into public.coach_notes (athlete_id, external_id, about_date, language, feedback)
values ('11111111-1111-1111-1111-111111111111', 'note-1', '2026-12-14', 'he', 'ריצה טובה');

-- The public role (what a browser without the server would use) gets nothing at all.
set local role anon;
select throws_ok($$ select * from public.settings $$, '42501', null, 'anon cannot read settings');
select throws_ok($$ select * from public.exercises $$, '42501', null, 'anon cannot read even the exercise library');
select throws_ok($$ select * from public.coach_notes $$, '42501', null, 'anon cannot read coach notes');
select throws_ok($$ insert into public.plan_imports (athlete_id, file_hash, source, generated_at, raw)
  values ('11111111-1111-1111-1111-111111111111', 'x', 'x', now(), '{}') $$, '42501', null, 'anon cannot import');
reset role;

-- A signed-in user gets nothing from the new tables either: only the app's server (service role) does.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select is_empty($$ select 1 from public.coach_notes $$, 'coach notes are server-only');
select throws_ok($$ insert into public.plan_imports (athlete_id, file_hash, source, generated_at, raw)
  values ('11111111-1111-1111-1111-111111111111', 'x', 'x', now(), '{}') $$, '42501', null, 'imports are server-only');
reset role;

-- Data rules the database enforces even for the server.
select throws_ok($$ insert into public.planned_exercises (session_id, position, sets, rep_min, rep_max)
  values ('33333333-3333-3333-3333-333333333333', 0, 3, 8, 10) $$, '23514', null, 'an exercise needs a library id or a name');
select throws_ok($$ insert into public.planned_exercises (session_id, name, position, sets)
  values ('33333333-3333-3333-3333-333333333333', 'Goblet squat', 0, 3) $$, '23514', null, 'an exercise needs reps or a duration');
select lives_ok($$ insert into public.planned_exercises (session_id, name, position, sets, duration_s)
  values ('33333333-3333-3333-3333-333333333333', 'Plank', 1, 3, 40) $$, 'a named, timed exercise is accepted');
select throws_ok($$ insert into public.workout_logs (athlete_id, started_at, type, rpe)
  values ('11111111-1111-1111-1111-111111111111', now(), 'run', 11) $$, '23514', null, 'effort (RPE) is 1-10');
select throws_ok($$ insert into public.coach_notes (athlete_id, external_id, about_date, language, feedback)
  values ('11111111-1111-1111-1111-111111111111', 'note-1', '2026-12-14', 'he', 'again') $$, '23505', null, 'the same note cannot be imported twice');
select throws_ok($$ insert into public.planned_sessions (plan_id, athlete_id, date, type, title, duration_min, external_id)
  values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '2026-12-16', 'yoga', 'Yoga', 60, 'w51-tue-strength') $$,
  '23505', null, 'one Instinct id per week');

select * from finish();
rollback;
