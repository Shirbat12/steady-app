# Status (updated 2026-12-12)

**Phase 1 (Foundation): done.** 18/18 core tests pass, `pnpm typecheck` clean, migration and seed applied to local Supabase (Postgres 17) without errors.

| Part | State | Notes |
| --- | --- | --- |
| `packages/core` | **Done, tested** (vitest) | Nutrition engine (worked example passes), per-meal split, nutrition + plan guardrails, progression, red flags, Garmin activity matching |
| `supabase/migrations/0001_init.sql` | **Applied locally** | 22 tables, RLS on all of them, 28 policies, signup trigger. Known gap: some athlete UPDATE policies allow any column (messages, profiles.nutrition_at_risk, planned_sessions); fix in a follow-up migration |
| `supabase/seed.sql` | **Applied locally** | 20 starter exercises with 3 cues each |
| `apps/mcp` | **All 21 coach tools implemented, typechecks** | Not yet run against a real database. Phase 2: run it against local Supabase and test draft, check, publish, refusal and coach_changes |
| `apps/worker` | Sync, matching and push implemented | Garmin client is a stub on purpose: implement from Garmin's personal API docs |
| `apps/web` | Scaffold only, not installed or built | Layout, tokens, manifest, service worker (push), tab bar, Settings form fields, stub pages with TODOs per screen |
| `coach/SKILL.md` | Done | The coach's playbook and tool reference |

## Next steps
1. ~~`pnpm install`, then `pnpm --filter @steady/core test`.~~ Done.
2. ~~`supabase init`, `supabase start`, `supabase db reset`.~~ Done (CLI runs as `pnpm exec supabase ...`; needs Docker Desktop running).
3. Create one user, set `STEADY_ATHLETE_ID`, fill in a profile, run the MCP server and test the tools with the MCP Inspector (phase 2 acceptance).
4. Continue with phase 3 (app shell) using the design canvas screenshots.
