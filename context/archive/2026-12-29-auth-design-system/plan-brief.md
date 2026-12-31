# Auth Pages Design System — Plan Brief

> Full plan: `context/changes/auth-design-system/plan.md`
> Research: `context/changes/auth-design-system/research.md`

## What & Why

Restyle the 4 auth pages on the shared tokens and components, and fix the behaviour problems the audit found. Today a user signs in on a dark purple page and lands on a light dashboard, as if on another site.

## Starting Point

The auth files use 66 literal colours and hand-built cards, inputs and buttons. The tokens and components they need are already installed and used by the dashboard.

## Desired End State

All 4 pages match the dashboard. Errors are announced, a submit shows progress and a double click sends it once, and confirm-email says a link was sent only after sign-up or resend.

## Key Decisions Made

| Decision                 | Choice                                | Why                                                | Source   |
| ------------------------ | ------------------------------------- | -------------------------------------------------- | -------- |
| "Resent" note            | Neutral `bg-muted` with a check icon  | Adds nothing to the palette                        | Research |
| Charge 5                 | Included, with a `signed_up=1` marker | Small change that stops a false claim              | Research |
| `autocomplete`           | Included                              | Password managers can tell the fields apart        | Research |
| Email after failed login | Deferred                              | Needs its own privacy decision                     | Research |
| Failed submit            | Focus the first invalid field         | Otherwise a screen reader user still hears nothing | Plan     |
| Error colour             | `destructive` text without a tint     | The tint fails contrast (3.97)                     | Research |
| Emoji                    | Removed                               | Matches the dashboard card                         | Plan     |

## Scope

**In scope:** the 4 auth pages, `src/components/auth`, the sign-up redirect, the smoke test, the kitchen sink, the colour guard and the UI rule.

**Out of scope:** `/import` restyle, `Banner.astro`, preset contrast, scripts on the confirm pages.

## Architecture / Approach

Behaviour first, then components and pages together, so no phase leaves light controls on a dark page. One `AuthCard` wraps all pages, and the confirm cards are components so the kitchen sink renders the real thing.

## Phases at a Glance

| Phase                   | What it delivers                             | Key risk                                                                                   |
| ----------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1. Form behaviour       | Loading state, linked errors, `autocomplete` | Button stuck after Back                                                                    |
| 2. Look                 | Tokens and shared components on all pages    | `ServerError` also changes on `/import`; the guard's new pattern must not flag clean views |
| 3. Honest confirm-email | Text that fits the visit                     | Smoke test expects the exact redirect                                                      |
| 4. States and guard     | Kitchen-sink states, literal colours blocked | Repeated field ids on one page                                                             |

**Prerequisites:** Docker for the local Supabase used by the smoke test.
**Estimated effort:** 4 phases, each with a pause for your manual check.

## Open Risks & Assumptions

- Firefox, Safari and a real screen reader were not checked in the research.
- Pending resets after about 10 s, so a second submit is possible on a very slow request.
- Reopening the `signed_up=1` URL from history still says a link was sent.

## Success Criteria (Summary)

- Sign-in and dashboard look like one site at 1280 px and 375 px.
- Errors are linked to their fields, and a double click sends one request.
- confirm-email never claims a link was sent on a plain visit.
