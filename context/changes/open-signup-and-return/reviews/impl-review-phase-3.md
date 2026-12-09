<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Open sign-up and return to the requested page (S-01)

- **Plan**: context/changes/open-signup-and-return/plan.md
- **Scope**: Phase 3 of 4
- **Reviewed phases**: 3
- **Date**: 2026-12-09
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS (3 observations) |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS (1 observation) |

## Evidence

- Commit under review: `24421f5` (11 files). Every file in Phase 3 "Changes Required" is in the diff, and each contract item matches: `confirm.astro` (no token spent on GET, hidden `token_hash`/`type`, missing token → `link_invalid`), `confirm.ts` (zod, `verifyOtp` → `/dashboard`, `link_invalid`/`not_configured`), `resend.ts`, the `confirm-email.astro` states (error, `resent=1`, the "Jeśli masz już konto…" line, DEV variant only right after sign-up), the template link and the `config.toml` block, the 5 smoke steps, and the CLAUDE.md/README docs.
- Extras, all within intent: the `not_configured` branch in `resend.ts` (same as the sibling endpoints), a plain-text copy of the link in the template, and a Prettier realignment of the CLAUDE.md Task Router table (lint-staged).
- Phase 2 review follow-ups F1 and F2 are applied as the Phase 3 §2 contract describes.
- Guardrails respected: confirmation lands on `/dashboard` with no `next`; local `enable_confirmations = false` and `site_url` unchanged; no mailpit/CI change.
- Checked and fine:
  - CSRF: Astro 7.3.2 `security.checkOrigin` is on by default and covers endpoints, so a cross-site page can't auto-submit to `/api/auth/confirm` (login CSRF) or `/api/auth/resend`.
  - XSS: `tokenHash` goes into the hidden input's attribute, which Astro escapes.
  - Open redirects: both endpoints redirect only to constant paths.
  - PKCE server client with `token_hash` + `verifyOtp({ type: "email" })`: compatible (upstream GoTrue stores the `pkce_`-prefixed token as `TokenHash`); `resend({ type: "signup" })` sends the same template.
  - The "24 h" line in the template is true once Phase 4 step 3 sets the OTP expiry, which happens before sign-up opens (step 5).
- Automated, run 2026-12-09:
  - `npx astro sync && npm run lint && npx astro check`: PASS (0 errors, 0 warnings; 2 hints are the known false positives in `signin.astro`/`signup.astro` from Phase 1).
  - `npm run build`: PASS.
  - Local Supabase auth container runs with `GOTRUE_MAILER_TEMPLATES_CONFIRMATION` and subject "Potwierdź adres e-mail w fin-assist" from `config.toml`.
  - `npm run smoke` against local Supabase + `npm run preview`: PASS, 38/38, including the 5 new confirm/resend steps.
  - `npm run test:db`: PASS (2 files, 17 tests).
- Manual 3.5 is checked with sha `24421f5`; the template is in the diff, in Polish, and its link markup matches the contract.

## Findings

### F1 — Double-click on "Potwierdź" can end on "link wygasł"

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/auth/confirm.astro:24
- **Detail**: Nothing stops a second submit. On a double-click the first POST confirms the account and spends the token; the second gets `otp_expired`, and the browser shows that response: "Link potwierdzający wygasł…" with a resend form that now sends nothing (the address is confirmed). The way out is the "Jeśli masz już konto… zaloguj się" line, but a family member may read it as a failed sign-up.
- **Fix**: Add a small inline `<script>` that disables the button on the form's `submit` event.
- **Decision**: SKIPPED

### F2 — Every `verifyOtp` error is shown as an expired link

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/confirm.ts:29
- **Detail**: Per-IP rate limits (`over_request_rate_limit`) and network or 5xx failures also map to `link_invalid`. The user is told the link expired and is pushed to resend, which replaces a token that was still valid. The plan specifies this mapping ("verification error → link_invalid"), so this is a plan-level choice, not drift.
- **Fix**: Pass `rate_limited` through (`toAuthErrorCode(error) === "rate_limited" ? "rate_limited" : "link_invalid"`), or accept as specified.
- **Decision**: SKIPPED

### F3 — Resend's rate-limit reply can reveal a pending sign-up

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/resend.ts:26
- **Detail**: Upstream GoTrue returns 200 and sends nothing for an unknown or already-confirmed address, but for an unconfirmed one it applies the per-user frequency limit (60 s), returning `over_email_send_rate_limit` → "Za dużo prób". Two resends within 60 s therefore show whether an address has a pending sign-up, which partly contradicts the plan's "without revealing whether the address has an account". The signal is noisy (the project-wide email limit gives the same code), and `/api/auth/signup` already leaks the same thing. Without CAPTCHA (out of scope), resend can also be used to drain the custom-SMTP hourly limit against pending addresses. Checked against upstream `master`; the GoTrue version the hosted project runs was not confirmed.
- **Fix**: Accept as risk; CAPTCHA (Supabase Turnstile) is the later fix if abuse appears.
- **Decision**: ACCEPTED — risk accepted: noisy signal, sign-up leaks the same; CAPTCHA (Supabase Turnstile) later if abuse appears.

### F4 — Smoke never reaches the resend success path

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs:218
- **Detail**: The only resend step is the zod failure path, so the `supabase.auth.resend` call and the `?resent=1` redirect run nowhere before Phase 4 manual step 4.6. A step posting an unknown `smoke-<runId>-nobody@example.com` and expecting `/auth/confirm-email?resent=1` sends no mail in either mode (GoTrue returns 200 for an unknown user before sending). Blind spot: older GoTrue versions counted every `/resend` request against the hourly email limit in middleware; if production runs one, each production smoke would use up one of those emails.
- **Fix**: Add the unknown-address resend step to the smoke run, after checking that production's email limit isn't charged for it.
- **Decision**: FIXED — `scripts/smoke.mjs` step "resend accepts an unknown address" (`smoke-<runId>-nobody@example.com` → `/auth/confirm-email?resent=1`). Checked in GoTrue v2.197.0 (same as local): an unknown address returns 200 before `sendEmail` and the email limiter, and `validateEmail` has no MX check; only the per-IP resend request limiter counts it. Prettier + eslint clean; smoke against local Supabase passes 39/39.
