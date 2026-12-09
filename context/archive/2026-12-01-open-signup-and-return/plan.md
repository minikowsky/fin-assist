# Open sign-up and return to the requested page (S-01) Implementation Plan

## Overview

Make sign-up, email confirmation, login and logout work for real family members in production, in Polish. Three things change in the app: an anonymous user who opens a protected page goes back to that exact page (path + query) after login, the email's confirmation link opens a page whose "Potwierdź" button signs the user in and lands them on `/dashboard`, and a user with an expired or lost link can request a new one. Production Supabase then gets custom SMTP (a dedicated Gmail account), a Polish confirmation template, a 24 h link lifetime and open sign-up, switched on in a safe order.

Roadmap item S-01 (`context/foundation/roadmap.md`); PRD refs FR-001, FR-002, FR-003, Access Control, NFR (Polish UI).

## Current State Analysis

- **No return to the requested page.** `src/middleware.ts:20` redirects anonymous users to `/auth/signin` without recording the page, and `src/pages/api/auth/signin.ts:19` always redirects to `/`. The PRD flow ends login on the dashboard.
- **Starter home page.** `src/pages/index.astro` renders the English "10x Astro Starter" hero (`src/components/Welcome.astro`, which alone uses `Topbar.astro` and `LibBadge.astro`); sign-out (`src/pages/api/auth/signout.ts:9`) lands there.
- **English UI.** Auth pages, forms, `PasswordToggle` aria labels and the dashboard placeholder are in English; `src/layouts/Layout.astro:14` has `lang="en"` and the default title "10x Astro Starter". Only `src/lib/config-status.ts` is Polish.
- **Raw error text in URLs.** Sign-in and sign-up redirect with `?error=<Supabase message>` (`signin.ts:16`, `signup.ts:17-18`) and the pages render that parameter, so errors are English and anyone can make the page display arbitrary text through a crafted link.
- **No input validation.** The auth routes cast `form.get(...) as string`; CLAUDE.md requires zod for API routes. `astro/zod` is exported by Astro 7.3.2 (zod 4.6.2), so no new dependency is needed.
- **No confirmation route.** The server client (`src/lib/supabase.ts`) uses PKCE, so Supabase's default confirmation link only works in the browser that signed up, and the app has no route to land on.
- **Production Supabase blocks onboarding.** Sign-up is off (deployment-plan Phase 2), and the default mailer only delivers to Supabase team members (~2/hour), so family members can neither sign up nor receive a confirmation email. Confirmation links expire after 1 hour by default.
- **Tests.** `scripts/smoke.mjs` runs in CI against local Supabase with `enable_confirmations = false` and mailpit excluded, so it can cover redirects and validation but not real email delivery. Production smoke uses existing auto-confirmed accounts.
- **Stale follow-ups.** `context/changes/deployment/deployment-plan.md` still lists "Remove the `/auth/signup` page and endpoint" and "sign-up off"; both predate the PRD's 2026-10-30 open-sign-up revision (FR-001) and are void.

## Desired End State

- An anonymous visit to `/dashboard?set=12` redirects to `/auth/signin?next=%2Fdashboard%3Fset%3D12`; signing in lands on `/dashboard?set=12`. Without `next`, or with any `next` that isn't a same-site path starting with a single `/`, sign-in lands on `/dashboard`.
- `/` redirects to `/dashboard`; sign-out lands on `/auth/signin`; signed-in users who open `/auth/signin` or `/auth/signup` are sent on (to `next` or `/dashboard`).
- Every page a user sees in the auth flow is in Polish, `<html lang="pl">`, and errors show fixed Polish messages chosen by error code, never text taken from the URL.
- A new user signs up in production, receives a Polish email from the Gmail sender, clicks the link (on any device), confirms with one button, and is signed in on `/dashboard`. A mail scanner that prefetches the link doesn't use up the token.
- A reused, expired or lost link, or a sign-in before confirmation, leads to the "Sprawdź skrzynkę" page with a Polish explanation and a working "Wyślij link ponownie" form.
- The deployment tracker reflects open sign-up, the SMTP setup and the new rollback constraint.

Verification: CI (`ci` + `smoke`) green, production smoke green on the new version, and the Phase 4 real-inbox walkthrough.

### Key Discoveries:

