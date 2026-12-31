<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Dashboard Design System Implementation Plan

- **Plan**: context/changes/dashboard-design-system/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-29
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 4 warnings, 2 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | WARNING |

Re-run for this review and passing: lint, `astro check`, unit tests, build, smoke against the production preview, the 60-character email check at 375 px, 404 for `/dev/kitchen-sink` in production, the token comparison with the preset, and the colour check on clean and dirty files. Not re-run: the blocked commit (5.2, tested in Phase 5) and the state screenshots (Phase 4). 4.1 failed on re-run, see F4.

## Findings

### F1 — The colour check misses common literal forms

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/check-ui-literals.mjs:10-22, package.json (`lint-staged`)
- **Detail**: The script follows the planned `/10x-ui` pattern, but `border-t-white/10`, `accent-purple-600`, `ring-offset-purple-500`, `placeholder-white/40`, `bg-[red]` and `w-[50%]` all pass, although CLAUDE.md bans them. The glob also skips `.tsx` files and subfolders of `src/components/dashboard/`. In the other direction, `href="#add"` or "issue #123" would be flagged. The three guarded files are clean today.
- **Fix**: Match any utility that ends in a palette colour, add the missing colour functions and arbitrary utility values, ignore `href="#…"`, and widen the glob to `src/components/dashboard/**/*.{astro,tsx}`.
  - Strength: The check then enforces what the rule says before S-03 adds code to this view.
  - Tradeoff: A broader pattern can flag legitimate values, so it needs testing on the guarded files.
  - Confidence: HIGH — each miss was reproduced with the script.
  - Blind spot: Inline styles such as `style="color: red"` would still pass.
- **Decision**: SKIPPED — queued for further UI work (follow-ups/review-fixes.md)

### F2 — The keyboard focus ring is too faint on the light dashboard

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/styles/global.css (`:root` `--ring`), src/components/ui/button.tsx:7
- **Detail**: `--ring: oklch(0.708 0 0)` on white has a contrast of 2.59:1, below the 3:1 that WCAG 1.4.11 asks for, and the soft halo around it is fainter still. `outline-none` removes the browser's own outline. The value comes from the preset; the dark theme's ring passes.
- **Fix A ⭐ Recommended**: Set the light `--ring` to `oklch(0.556 0 0)` and name it as a second exception in the `global.css` comment.
  - Strength: 4.73:1 on white, and the same grey as `--muted-foreground`. One token fixes every light view.
  - Tradeoff: A second departure from the preset, which plan criterion 2.1 did not foresee.
  - Confidence: HIGH — the contrast is computed from the token values.
  - Blind spot: The auth pages also read light tokens on a dark background; check their focus ring.
- **Fix B**: Keep the preset value and accept the faint ring.
  - Strength: The preset stays exact except for the chart colours.
  - Tradeoff: Keyboard users get a weak indicator on every light view.
  - Confidence: MEDIUM — the ring is visible in the Phase 4 screenshots, but below the guideline.
  - Blind spot: Low-quality screens.
- **Decision**: ACCEPTED — Fix B: keep the preset value

### F3 — Fields on /import lost their visible border

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/ui/input.tsx, select.tsx, textarea.tsx
- **Detail**: The rhea components use `border-transparent` with a faint fill. In the dark edit dialog the field edge has a contrast of about 1.22:1, against about 1.47:1 before. Both are below 3:1, so a weak spot got weaker. The research recorded the missing border as a cost of the full apply; the plan does not mention it.
- **Fix A ⭐ Recommended**: Accept it and handle it in the separate `/import` change.
  - Strength: Keeps the library as shadcn ships it; `/import` is due for its own restyle.
  - Tradeoff: Field edges stay hard to see until then.
  - Confidence: HIGH — `/import` was tested by hand in Phase 1 and works.
  - Blind spot: No date is set for that change.
- **Fix B**: Restore `border-input` on the three components.
  - Strength: Brings back the earlier edge now.
  - Tradeoff: Still below 3:1, and another repair to repeat after each shadcn command.
  - Confidence: MEDIUM — the look with rhea shapes is untested.
  - Blind spot: Effect on future light forms.
- **Decision**: ACCEPTED — Fix A: handle in the `/import` change (queued in follow-ups/review-fixes.md)

### F4 — The running dev server returns 500 on every page

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: node_modules/.vite/deps_ssr (local cache, not in the repo)
- **Detail**: Criterion 4.1 returned 200 in Phase 4 but 500 in this review, as do `/auth/signin` and `/dashboard`. The server looks for `deps_ssr/class-variance-authority.js`, which is gone: the shared cache was rewritten at 21:14:09, while the Phase 5 gates (build, `astro check`, tests) ran next to the dev server. Which of them did it was not isolated. Production is not affected.
- **Fix**: Restart `npm run dev`, then confirm `/dev/kitchen-sink` returns 200.
- **Decision**: FIXED — dev server restarted, `/dev/kitchen-sink` returns 200

### F5 — Two CLAUDE.md lines are incomplete

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: CLAUDE.md:10-11
- **Detail**: The list of places with old literals omits `src/components/Banner.astro` (9 matches), which `Layout.astro` can show on every page. The shadcn repairs omit that `apply` also rewrites `src/lib/utils.ts` and adds the `cn` package, so following the rule literally would leave that package in use.
- **Fix**: Add `Banner.astro` to the first line; add "restore `src/lib/utils.ts` and uninstall `cn`" to the second.
- **Decision**: FIXED

### F6 — The whole shadcn CLI is installed for one CSS file

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architecture
- **Location**: package.json:38, src/styles/global.css:3
- **Detail**: Only `shadcn/tailwind.css` is used, but the package brings about 150 others (about 60 MB) into `node_modules`. The plan chose to keep it, and nothing in `src` imports its code, so this is install size only.
- **Fix**: Keep it as planned. If install size ever matters, copy the CSS file into `src/styles/` and drop the package.
- **Decision**: ACCEPTED — keep the package, as planned
