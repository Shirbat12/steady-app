# Steady

A personal training journal: the plan, what was actually done, and how it felt. **Claude is the coach (on trial)**: through the coach tools it reads the journal, writes Coach Notes and proposes weeks, which the owner reviews and confirms in the app. Plans from **Instinct** (another coach app) can still be imported. Gym workouts are built from one tap (upper or lower body); runs are logged with one tap. Installable on iPhone as a web app.

- `docs/STATUS.md`: what is built and what is next
- `docs/IMPORT_FORMAT.md`: the `steady.v1` file format for Instinct (examples in `docs/examples/`)
- `docs/BRIEF.md`: the original brief (section 2 says what still applies)
- `CLAUDE.md`: rules for Claude Code

```
apps/web       Next.js PWA: journal, plan import and review, Coach Notes
apps/coach     Coach tools for Claude (local MCP server)
apps/worker    Garmin sync (completed runs), activity matching
packages/core  Pure, tested rules: import checks and preview, gym workout builder, workout summary, nutrition, progression
supabase/      Schema, access rules, seed exercises
```

Quick start: copy `.env.example` to `.env`, then `pnpm install && pnpm --filter @steady/core test`.