- `src/middleware.ts:18-22` is the single place protected routes are enforced (`PROTECTED_ROUTES = ["/dashboard"]`, prefix match).
- `astro/zod` is available (Astro 7.3.2 exports `./zod`, zod 4.6.2).
- `@supabase/auth-js` 2.116.0 exposes stable error codes (`invalid_credentials`, `email_not_confirmed`, `user_already_exists`, `weak_password`, `otp_expired`, `over_email_send_rate_limit`, `over_request_rate_limit`, `signup_disabled`, `email_address_invalid`, `validation_failed`).
- The smoke harness compares `Location` with `startsWith` and already runs every step in both signup mode (CI) and existing-account mode (production) — new steps must work in both.
- CI starts local Supabase from `supabase/config.toml`, so a `content_path` there must point at a file that exists.
- Deployment plan: "Never run `npx supabase config push` against production" — production auth is configured in the dashboard only.

## What We're NOT Doing

- Return to the requested page across the sign-up + confirmation detour: confirmation always lands on `/dashboard` (a brand-new account has no data to return to).
- Password reset or change (FR-004 parked; PRD keeps recovery outside the product).
- CAPTCHA or other bot protection for open sign-up (PRD accepted open sign-up; Supabase's per-IP rate limits only).
- A custom domain or a dedicated transactional email service.
- A public landing page; `/` is only a redirect.
- Automated testing of real email delivery; it is a manual Phase 4 check.
- Changing local `enable_confirmations`, local `site_url` or enabling mailpit in CI.
- A shared app header (Account · Import CSV); it arrives with the slices that add those pages.
- An i18n framework; strings are written directly in Polish (single-language NFR).
- New protected routes beyond `/dashboard`.

## Implementation Approach

Build the app side first in three phases that each leave CI green, then switch production in Phase 4. The `next` handling goes through one helper so the middleware, the sign-in page, the sign-in endpoint and the smoke test agree on one predicate. Errors travel as app-level codes in the URL and are turned into Polish text by one mapping module, which removes the reflected-text issue and centralizes translation. Email confirmation uses Supabase's `token_hash` + `verifyOtp` flow, which works in any browser; verification runs only on the user's button click (POST), so link-prefetching mail scanners can't use up the token. The template lives in the repo as the source of truth for the dashboard paste.

## Critical Implementation Details

- **Production order matters.** The Supabase template must not point at `/auth/confirm` before the Worker version that serves it is live, and sign-up must be switched on last, after SMTP, template and link lifetime are set. Rolling the Worker back to a pre-S-01 version breaks confirmation links (404), so turn sign-up off before such a rollback.
- **The `next` check must parse the way browsers do.** Browsers drop tabs/newlines and treat `\` like `/`, so `/\t/evil.example` and `/\evil.example` become `//evil.example`. Validate by resolving the value against a fixed placeholder origin with the WHATWG `URL` parser and accepting it only if it starts with `/` and keeps that origin; redirect to the parsed `pathname + search`, not the raw input. The parser also collapses dot-segments, so `/.//evil.example` parses to the pathname `//evil.example`, which browsers follow off-site: check the emitted value too, rejecting it if it starts with `//` or doesn't resolve to the placeholder origin when parsed again.

## Phase 1: Return to the requested page

### Overview

Carry the requested page (path + query) from the middleware through sign-in, retire the starter home page, and settle where sign-in, sign-out and signed-in visits to auth pages land.

### Changes Required:

#### 1. Safe `next` helper

**File**: `src/lib/redirect.ts` (new)

**Intent**: One function that turns an untrusted `next` value into a safe same-site destination, used by every place that reads `next`.

**Contract**: `safeNextPath(value: unknown): string` returns the parsed `pathname + search` when the value is a string that starts with `/` and, resolved against a placeholder origin with `new URL`, keeps that origin, and the resulting `pathname + search` doesn't start with `//` and still resolves to the placeholder origin when parsed again; otherwise returns `"/dashboard"`. `DEFAULT_AFTER_SIGNIN = "/dashboard"` exported for reuse. Rejected examples: `//evil.example`, `https://evil.example`, `/\evil.example`, `/\t/evil.example`, `/.//evil.example`, `/%2e//evil.example`, `/x/..//evil.example`, `""`, non-strings.

#### 2. Middleware records the requested page

**File**: `src/middleware.ts`

**Intent**: When an anonymous user hits a protected route, send them to sign-in with the page they asked for.

**Contract**: Redirect target becomes `/auth/signin?next=${encodeURIComponent(url.pathname + url.search)}`. `PROTECTED_ROUTES` unchanged.

#### 3. Sign-in carries and honours `next`

**Files**: `src/pages/auth/signin.astro`, `src/components/auth/SignInForm.tsx`, `src/pages/api/auth/signin.ts`

**Intent**: The page passes `next` into the form as a hidden field; the endpoint redirects to it after a successful sign-in and keeps it on the error redirect; a signed-in visitor to the page is sent straight on.

**Contract**:
- `signin.astro`: if `Astro.locals.user`, `Astro.redirect(safeNextPath(next))`; else render `<SignInForm next={…} />` with the raw query value (validated server-side).
- `SignInForm`: new optional prop `next?: string | null`, rendered as `<input type="hidden" name="next">` only when present.
- `POST /api/auth/signin`: success → `safeNextPath(form.next)`; failure → `/auth/signin?error=…` with `&next=<encoded original>` appended when `next` was sent.

#### 4. Home, sign-out and sign-up landings

**Files**: `src/pages/index.astro`, `src/pages/api/auth/signout.ts`, `src/pages/auth/signup.astro`, delete `src/components/Welcome.astro`, `src/components/Topbar.astro`, `src/components/ui/LibBadge.astro`

**Intent**: Remove the English starter page and make every landing explicit.

**Contract**: `/` → 302 `/dashboard` (middleware then handles anonymous users). Sign-out → 302 `/auth/signin`. Signed-in GET `/auth/signup` → 302 `/dashboard`. The three starter components are deleted (only `Welcome` used `Topbar` and `LibBadge`).

#### 5. Smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Lock the new redirect contract into CI and the production smoke.

**Contract**: Update expectations: `/` → 302 `/dashboard`; anonymous `/dashboard` → `/auth/signin?next=%2Fdashboard`; successful sign-in without `next` → `/dashboard`; sign-out → `/auth/signin`. Add steps: anonymous `/dashboard?set=<runId>` → `/auth/signin?next=%2Fdashboard%3Fset%3D<runId>`; sign-in with `next=/dashboard?set=<runId>` → `/dashboard?set=<runId>`; for user A, sign-in with each rejected `next` from item 1 → `/dashboard`; signed-in GET `/auth/signin?next=%2Fdashboard%3Fset%3D<runId>` → `/dashboard?set=<runId>`; signed-in GET `/auth/signup` → `/dashboard`. Every new step works in both signup and existing-account mode.

### Success Criteria:

#### Automated Verification:

- `npx astro sync && npm run lint && npx astro check` report no errors
- `npm run build` succeeds
- Smoke passes against local Supabase + `npm run preview`, including the new redirect and rejected-`next` steps

#### Manual Verification:

- In a browser, anonymous `/dashboard?set=x` → sign in → address bar shows `/dashboard?set=x`; `/` goes to sign-in when signed out and to the dashboard when signed in; sign-out lands on the sign-in page

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 2: Polish auth UI and error codes

### Overview

Translate everything the auth flow shows into Polish, validate auth input with zod, and replace raw error text in URLs with app-level codes mapped to fixed Polish messages.

### Changes Required:

#### 1. Error-code mapping

**File**: `src/lib/auth-errors.ts` (new)

**Intent**: One place that turns a Supabase error (or a validation failure) into an app error code, and an app error code into Polish text.

**Contract**: `toAuthErrorCode(error): AuthErrorCode` and `authErrorMessage(code: string | null): string | null` (unknown codes → the `unknown` message; `null` → `null`). Codes and messages:

| Code | Source | Message |
| --- | --- | --- |
| `invalid_credentials` | `invalid_credentials` | Nieprawidłowy e-mail lub hasło. |
| `email_not_confirmed` | `email_not_confirmed` | Adres e-mail nie został jeszcze potwierdzony. Wyślij link ponownie poniżej. |
| `user_already_exists` | `user_already_exists`, `email_exists` | Konto z tym adresem już istnieje. Zaloguj się. |
| `weak_password` | `weak_password` | Hasło jest za słabe — użyj co najmniej 6 znaków. |
| `invalid_input` | zod failure, `validation_failed`, `email_address_invalid` | Sprawdź wpisane dane. |
| `rate_limited` | `over_request_rate_limit`, `over_email_send_rate_limit` | Za dużo prób. Odczekaj chwilę i spróbuj ponownie. |
| `signup_disabled` | `signup_disabled` | Rejestracja jest chwilowo wyłączona. |
| `link_invalid` | `otp_expired`, failed or missing token (Phase 3) | Link potwierdzający wygasł lub jest nieprawidłowy. Wyślij nowy poniżej. |
| `not_configured` | Supabase client is `null` | Logowanie jest niedostępne — brak konfiguracji Supabase. |
| `unknown` | anything else | Coś poszło nie tak. Spróbuj ponownie. |

#### 2. Auth endpoints use zod and codes

**Files**: `src/pages/api/auth/signin.ts`, `src/pages/api/auth/signup.ts`

**Intent**: Validate form input with `astro/zod` and redirect with `?error=<code>` instead of the Supabase message; `email_not_confirmed` on sign-in sends the user to the page that can resend the link.

**Contract**: Sign-in schema `{ email: email, password: non-empty, next?: string }`; sign-up schema `{ email: email, password: min 6 }`. Validation failure → `error=invalid_input`. Sign-in with `email_not_confirmed` → `/auth/confirm-email?error=email_not_confirmed`; other failures → `/auth/signin?error=<code>[&next=…]`. Sign-up failures → `/auth/signup?error=<code>`. Both export `prerender = false`.

#### 3. Polish pages and components

**Files**: `src/layouts/Layout.astro`, `src/pages/auth/signin.astro`, `src/pages/auth/signup.astro`, `src/pages/auth/confirm-email.astro`, `src/pages/dashboard.astro`, `src/components/auth/SignInForm.tsx`, `src/components/auth/SignUpForm.tsx`, `src/components/auth/PasswordToggle.tsx`

**Intent**: Every visible string, title, placeholder, validation message, button and aria label in Polish; pages render `authErrorMessage(code)` instead of the raw parameter.

**Contract**: `<html lang="pl">`, default title `fin-assist`. Key labels: "Zaloguj się", "Załóż konto", "E-mail", "Hasło", "Powtórz hasło", "Wyloguj", "Sprawdź skrzynkę", "Pokaż hasło"/"Ukryj hasło". The sign-up password hint uses Polish plural forms (1 znak / 2–4 znaki / 5+ znaków). Pages pass `authErrorMessage(Astro.url.searchParams.get("error"))` to the forms; `serverError` prop semantics unchanged.

#### 4. Smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Guard the Polish UI and the code-only error contract.

**Contract**: Wrong-password sign-in → `/auth/signin?error=invalid_credentials`. Add anonymous GET `/auth/signin` → 200, body includes `lang="pl"` and `Zaloguj się`. Add anonymous GET `/auth/signin?error=smoke-<runId>-injected` → 200, body includes `Coś poszło nie tak` and excludes `smoke-<runId>-injected`.

### Success Criteria:

#### Automated Verification:

- `npx astro sync && npm run lint && npx astro check` report no errors
- `npm run build` succeeds
- Smoke passes locally, including the `lang="pl"`, error-code and injected-text steps

#### Manual Verification:

- Sign-in, sign-up, "Sprawdź skrzynkę" and dashboard read fully in Polish, including client-side validation messages and the password hint for 1, 3 and 5 missing characters
- A sign-in with a wrong password and a sign-up with an existing address show the Polish messages from the table

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Email confirmation and resend

### Overview

Add the route the confirmation email links to, the resend form for expired or lost links, and the Polish email template kept in the repo.

### Changes Required:

#### 1. Confirmation page and endpoint

**Files**: `src/pages/auth/confirm.astro` (new), `src/pages/api/auth/confirm.ts` (new)

**Intent**: The email link opens a page, and only the user's click verifies the `token_hash`, so mail scanners that prefetch links (e.g. Defender Safe Links) can't use up the one-time token. Verifying creates the session and lands the user on the dashboard; any failure goes to the page that can resend the link.

**Contract**:
- `GET /auth/confirm?token_hash=<string>&type=email` (page): makes no Supabase call; renders "Potwierdź adres e-mail" with a plain `<form method="POST" action="/api/auth/confirm">` carrying `token_hash` and `type` as hidden fields and a "Potwierdź" button. Missing `token_hash` → 302 `/auth/confirm-email?error=link_invalid`.
- `POST /api/auth/confirm`, `prerender = false`. Form validated with `astro/zod` (`token_hash` non-empty, `type` literal `"email"`). Success: `supabase.auth.verifyOtp({ type: "email", token_hash })` → 302 `/dashboard`. Invalid input or verification error → 302 `/auth/confirm-email?error=link_invalid`; missing Supabase client → `?error=not_configured`.

#### 2. Resend endpoint and form

**Files**: `src/pages/api/auth/resend.ts` (new), `src/pages/auth/confirm-email.astro` (plain `<form method="POST">` in the page, no React island: `useFormStatus` never reports pending for a native form POST, so an island adds nothing)

**Intent**: Let a user whose link expired, was used, or never arrived request a new one without revealing whether the address has an account.

**Contract**: `POST /api/auth/resend` with `{ email }` (zod email) → `supabase.auth.resend({ type: "signup", email })`. Success → 302 `/auth/confirm-email?resent=1`; validation failure → `?error=invalid_input`; Supabase error → `?error=<code>` via `toAuthErrorCode`. The page shows the error message when `error` is set, a "Wysłaliśmy nowy link, jeśli konto czeka na potwierdzenie." note when `resent=1`, and always the email field + "Wyślij link ponownie" button. The page also always shows "Jeśli masz już konto z tym adresem, po prostu się zaloguj." (with confirmations on, signing up again with a confirmed address returns no error; see `reviews/impl-review-phase-2.md` F1). The DEV auto-confirm variant stays, translated. When `error` is set, the page shows neither the "Wysłaliśmy link…" description nor the DEV success variant, since no link was just sent (F2).

#### 3. Polish confirmation template

**Files**: `supabase/templates/confirmation.html` (new), `supabase/config.toml`

**Intent**: Keep the production email template in git and wire it into local Supabase so the file stays valid.

**Contract**: Template body in Polish with the link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`, a note that the link is valid for 24 hours, and "if you didn't sign up, ignore this email". `config.toml` gains `[auth.email.template.confirmation]` with `subject = "Potwierdź adres e-mail w fin-assist"` and `content_path = "./supabase/templates/confirmation.html"`. Local `enable_confirmations` stays `false`.

#### 4. Smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Cover the failure paths of the new routes, which work in CI and in production without sending mail.

**Contract**: Anonymous GET `/auth/confirm?token_hash=smoke-<runId>-bogus&type=email` → 200, body includes `action="/api/auth/confirm"` and `smoke-<runId>-bogus`; POST `/api/auth/confirm` with `token_hash=smoke-<runId>-bogus&type=email` → `/auth/confirm-email?error=link_invalid`; GET `/auth/confirm` → `/auth/confirm-email?error=link_invalid`; POST `/api/auth/resend` with `email=not-an-email` → `/auth/confirm-email?error=invalid_input`; GET `/auth/confirm-email` → 200, body includes `action="/api/auth/resend"`.

#### 5. Docs

**Files**: `CLAUDE.md`, `README.md`

**Intent**: Keep the `CLAUDE.md` "Auth flow" section and the `README.md` routes table (around line 147) accurate.

**Contract**: List `confirm` and `resend` routes, the `next` parameter and `src/lib/redirect.ts`, and that the confirmation template's source of truth is `supabase/templates/confirmation.html` (body) plus its subject in `supabase/config.toml`, both pasted into the dashboard by hand.

### Success Criteria:

#### Automated Verification:

- `npx astro sync && npm run lint && npx astro check` report no errors
- `npm run build` succeeds
- Local Supabase starts with the template wired in `config.toml`, and smoke passes including the confirm and resend steps
- `npm run test:db` passes

#### Manual Verification:

- `supabase/templates/confirmation.html` opened in a browser reads well in Polish and the link markup matches the contract

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 4: Production rollout

### Overview

Ship the code, then switch production Supabase to custom SMTP, the Polish template, a 24 h link lifetime and open sign-up, in that order, and prove it with a real inbox. 👤 = the human runs or approves it; 🤖 = the agent may run it.

### Changes Required:

#### 1. Gmail sender (👤, before merge)

**Intent**: A dedicated sender account that can deliver to any address without a domain.

**Contract**: New Gmail account (e.g. `fin-assist.noreply@gmail.com`), 2-Step Verification on, an app password named "Supabase fin-assist"; both stored in the password manager, never in the repo.

#### 2. Ship the code (🤖 PR, 👤 merge)

**Intent**: Get `/auth/confirm`, `/api/auth/confirm` and `/api/auth/resend` live before the template points at them.

**Contract**: PR with `ci` and `smoke` green; merge → Workers Builds deploys. Record the new version ID. 👤 Run the production smoke in existing-account mode against it.

#### 3. Production Supabase settings (👤, dashboard, in this order)

**Intent**: Turn on onboarding only once every piece it relies on is in place.

**Contract**:
1. Authentication → Emails → SMTP Settings: custom SMTP on; host `smtp.gmail.com`, port `465`, username and sender email = the Gmail address, password = the app password, sender name `fin-assist`.
2. Authentication → Emails → Templates → Confirm signup: subject from `supabase/config.toml` (`[auth.email.template.confirmation]`), body from `supabase/templates/confirmation.html`.
3. Authentication → Sign In / Providers → Email: "Confirm email" on; Email OTP expiration `86400`.
4. Authentication → URL Configuration: Site URL still `https://fin-assist.minik.workers.dev`.
5. Authentication → Sign In / Providers: "Allow new users to sign up" on.

#### 4. Tracker updates (🤖)

**File**: `context/changes/deployment/deployment-plan.md`

**Intent**: Record the new production state and retire the stale items.

**Contract**: Outcome table: Supabase row "sign-up on, custom SMTP (Gmail sender), confirm-signup template from `supabase/templates/confirmation.html`, OTP expiry 86400"; new version ID and rollback target. Follow-up "Remove the `/auth/signup` page and endpoint" marked void (FR-001 revised 2026-10-30). Phase 2 "Turn off sign-up" and the default-mailer edge case annotated as superseded by S-01. Rollback note: before rolling back to a pre-S-01 version, turn sign-up off (older versions have no `/auth/confirm`).

### Success Criteria:

#### Automated Verification:

- PR checks `ci` and `smoke` are green

#### Manual Verification:

- Workers Builds deploy succeeds and the new version ID is recorded
- Production smoke (existing-account mode) passes on the new version
- Supabase SMTP, template, confirm-email, OTP expiry and sign-up settings are applied in the listed order
- A sign-up with a real inbox outside the Supabase team receives the Polish email from the Gmail sender, and its link opens the confirmation page, whose "Potwierdź" button lands on `/dashboard` signed in
- Opening the same link again and pressing "Potwierdź" shows the `link_invalid` message, and "Wyślij link ponownie" delivers a new working link
- Signing in with a second, unconfirmed account shows the `email_not_confirmed` message on the "Sprawdź skrzynkę" page
- In production, anonymous `/dashboard?set=x` → sign in → lands on `/dashboard?set=x`; sign-out lands on the sign-in page
- `deployment-plan.md` reflects open sign-up, the SMTP setup, the void follow-up and the rollback constraint
- Signing up again with an already-confirmed address in production lands on "Sprawdź skrzynkę" showing the "Jeśli masz już konto…" line; record whether an email arrives

**Implementation Note**: This phase is mostly 👤. Pause after the merge and after the Supabase settings for the human to confirm each step.

---

## Testing Strategy

### Unit Tests:

- None (no unit test runner yet; testing strategy arrives in Module 3). The `safeNextPath` cases are covered through smoke steps.

### Integration Tests:

- `scripts/smoke.mjs` in CI (local Supabase, confirmations off) and against production (existing accounts): redirects with `next`, rejected `next` values, signed-in visits to auth pages, `lang="pl"`, error codes and the injected-text guard, the confirmation page and failure paths of `/auth/confirm`, `/api/auth/confirm` and `/api/auth/resend`.

### Manual Testing Steps:

1. Real-inbox sign-up in production → Polish email → link → "Potwierdź" → `/dashboard` signed in.
2. Reuse the same link → "Potwierdź" → `link_invalid` → resend → new link works.
3. Sign in before confirming → `email_not_confirmed` → resend.
4. Anonymous `/dashboard?set=x` → sign in → `/dashboard?set=x`.
5. Check the Gmail sender's "Sent" folder and the recipient's spam folder once.

## Performance Considerations

The new routes make one Supabase call each, well inside the Workers Free CPU budget; nothing else changes.

## Migration Notes

No database migrations. Existing accounts (admin and smoke users A/B) are already confirmed and unaffected. Rollback: rolling the Worker back to a pre-S-01 version requires turning sign-up off first, since confirmation links would point to a missing route.

## References

- Roadmap item: `context/foundation/roadmap.md` (S-01)
- PRD: `context/foundation/prd.md` (FR-001–FR-003, Access Control, NFR)
- Production tracker: `context/changes/deployment/deployment-plan.md` (Phase 2, Outcome, Follow-up gates)
- Middleware redirect: `src/middleware.ts:18-22`
- Sign-in redirects: `src/pages/api/auth/signin.ts:16`, `src/pages/api/auth/signin.ts:19`
- Smoke harness: `scripts/smoke.mjs`
- Previous change (smoke conventions): `context/archive/2026-11-21-user-data-isolation/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Return to the requested page

#### Automated

- [x] 1.1 `npx astro sync && npm run lint && npx astro check` report no errors — d8da04d
- [x] 1.2 `npm run build` succeeds — d8da04d
- [x] 1.3 Smoke passes against local Supabase + `npm run preview`, including the new redirect and rejected-`next` steps — d8da04d

#### Manual

- [x] 1.4 In a browser, anonymous `/dashboard?set=x` → sign in → address bar shows `/dashboard?set=x`; `/` goes to sign-in when signed out and to the dashboard when signed in; sign-out lands on the sign-in page — d8da04d

### Phase 2: Polish auth UI and error codes

#### Automated

- [x] 2.1 `npx astro sync && npm run lint && npx astro check` report no errors — 3a62ae8
- [x] 2.2 `npm run build` succeeds — 3a62ae8
- [x] 2.3 Smoke passes locally, including the `lang="pl"`, error-code and injected-text steps — 3a62ae8

#### Manual

- [x] 2.4 Sign-in, sign-up, "Sprawdź skrzynkę" and dashboard read fully in Polish, including client-side validation messages and the password hint for 1, 3 and 5 missing characters — 3a62ae8
- [x] 2.5 A sign-in with a wrong password and a sign-up with an existing address show the Polish messages from the table — 3a62ae8

### Phase 3: Email confirmation and resend

#### Automated

- [x] 3.1 `npx astro sync && npm run lint && npx astro check` report no errors — 24421f5
- [x] 3.2 `npm run build` succeeds — 24421f5
- [x] 3.3 Local Supabase starts with the template wired in `config.toml`, and smoke passes including the confirm and resend steps — 24421f5
- [x] 3.4 `npm run test:db` passes — 24421f5

#### Manual

- [x] 3.5 `supabase/templates/confirmation.html` opened in a browser reads well in Polish and the link markup matches the contract — 24421f5

### Phase 4: Production rollout

#### Automated

- [x] 4.1 PR checks `ci` and `smoke` are green — db5ff2c

#### Manual

- [x] 4.2 Workers Builds deploy succeeds and the new version ID is recorded — db5ff2c
- [x] 4.3 Production smoke (existing-account mode) passes on the new version — db5ff2c
- [x] 4.4 Supabase SMTP, template, confirm-email, OTP expiry and sign-up settings are applied in the listed order — db5ff2c
- [x] 4.5 A sign-up with a real inbox outside the Supabase team receives the Polish email from the Gmail sender, and its link opens the confirmation page, whose "Potwierdź" button lands on `/dashboard` signed in — db5ff2c
- [x] 4.6 Opening the same link again and pressing "Potwierdź" shows the `link_invalid` message, and "Wyślij link ponownie" delivers a new working link — db5ff2c
- [x] 4.7 Signing in with a second, unconfirmed account shows the `email_not_confirmed` message on the "Sprawdź skrzynkę" page — db5ff2c
- [x] 4.8 In production, anonymous `/dashboard?set=x` → sign in → lands on `/dashboard?set=x`; sign-out lands on the sign-in page — db5ff2c
- [x] 4.9 `deployment-plan.md` reflects open sign-up, the SMTP setup, the void follow-up and the rollback constraint — db5ff2c
- [x] 4.10 Signing up again with an already-confirmed address in production lands on "Sprawdź skrzynkę" showing the "Jeśli masz już konto…" line; record whether an email arrives — db5ff2c
