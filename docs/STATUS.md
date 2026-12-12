# Status (handoff on 2026-12-12)

| Part | State | Notes |
| --- | --- | --- |
| `packages/core` | **Done, tested** (vitest) | Nutrition engine (worked example passes), per-meal split, nutrition + plan guardrails, progression, red flags, Garmin activity matching |
| `supabase/migrations/0001_init.sql` | **Written, not yet applied** | All tables, RLS, signup trigger, push_subscriptions. Run `supabase db reset` locally and fix anything Postgres rejects |
| `supabase/seed.sql` | Written | 20 starter exercises with 3 cues each |
| `apps/mcp` | **All 21 coach tools implemented, typechecks** | Not yet run against a real database. Phase 2: run it against local Supabase and test draft, check, publish, refusal and coach_changes |
| `apps/worker` | Sync, matching and push implemented | Garmin client is a stub on purpose: implement from Garmin's personal API docs |
| `apps/web` | Scaffold only, not installed or built | Layout, tokens, manifest, service worker (push), tab bar, Settings form fields, stub pages with TODOs per screen |
| `coach/SKILL.md` | Done | The coach's playbook and tool reference |

## Suggested first session in Claude Code
1. `pnpm install`, then `pnpm --filter @steady/core test`.
2. `supabase init` (keep existing `supabase/` files), `supabase start`, `supabase db reset`. Fix migration errors if any.
3. Create one user, set `STEADY_ATHLETE_ID`, fill in a profile, run the MCP server and test the tools with the MCP Inspector (phase 2 acceptance).
4. Continue with phase 3 (app shell) using the design canvas screenshots.
