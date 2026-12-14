# Steady: build brief for Claude Code

> This repo already contains a head start (see docs/STATUS.md). CLAUDE.md at the root holds the working rules from section 12.

> **Update (owner, 2026-12-14):** Claude is the coach again, on trial, in a lighter form: it reads the journal and writes Coach Notes and proposed weeks through `apps/coach`; the owner confirms every plan change in the app. See `docs/STATUS.md`.
>
> **Direction change (owner, 2026-12-13).** Claude is no longer the coach. The owner's coach is **Instinct**, a separate app that plans everything. Steady is a personal training journal: it imports Instinct's files (`docs/IMPORT_FORMAT.md`) with a preview before anything changes, shows the plan, records what was done and how it felt, and shows Instinct's Coach Notes apart from the plan. One user, no login screen (passcode once per device). Sections 1, 6 and 9 and the coach parts of 5, 10 and 11 describe the retired AI-coach design and are kept for reference; `docs/STATUS.md` has the current plan.

---

## 1. Product in one paragraph

Steady is a personal training app where an **AI coach ("Coach") is the trainer**. Coach follows a written playbook (the `steady-coach` skill), reads every Garmin workout and daily health metric, writes the weekly training plan and nutrition targets into the app through a set of **coach tools** (an MCP server), and talks to the athlete in a chat. The athlete only sees a calm, friendly iPhone app: today's session, a set logger, per-meal nutrition targets with meal logging, coach chat, check-ins and progress. **Principle: the AI decides, code calculates and checks.** Calories, macros, progression and safety limits are fixed, tested code. Coach chooses within them and explains every change.

## 2. Decisions already made

| Topic | Decision |
| --- | --- |
| Audience | One athlete (the owner) for now. Keep `athlete_id` on every row so clients can be added later |
| Build path | Own web app, installable on iPhone (PWA, "Add to Home Screen"). Native app only later, if widgets are wanted |
| Coach control | Coach publishes changes on its own. Owner can see and undo everything in a coach console page |
| Garmin | Garmin **personal API key**, read-only, pull-only. Cannot push workouts to the watch |
| Nutrition | Daily calorie and macro targets split **per meal**, plus meal logging. **No meal ideas, recipes or meal plans** |
| Meals / training time | 3 meals a day; training time varies. Both are editable in **Settings** (every onboarding answer must be editable in Settings) |
| Language | English |
| Coach persona | Name "Coach". Calm and encouraging; **firm accountability** on missed sessions; explains the science behind every change |
| Guardrail limits (2026-12-13) | Plan and nutrition limits are **owner-editable** in `settings.limits` (defaults in `packages/core`, bounds-checked by `parseOwnerLimits`). The coach can never change them |
| Deload (2026-12-13) | An overdue deload is a **warning** for the coach, never a block |
| At-risk nutrition (2026-12-13) | **Removed**: no `nutrition_at_risk` flag, no hidden numbers, no eating-related red-flag category. Single-user decision; revisit before anyone else uses the app |
| Audit (2026-12-13) | Every coach write records `coach_changes`. Plan and nutrition writes need why + science; messages, check-ins and reviews get an automatic why. A paused coach may still send `chat` messages |
| Training types (2026-12-13) | Multi-sport: running (race prep; Coach writes the full race plan), pilates and yoga (Coach schedules and counts them, no routines), plus strength. Up to 2 sessions a day; at least 1 easy day (rest or yoga only). Rules in section 5 |
| Coach = Instinct (2026-12-13) | **Claude is not the coach.** Instinct (the owner's coach app) plans everything. Steady = training journal: import `steady.v1` files with a preview (`docs/IMPORT_FORMAT.md`), manual edits for quick fixes, Garmin sync for completed runs, Coach Notes (Instinct feedback, often in Hebrew, + suggestions) shown apart from the plan. Done sessions are never overwritten; big jumps are flagged for review, never auto-changed. The old guardrails apply only as review flags |
| Access (2026-12-13) | One user, no login screen: a passcode entered once per device, server checks a signed cookie on every request; the browser never talks to the database |
| Build order (2026-12-13) | 1) journal (plan vs done vs how it felt; weights and reps for strength), import + preview, Coach Notes; Garmin sync. 2) Later: new nutrition features and deeper charts (existing nutrition calculations stay) |
| Trial (2026-12-13) | Dummy data only. First test: one dummy run; Instinct gives Hebrew feedback and proposes the next run without changing the live plan |

