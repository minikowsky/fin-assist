<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Open sign-up and return to the requested page (S-01)

- **Plan**: context/changes/open-signup-and-return/plan.md
- **Scope**: Phase 1 of 4
- **Reviewed phases**: 1
- **Date**: 2026-12-07
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 6 observations

Reviewed commit: d8da04d. Plan drift: every Phase 1 item MATCH; no leakage into Phase 2/3. `safeNextPath` held up against 62 hand-picked cases and an exhaustive fuzz (406,901 strings, three resolution bases): no off-site result, stable when fed back in, no CR/LF in output. Automated criteria re-run at HEAD: astro sync + lint + astro check (0 errors, 2 false-positive hints), build, smoke all green. Manual 1.4 confirmed by the user in session before it was ticked.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — Smoke run spends half the per-IP sign-in budget

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/smoke.mjs:129-160
- **Detail**: Sign-in/sign-up calls per run rose from 6 to 15 (signup mode) and from 4 to 13 (existing-account mode), mostly from the 8 unsafe-`next` POSTs. Supabase allows 30 per 5 min per IP (`supabase/config.toml:194`; same hosted default). Locally, a third run within 5 minutes hits 429, and the exact-match steps fail with a misleading Location. In production, the Worker calls GoTrue server-side, so the bucket is likely the Worker's outbound IP shared with real users (inferred from Supabase docs, not tested): a quick re-run after a failure could lock out family sign-ins for 5 minutes. Phases 2 and 3 add more steps.
- **Fix A ⭐ Recommended**: Run the 8 unsafe cases as signed-in GETs to `/auth/signin?next=<case>` and keep one unsafe POST to prove the endpoint wiring.
  - Strength: Both paths call the same `safeNextPath` (`signin.astro:11`, `api/auth/signin.ts:23`); the GET needs no auth call, cutting a run to about 8 (CI) / 6 (production) calls.
  - Tradeoff: The endpoint itself is exercised with only one unsafe value; deviates from the plan's "sign-in with each rejected next" wording.
  - Confidence: HIGH — one shared helper, already fuzzed directly.
  - Blind spot: None significant.
- **Fix B**: Keep the steps; document "wait 5 minutes between runs" in the smoke header and CLAUDE.md.
  - Strength: Follows the plan contract literally.
  - Tradeoff: Production re-runs can still throttle real users' sign-ins.
  - Confidence: MED — depends on how hosted Supabase attributes Worker requests.
  - Blind spot: Whether production sees per-client or per-Worker IPs is unverified.
- **Decision**: SKIPPED

### F2 — `next` kept after a failed sign-in is untested

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/signin.ts:11,20
- **Detail**: New behavior (append `&next=` on failure) has no smoke step; the error text is still Supabase's message, so an exact match isn't possible until Phase 2.
- **Fix**: In Phase 2, add a wrong-password-with-`next` step expecting exactly `/auth/signin?error=invalid_credentials&next=%2Fdashboard%3Fset%3D<runId>`.
- **Decision**: QUEUED — Phase 2 smoke step (follow-ups/review-fixes.md)

### F3 — Failed sign-out now bounces back to the dashboard

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/signout.ts:7
- **Detail**: Pre-existing: the `signOut()` result is ignored. If the Supabase call fails, cookies stay; sign-out now lands on `/auth/signin`, which redirects a signed-in user to `/dashboard`, so the button seems to do nothing.
- **Fix**: On `error`, fall back to `supabase.auth.signOut({ scope: "local" })` so cookies are always cleared.
- **Decision**: DISMISSED — premise wrong for the installed auth-js: `_signOut` calls `_removeSession()` even when the API sign-out fails (`GoTrueClient.js:3438-3441`); the only session-keeping path is an earlier `sessionError` (failed refresh), which a `scope: "local"` retry hits too.

### F4 — Non-form POST to auth endpoints returns 500

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/signin.ts:6 (same in signup.ts:5)
- **Detail**: Pre-existing: `request.formData()` throws on a non-form Content-Type; `checkOrigin` only guards form content types, so a JSON POST reaches it. Phase 2's zod schema alone won't catch it.
- **Fix**: In Phase 2, wrap `formData()` in try/catch and map the failure to `invalid_input`.
- **Decision**: SKIPPED

### F5 — Auth API routes lack `prerender = false`; signout is in no phase

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/api/auth/signout.ts
- **Detail**: Pre-existing: CLAUDE.md requires `export const prerender = false` on API routes. Phase 2 adds it to signin and signup only; signout stays non-compliant. Harmless under `output: "server"`.
- **Fix**: Add `export const prerender = false` to signout.ts alongside Phase 2.
- **Decision**: QUEUED — Phase 2, signout.ts `prerender = false` (follow-ups/review-fixes.md)

### F6 — Unplanned extras not reflected in the plan text

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: eslint.config.js:70-72, scripts/smoke.mjs:9,217-218
- **Detail**: Two benign extras: the `.astro`-only `no-misused-promises` `returns: false` override (rule crashes on frontmatter `return`; user-approved) and exact `location` matching with a new `locationPrefix`. The plan's Key Discoveries still says the harness uses `startsWith`, and Phase 2's wrong-password step will need `location` (exact) once the error is a fixed code.
- **Fix**: Carry both into the Phase 2 dispatch prompt; no plan edit needed.
- **Decision**: QUEUED — Phase 2 dispatch note (follow-ups/review-fixes.md)

### F7 — No length cap on `next`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/redirect.ts:20, src/pages/api/auth/signin.ts:11
- **Detail**: A 100,000-character `next` is accepted and echoed into the Location header on a failed sign-in. Only the sender is affected (`checkOrigin` blocks cross-site POSTs; URL limits cap GETs).
- **Fix**: Treat values over ~2 KB as the default destination in `safeNextPath`.
- **Decision**: FIXED — `MAX_NEXT_LENGTH = 2048` in `src/lib/redirect.ts`; `safeNextPath` and the failed-sign-in `next` echo in `signin.ts` both honour it. Lint, astro check, build and smoke green.
