---
date: 2026-12-28T23:39:00+01:00
researcher: Claude (Opus 5.6)
git_commit: f827ad41405b81f9e29216026e5e0e12a96d278c
branch: improvement/ui
repository: fin-assist
topic: "Two-way UI audit of the dashboard, and the effect of shadcn preset b27GcrRo"
tags: [research, ui, design-tokens, shadcn, dashboard, import]
status: complete
last_updated: 2026-12-28
last_updated_by: Claude (Opus 5.6)
---

# Research: dashboard UI audit and preset b27GcrRo

## Research Question

Audit `src/pages/dashboard.astro` in two directions (source to views, view to source) and write 3-5 charges.
Check the logged-out, no-data and direct-link cases, and the UI rules in `CLAUDE.md` and `AGENTS.md`.
Find what `shadcn apply b27GcrRo` changes, and what that breaks on `/import`, which must stay dark for now.

## Summary

- **The dashboard uses none of the design system.** It has 0 token classes, 0 `components/ui` imports and
  13 literal colour classes on 7 lines. No page or feature component uses a token class directly; tokens reach the
  screen only through `src/components/ui/*` and the base layer in `global.css`.
- **The preset does not change the role colours.** `--background`, `--primary`, `--border`, `--ring` and the rest
  keep their values in `:root` and `.dark`. Only the chart colours change. The light look will come from replacing the
  literals; the rhea look comes from the rewritten components.
- **`/import` stays dark after a full apply**, and it still worked in the inspected flow (load file, open category
  list, edit dialog, validation error). Its look changes: pill-shaped, shorter, borderless controls.
- **A full apply does break the lint gate and three repo rules**: 127 Prettier errors, `"use client"` in two files,
  `cn` imported from a new npm package, and the "new-york" rule becomes false.