## 3. Architecture and stack

```
steady/                      pnpm monorepo, TypeScript strict
├─ apps/web                  Next.js (App Router) PWA on Vercel. Athlete app + /console for the owner
├─ apps/mcp                  Coach tools: MCP server (Streamable HTTP, stateless) using @modelcontextprotocol/sdk, express, zod
├─ apps/worker               Scheduled jobs: Garmin sync, web push delivery
├─ packages/core             Pure domain logic, no I/O: nutrition, per-meal split, guardrails, progression, red flags (vitest)
├─ supabase/migrations       Postgres schema + RLS; supabase/seed.sql = exercise library
├─ coach/SKILL.md            The coach skill (same text as the steady-coach skill)
└─ docs/                     BRIEF.md (this file), roadmap
```

- **Supabase**: Postgres, auth (single user), storage (form-check videos). Web app uses the anon key + RLS. MCP server and worker use the service-role key and must always filter by `athlete_id`.
- **The coach** connects to the MCP server as a **custom connector** in Claude, with the `steady-coach` skill loaded. Scheduled coach runs = Claude scheduled tasks (daily review, weekly plan). A Claude API agent loop in the worker is a later option.
- MCP auth for v1: secret path `/mcp/<MCP_SECRET>`. Replace with OAuth before any other user.

## 4. Data model (Postgres)

All tables have `athlete_id uuid` (FK to `auth.users`) unless noted. RLS: athlete reads own rows; athlete writes only logs, meals, check-ins, settings, own chat messages. Coach writes only via the MCP server.

| Table | Key columns / notes |
| --- | --- |
| `profiles` | sex, birth_date, height_cm, weight_kg, goal (strength, fat_loss, muscle_gain, pain_free, habit, performance), experience, activity_level |
| `settings` | days_per_week, session_minutes, preferred_days[], training_time (morning, midday, evening, **varies**), meals_per_day (**3**), meal_hours[] (8,13,19), training_location, equipment[], dietary_tags[], units, reminder_times[], quiet_hours, coach_name, coach_personality, missed_session_style, explain_science, limits (jsonb: owner-editable guardrail limits), weekly_targets (jsonb: min-max sessions per type), session_minutes_by_type (jsonb), race_name, race_date, race_distance_km, race_goal_time, running_weekly_km, running_longest_km, running_recent_race |
| `intake_answers` | question_key, answer jsonb (raw onboarding answers) |
| `health_flags` | source (health_screen, red_flag, owner), description, status open/cleared. **Any open flag blocks publishing** |
| `injuries` | body_area, notes, excluded_exercise_ids[], active |
| `exercises` (shared) | id slug, name, pattern, muscle_groups[], equipment[], level, increment_kg, cues[3], demo_url, is_timed |
| `plans` | week_start, status draft/published/superseded, is_deload, summary, why, science, check_result jsonb. Unique published per week |
| `planned_sessions` | plan_id, date, **type** (strength, run, pilates, yoga), planned_start (nullable), title, purpose, duration_min, short_version_min, status, why, science; runs: run_type (easy, recovery, long, tempo, intervals, race), distance_km, target_effort, structure; pilates/yoga: intensity |
| `planned_exercises` | session_id, exercise_id, position, sets, rep_min, rep_max, load_kg, rest_s, in_short_version |
| `workout_logs` | planned_session_id, started_at, ended_at, overall_feel, garmin_activity_id, coach_reviewed_at |
| `set_logs` | workout_log_id, exercise_id, set_number, load_kg, reps, duration_s, effort (easy, good, hard), rpe, is_warmup, pain_flag, pain_note, `client_id` (idempotency for offline-first) |
| `garmin_activities` | id (Garmin), type, start_time, duration_s, distance_m, avg_hr, max_hr, calories, training_load, raw jsonb |
| `daily_health` | date, sleep_minutes, sleep_score, resting_hr, hrv_ms, stress_avg, steps, total_kcal, active_kcal |
| `body_measurements` | measured_on, weight_kg, waist_cm |
| `nutrition_targets` | kcal, protein_g, carbs_g, fat_g, bmr, burn_kcal, burn_source, explanation[], why, science, active (one active) |
| `meal_logs` | date, meal_slot, name, source (repeat, quick_macros, barcode, search, photo_estimate), barcode, kcal, protein_g, carbs_g, fat_g, is_estimate, saved_as_favorite |
| `messages` | sender (coach, athlete, system), kind (chat, post_workout, weekly_recap, monthly_report, nudge, explanation, safety, checkin_reply), body, attachment_url |
| `checkins` | week_start, sleep_quality, energy, soreness, stress (1-5), wins, struggles |
| `coach_changes` | tool, entity, entity_id, action, before, after, **why** (required), science, undone_at. Powers the console and Undo |
| `concerns` | category, source_text, raised_by, status |
| `coach_state` | paused, paused_reason, last_daily_review, last_weekly_plan |

