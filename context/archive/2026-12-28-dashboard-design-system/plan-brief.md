# Dashboard Design System — Plan Brief

> Full plan: `context/changes/dashboard-design-system/plan.md`
> Research: `context/changes/dashboard-design-system/research.md`

## What & Why

Restyle the dashboard in the light theme on shared tokens and components. Today every colour in the view is a literal, so no theme change can reach it, and each new screen drifts further.

## Starting Point

The repo has a token file and 7 shadcn components, but the dashboard uses none of them: 13 literal colour classes, two hand-built buttons and a hand-built card that overflows on phones with long emails.

## Desired End State

Users see a light, readable dashboard on desktop and phone. `/import` stays dark and keeps working. The next agent finds a UI rule, and a commit with a literal colour in the dashboard is blocked.

## Key Decisions Made

| Decision      | Choice                                    | Why                                                      | Source   |
| ------------- | ----------------------------------------- | -------------------------------------------------------- | -------- |
| Preset scope  | Full apply                                | The rhea look exists only in the component files         | Plan     |
| Chart colours | Keep the current ones                     | Five greys would be hard to tell apart in the S-07 chart | Plan     |
| Kitchen sink  | Development-only route                    | Uses the real component; users never see it              | Plan     |
| Colour check  | Pre-commit only                           | Chosen over CI; smallest setup                           | Plan     |
| `cn()` helper | Keep `@/lib/utils`, drop the `cn` package | Follows the existing repo rule                           | Plan     |
| Empty state   | Deferred to S-03                          | The saved-set list belongs there                         | Research |

## Scope

**In scope:** the preset and its repairs, token values, the dashboard, its states, the UI rule and the pre-commit check.

**Out of scope:** the empty state and set list, moving `/import` or auth pages to tokens, a screenshot-testing tool, a CI colour check.

## Architecture / Approach

`global.css` holds the tokens and `src/components/ui` the components. A new `DashboardCard.astro` uses both, and is rendered by the dashboard page and the kitchen-sink page.

## Phases at a Glance

| Phase           | What it delivers                     | Key risk                                         |
| --------------- | ------------------------------------ | ------------------------------------------------ |
| 1. Library      | Rhea components, `Card`, repairs     | Shared components also change `/import` and auth |
| 2. Token Values | Raw values saved, chart colours kept | A later apply overwrites the chart colours       |
| 3. Dashboard    | Light view, 0 literals               | The smoke test needs the email in the HTML       |
| 4. States       | Kitchen sink with 7 states           | The page must return 404 in production           |
| 5. Guard        | UI rule and pre-commit check         | `--no-verify` skips the check                    |

**Prerequisites:** Docker for the local Supabase used by the smoke test.
**Estimated effort:** about 15-20 minutes of agent time across 5 phases, plus your manual checks after each phase.

## Open Risks & Assumptions

- The theme flips between the light dashboard and the dark import and auth pages until those changes ship.
- Inputs on `/import` lose their border and are harder to pick out on dark panels.
- The preset is served by shadcn's registry and could change; the plan pins the CLI version and saves the raw values.

## Success Criteria (Summary)

- The dashboard is light, uses only tokens and shared components, and does not overflow at 375 px with a long email.
- `/import` is still dark, and importing and editing records work as before.
- A literal colour in the dashboard cannot be committed through the normal hook.
