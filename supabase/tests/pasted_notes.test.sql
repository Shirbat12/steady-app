-- Pasted Coach Notes (0007): Instinct's iMessage reply pasted by the owner, linked to a workout.
begin;
select plan(5);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'owner@test.local');

select lives_ok($$ insert into public.coach_notes (athlete_id, external_id, about_date, language, feedback, source, suggestion_text, suggestion_status)
  values ('11111111-1111-1111-1111-111111111111', 'pasted-1', '2026-12-14', 'he', repeat('א', 3500), 'pasted', 'ריצה קלה של 5 ק"מ ביום רביעי', 'proposed') $$,
  'a long pasted reply with a text suggestion is accepted');
select is((select source from public.coach_notes where external_id = 'pasted-1'), 'pasted', 'marked as pasted');
insert into public.coach_notes (athlete_id, external_id, about_date, language, feedback)
values ('11111111-1111-1111-1111-111111111111', 'file-note-1', '2026-12-14', 'he', 'x');
select is((select source from public.coach_notes where external_id = 'file-note-1'), 'import', 'file notes default to import');
select throws_ok($$ insert into public.coach_notes (athlete_id, external_id, about_date, language, feedback, source)
  values ('11111111-1111-1111-1111-111111111111', 'pasted-2', '2026-12-14', 'he', repeat('א', 4001), 'pasted') $$,
  '23514', null, 'feedback is capped at 4000 characters');
select throws_ok($$ insert into public.coach_notes (athlete_id, external_id, about_date, language, feedback, source)
  values ('11111111-1111-1111-1111-111111111111', 'pasted-3', '2026-12-14', 'he', 'x', 'email') $$,
  '23514', null, 'source is import or pasted');

select * from finish();
rollback;
