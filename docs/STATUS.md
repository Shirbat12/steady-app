# Status (updated 2026-12-14)

**Direction (owner, 2026-12-14):** Steady is a personal training journal. **Claude is the coach, on trial**: it reads the journal and writes Coach Notes and proposed weeks through the coach tools (`apps/coach`); the owner reviews and confirms every plan change in the app. The owner also uses Instinct (an iMessage coach): its files still import, and its replies can be pasted as Coach Notes. Gym workouts are built by the app from one choice (upper or lower body); runs can be logged with one tap.

| Part | State | Notes |
| --- | --- | --- |
| `docs/IMPORT_FORMAT.md` | **Format `steady.v1`** | Week plan and/or Coach Notes; used by Instinct files and by Claude's `propose_week`; examples in `docs/examples/` |
| `packages/core` | **Done, tested** (79 tests) | Import (`parseImportFile`, `previewWeek` with protection and review flags, `resolveWeekImport`, `previewNotes`), `workoutSummary` (text summary of a workout), `buildGymWorkout` (upper/lower, warm-up + 5 exercises, ~45 min, alternating options, weight +1 step after every set reaches the top of the range). Also nutrition, progression, limits, Garmin matching |
| `supabase/migrations/0001`-`0010` | **Applied locally** | 0005-0006 import and journal; 0007 pasted notes; 0008 gym machines (7 beginner exercises); 0009 one-tap runs (a run the owner adds may have no distance or kind yet); 0010 coach notes from Claude, proposed weeks (`plan_imports.proposal`) |
| `supabase/tests` | **57/57 pass** | `athlete_permissions` (19), `journal_access` (12), `apply_import` (13), `pasted_notes` (5), `quick_run` (5), `claude_coach` (3) |
| `apps/coach` | **Built; smoke 11/11** | Local MCP server (stdio) for Claude: `get_overview`, `get_workouts`, `get_exercise_library`, `get_plan_format`, `add_coach_note`, `propose_week` (validated, stored as a pending proposal, never applied). Started by Claude Code from `.mcp.json`; coaching rules in `.claude/skills/steady-coach/SKILL.md`. Needs local Supabase running until the app is hosted |
| `apps/worker` | Sync, matching and push implemented | Garmin client is a stub on purpose: implement from Garmin's docs |
| `apps/web` | **Journal built; dummy trial 43/43** | Passcode once per device. Today (Recent workouts), Plan (week view, Import with preview, **Review Claude's plan**), session page (plan vs done, Send to Instinct, change what you logged), strength logger (planned weights, cues, first-time hint), Coach Notes (from Claude / the chat / a file; Hebrew RTL; suggestions apart from the plan), Progress. **Log a workout**: Gym = Upper body / Lower body (or choose own exercises); Run = one tap "I ran today", details optional |

## Next steps
1. Owner tries Claude as coach: open Claude Code in `C:\dev\steady-app` with Docker and Supabase running, approve `steady-coach`, ask for a check-in.
2. Garmin: fill a one-tap run's distance, time and heart rate from Garmin (owner chose "Steady reads Garmin"; needs a decision on how Steady signs in to Garmin).
3. Hosting (free hosted Supabase + app hosting; HTTPS), so the iPhone works away from home and the coach tools can run without the laptop.
4. Owner's real passcode; "Add to plan" for a suggestion; Settings for limits and goals.
5. Later: nutrition features, deeper charts.
