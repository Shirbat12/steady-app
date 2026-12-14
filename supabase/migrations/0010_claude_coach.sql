-- 0010: Claude as the coach, on trial (owner decision 2026-12-14). Claude reads Steady and writes
-- through the coach tools (apps/coach): Coach Notes, and proposed weeks that the owner reviews
-- and confirms in the app exactly like an imported file. Claude never changes the plan directly.

alter table public.coach_notes drop constraint coach_notes_source_check;
alter table public.coach_notes add constraint coach_notes_source_check check (source in ('import', 'pasted', 'coach'));

-- A week proposed by the coach: waiting in Plan for the owner to review (status 'previewed').
alter table public.plan_imports add column proposal boolean not null default false;