A trigger on `auth.users` insert creates `profiles`, `settings`, `coach_state` rows.

## 5. Core logic (`packages/core`): exact rules + required tests

**Nutrition**
- BMR (Mifflin-St Jeor): `10*kg + 6.25*cm - 5*age + 5` (male) / `-161` (female).
- Daily burn: BMR x activity factor (1.2 / 1.375 / 1.55 / 1.725). If >= 7 days of Garmin `total_kcal` in the last 14 days, use their average instead.
- Goal adjustment: fat_loss -15%, muscle_gain +7.5%, others 0. Round kcal to nearest 10.
- Floor: never below max(BMR, 1500 male / 1200 female).
- Protein first (default 1.8 g/kg; allowed 1.2-2.5), fat 27% of kcal (never < 20%), carbs = remainder.
- Return a plain-language `explanation[]` (shown as the science).
- Weekly recalibration: compare 2-week weight trend vs expected; change kcal at most ±10% per step by default (owner limit; 7700 kcal/kg).
- **Test case:** male, 35, 180 cm, 82 kg, moderate, fat_loss → BMR 1775, burn 2751, **2340 kcal, 148 g protein, 280 g carbs, 70 g fat**.

**Per-meal split**
- meals_per_day from Settings (default 3: Breakfast, Lunch, Dinner). Protein split evenly.
- Training time varies: if the day's session time is known (planned_start or logged start), the post-workout meal = first meal at least 30 min after the session ends (using meal_hours); the meal before it = pre-workout. Carb weights pre 1.4 / post 1.6 / other 1; fat weights pre 0.4 / post 0.8 / other 1. Unknown time or rest day → even split.
- Use largest-remainder rounding so meal totals equal the daily totals exactly.

**Nutrition guardrails** (refuse save): below floor, > ±10% change vs active target, fat < 20%, protein outside 1.2-2.5 g/kg (change and protein are owner limits; these are the defaults). Warn if macros don't add up within 3%.

**Plan guardrails** (`checkPlan`, refuse publish/update on any violation)
- Coach paused → refuse. Open health flag → refuse.
- Sessions inside the week; training days <= days_per_week; <= 2 sessions per day; at least 1 easy day (rest, or yoga only); duration <= session length for its type (or session_minutes) + 5.
- Session shape: strength has exercises; runs have run_type + distance_km; pilates and yoga have neither (malformed drafts are not saved).
- Sessions per type within settings.weekly_targets (above max = refuse, below min = warning).
- Running: <= 2 hard runs (tempo, intervals, race) per week, never on consecutive days; weekly running km +10% max vs last week; long run <= max(+10%, +1.5 km) vs the longest run in the last 3 weeks; long run > 60% of the week's km = warning; race within 2 weeks and volume not down = taper warning. Running history: last published plan, else Garmin runs, else the athlete's estimate in Settings.
- Strength rules below apply to strength sessions only.
- No excluded exercises (active injuries + any exercise with a pain flag in the last 14 days).
- Load jump vs heaviest working load in last 28 days: max(2.5 kg, min(+10%, +5 kg)).
- Weekly total sets +20% max vs previous published week (unless deload).
- <= 22 sets per muscle group per week; <= 30 sets per session; valid sets/reps.
- Deload reminder (warning only) after 6 consecutive non-deload weeks, and at 5.
- All numeric limits above are defaults; the owner overrides them in `settings.limits`.

