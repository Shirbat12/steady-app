-- 0007: Coach Notes pasted by the owner from the iMessage chat with Instinct (owner decision
-- 2026-12-13, route 3). The owner copies a workout summary from Steady into the chat; Instinct
-- replies there in Hebrew; the owner pastes the reply here, linked to the workout. Never changes the plan.

alter table public.coach_notes
  add column source text not null default 'import' check (source in ('import', 'pasted')),
  -- A pasted suggestion is free text (a file suggestion is structured, in `suggestion`).
  add column suggestion_text text check (char_length(suggestion_text) <= 2000);

-- Chat replies can be longer than file notes.
alter table public.coach_notes drop constraint coach_notes_feedback_check;
alter table public.coach_notes add constraint coach_notes_feedback_check check (char_length(feedback) <= 4000);
