# Steady

**A training journal that keeps the plan, what was actually done, and how it felt in one place, with an AI coach that can suggest, but never change, the plan on its own.**

Steady is a personal full-stack project: an installable web app (PWA) for planning and logging runs, gym sessions, Pilates and yoga, plus a set of tools that let an AI coach (Claude, over MCP) read the journal, write coach notes and propose next week's plan. Every proposed change goes through a preview that the user confirms in the app.

> Status: working v1, used locally. Hosting and Garmin sync are next (see [docs/STATUS.md](docs/STATUS.md)).

## What it does

- **Plan vs. done:** see each planned session next to what was logged, with effort and notes.
- **One-tap logging:** "I ran today" for runs. For the gym, pick *upper* or *lower* body and Steady builds a ~45-minute workout (warm-up plus 5 exercises, with progressive weight increases).
- **Plan import with preview:** weekly plans arrive as validated `steady.v1` JSON files ([format](docs/IMPORT_FORMAT.md)). The preview shows exactly what will change and protects sessions already logged.
- **AI coach with guardrails:** an MCP server exposes read tools and two write tools (`add_coach_note`, `propose_week`). Proposals are stored as pending and only the user can apply them.
- **Coach Notes:** feedback kept apart from the plan, with Hebrew (RTL) support.
- **Passcode access:** no login screen. A passcode is entered once per device and stored as a scrypt hash, with a signed cookie.

## Tech stack

| Layer | Tools |
|---|---|
| Web app | Next.js, React, TypeScript, PWA |
| Data | PostgreSQL (Supabase), SQL migrations, row-level security |
| Domain logic | `packages/core`: pure TypeScript rules (import checks, workout builder, progression) |
| AI integration | MCP server (`@modelcontextprotocol/sdk`) for an AI coach |
| Testing | Vitest (core rules), pgTAP (database access rules and functions), scripted end-to-end trial |
| Tooling | pnpm monorepo, Docker (local Supabase) |

## Architecture

```
apps/web       Next.js PWA: journal, plan import and review, Coach Notes
apps/coach     MCP server: tools the AI coach uses to read the journal and propose plans
apps/worker    Garmin sync and activity matching (client stubbed until the Garmin API is set up)
packages/core  Pure, tested domain rules shared by the app and the coach tools
supabase/      Schema migrations, row-level security policies, seed exercises, pgTAP tests
```

Design choices:
- **The database enforces access.** Row-level security limits each user to their own rows, and the columns the app may update are restricted. pgTAP tests check these rules.
- **The AI never writes the plan directly.** `propose_week` validates the proposal against the same import format and stores it as pending. The user reviews it in the app.
- **Rules live in one tested package.** `packages/core` has no I/O, so the web app, the coach tools and the tests all share the same logic.

## Tests

```bash
pnpm install
pnpm --filter @steady/core test     # 79 unit tests for the domain rules
pnpm exec supabase test db          # 57 pgTAP tests for the database (needs local Supabase + Docker)
```

## Run locally

1. Install Node 20+, pnpm and Docker Desktop.
2. Copy `.env.example` to `.env` and fill it in (it explains each value).
3. `pnpm install`, then `pnpm exec supabase start` and `pnpm exec supabase db reset`.
4. `pnpm --filter @steady/web dev`, then open http://localhost:3000.

## Roadmap

- Hosting (hosted Supabase + HTTPS) so the app works on a phone away from home
- Garmin sync to fill in run distance, time and heart rate automatically
- Settings for training limits and goals; nutrition features

## More docs

- [docs/STATUS.md](docs/STATUS.md): what is built and what is next
- [docs/IMPORT_FORMAT.md](docs/IMPORT_FORMAT.md): the `steady.v1` plan format, with [examples](docs/examples/)
- [docs/BRIEF.md](docs/BRIEF.md): the original product brief
- `CLAUDE.md`: working rules for AI-assisted development (Claude Code) in this repo
