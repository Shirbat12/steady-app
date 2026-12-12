-- Steady: initial schema.
-- Single-athlete deployment, but every row carries athlete_id so clients can be added later.
-- The web app uses the anon key + RLS (athlete sees own rows).
-- The MCP server and worker use the service role key (bypasses RLS) and must scope by athlete_id.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Profile, settings, onboarding
-- ---------------------------------------------------------------------------

create table public.profiles (
  athlete_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Athlete',
  sex text check (sex in ('male', 'female')),
  birth_date date,
  height_cm numeric(5,1),
  weight_kg numeric(5,1),
  goal text check (goal in ('strength','fat_loss','muscle_gain','pain_free','habit','performance')),
  experience text check (experience in ('new','returning','regular')),
  activity_level text check (activity_level in ('sedentary','light','moderate','very_active')) default 'moderate',
  -- Habit-based nutrition only (no numbers) when true.
  nutrition_at_risk boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Everything the onboarding asks is editable here (Settings screen).
create table public.settings (
  athlete_id uuid primary key references public.profiles (athlete_id) on delete cascade,
  days_per_week int not null default 3 check (days_per_week between 1 and 7),
  session_minutes int not null default 40 check (session_minutes between 10 and 120),
  preferred_days text[] not null default '{}',              -- e.g. {mon,wed,fri}; empty = flexible
  training_time text not null default 'varies'
    check (training_time in ('morning','midday','evening','varies')),
  meals_per_day int not null default 3 check (meals_per_day between 2 and 6),
  meal_hours numeric[] not null default '{8,13,19}',        -- usual meal times, used to find the post-workout meal
  training_location text not null default 'gym' check (training_location in ('gym','home','bodyweight')),
  equipment text[] not null default '{}',
  dietary_tags text[] not null default '{}',                -- vegetarian, kosher, allergies...
  units text not null default 'metric' check (units in ('metric','imperial')),
  reminder_times time[] not null default '{}',
  quiet_hours int4range,                                     -- no notifications in this hour range
  coach_name text not null default 'Coach',
  coach_personality text not null default 'calm_encouraging',
  missed_session_style text not null default 'firm',
  explain_science boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.intake_answers (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  question_key text not null,
  answer jsonb not null,
  answered_at timestamptz not null default now(),
  unique (athlete_id, question_key)
);

-- PAR-Q style screen. Any open flag blocks plan publishing (health gate).
create table public.health_flags (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  source text not null check (source in ('health_screen','red_flag','owner')),
  description text not null,
  status text not null default 'open' check (status in ('open','cleared')),
  created_at timestamptz not null default now(),
  cleared_at timestamptz
);

create table public.injuries (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  body_area text not null,
  notes text,
  excluded_exercise_ids text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Exercise library (shared)
-- ---------------------------------------------------------------------------

create table public.exercises (
  id text primary key,                                   -- slug, e.g. 'goblet_squat'
  name text not null,
  pattern text not null,                                 -- squat, hinge, push, pull, carry, core, lunge, cardio
  muscle_groups text[] not null,
  equipment text[] not null default '{}',                -- empty = bodyweight
  level text not null default 'beginner' check (level in ('beginner','intermediate','advanced')),
  increment_kg numeric(4,2) not null default 2.5,
  cues text[] not null default '{}',                     -- exactly three short form cues
  demo_url text,
  is_timed boolean not null default false
);

-- ---------------------------------------------------------------------------
-- Plans (written by the coach) and sessions
-- ---------------------------------------------------------------------------

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  week_start date not null,
  status text not null default 'draft' check (status in ('draft','published','superseded')),
  is_deload boolean not null default false,
  summary text,                                          -- shown in the app ("This week: ...")
  why text,                                              -- one-line reason
  science text,                                          -- plain-language explanation
  check_result jsonb,                                    -- output of checkPlan at publish time
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index plans_one_published_per_week on public.plans (athlete_id, week_start) where status = 'published';

create table public.planned_sessions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  date date not null,
  planned_start time,                                    -- optional; training time varies by default
  title text not null,
  purpose text,
  duration_min int not null,
  short_version_min int,                                 -- the "short on time" variant length
  status text not null default 'planned' check (status in ('planned','done','partial','skipped','moved')),
  why text,
  science text,
  position int not null default 0
);

create table public.planned_exercises (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.planned_sessions (id) on delete cascade,
  exercise_id text not null references public.exercises (id),
  position int not null,
  sets int not null check (sets > 0),
  rep_min int not null,
  rep_max int not null,
  load_kg numeric(6,2),
  rest_s int not null default 90,
  in_short_version boolean not null default true,
  notes text
);

-- ---------------------------------------------------------------------------
-- Logged training (by the athlete) and Garmin data (by the worker)
-- ---------------------------------------------------------------------------

create table public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  planned_session_id uuid references public.planned_sessions (id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz,
  overall_feel text check (overall_feel in ('too_easy','just_right','too_hard')),
  notes text,
  garmin_activity_id text,                               -- matched by time by the worker
  coach_reviewed_at timestamptz
);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  workout_log_id uuid not null references public.workout_logs (id) on delete cascade,
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  exercise_id text not null references public.exercises (id),
  set_number int not null,
  load_kg numeric(6,2),
  reps int,
  duration_s int,
  effort text check (effort in ('easy','good','hard')),
  rpe numeric(3,1),
  is_warmup boolean not null default false,
  pain_flag boolean not null default false,
  pain_note text,
  logged_at timestamptz not null default now(),
  client_id text,                                        -- idempotency key from the device (offline-first)
  unique (athlete_id, client_id)
);

create table public.garmin_activities (
  id text primary key,                                   -- Garmin activity id
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  activity_type text,
  start_time timestamptz not null,
  duration_s int,
  avg_hr int,
  max_hr int,
  calories int,
  training_load numeric,
  raw jsonb not null,
  synced_at timestamptz not null default now()
);

create table public.daily_health (
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  date date not null,
  sleep_minutes int,
  sleep_score int,
  resting_hr int,
  hrv_ms numeric,
  stress_avg int,
  steps int,
  total_kcal int,
  active_kcal int,
  raw jsonb,
  synced_at timestamptz not null default now(),
  primary key (athlete_id, date)
);

create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5,1),
  waist_cm numeric(5,1),
  source text not null default 'manual' check (source in ('manual','garmin'))
);

