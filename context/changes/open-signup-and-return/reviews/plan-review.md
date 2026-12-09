<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Open sign-up and return to the requested page (S-01)

- **Plan**: context/changes/open-signup-and-return/plan.md
- **Mode**: Deep
- **Date**: 2026-12-06
- **Verdict**: REVISE (SOUND after fixes)
- **Findings**: 1 critical, 1 warning, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | FAIL |
| Plan Completeness | WARNING |

## Grounding

20/20 paths ✓, 6/6 symbols ✓ (astro/zod exports zod 4.6.2; auth-js 2.116.0 has all 11 error codes; `verifyOtp` token_hash and `resend` shapes; template `content_path` resolves from the project root in CLI 3.2.0; Astro attaches cookies to redirect responses), brief↔plan ✓, Progress↔Phase ✓ (23/23)

## Findings

### F1 — safeNextPath contract allows an open redirect

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §1 + Critical Implementation Details
- **Detail**: The contract as written ("starts with `/`, keeps the placeholder origin, return parsed `pathname + search`") turns `/.//evil.example`, `/%2e//evil.example` and `/x/..//evil.example` into `//evil.example`, because the URL parser collapses dot-segments. Browsers follow that Location to https://evil.example. Verified in Node. None of the plan's rejected examples caught it.
- **Fix**: Reject the emitted value if it starts with `//` or no longer resolves to the placeholder origin when parsed again. Add the three dot-segment cases to the rejected list (and so to the smoke steps).
- **Decision**: FIXED. The §1 contract and Critical Implementation Details now include the round-trip check. The smoke step that tests every rejected example from §1 picks up the new cases.

### F2 — Link scanners use up the token, and resend doesn't fix it

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 3 §1 (`GET /auth/confirm`); brief "Open Risks"
- **Detail**: `verifyOtp` ran on GET. Mailboxes that prefetch links (Defender Safe Links, some antivirus) use up the one-time token before the person clicks. Resend didn't recover, because every resent link is prefetched too.
- **Fix A ⭐ Recommended**: GET renders a Polish page with a "Potwierdź" button that POSTs `token_hash`. `verifyOtp` runs only on POST.
  - Strength: Supabase's documented fix; same pattern as the sign-in POST, and checkOrigin plus cookies on redirect already work.
  - Tradeoff: One extra click; the smoke steps change.
  - Confidence: HIGH — same pattern as the existing sign-in endpoint.
  - Blind spot: Which mail providers the family uses is unknown.
- **Fix B**: Keep GET; correct the brief's claim about resend and record an owner fallback (admin `email_confirm: true`).
  - Strength: No code.
  - Tradeoff: Some users can't onboard alone.
  - Confidence: MED — the admin confirm path's practicality is unverified.
  - Blind spot: How often it happens.
- **Decision**: FIXED via Fix A. Phase 3 §1 now adds `src/pages/auth/confirm.astro` (page with the button) and `src/pages/api/auth/confirm.ts` (POST, zod, `verifyOtp`). Also updated: smoke §4, Overview, Desired End State, Implementation Approach, Phase 4 §2 intent, checks 4.5/4.6 (body and Progress), manual testing steps, the Testing Strategy, and the brief (decision table, architecture, scope, risks). The email template link is unchanged.

### F3 — Rejected-`next` smoke steps eat into the sign-in rate limit

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §5
- **Detail**: Each rejected `next` (8 after F1) is a real password sign-in, so signup mode goes from 6 to about 15 sign-in or sign-up calls per run. Local `sign_in_sign_ups = 30` per 5 minutes per IP, so repeated local runs inside 5 minutes can fail with `rate_limited`, which looks like a broken redirect.
- **Fix**: Test the rejected values with a signed-in `GET /auth/signin?next=<value>` (same helper, no token call); keep one POST case.
- **Decision**: SKIPPED

### F4 — Production sign-up/resend replies differ from local

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2 §1 table, check 2.5; brief "Open Risks"
- **Detail**: With confirmations on, Supabase may return a fake user object instead of `user_already_exists`, so the user lands on "Sprawdź skrzynkę" and no email arrives. Check 2.5 only proves the local behaviour. The brief says "Phase 4 checks the visible behaviour" of resend, but no Phase 4 step does.
- **Fix**: Add "Masz już konto? Zaloguj się" to confirm-email. Add a Phase 4 manual step that signs up again with the confirmed address and resends for an unknown address.
- **Decision**: SKIPPED

### F5 — Small loose ends

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 3 §2, §3, §5; Phase 4 §3.2
- **Detail**: (a) Phase 4 said the subject comes from `confirmation.html`, but the subject is in `config.toml`. (b) A `ResendForm.tsx` island was justified "for the pending state", but `useFormStatus` never shows pending on a native POST form. (c) `README.md:147` lists the auth routes, but only `CLAUDE.md` was updated.
- **Fix**: (a) Point the subject at `config.toml`. (b) Use a plain form in `confirm-email.astro`. (c) Add `README.md` to Phase 3 §5.
- **Decision**: FIXED. All three edits applied, and the §5 docs contract names both template sources.

## Triage summary

- Fixed: F1, F2 (Fix A), F5
- Skipped: F3, F4
- Verdict after fixes: REVISE → SOUND
