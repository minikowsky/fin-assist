# Review fixes queue

Follow-ups accepted during `/10x-impl-review` triage. Each entry names its source finding and the phase that carries it.

## From reviews/impl-review-phase-1.md

- **F2 → Phase 2 (smoke):** add a wrong-password sign-in with `next=/dashboard?set=<runId>` for user A, expecting the exact Location `/auth/signin?error=invalid_credentials&next=%2Fdashboard%3Fset%3D<runId>`. Prefer folding `next` into an existing wrong-password step over adding a new sign-in call (F1: per-IP sign-in budget).
- **F5 → Phase 2 (pattern):** add `export const prerender = false` to `src/pages/api/auth/signout.ts` alongside signin and signup (CLAUDE.md API-route rule).
- **F6 → Phase 2 (smoke harness):** the harness now matches `location` exactly and offers `locationPrefix` for prefix checks (the plan's Key Discoveries still says `startsWith`). Switch the wrong-password steps from `locationPrefix: "/auth/signin?error="` to the exact `location: "/auth/signin?error=invalid_credentials"`. `.astro` frontmatter may use a top-level `return Astro.redirect(...)`; `eslint.config.js` turns off the crashing `no-misused-promises` `returns` check for `.astro` only.
