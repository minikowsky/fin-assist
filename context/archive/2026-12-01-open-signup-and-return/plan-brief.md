# Open sign-up and return to the requested page (S-01) — Plan Brief

> Full plan: `context/changes/open-signup-and-return/plan.md`

## What & Why

Family members can't onboard today: sign-up is off in production Supabase, and the default mailer only delivers to Supabase team members, so confirmation emails never arrive. Login also ignores the page the user asked for, and the auth UI is in English despite the Polish-UI NFR. This slice makes sign-up → confirm → login → logout work for anyone, in Polish, with login returning to the requested page (FR-001–FR-003, Access Control).

## Starting Point

The sign-up, sign-in and sign-out pages and endpoints exist, and the middleware protects `/dashboard`, but it redirects to `/auth/signin` without the requested page, and sign-in always lands on `/`. Errors are raw English Supabase messages passed in the URL. There's no route for the confirmation link (and the PKCE default link only works in the browser that signed up). `/` is still the "10x Astro Starter" page.

## Desired End State

An anonymous user who opens `/dashboard?set=12` signs in and lands on `/dashboard?set=12`. A new user signs up, gets a Polish email from a dedicated Gmail sender, clicks the link on any device and is signed in on `/dashboard`. An expired or lost link leads to a page that resends it. Every auth screen is Polish, with fixed messages chosen by error code.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Email delivery | Dedicated Gmail account via `smtp.gmail.com` + app password | No domain needed, free, ~500/day, Google-signed mail reaches inboxes. |
| Confirmation link | `token_hash` template → `/auth/confirm` page → "Potwierdź" button POSTs to `/api/auth/confirm`, which verifies, signs in, lands on `/dashboard` | Works on any device, survives link-prefetching mail scanners; matches the PRD flow "confirm → logged in → dashboard". |
| "Requested page" | Path + query; only same-site paths starting with a single `/`, else `/dashboard` | Keeps specific views (e.g. `?set=12`) while blocking open redirects. |
| Sign-up detour | Requested page kept only through sign-in; confirmation always lands on `/dashboard` | A brand-new account has no data to return to; simplest template, no allowlist. |
| Home page `/` | Redirect to `/dashboard`; sign-out → sign-in; starter page removed | No English starter content in production, nothing extra to build. |
| Expired / lost link | "Wyślij link ponownie" form on "Sprawdź skrzynkę" (`auth.resend`) | User fixes it alone without the owner's help. |
| Error display | App error codes in `?error=`, mapped to fixed Polish messages | Translates once and stops crafted links from injecting text. |
| Link lifetime | Email OTP expiration raised from 1 h to 24 h | Family members often open email later the same day. |
| Old tracker items | "Remove `/auth/signup`" and "sign-up off" treated as void | PRD FR-001 revised to open sign-up on 2026-10-30. |

## Scope

**In scope:**
- `next` handling (middleware, sign-in page/form/endpoint) through one `safeNextPath` helper
- `/` redirect, sign-out → sign-in, signed-in users bounced from auth pages, starter components removed
- Polish UI for auth pages, forms, dashboard, `lang="pl"`; zod validation; error-code mapping
- `/auth/confirm` page + `/api/auth/confirm` endpoint, resend endpoint + form, Polish template in `supabase/templates/`
- Smoke steps for all of the above; production Supabase switch-over; tracker updates

**Out of scope:**
- Returning to the requested page across sign-up + confirmation
- Password reset/change, CAPTCHA, custom domain, landing page, shared app header
- Automated tests of real email delivery (manual in Phase 4)
- Local confirmations, local `site_url`, mailpit in CI; an i18n framework

## Architecture / Approach

The middleware adds `?next=<path+query>` to the sign-in redirect. The sign-in form passes it through a hidden field, and the endpoint redirects to `safeNextPath(next)`, which parses with `new URL` against a placeholder origin and falls back to `/dashboard`. Endpoints validate with `astro/zod` and redirect with `?error=<code>`, and pages render `authErrorMessage(code)`. Supabase's email links to `{{ .SiteURL }}/auth/confirm?token_hash=…&type=email`, a page whose "Potwierdź" button POSTs the token to `/api/auth/confirm`; there `verifyOtp` sets the session cookies, then redirects to `/dashboard`. Failures go to `/auth/confirm-email`, which hosts the resend form.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Return to the requested page | `next` end to end, new landings, starter page gone, smoke | Open-redirect bypasses (`/\`, tab tricks) |
| 2. Polish auth UI and error codes | Polish screens, zod, code → message mapping, smoke | Missed English strings, Polish plural forms |
| 3. Email confirmation and resend | `/auth/confirm`, resend form, repo template, smoke | Real email path untestable in CI |
| 4. Production rollout (👤) | Gmail SMTP, template, 24 h expiry, sign-up on, real-inbox E2E | Wrong order breaks links; Gmail deliverability |

**Prerequisites:** A new Gmail account with 2-Step Verification and an app password; Supabase dashboard access; production smoke credentials (A and B).
**Estimated effort:** ~2–3 sessions: Phases 1–3 code with CI, Phase 4 about an hour of dashboard work plus the inbox test.

## Open Risks & Assumptions

- Gmail may flag or limit automated sending, or land in spam. Low volume makes this unlikely; Phase 4 checks the spam folder once.
- Email link scanners that prefetch URLs would use up a one-time token verified on GET (resending wouldn't help: every new link is prefetched too). Verification therefore runs only on the user's button click (POST).
- Rolling the Worker back below S-01 breaks confirmation links. Turn sign-up off first (recorded in the tracker).
- Open sign-up relies on Supabase's per-IP rate limits only; strangers who sign up see only their own data (PRD).
- Assumes `auth.resend` answers alike for unknown, confirmed and pending addresses. Phase 4 checks the visible behaviour.

## Success Criteria (Summary)

- A family member outside the Supabase team can sign up, confirm by email and reach their dashboard in production, in Polish, without the owner's help.
- Login returns users to the exact page they requested; no crafted `next` can send them off-site.
- CI smoke and production smoke cover the redirect, error-code and confirmation-failure contracts.
