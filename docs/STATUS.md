# Status (updated 2026-12-13)

**Direction (owner, 2026-12-13):** Steady is a personal training journal. The coach is **Instinct** (a separate app); Steady imports its plan and Coach Notes files with a preview, shows the plan, and records what was done and how it felt. The old AI-coach server (`apps/mcp`) and `coach/SKILL.md` were set aside (git history, commit `1e52399`).

| Part | State | Notes |
| --- | --- | --- |
| `docs/IMPORT_FORMAT.md` | **Agreed format `steady.v1`** | Week plan and/or Coach Notes; examples in `docs/examples/` (dummy week, Hebrew note with a suggested run) |
| `packages/core` | **Done, tested** (67 tests) | Import: `parseImportFile` (units, dates, duplicates, shapes, pace sanity), `previewWeek` (added/changed/removed with field changes, protection of done/hand-edited/past sessions, review flags for big jumps using the owner's limits, same/older file notices), `resolveWeekImport`, `previewNotes`. Also nutrition, per-meal split, progression, limits, Garmin matching. The old coach guardrails (`checkPlan`) are no longer used by any app |
| `supabase/migrations/0001`-`0004` | **Applied locally** | Schema, RLS, owner limits, multi-sport sessions |
| `supabase/migrations/0005_journal_import.sql` | **Applied locally** | `plan_imports`, `coach_notes` (server-only), session source/Instinct id/notes/hand-edit time, named exercises and timed sets, actual distance/time/HR/RPE in `workout_logs`; the public `anon` role has no access to anything |
| `supabase/tests` | **31/31 pass** | `athlete_permissions` (19), `journal_access` (12); run `pnpm exec supabase test db` |
| `apps/worker` | Sync, matching and push implemented | Garmin client is a stub on purpose: implement from Garmin's docs. Must fill `distanceM` |
| `apps/web` | Scaffold only | Next step |

## Next steps
1. **Journal app (`apps/web`)**, following the design screenshots (dark, lime actions, violet for Coach):
   - Passcode once per device: `/unlock`, signed httpOnly cookie checked by middleware on every request; all data through server code with the service key.
   - **Plan** tab: week view; Import (pick a file → preview: new / changed / removed / kept, field changes, review flags, notices → tick overrides → confirm); quick manual edits (marks the session as hand-edited).
   - **Today**: today's sessions (up to 2), week strip, latest Coach Note.
   - Session: strength logger (weights, reps, effort, rest timer); run and class log (distance, time, RPE, how it felt, notes).
   - **Coach Notes** tab: Instinct's feedback (Hebrew right-to-left) and its suggestion, clearly apart from the plan; "Add to plan" goes through the same preview.
   - **Progress**: plan vs done per week (deeper charts later).
2. Trial with dummy data: import `docs/examples/week.json`, log the Monday easy run, import `docs/examples/notes.json`; the suggestion shows in Coach Notes and the live plan is unchanged.
3. Hosting for the iPhone (free hosted Supabase + app hosting), then Garmin sync of completed runs (needs Garmin developer access).
4. Later: new nutrition features, deeper charts.
