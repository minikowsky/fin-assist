# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Key conventions

- **Path alias**: `@/*` maps to `./src/*` (tsconfig paths).
- **Astro components** for static content/layout; **React components** only when interactivity is needed.
- **Tailwind class merging**: use the `cn()` helper from `@/lib/utils` (clsx + tailwind-merge) for conditional/merged class names. Do not concatenate class strings manually.
- **shadcn/ui**: components live in `src/components/ui/`, "new-york" style variant. Install new ones with `npx shadcn@latest add [name]`.
- **API routes**: use uppercase `GET`, `POST` exports; validate input with zod.
- **Supabase migrations**: `supabase/migrations/` using naming format `YYYYMMDDHHmmss_short_description.sql` (description in lowercase `a-z0-9_`). They are applied to production automatically on push to `master`.
  - **Additive only**: each migration must stay backward-compatible with the running Worker; do destructive changes as expand/contract. `npm run db:check` (CI) blocks any `DROP` except `POLICY|TRIGGER|FUNCTION|INDEX|CONSTRAINT|DEFAULT|NOT NULL`, plus `CASCADE` (except a foreign key's `on delete|update cascade`), `TRUNCATE`, `RENAME`, `ALTER COLUMN … [SET DATA] TYPE` and `DELETE FROM`. It ignores comments, but not string literals or `$$…$$` bodies, so a function body that deletes rows is blocked too. `UPDATE` backfills are allowed; review them.
  - **Override**: a line `-- allow-destructive: <reason>` exempts the whole file. Use it only for the contract step, once neither the running Worker nor its rollback target reads the dropped data, and only in a reviewed PR. The other accepted use: a function whose body deletes data (e.g. a delete-my-data RPC) goes alone in its own migration file, so the marker exempts nothing else.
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
- `src/middleware.ts` — runs on every request, resolves the current user, attaches to `context.locals.user`. Redirects unauthenticated users away from routes listed in `PROTECTED_ROUTES` to `/auth/signin?next=<path + query>`.
- `src/lib/redirect.ts` — `safeNextPath()` turns the untrusted `next` value into a same-site path, else `/dashboard`. Every reader of `next` (sign-in page and endpoint) goes through it.
- API endpoints: `src/pages/api/auth/{signin,signup,signout,confirm,resend}.ts`
- Auth pages: `src/pages/auth/{signin,signup,confirm,confirm-email}.astro`
- Email confirmation: the email links to `/auth/confirm?token_hash=…&type=email`, which makes no Supabase call; its "Potwierdź" button POSTs to `/api/auth/confirm` (`verifyOtp`, then `/dashboard`), so mail scanners that prefetch links can't spend the token. Failures land on `/auth/confirm-email`, whose form POSTs to `/api/auth/resend`.
- Confirmation email template: the source of truth is `supabase/templates/confirmation.html` (body) and its subject in `supabase/config.toml` (`[auth.email.template.confirmation]`). Production doesn't read them: paste both into the dashboard (Authentication → Emails → Templates → Confirm signup) by hand.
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

## 10xDevs AI Toolkit - Module 2, Lesson 3

Review AI-generated code before merge with the **implementation review chain**:

```
/10x-implement -> /10x-impl-review -> triage -> (/10x-lesson | fix | skip | disagree)
```

`/10x-impl-review` is the lesson focus. Review is a quality gate, not an instruction to fix every finding.

### Task Router - Where to start

| Skill                          | Use it when                                                                                                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Code review (lesson focus)** |                                                                                                                                                                                                                                         |
| `/10x-impl-review <change-id>` | You have implemented code and want a structured review before merge. The skill checks plan adherence, scope discipline, safety and quality, architecture, pattern consistency, and success criteria, then presents findings for triage. |
| **Recurring lesson outcome**   |                                                                                                                                                                                                                                         |
| `/10x-lesson`                  | A finding reveals a recurring project rule or agent failure pattern. Record it in `context/foundation/lessons.md` instead of treating it as a one-off note.                                                                             |

### Triage discipline

- Severity says how bad the finding is. Impact says how much the decision matters now.
- Valid outcomes: fix now, fix differently, skip, accept as risk, record as recurring rule (`/10x-lesson`), disagree.
- Fix critical findings. Do not burn hours on low-impact observations just because the agent found them.
- Conscious skipping of low-impact findings is a valid review outcome, not negligence.
- If you disagree with a finding, record why. Wrong agent reasoning is also signal.

### Review boundaries

- This lesson reviews implemented code. It does not create the plan, execute new phases, or teach CI review.
- Testing strategy and quality gates are introduced in Module 3.
- Do not use `/10x-contract` as a triage outcome in this lesson.

### Paths used by this lesson

- `context/changes/<change-id>/plan.md` - expected implementation contract
- `context/changes/<change-id>/reviews/` - review output
- `context/foundation/lessons.md` - recurring lessons

Skills must not write to `context/archive/`. Archived changes are immutable; if a resolved target path starts with `context/archive/`, abort with: "This change is archived. Open a new change with `/10x-new` instead."

<!-- END @przeprogramowani/10x-cli -->
