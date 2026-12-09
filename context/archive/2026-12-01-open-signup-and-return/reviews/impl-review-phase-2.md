<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Open sign-up and return to the requested page (S-01)

- **Plan**: context/changes/open-signup-and-return/plan.md
- **Scope**: Phase 2 of 4
- **Reviewed phases**: 2
- **Date**: 2026-12-08
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | PASS (1 observation) |
| Architecture | PASS |
| Pattern Consistency | PASS (1 observation) |
| Success Criteria | PASS (1 observation) |

## Evidence

- Commit under review: `3a62ae8` (14 files). Every file in Phase 2 "Changes Required" is in the diff. The extras (`signout.ts` `prerender = false`, the smoke `bodyMentions` and exact-`location` changes, the wrong-password step with `next`) are the Phase 1 review follow-ups F2/F5/F6 queued for Phase 2 in `follow-ups/review-fixes.md`.
- `auth-errors.ts` codes, sources and Polish messages match the plan table one for one. `?error=constructor`-style keys fall through to `unknown` (`Object.hasOwn`).
- Sign-in/sign-up zod schemas, `invalid_input`, the `email_not_confirmed` → `/auth/confirm-email` redirect, `?error=<code>[&next=…]` and `prerender = false` match the contract.
- Polish labels, `lang="pl"`, default title `fin-assist` and the plural helper (1 znak / 2–4 znaki / 12–14 znaków / 5+ znaków) match the contract. No English UI strings remain in `src/`.
- Automated, run 2026-12-08:
  - `npx astro sync && npm run lint && npx astro check`: PASS (0 errors, 0 warnings, 2 hints: "unused" `safeNextPath`/`DEFAULT_AFTER_SIGNIN` in `signin.astro`/`signup.astro`, false positives from the top-level `return` in frontmatter, carried over from Phase 1).
  - `npm run build`: PASS.
  - `npm run smoke` against local Supabase + `npm run preview`: PASS, 31/31, including `signin page is in Polish`, the injected-text step and `invalid_credentials&next=…`.
- Manual 2.4 and 2.5 are checked with sha `3a62ae8`. The strings they rely on are in the diff. For 2.5's "existing address" check, see F1.

## Findings

### F1 — `user_already_exists` likely never reaches users in production

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: src/pages/api/auth/signup.ts:29-31
- **Detail**: The `@supabase/auth-js` docs (`GoTrueClient.d.ts:297-299`) say that `signUp()` for an existing confirmed user returns a fake user object with **no error** when both "Confirm email" and "Confirm phone" are on. It returns `User already registered` only when one of them is off. Local Supabase has `enable_confirmations = false`, so manual check 2.5 ("sign-up with an existing address shows the Polish message") passed locally. Phase 4 turns "Confirm email" on in production, and "Confirm phone" is on by default. A family member who already has an account and signs up again would then land on "Sprawdź skrzynkę" and wait for an email that never comes. Phase 3's resend for an already-confirmed address probably sends nothing either. Detecting the fake user (`data.user.identities.length === 0`) would expose which addresses have accounts, which the plan's resend contract avoids on purpose.
- **Fix**: Keep the enumeration protection and fix the copy and the checks. In Phase 3, add a line to the "Sprawdź skrzynkę" page ("Jeśli masz już konto z tym adresem, po prostu się zaloguj."). In Phase 4, add a manual check: sign up with an existing address in production and record which page appears.
  - Strength: matches the plan's no-enumeration stance for resend. Only one copy line and one checklist line.
  - Tradeoff: the `user_already_exists` message stays local-only, dead in production.
  - Confidence: MED — based on the auth-js docs; production behaviour not observed.
  - Blind spot: the production "Confirm phone" setting and whether Supabase emails an existing confirmed user on re-sign-up are not verified.
- **Decision**: FIXED (in plan) — Phase 3 §2 contract gains the "Jeśli masz już konto…" line; Phase 4 gains manual step 4.10; queued in `follow-ups/review-fixes.md`.

### F2 — "Sprawdź skrzynkę" copy assumes a fresh sign-up

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/auth/confirm-email.astro:18 (and :11 for DEV)
- **Detail**: Sign-in with an unconfirmed account now redirects here with `?error=email_not_confirmed`. The page then shows the red error and below it "Wysłaliśmy link potwierdzający na podany adres e-mail", although nothing was sent. Under `npm run dev` the same URL shows "✅ Konto utworzone… Możesz się teraz zalogować" next to the error. Phase 3 also routes `link_invalid` here.
- **Fix**: In Phase 3's rework of this page, show the "Wysłaliśmy…" description (and the DEV success variant) only when no `error` is set.
- **Decision**: FIXED (in plan) — Phase 3 §2 contract: with `error` set, no "Wysłaliśmy link…" description and no DEV success variant; queued in `follow-ups/review-fixes.md`.

### F3 — zod `invalid_input` path not covered by smoke

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs:190-203
- **Detail**: Smoke covers `invalid_credentials` and the unknown-code guard, but never sends a malformed form to `/api/auth/signin` or `/api/auth/signup`. That path returns before any Supabase call, so a test costs nothing against the per-IP sign-in budget (Phase 1 F1). The plan did not ask for it. Phase 3 only adds the resend variant.
- **Fix**: Add anonymous `POST /api/auth/signin` with `email=not-an-email&password=x` → `/auth/signin?error=invalid_input`, and `POST /api/auth/signup` with a 5-character password → `/auth/signup?error=invalid_input`.
- **Decision**: FIXED — two steps added to `scripts/smoke.mjs` (`signin rejects malformed input`, `signup rejects a too-short password`); prettier + eslint clean, smoke against local Supabase passes 33/33.

### F4 — Password minimum "6" hard-coded in three places

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/api/auth/signup.ts:9, src/components/auth/SignUpForm.tsx:8, src/lib/auth-errors.ts:7
- **Detail**: `MIN_PASSWORD_LENGTH = 6` is declared separately in the endpoint and the form, and the `weak_password` message has "6 znaków" written into the text. The production minimum is a dashboard setting (currently the default, 6). If someone raises it there or in one file, the server returns `weak_password` with a message that names the wrong number.
- **Fix**: Export `MIN_PASSWORD_LENGTH` once from `src/lib/` (e.g. `auth-errors.ts`), import it in the form and the endpoint, and build the `weak_password` message from it.
- **Decision**: FIXED — `MIN_PASSWORD_LENGTH` and `charactersWord` now live in `src/lib/auth-errors.ts` (the plural helper moved with it so the message stays grammatical for any minimum); `SignUpForm.tsx` and `signup.ts` import them. Lint, astro check, build and smoke (33/33) green.
