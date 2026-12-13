-- What a signed-in athlete (the web app, anon key + RLS) may and may not change.
-- Run with: pnpm exec supabase test db
begin;
select plan(19);

-- Setup as the database owner: one athlete, one coach message, one planned session.
insert into auth.users (id, email)
values ('11111111-1111-1111-1111-111111111111', 'athlete@test.local');

select isnt_empty(
  $$ select 1 from public.settings where athlete_id = '11111111-1111-1111-1111-111111111111' $$,
  'signup trigger creates the settings row'
);

insert into public.plans (id, athlete_id, week_start, status)
values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '2026-12-14', 'published');
insert into public.planned_sessions (id, plan_id, athlete_id, date, title, duration_min)
values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
        '11111111-1111-1111-1111-111111111111', '2026-12-15', 'Lower body', 40);
insert into public.messages (id, athlete_id, sender, body)
values ('44444444-4444-4444-4444-444444444444', '11111111-1111-1111-1111-111111111111', 'coach', 'Nice work today.');

-- From here on, act exactly like the web app: role authenticated, signed in as the athlete.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

-- Allowed: what the app legitimately needs.
select lives_ok(
  $$ update public.messages set read_at = now() where id = '44444444-4444-4444-4444-444444444444' $$,
  'athlete can mark a coach message as read');
select lives_ok(
  $$ update public.planned_sessions set status = 'done' where id = '33333333-3333-3333-3333-333333333333' $$,
  'athlete can mark a session done');
select lives_ok(
  $$ update public.profiles set goal = 'strength', weight_kg = 80 $$,
  'athlete can edit onboarding answers in profiles');
select lives_ok(
  $$ update public.settings set days_per_week = 4, meal_hours = '{7,12,18}' $$,
  'athlete can edit settings');

-- Refused: coach-owned content and safety fields.
select throws_ok(
  $$ update public.messages set body = 'edited' where id = '44444444-4444-4444-4444-444444444444' $$,
  '42501', null, 'athlete cannot rewrite a message');
select throws_ok(
  $$ update public.messages set sender = 'coach' $$,
  '42501', null, 'athlete cannot change who sent a message');
select lives_ok(
  $$ update public.settings set limits = '{"plan":{"maxWeeksWithoutDeload":8}}' $$,
  'owner can edit guardrail limits in settings');
select throws_ok(
  $$ update public.settings set limits = '[1,2]' $$,
  '23514', null, 'limits must be a JSON object');
select throws_ok(
  $$ insert into public.profiles (athlete_id) values ('11111111-1111-1111-1111-111111111111') $$,
  '42501', null, 'athlete cannot insert profiles (the signup trigger does)');
select throws_ok(
  $$ update public.planned_sessions set title = 'Easy day', duration_min = 10 $$,
  '42501', null, 'athlete cannot edit the coach''s session');
select throws_ok(
  $$ delete from public.settings $$,
  '42501', null, 'athlete cannot delete the settings row');
select throws_ok(
  $$ update public.settings set athlete_id = gen_random_uuid() $$,
  '42501', null, 'athlete cannot move settings to another athlete');

-- Multi-sport (0004): the athlete owns targets, race and running level; the coach owns the plan.
select lives_ok(
  $$ update public.settings set
       weekly_targets = '{"run":{"min":3,"max":4},"pilates":{"min":2,"max":4},"yoga":{"min":1,"max":2},"strength":{"min":0,"max":2}}',
       session_minutes_by_type = '{"run":120,"pilates":60,"yoga":75,"strength":60}',
       race_name = 'Spring half', race_date = '2027-03-20', race_distance_km = 21.1, race_goal_time = '1:59:00',
       running_weekly_km = 25, running_longest_km = 12, running_recent_race = '10k in 55:00' $$,
  'athlete can edit weekly targets, race and running level');
select throws_ok(
  $$ update public.planned_sessions set distance_km = 30 $$,
  '42501', null, 'athlete cannot change the distance of a planned run');
select throws_ok(
  $$ update public.settings set weekly_targets = '[]' $$,
  '23514', null, 'weekly_targets must be a JSON object');
reset role;
select throws_ok(
  $$ update public.planned_sessions set type = 'swimming' $$,
  '23514', null, 'session type must be strength, run, pilates or yoga');
set local role authenticated;

-- The allowed changes really landed (checked as the athlete, through RLS).
select is(
  (select status from public.planned_sessions where id = '33333333-3333-3333-3333-333333333333'),
  'done', 'session status was saved');
select is(
  (select days_per_week from public.settings), 4, 'settings change was saved');

select * from finish();
rollback;
