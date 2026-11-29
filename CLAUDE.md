# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Key conventions

- **Path alias**: `@/*` maps to `./src/*` (tsconfig paths).
- **Astro components** for static content/layout; **React components** only when interactivity is needed.
- **Tailwind class merging**: use the `cn()` helper from `@/lib/utils` (clsx + tailwind-merge) for conditional/merged class names. Do not concatenate class strings manually.
- **shadcn/ui**: components live in `src/components/ui/`, "new-york" style variant. Install new ones with `npx shadcn@latest add [name]`.
- **API routes**: use uppercase `GET`, `POST` exports; validate input with zod.
- **Supabase migrations**: `supabase/migrations/` using naming format `YYYYMMDDHHmmss_short_description.sql` (description in lowercase `a-z0-9_`). They are applied to production automatically on push to `master`.
  - **Additive only**: each migration must stay backward-compatible with the running Worker; do destructive changes as expand/contract. `npm run db:check` (CI) blocks any `DROP` except `POLICY|TRIGGER|FUNCTION|INDEX|CONSTRAINT|DEFAULT|NOT NULL`, plus `CASCADE` (except a foreign key's `on delete|update cascade`), `TRUNCATE`, `RENAME`, `ALTER COLUMN … [SET DATA] TYPE` and `DELETE FROM`. It ignores comments but not string literals. `UPDATE` backfills are allowed; review them.
  - **Override**: a line `-- allow-destructive: <reason>` exempts the whole file. Use it only for the contract step, once neither the running Worker nor its rollback target reads the dropped data, and only in a reviewed PR.
  - **User-owned tables**: enable RLS; `grant select, insert, update, delete on public.<table> to authenticated` explicitly (nothing is granted by default, locally or in production; never grant to `anon`); separate `select`/`insert`/`update`/`delete` policies `to authenticated`, keyed on `(select auth.uid()) = user_id`. No `for all`, no `anon` policies.
  - **Isolation test**: every new table ships with a pgTAP isolation test copied from the template `supabase/tests/database/rls_isolation_fixture.test.sql`.
  - **Views** in `public` use `with (security_invoker = true)` (`postgres` has BYPASSRLS, so any other view leaks every user's rows). Never grant materialized views to `anon` or `authenticated`.
  - **Linear history**: before merging, if `master` has gained a newer migration, rename yours to a fresh timestamp (`db push` refuses out-of-order files). Run `npm run db:deploy` by hand only from an up-to-date `master` (a migration applied from a branch makes every later push fail). If a Builds deploy fails on history drift, rename the file or use `supabase migration repair`, never `--include-all`.
- **React**: no Next.js directives ("use client" etc.). Extract hooks to `src/components/hooks/`.
- **Services/helpers** go in `src/lib/` (or `src/lib/services/` for extracted business logic).
- **Shared types** (entities, DTOs) go in `src/types.ts`.

## Commands

- `npm run dev` — start dev server (Cloudflare workerd runtime)
- `npm run build` — production build (SSR via `@astrojs/cloudflare`)
- `npm run preview` — preview production build
- `npm run lint` — ESLint with type-checked rules
- `npm run lint:fix` — auto-fix lint issues
- `npm run format` — Prettier (includes prettier-plugin-astro + prettier-plugin-tailwindcss)
- `npm run smoke` — dependency-free auth-flow smoke test (`scripts/smoke.mjs`) against a running server, `BASE_URL` env (default `http://localhost:4321`). Runs two users (A and B) in separate sessions, signed in at the same time, and checks neither sees the other's data; slices append data assertions to its "Cross-user isolation steps" block. By default it signs up two fresh users; existing-account runs (production) need all of `SMOKE_EMAIL`/`SMOKE_PASSWORD` and `SMOKE_EMAIL_B`/`SMOKE_PASSWORD_B`, and a partial set exits `1` before any request. Run after dependency upgrades; CI runs it against the production preview with a local Supabase.
- `npm run db:check` — dependency-free destructive-migration guard (`scripts/check-migrations.mjs`) over `supabase/migrations/*.sql`; prints `file:line` per violation. CI runs it on every push and PR.
- `npm run test:db` — pgTAP database tests (`supabase test db`, `supabase/tests/database/`) against the local Supabase: the RLS catalog guard and the two-user isolation fixture. CI runs it in the smoke job.
- `npm run db:deploy` — applies pending migrations to the database at `SUPABASE_DB_URL` (`scripts/db-deploy.mjs`): fails if the variable is unset, runs the `db:check` guard, then `supabase db push --remote=<url> --yes`; never prints the URL. `-- --dry-run` lists pending migrations only. Workers Builds runs it before every deploy; by hand, only from an up-to-date `master`.

Pre-commit hooks: husky + lint-staged runs `eslint --fix` on `*.{ts,tsx,astro}` and `prettier --write` on `*.{json,css,md}`.

## Architecture

**Astro 7 SSR app** with React 19 islands, Tailwind 4, Supabase auth, and shadcn/ui components. Deployed to Cloudflare Workers.

### Rendering mode

Full server-side rendering (`output: "server"` in astro.config.mjs). All pages are server-rendered by default. API routes must export `const prerender = false`.

### Auth flow

- `src/lib/supabase.ts` — creates a Supabase SSR client using `@supabase/ssr` with cookie-based sessions. Uses `astro:env/server` for `SUPABASE_URL` and `SUPABASE_KEY` (server-only secrets declared in astro.config.mjs `env.schema`).
- `src/middleware.ts` — runs on every request, resolves the current user, attaches to `context.locals.user`. Redirects unauthenticated users away from routes listed in `PROTECTED_ROUTES`.
- API endpoints: `src/pages/api/auth/{signin,signup,signout}.ts`
- Auth pages: `src/pages/auth/{signin,signup,confirm-email}.astro`
- Protected page example: `src/pages/dashboard.astro`

## Environment

- Node.js v22.14.0 (see `.nvmrc`)
- Env vars: `SUPABASE_URL`, `SUPABASE_KEY` (copy `.env.example` to `.env` for Node, or `.dev.vars` for Cloudflare local dev)
- Local Supabase: `npx supabase start` (requires Docker)
- Cloudflare local dev: secrets go in `.dev.vars` (gitignored)
- Deploy: `npx wrangler deploy` (requires Cloudflare account + `wrangler` auth)
- Workers only — never `wrangler pages deploy`. Always run `npm run build` right before `npx wrangler deploy`: wrangler deploys whatever is in `dist/` via the generated `.wrangler/deploy/config.json`.

## CI

GitHub Actions workflow (`.github/workflows/ci.yml`) runs `astro sync` + lint + `astro check` + build, plus a smoke job against a local Supabase, on every push and PR to master. It never deploys. Requires `SUPABASE_URL` and `SUPABASE_KEY` repository secrets for the build step.

Production deploys come from **Cloudflare Workers Builds** on every push to `master` (build command `npx astro sync && npm run lint && npx astro check && npm run build`, deploy `npm run db:deploy && npx wrangler deploy`, preview builds off). Pending Supabase migrations are applied to production before each deploy, through the encrypted Builds variable `SUPABASE_DB_URL` (Session pooler URL; Builds-only, never a Worker runtime secret); a failed guard or push stops the deploy. Builds runs independently of GitHub Actions, but `master` is protected by a ruleset: changes land only through a PR with the `ci` and `smoke` checks green, with no bypass. `npx astro sync` must run before lint on a clean checkout, because `.astro/` is gitignored. Production: `https://fin-assist.minik.workers.dev`; the rollback target is tracked in `context/changes/deployment/deployment-plan.md`.

<!-- BEGIN @przeprogramowani/10x-cli -->

## 10xDevs AI Toolkit - Module 2, Lesson 2

Turn one roadmap item into the first implementation cycle with the **change planning chain**:

```
/10x-roadmap -> /10x-new -> /10x-plan -> /10x-plan-review -> /10x-implement
```

`/10x-new`, `/10x-plan`, `/10x-plan-review`, and `/10x-implement` are the lesson focus. `/10x-frame` and `/10x-research` are not required rituals here; they are escalation paths introduced in the next lesson.

### Task Router - Where to start

| Skill | Use it when |
| --- | --- |
| **Change setup (lesson focus)** | |
| `/10x-new <change-id>` | You selected a roadmap item and need a stable change folder. Creates `context/changes/<change-id>/change.md` so planning, implementation, progress, commits, and later review all share one identity. Use AFTER roadmap selection, BEFORE `/10x-plan`. |
| **Planning (lesson focus)** | |
| `/10x-plan <change-id>` | You have a change folder and need a reviewable implementation plan. Reads roadmap context, foundation docs, codebase evidence, and any existing change notes; writes `plan.md` and `plan-brief.md` with phases, file contracts, success criteria, and `## Progress`. |
| **Plan readiness (lesson focus)** | |
| `/10x-plan-review <change-id>` | You have `plan.md` and need a light pre-code readiness check. Use it to catch missing end state, weak contracts, malformed progress, scope drift, or blind spots before code changes begin. |
| **Implementation (lesson focus)** | |
| `/10x-implement <change-id> phase <n>` | You have an approved plan and want to execute one phase with verification, manual gate, commit ritual, and SHA write-back to `## Progress`. |
| **Lifecycle closure** | |
| `/10x-archive <change-id>` | A change is merged or intentionally closed. Move it out of active `context/changes/` into archive state. |

### How the chain hands off

- `/10x-new` creates the durable change identity.
- `/10x-plan` turns that identity into an implementation contract.
- `/10x-plan-review` checks the plan before the agent mutates code.
- `/10x-implement` executes one planned phase, verifies, asks for manual confirmation when needed, commits, and records progress.

### Lesson boundaries

- Plan is the default router after roadmap selection. Start with `/10x-plan` unless the problem is unclear or external evidence is blocking.
- Do not run `/10x-frame + /10x-research` as ceremony for every change.
- Do not turn this lesson into a full end-to-end product build. A checkpoint with a planned and partially or fully implemented stream is valid.
- Code review of the implemented diff belongs to Lesson 3 via `/10x-impl-review`.
- Lifecycle closure via `/10x-archive` after a change is merged or intentionally closed.

### Paths used by this lesson

- `context/foundation/roadmap.md` - upstream roadmap
- `context/changes/<change-id>/change.md` - change identity
- `context/changes/<change-id>/plan.md` - implementation contract
- `context/changes/<change-id>/plan-brief.md` - compressed handoff
- `context/foundation/lessons.md` - recurring rules and pitfalls
- `docs/reference/contract-surfaces.md` - load-bearing names registry

Skills must not write to `context/archive/`. Archived changes are immutable; if a resolved target path starts with `context/archive/`, abort with: "This change is archived. Open a new change with `/10x-new` instead."

<!-- END @przeprogramowani/10x-cli -->