-- ---------------------------------------------------------------------------
-- Nutrition: targets per day type, per-meal split, meal logs. No meal ideas.
-- ---------------------------------------------------------------------------

create table public.nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  effective_from date not null,
  kcal int not null,
  protein_g int not null,
  carbs_g int not null,
  fat_g int not null,
  bmr int not null,
  burn_kcal int not null,
  burn_source text not null check (burn_source in ('garmin','activity_factor')),
  explanation text[] not null,
  why text,
  science text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index nutrition_targets_one_active on public.nutrition_targets (athlete_id) where active;

create table public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  date date not null,
  meal_slot int not null,                                -- 0..meals_per_day-1
  name text,
  source text not null check (source in ('repeat','quick_macros','barcode','search','photo_estimate')),
  barcode text,
  kcal int not null,
  protein_g numeric(6,1) not null default 0,
  carbs_g numeric(6,1) not null default 0,
  fat_g numeric(6,1) not null default 0,
  is_estimate boolean not null default false,
  saved_as_favorite boolean not null default false,
  logged_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Coach communication and audit
-- ---------------------------------------------------------------------------

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  sender text not null check (sender in ('coach','athlete','system')),
  kind text not null default 'chat'
    check (kind in ('chat','post_workout','weekly_recap','monthly_report','nudge','explanation','safety','checkin_reply')),
  body text not null,
  attachment_url text,                                   -- form-check video, voice note
  related_workout_id uuid references public.workout_logs (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  week_start date not null,
  sleep_quality int check (sleep_quality between 1 and 5),
  energy int check (energy between 1 and 5),
  soreness int check (soreness between 1 and 5),
  stress int check (stress between 1 and 5),
  wins text,
  struggles text,
  submitted_at timestamptz,
  unique (athlete_id, week_start)
);