**Progression** (double progression, returns action + reason + science text): pain flag → swap; all working sets at rep_max with no "hard" → +increment_kg; most sets below rep_min → -5%; else hold.

**Red flags**: regex detector on athlete text for cardiac (chest pain, palpitations, breathless), neuro (faint, dizzy, numb), injury (sharp pain, pop, swelling, can't bear weight), pregnancy, mental health (self-harm). Each category has a fixed safe reply (never improvised). Normal soreness must not trigger.

## 6. Coach tools (MCP server): retired 2026-12-13 (code in git history, commit 1e52399)

Every tool scopes to `STEADY_ATHLETE_ID`. Every write tool: refuses while the coach is paused (except `flag_concern`, `mark_workout_reviewed` and `send_message` kind `chat`), runs guardrails server-side, and records a row in `coach_changes`. Plan and nutrition writes require `why` (<= 160 chars) and `science` (plain language); messages, check-ins and reviews get an automatic why.

| Tool | Type | Purpose |
| --- | --- | --- |
| `get_athlete_overview` | read | Profile (+age, BMI info only), settings, coach state, open flags, injuries, active targets, current plan. Call first |
| `get_training_history` | read | Workouts with all sets, linked session, Garmin id (`from`, `to`) |
| `get_garmin_activities` | read | Synced activities (`from`, `to`) |
| `get_daily_health` | read | Sleep, resting HR, HRV, stress, steps, calories (`from`, `to`) |
| `get_nutrition_log` | read | Meals per day/slot, daily totals, averages on logged days, active targets |
| `get_checkins` | read | Last N weekly check-ins |
| `get_plan` | read | Published week (or drafts with `include_drafts`) incl. sessions and exercises |
| `get_exercise_library` | read | Allowed exercises, filtered by pattern/muscle/available equipment |
| `get_messages` | read | Recent chat; athlete messages include `red_flags` from the detector |
| `get_coach_log` | read | Coach's recent changes, incl. ones the owner undid |
| `suggest_progression` | calc | Deterministic next load for an exercise from its last session |
| `calculate_nutrition_targets` | calc | Runs the nutrition engine; returns daily targets + per-meal splits (training and rest day) |
| `draft_week` | write | Create a draft week from library exercises; returns guardrail result |
| `check_plan` | read | Re-run guardrails on a stored plan |
| `publish_week` | write | Publish draft (guardrails again); supersedes previous for that week |
| `update_session` | write | Change one upcoming session; whole week re-checked |
| `set_nutrition_targets` | write | Save daily targets (guardrails) |
| `send_message` | write | Message the athlete (push via DB webhook) |
| `mark_workout_reviewed` | write | Mark post-workout review done |
| `flag_concern` | write | Red flag: record concern + health flag, pause coach, send fixed safety reply |
| `request_checkin` | write | Open weekly check-in + nudge |

Owner-only actions (console, not tools): resume coach, clear health flag, undo a change.

## 7. App (athlete) and console (owner)

**Design reference** (owner can share screenshots): mockups in the "Steady app screens and website sketch" design canvas; UX rules in "Personal training app: UX profile and product blueprint". Visual system: dark-first. Background #0E1013, surface #181B20, raised #22262D, text #F4F5F7 / #9BA1AB, **action lime #D4FF3A** (primary actions only), **coach violet #A594FF** (everything from Coach), success #3DDC97, caution #FFB547. Inter, tabular numbers, 8 pt grid, 56 pt primary buttons, tap targets >= 44 px.

Screens: Onboarding (one question per screen, ends in first workout) · Today (weekly goal ring per type, coach note, today's sessions (up to 2), week strip with type icons) · Workout preview (purpose, swaps, short version, "Why this changed") · **Logger** (pre-filled target vs last, one-tap Done set, auto rest timer ±15/skip, effort tap, offline-first save) · Summary (PRs, what improved, feel rating) · **Nutrition** (3 meal cards: target vs logged; log by repeat, quick macros, barcode via Open Food Facts, search via USDA FoodData Central; neutral wording, no red "over" warnings) · Coach chat (text, voice note, form-check video, pinned check-in) · Run and class sessions (run: type, distance, effort, structure, then mark done or let Garmin match it; pilates/yoga: mark done) · Progress (consistency first, weekly running km and long run, strength trends, PRs, race countdown, body data hidden by default) · **Settings** (every onboarding answer: goal, days, minutes, weekly sessions per type, minutes per type, race (name, date, distance, goal time), running level, training time, meals per day, meal hours, equipment, injuries, dietary tags, reminders, quiet hours, Garmin key, coach persona fields, and the owner's guardrail limits) · `/console` (owner: coach change log with why/science and Undo, open concerns, pause/resume, clear flags).

PWA: manifest, service worker, offline queue for set and meal logs, web push (iOS requires the app added to the Home Screen and a user tap to subscribe).

## 8. Garmin sync (worker)

- Personal API key + tokens in env. **Do not guess endpoints:** read Garmin's personal API documentation first and confirm with the owner.
- Pull new activities and daily health every 30 min and on app open; upsert into `garmin_activities` / `daily_health`.
- Match a Garmin activity to a `workout_logs` row by time overlap; set `garmin_activity_id`.
- Some Garmin-calculated metrics (e.g. VO2 max) may be missing from API data; handle nulls.

## 9. Coach loop: retired 2026-12-13 (Instinct is the coach)

- **Post-workout** (when a workout is logged and synced): review sets + heart rate → short `post_workout` message → adjust next session if needed → `mark_workout_reviewed`.
- **Daily** (morning, scheduled): scan health trends (3+ day), unread messages, missed sessions (firm, calm accountability + concrete catch-up).
- **Weekly** (Sunday evening): review week, nutrition averages, check-in → `draft_week` → fix violations → `publish_week` → `weekly_recap` → `request_checkin`. Recalibrate nutrition if needed.
- **Monthly**: progress report and goal check.

## 10. Safety, privacy, keys

Service-role key server-only. Coach never sees Garmin password. Health data encrypted at rest (Supabase default), minimal collection, export/delete available. Onboarding includes a PAR-Q style health screen and a "not medical advice" statement. Owner should have a qualified professional review nutrition rules before any client uses the app.

## 11. Phases and acceptance criteria (original; current plan in docs/STATUS.md)

1. **Foundation**: monorepo, `packages/core` with all rules in section 5 and tests (worked example must pass), Supabase migration + RLS + seed. ✔ `pnpm test` green.
2. **Coach tools**: MCP server with all tools in section 6. ✔ Tools list via MCP Inspector; draft → check → publish works against a dev database; a violating plan is refused; every write appears in `coach_changes`.
3. **App shell**: auth, onboarding, Settings, Today, preview, logger (offline queue), summary. ✔ Installable on iPhone; a workout can be logged with airplane mode on and syncs later.
4. **Nutrition**: targets display, per-meal split, meal logging (4 methods). ✔ Meal totals equal daily totals.
5. **Garmin + push**: worker sync, activity matching, web push on new coach messages. ✔ A watch workout appears and matches its log.
6. **Coach live**: connector added in Claude with the skill; scheduled daily and weekly tasks. ✔ Coach reviews a workout and publishes a week end-to-end.
7. **Console**: change log, Undo, concerns, pause/resume. ✔ Undo restores the previous state.
8. **4-week trial** by the owner, then decide on clients/native.

## 12. CLAUDE.md (create this file at the repo root)

```markdown
# Steady: working rules
- Read docs/BRIEF.md first. Decisions in section 2 are final unless the owner changes them.
- Work phase by phase (BRIEF section 11). Finish acceptance criteria before moving on; ask before skipping.
- packages/core is pure and fully tested. Write tests first for any rule change. Never put nutrition or progression maths in prompts or UI code.
- Every coach write goes through guardrails + coach_changes (why + science). No exceptions.
- Service-role key only in apps/mcp and apps/worker. Always filter by athlete_id.
- Do not invent third-party API endpoints (Garmin, Open Food Facts, USDA). Read their docs; if unsure, ask the owner.
- No meal ideas, recipes or meal plans anywhere in the product.
- Every onboarding answer must be editable in Settings.
- UI: follow the design tokens in BRIEF section 7; dark-first; lime only for primary actions; violet for Coach.
- Keep changes small; run pnpm typecheck and pnpm test before saying a task is done.
```
