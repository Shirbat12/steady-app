-- Claude coach (0010): coach notes and proposed weeks.
begin;
select plan(3);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'owner@test.local');

select lives_ok($$ insert into public.coach_notes (athlete_id, external_id, about_date, language, feedback, source)
  values ('11111111-1111-1111-1111-111111111111', 'coach-1', '2026-12-14', 'en', 'Nice steady run.', 'coach') $$,
  'the coach can write a note');
select lives_ok($$ insert into public.plan_imports (athlete_id, file_hash, source, generated_at, week_start, raw, proposal)
  values ('11111111-1111-1111-1111-111111111111', 'h', 'Claude', now(), '2026-12-21', '{}', true) $$,
  'the coach can propose a week');
select is((select status from public.plan_imports where athlete_id = '11111111-1111-1111-1111-111111111111' and proposal),
  'previewed', 'a proposal waits for the owner (not applied)');

select * from finish();
rollback;