- **One decision for the plan:** full apply, or `--only theme,font` (see [Open Questions](#open-questions)).

## Charges

### 1. Missing tokens: every colour in the view is a literal (in scope)

- **Where:** `src/pages/dashboard.astro:8,9,10,13,14,16,19,26`
- **User impact:** the page is stuck in a dark look that no theme change can reach, so the light theme cannot appear
  until these classes are replaced.
- **Evidence:** the literal-to-token table [below](#view-to-source).

### 2. Missing shared component: two hand-built buttons shadow `Button` (in scope)

- **Where:** `src/pages/dashboard.astro:17-22` (link styled as a button) and `:24-29` (sign-out button)
- **User impact:** "Importuj CSV" and "Wyloguj" differ in shape, colour and focus style from the buttons the user
  meets one click later on `/import`.
- **Evidence:** `src/components/ui/button.tsx` already has `default` and `outline` variants. Keyboard focus is visible
  today, but only as the browser's default outline tinted by `global.css`, not the `Button` focus ring.

### 3. Missing shared component: the card is hand-built and has no width limit (in scope for the dashboard)

- **Where:** `src/pages/dashboard.astro:9`, with the email at `:14`
- **User impact:** on a 375 px phone a long email address pushes the card past both screen edges and cuts off the text.
- **Evidence:** measured on the current code: 28 characters fit, 32 gives a 378 px wide page, 40 gives 416 px.
  shadcn `Card` is not installed. The same card is copied in the 4 auth pages and in `FilePicker.tsx:39` and
  `ImportSummaryPanel.tsx:15`; `RecordsTable.tsx:110` is a near copy.
- **Deferred part:** the auth and import copies. `change.md` makes those pages separate changes.

### 4. Accidental architecture: the agent rules never mention tokens (in scope)

- **Where:** `CLAUDE.md:9-10` and `AGENTS.md:9-10` (the two files are identical)
- **User impact:** each new screen gets its own colours and spacing, so the app looks different from page to page.
- **Evidence:** the rules name the components directory and `cn()`, but not `global.css` as the token source, and do
  not forbid literal colours. No rule invites one-off values. A full apply also makes `:9`, `:10` and `:19` wrong.

### 5. Accidental architecture: the no-data dashboard explains nothing (deferred)

- **Where:** `src/pages/dashboard.astro:10-16`
- **User impact:** a new user sees their email and "this page is only for logged-in users", but not that they have no
  saved sets or that importing a CSV is the first step.
- **Evidence:** the PRD expects an empty list of sets and a header with Account and Import CSV
  (`context/foundation/prd.md:34`).
- **Reason to defer:** the saved-set list and its real empty state belong to S-03 (`change.md`, Notes). Replacing the
  filler sentence at `:16` with a one-line hint would fit this change if wanted.

## Detailed Findings

### Source to views

Counts come from the `/10x-ui` hardcoded-value scan and a matching scan for shadcn role classes
(`bg-primary`, `text-muted-foreground` and so on). "Literals" are matches, not lines.

| View                      | Token classes | Literals | `components/ui` imports  |
| ------------------------- | ------------- | -------- | ------------------------ |
| `dashboard.astro`         | 0             | 13       | 0                        |
| `import.astro`            | 0             | 4        | 0                        |
| `src/components/import/*` | 0             | 18       | 11, in 4 of 6 files      |
| `auth/*.astro` (4 pages)  | 0             | 47       | 0                        |
| `src/components/auth/*`   | 0             | 19       | 1 (`SubmitButton.tsx:3`) |
| `Banner.astro`            | 0             | 9        | 0                        |

`SubmitButton.tsx:18` imports `Button` but overrides its colour with `bg-purple-600`.
The scan does not catch `bg-cosmic`, a utility made of raw hex values (`global.css:113-115`) and used by the
dashboard, `/import` and the 4 auth pages.

### View to source

| Line | Literal                                                                          | Should be                                                       |
| ---- | -------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 8    | `bg-cosmic`                                                                      | `bg-background` (already on `body`, so it can go)               |
| 9    | `rounded-2xl border border-white/10 bg-white/10 p-8 text-white backdrop-blur-xl` | `Card` (`bg-card text-card-foreground border`) with a max width |
| 10   | `from-blue-200 to-purple-200`, transparent gradient text                         | `text-foreground` / `CardTitle`                                 |
| 13   | `text-blue-100/80`                                                               | `text-muted-foreground`                                         |
| 14   | `text-white`                                                                     | `text-foreground`, plus wrapping for long emails                |
| 16   | `text-blue-100/50`                                                               | `text-muted-foreground` / `CardDescription`                     |
| 19   | `bg-purple-600 hover:bg-purple-500 rounded-lg px-4 py-2`                         | `Button` default variant                                        |
| 26   | `border-white/20 bg-white/10 hover:bg-white/20 rounded-lg`                       | `Button` `outline` variant                                      |

`Button` and `Card` can render in an `.astro` file without a `client:*` directive, so the page needs no client JavaScript.
For the link, `buttonVariants()` on the `<a>` or `Button asChild` both fit. The page does not pass `dark` to `Layout`,
so it already gets the light tokens.

### Entry cases

| Case                     | Result                                                                                   | Source                                          |
| ------------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Logged out               | Redirect to `/auth/signin?next=%2Fdashboard`; no broken frame                            | `src/middleware.ts:18-21`                       |
| Direct link with a query | The query survives sign-in. The dashboard then ignores it, since no feature reads it yet | `src/middleware.ts:20`, `src/lib/redirect.ts`   |
| No data                  | The only state today; see charge 5                                                       | `dashboard.astro:10-16`                         |
| Supabase not configured  | Treated as logged out, with a red banner on the sign-in page                             | `src/middleware.ts:14-16`, `Layout.astro:24-37` |

The first two come from the code and the matching steps in `scripts/smoke.mjs`; the smoke test was not run.
That script also requires the user's email in the dashboard HTML (`scripts/smoke.mjs:274-289`), so the restyle must keep it.

### What `shadcn apply b27GcrRo` changes

Run with shadcn 4.24.1 in a scratch clone of this commit. The preset decodes to: style rhea, base and theme neutral,
chart neutral, font Inter, icons lucide, default radius.

**`components.json`:** `style` goes from `new-york` to `radix-rhea`. Adds `rtl`, `menuColor`, `menuAccent`, `registries`.

**`global.css`:**

- Imports `shadcn/tailwind.css` and `@fontsource-variable/inter`.
- Replaces the 5 chart colours with greys, the same in both themes. Nothing in `src` uses them yet, but S-07 plans a
  per-category chart, where five greys will be hard to tell apart.
- Adds `--font-sans` (Inter), `--font-heading`, and `--radius-2xl` to `--radius-4xl`. `rounded-2xl` grows from 16 to
  18 px on every page.
- Sets `font-sans` on `html`, so every page switches to Inter.

**Dependencies:**

- Adds `@fontsource-variable/inter`, `cn` and `shadcn` to `dependencies`. The lockfile gains 156 packages.
- `cn` is published by the shadcn maintainer as a replacement for clsx + tailwind-merge.
- `shadcn` is needed at build time: the new components use `data-open:` / `data-closed:` variants from its CSS file.
- `clsx`, `tailwind-merge` and `@radix-ui/react-slot` lose their only importers in `src` but stay in `package.json`.

**`src/components/ui`:** all 7 files are rewritten, and `src/lib/utils.ts` becomes `export { cn } from "cn"`.

- `Button`: default height 36 to 32 px, `sm` 32 to 28 px, new `xs` and icon sizes, tinted `destructive` variant.
- `Input`, `Textarea`, `Select`: filled background, transparent border, 18 px corners.
- `Dialog`: narrower (512 to 448 px), 24 px corners, blurred overlay.

**Checks after the apply, compared with the untouched code:**

| Check         | Before                | After                                                 |
| ------------- | --------------------- | ----------------------------------------------------- |
| `eslint .`    | pass                  | **127 errors**, all `prettier/prettier`, auto-fixable |
| `astro check` | 0 errors              | 0 errors                                              |
| `npm test`    | 123 passed, 1 skipped | 123 passed, 1 skipped                                 |
| `astro build` | pass                  | pass; CSS 46 to 55 KB, plus Inter font files          |

**Repo rules it breaks:**

- `"use client"` at the top of `dialog.tsx` and `select.tsx` (forbidden by `CLAUDE.md:19`).
- The 7 components import `cn` from `"cn"`, not `@/lib/utils` (`CLAUDE.md:9`).
- `CLAUDE.md:10` still says "new-york".

### Effect on `/import`

Rendered before and after in Chromium at 1280 px, with a stub user and the `pko-sample.csv` fixture.
No page errors were raised. `<html class="dark">` stays, because it comes from `Layout.astro`, not the preset.

| Element                          | Before                      | After full apply                        | After `--only theme,font` |
| -------------------------------- | --------------------------- | --------------------------------------- | ------------------------- |
| Font                             | system                      | Inter                                   | Inter                     |
| Panel corners (`rounded-2xl`)    | 16 px                       | 18 px                                   | 18 px                     |
| File input, dialog inputs        | 36 px, 8 px corners, border | 32 px, 18 px corners, no visible border | unchanged                 |
| Category select, "Edytuj" button | 32 px, 8 px corners         | 28 px, 18 px corners                    | unchanged                 |
| Table row height                 | 49 px                       | 45 px                                   | unchanged                 |
| Edit dialog width / background   | 512 px / `oklch(0.145 0 0)` | 448 px / `oklch(0.205 0 0)`             | unchanged                 |
| Details field resize             | vertical                    | **none**                                | unchanged                 |
| Invalid field border             | full `destructive`          | 50% `destructive`                       | unchanged                 |

Regressions from a full apply:

1. **Details field:** it can no longer be dragged taller in the edit dialog. Long text scrolls instead.
2. **Field edges:** inputs and selects lose their border, so they are harder to pick out on the dark panels.
3. **Error state:** the invalid border is fainter; the message and icon under the field remain.
4. **Click targets:** row controls shrink to 28 px.

The auth pages also change: Inter, 18 px card corners, and a submit button that drops from 36 to 32 px.

## Code References

- `src/pages/dashboard.astro:8-32`: the audited view
- `src/styles/global.css:6-111`: token values and their `@theme inline` mapping
- `src/layouts/Layout.astro:8-16`: the per-page `dark` switch
- `src/pages/import.astro:6`: `/import` opts into `dark`
- `src/components/ui/button.tsx:7-33`: existing button variants

## Architecture Insights

- The theme is chosen per page through `Layout`'s `dark` prop. With a light dashboard and dark import and auth pages,
  users will see the theme flip on each navigation until those changes ship.
- `src/components/ui` is shared, so a full apply cannot be limited to the dashboard.
- Moving `/import` to light later takes more than dropping `dark`: its 22 literals assume a dark background.

## Historical Context (from prior changes)

- `context/archive/2026-12-20-csv-import-review/plan.md:82`: `dark` sits on `<html>` because Dialog and Select portal
  into `body`. This still holds after the preset.
- `context/archive/2026-12-20-csv-import-review/research.md:201`: noted the same split between the hard-coded dark look
  and the light tokens.

## Related Research

- `context/archive/2026-12-20-csv-import-review/research.md`

## Open Questions

1. **Full apply or `--only theme,font`?** Recommendation: **full apply**. `change.md` names rhea, and rhea lives only in
   the component files; `--only theme,font` brings just Inter, chart greys and three radius sizes, and leaves the style
   at `new-york`. The cost is the `/import` and auth changes above.
2. **If full apply, the first phase should also:** run `npm run lint:fix` and Prettier, remove `"use client"`, point `cn`
   imports back to `@/lib/utils`, restore `resize-y` on the details field, and update `CLAUDE.md` and `AGENTS.md`.
3. **Chart colours:** keep the current colourful set for S-07, or accept the greys and choose again then?

Not checked: Firefox and Safari, mobile width on `/import`, and screen readers.
