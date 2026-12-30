# Import Page Design System — Plan Brief

> Full plan: `context/changes/import-design-system/plan.md`
> Research: `context/changes/import-design-system/research.md`

## What & Why

Move `/import` to the light tokens and shared components, and fix the behaviour problems the audit found. Today a user clicks "Importuj CSV" on a light dashboard and lands on a dark blue page, as if in another app.

## Starting Point

The page forces the dark theme and holds 24 literals and three hand-built panels. The tokens, `Card` and the other components it needs are already installed.

## Desired End State

The dashboard and `/import` look like one site. Loading a file shows a message at once, focus always lands somewhere useful, and a category can be set on a phone without sideways scrolling.

## Key Decisions Made

| Decision            | Choice                                             | Why                                                  | Source   |
| ------------------- | -------------------------------------------------- | ---------------------------------------------------- | -------- |
| Amounts             | Green income (`--income`), expenses in normal text | Red keeps meaning "error"                            | Plan     |
| Phone table         | Restack the same rows below `sm`                   | The main task works without drawing a second list    | Plan     |
| Field edges         | New `--input-edge` token in shared components      | Closes follow-up F3 once, for every view             | Plan     |
| Rejected rows       | The whole block stays red                          | Direct move to `text-destructive`, content unchanged | Plan     |
| "Load another file" | Keep `window.confirm` (charge 5 deferred)          | It works and was a deliberate choice                 | Plan     |
| Dark flag           | Removed in the same commit as the literals         | Either one alone gives unreadable text               | Research |

## Scope

**In scope:** the import page and its components, edges on `Input`, `Select` and `Textarea`, loading and focus, the phone layout, the kitchen sink, the colour guard and the UI rule.

**Out of scope:** `Banner.astro`, `src/lib/import/`, `window.confirm`, faster table drawing, dark mode, restacking between `sm` and 768 px.

## Architecture / Approach

Tokens first, then the whole look in one commit, then behaviour. The untried phone layout has its own phase, so it can be dropped without losing the rest.

## Phases at a Glance

| Phase                     | What it delivers                         | Key risk                                                 |
| ------------------------- | ---------------------------------------- | -------------------------------------------------------- |
| 1. Tokens and field edges | Two new tokens, visible edges on fields  | The auth pages change too                                |
| 2. Light import page      | Tokens, `Card`, `<main>`, no dark flag   | A missed literal is unreadable on white                  |
| 3. Loading and focus      | Loading message, focus moves             | The message may not be painted before the rows are drawn |
| 4. Phone layout           | Category and edit reachable at 375 px    | Table roles or load time may suffer; then defer it       |
| 5. States and guard       | Kitchen-sink states, commit check, rules | Repeated ids on one page                                 |

**Prerequisites:** a local dev server with Supabase and an account, and an invented CSV of about 2,000 rows.
**Estimated effort:** 5 phases, each with a pause for your manual check.

## Open Risks & Assumptions

- The phone layout has not been tried yet.
- The research did not cover Firefox, Safari, a real screen reader or a real phone.
- The page still freezes for 2-3 s on 2,000 rows; this change only announces it.

## Success Criteria (Summary)

- `/import` and the dashboard look like one site at 1280 px and 375 px.
- A large file shows a loading message before the page freezes.
- On a phone, a category can be set without sideways scrolling.
