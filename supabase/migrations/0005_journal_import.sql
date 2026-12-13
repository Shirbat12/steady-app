-- 0005: Steady becomes a training journal for the plan made by the owner's coach app, Instinct
-- (owner decision 2026-12-13). Plans arrive as steady.v1 files (docs/IMPORT_FORMAT.md),
-- previewed before they are applied; Coach Notes hold Instinct's feedback and suggestions,
-- separate from the confirmed plan. Workout logs gain what was actually done for runs and classes.
-- Access: no login. Only the app's server (service role, after the passcode) reads or writes data.

-- Where a week or session came from, and the Instinct id used to match re-imports.
alter table public.plans
  add column source text not null default 'coach' check (source in ('coach', 'import', 'manual'));

alter table public.planned_sessions
  add column source text not null default 'coach' check (source in ('coach', 'import', 'manual')),
  add column external_id text check (external_id ~ '^[A-Za-z0-9._:-]{1,80}$'),
  add column notes text check (char_length(notes) <= 500),
  add column edited_at timestamptz;          -- set when changed by hand in Steady (an import then keeps the edit)
create unique index planned_sessions_plan_external_id on public.planned_sessions (plan_id, external_id) where external_id is not null;

-- Strength exercises from Instinct are named in free text; they link to the library when the name matches.
alter table public.planned_exercises
  alter column exercise_id drop not null,
  alter column rep_min drop not null,
  alter column rep_max drop not null,
  add column name text,
  add column duration_s int check (duration_s between 5 and 600),
  add constraint planned_exercises_named check (exercise_id is not null or name is not null),
  add constraint planned_exercises_reps_or_time check ((rep_min is not null and rep_max is not null) or duration_s is not null);

alter table public.set_logs
  alter column exercise_id drop not null,
  add column exercise_name text,
  add constraint set_logs_named check (exercise_id is not null or exercise_name is not null);

-- What was actually done, for every type (strength sets stay in set_logs).
alter table public.workout_logs
  add column type text check (type in ('strength', 'run', 'pilates', 'yoga')),
  add column distance_km numeric(5,2) check (distance_km > 0 and distance_km <= 100),
  add column duration_min int check (duration_min between 1 and 600),
  add column avg_hr int check (avg_hr between 30 and 240),
  add column rpe int check (rpe between 1 and 10),
  add column source text not null default 'app' check (source in ('app', 'garmin'));

-- Every import file, kept as received: the preview and what was applied.
create table public.plan_imports (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  file_hash text not null,                   -- sha-256 of the file: spots the same file twice
  source text not null,
  generated_at timestamptz not null,
  week_start date,                           -- null for a notes-only file
  raw jsonb not null,
  preview jsonb,
  status text not null default 'previewed' check (status in ('previewed', 'applied', 'discarded')),
  result jsonb,                              -- counts and kept keys after applying
  created_at timestamptz not null default now(),
  applied_at timestamptz
);
create index plan_imports_week on public.plan_imports (athlete_id, week_start, applied_at desc);

-- Instinct's feedback on a done workout and its suggestion for the next one. Never changes the plan.
create table public.coach_notes (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  import_id uuid references public.plan_imports (id) on delete set null,
  external_id text not null,
  about_date date not null,
  about_external_session_id text,
  about_type text check (about_type in ('strength', 'run', 'pilates', 'yoga')),
  planned_session_id uuid references public.planned_sessions (id) on delete set null,
  workout_log_id uuid references public.workout_logs (id) on delete set null,
  language text not null,
  feedback text not null check (char_length(feedback) <= 2000),
  suggestion jsonb,                          -- a proposed session (steady.v1 session shape)
  suggestion_status text check (suggestion_status in ('proposed', 'added', 'dismissed')),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (athlete_id, external_id)
);

alter table public.plan_imports enable row level security;
alter table public.coach_notes enable row level security;
-- No policies on the new tables: only the service role (the app's server) can use them.

-- Nothing for the public (anon) role: without the server key, the database gives nothing away.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