-- Every coach write is recorded here with its reason. The console shows this table
-- and offers Undo (restores `before`).
create table public.coach_changes (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  tool text not null,                                    -- MCP tool that made the change
  entity text not null,                                  -- table name
  entity_id text,
  action text not null check (action in ('create','update','publish','delete')),
  before jsonb,
  after jsonb,
  why text not null,
  science text,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by text
);

create table public.concerns (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  category text not null,
  source_text text,
  raised_by text not null check (raised_by in ('coach','detector','athlete')),
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- Web push subscriptions (one per installed device).
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (athlete_id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table public.coach_state (
  athlete_id uuid primary key references public.profiles (athlete_id) on delete cascade,
  paused boolean not null default false,
  paused_reason text,
  last_daily_review date,
  last_weekly_plan date,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security: the athlete can read their own data and write only what
-- the app needs (logs, check-ins, chat, settings). Coach writes go through the
-- service role in the MCP server, never the browser.
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','settings','intake_answers','health_flags','injuries','plans','planned_sessions',
    'planned_exercises','workout_logs','set_logs','garmin_activities','daily_health','body_measurements',
    'nutrition_targets','meal_logs','messages','checkins','coach_changes','concerns','coach_state',
    'push_subscriptions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

alter table public.exercises enable row level security;
create policy exercises_read on public.exercises for select using (true);

-- Read own rows (planned_exercises joins through its session).
create policy own_read_profiles on public.profiles for select using (athlete_id = auth.uid());
create policy own_write_profiles on public.profiles for update using (athlete_id = auth.uid());
create policy own_insert_profiles on public.profiles for insert with check (athlete_id = auth.uid());

create policy own_all_settings on public.settings for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_intake on public.intake_answers for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_injuries on public.injuries for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_workouts on public.workout_logs for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_sets on public.set_logs for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_meals on public.meal_logs for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_checkins on public.checkins for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_push on public.push_subscriptions for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy own_all_body on public.body_measurements for all using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());

create policy own_read_health_flags on public.health_flags for select using (athlete_id = auth.uid());
create policy own_insert_health_flags on public.health_flags for insert with check (athlete_id = auth.uid() and source = 'health_screen');
create policy own_read_plans on public.plans for select using (athlete_id = auth.uid() and status = 'published');
create policy own_read_sessions on public.planned_sessions for select using (athlete_id = auth.uid());
create policy own_update_session_status on public.planned_sessions for update using (athlete_id = auth.uid());
create policy own_read_planned_ex on public.planned_exercises for select using (
  exists (select 1 from public.planned_sessions s where s.id = session_id and s.athlete_id = auth.uid())
);
create policy own_read_garmin on public.garmin_activities for select using (athlete_id = auth.uid());
create policy own_read_daily on public.daily_health for select using (athlete_id = auth.uid());
create policy own_read_targets on public.nutrition_targets for select using (athlete_id = auth.uid());
create policy own_read_messages on public.messages for select using (athlete_id = auth.uid());
create policy own_send_messages on public.messages for insert with check (athlete_id = auth.uid() and sender = 'athlete');
create policy own_mark_read on public.messages for update using (athlete_id = auth.uid());
create policy own_read_changes on public.coach_changes for select using (athlete_id = auth.uid());
create policy own_read_concerns on public.concerns for select using (athlete_id = auth.uid());
create policy own_read_state on public.coach_state for select using (athlete_id = auth.uid());

-- Create profile, settings and coach_state rows when a user signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (athlete_id) values (new.id) on conflict do nothing;
  insert into public.settings (athlete_id) values (new.id) on conflict do nothing;
  insert into public.coach_state (athlete_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();
