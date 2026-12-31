# Dashboard Design System Implementation Plan

## Overview

Restyle `src/pages/dashboard.astro` in the light theme using shadcn preset b27GcrRo (rhea, neutral, Inter), and leave a rule and a check that keep the view on tokens. Covers charges 1-4 of `research.md`.

## Current State Analysis

- The dashboard has 13 literal colour classes on 7 lines, no token classes and no `components/ui` imports.
- The preset leaves role colours unchanged. The rhea look exists only in the rewritten component files.
- In a scratch run, the full apply passed `astro check`, tests and build, but gave 127 Prettier errors and broke three repo rules.
- `/import` stays dark after the apply, but its controls change shape and the details field can no longer be resized.

## Desired End State

The dashboard renders in the light theme from tokens, `Card` and `Button` only. `/import` is still dark and works as before. A kitchen-sink page shows the dashboard's states in development, and a commit that adds a literal colour to the dashboard is blocked.

### Key Discoveries:

- `src/layouts/Layout.astro:8-16`: `dark` is set per page; the dashboard does not pass it, so it already gets light tokens.
- `src/pages/import.astro:6`: `/import` opts into `dark`, independently of the preset.
- `scripts/smoke.mjs:274-289`: the smoke test needs the user's email in the dashboard HTML.
- `scripts/check-migrations.mjs`: the pattern for a dependency-free check script.
- `src/pages/auth/confirm-email.astro:11`: `import.meta.env.DEV` is already used to tell development from production.

## What We're NOT Doing

- Charge 5: the empty state and saved-set list belong to S-03.
- Moving `/import` or the auth pages to tokens or the light theme.
- Installing a screenshot-testing tool.
- Running the colour check in CI. A commit made with `--no-verify` skips it.
- Taking the preset's grey chart colours.

## Implementation Approach

Apply the library first and repair it, then fix the token values, then rebuild the view on top. The view's markup moves into one component, so the page and the kitchen sink cannot drift apart.

## Critical Implementation Details

- **State sequencing**: run `add card` before the repairs in Phase 1, because every shadcn command can bring back `"use client"` and the `cn` package import.
- **Debug & observability**: every visual phase (1-4) ends with screenshots at 1280 px and 375 px plus the literal-colour count. The count stays at 13 in Phases 1-2, which do not touch the view, and is 0 from Phase 3 on.

## Phase 1: Library

### Overview

Install the rhea components and `Card`, then repair what the apply breaks.

### Changes Required:

#### 1. Preset and Card

**File**: `components.json`, `package.json`, `package-lock.json`, `src/styles/global.css`, `src/components/ui/*`

**Intent**: Bring in the preset and the missing `Card` through shadcn's own commands.

**Contract**: `npx shadcn@4.24.1 apply b27GcrRo -y`, then `npx shadcn@4.24.1 add card`. `components.json` ends with `style: radix-rhea`.

#### 2. Repo-rule repairs

**File**: `src/lib/utils.ts`, `src/components/ui/*`, `package.json`

**Intent**: Return to the repo's conventions after the apply.

**Contract**: `src/lib/utils.ts` is restored to its current content. Components import `cn` from `@/lib/utils`. No file contains `"use client"`. The `cn` and `@radix-ui/react-slot` packages are removed; `shadcn` stays, because its CSS is imported at build time. Changed files are formatted.

#### 3. Details field

**File**: `src/components/import/EditRecordDialog.tsx`

**Intent**: Keep the details field resizable, which the new `Textarea` turns off.

**Contract**: `resize-y` added to that field's `className`.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Unit tests pass: `npm test`
- Production build passes: `npm run build`
- No `"use client"` and no import from `"cn"` remain in `src`

#### Manual Verification:

- `/import` is still dark; loading a file, picking a category, editing a record and the validation error all work
- The details field in the edit dialog can be resized
- Sign-in and sign-up pages are still readable and work

**Implementation Note**: After automated verification passes, pause for manual confirmation before the next phase.

---

## Phase 2: Token Values

### Overview

Record where the values come from and keep the current chart colours.

### Changes Required:

#### 1. Raw preset values

**File**: `context/changes/dashboard-design-system/preset-b27GcrRo.css`

**Intent**: Keep the preset's original values in the repo, so nobody has to fetch or guess them again.

**Contract**: The `:root`, `.dark` and `@theme inline` additions exactly as the CLI wrote them, including the grey chart colours, with the preset code and CLI version at the top.

#### 2. Token source

**File**: `src/styles/global.css`

**Intent**: Restore the chart colours that S-07 needs, and name the source of the values.

**Contract**: `--chart-1` to `--chart-5` return to their current values in `:root` and `.dark`. A comment above `:root` names the preset, the raw-values file and the chart exception.

### Success Criteria:

#### Automated Verification:

- Colour values in `global.css` differ from `preset-b27GcrRo.css` only in the 5 chart colours per theme
- Lint and production build pass: `npm run lint && npm run build`

#### Manual Verification:

- `/import` and the auth pages look the same as after Phase 1

**Implementation Note**: After automated verification passes, pause for manual confirmation before the next phase.

---

## Phase 3: Dashboard

### Overview

Rebuild the view from tokens and shared components (charges 1-3).

### Changes Required:

#### 1. Dashboard card

**File**: `src/components/dashboard/DashboardCard.astro`

**Intent**: Hold the dashboard's content in one place that both the page and the kitchen sink render.

**Contract**: Prop `email?: string`. Uses `Card` with a maximum width from the Tailwind scale. "Importuj CSV" is a link to `/import` with the default `Button` style; "Wyloguj" is an `outline` `Button` that submits the existing POST form to `/api/auth/signout`. Long emails wrap. No `client:*` directive. Polish text is unchanged.

#### 2. Page

**File**: `src/pages/dashboard.astro`

**Intent**: Drop the dark look and render the new component.

**Contract**: Keeps `Layout title="Panel"` without `dark` and passes `user?.email`. `bg-cosmic`, the gradient heading and all literal colours are gone.

### Success Criteria:

#### Automated Verification:

- The literal-colour scan finds 0 matches in `dashboard.astro` and `DashboardCard.astro`, and neither uses `bg-cosmic`
- Lint, type check and production build pass: `npm run lint && npx astro check && npm run build`
- Smoke test passes against a local Supabase: `npm run smoke`
- A 60-character email causes no horizontal scroll at 375 px

#### Manual Verification:

- The dashboard is light and readable at 1280 px and 375 px
- "Importuj CSV" opens `/import` and "Wyloguj" signs out

**Implementation Note**: After automated verification passes, pause for manual confirmation before the next phase.

---

## Phase 4: States

### Overview

Show every dashboard state on one development-only page.

### Changes Required:

#### 1. Kitchen sink

**File**: `src/pages/dev/kitchen-sink.astro`

**Intent**: Make states reviewable side by side, using the real component.

**Contract**: Returns 404 unless `import.meta.env.DEV`. Renders `DashboardCard` with a normal and a 60-character email, the two button variants enabled and disabled, and the N/A reasons as text.

The state matrix:

- **default**: shown, with normal and long email
- **hover**: shown in a screenshot taken with the pointer on each button
- **focus-visible**: shown in a screenshot after tabbing to each button; the ring uses `--ring`
- **disabled**: shown on the kitchen sink; the live dashboard has no disabled control
- **error**: N/A, because sign-out always redirects and the page runs no other action
- **empty**: N/A here, deferred to S-03 with charge 5
- **loading**: N/A, because the page is fully rendered on the server

### Success Criteria:

#### Automated Verification:

- `/dev/kitchen-sink` returns 200 under `npm run dev`
- `/dev/kitchen-sink` returns 404 from the production preview: `npm run build && npm run preview`
- The literal-colour scan finds 0 matches in `kitchen-sink.astro`
- Lint and type check pass: `npm run lint && npx astro check`

#### Manual Verification:

- Default, hover, focus-visible and disabled are clearly different in the 1280 px and 375 px screenshots
- Each N/A reason is still true

**Implementation Note**: After automated verification passes, pause for manual confirmation before the next phase.

---

## Phase 5: Guard

### Overview

Tell the next agent where to look, and block literal colours at commit time (charge 4).

### Changes Required:

#### 1. UI rule

**File**: `CLAUDE.md`, `AGENTS.md`

**Intent**: Name the token source and components, and forbid one-off colours in views.

**Contract**: The same edit in both files, outside the 10x-cli block. It covers: tokens in `src/styles/global.css`; check `src/components/ui/` before creating a component and add missing ones with `npx shadcn@latest add`; no literal colours or arbitrary values in views; the kitchen-sink path; the repairs needed after a shadcn command (`"use client"`, `cn` import). "new-york" becomes "radix-rhea". The Commands and pre-commit notes mention the new check.

#### 2. Colour check

**File**: `scripts/check-ui-literals.mjs`, `package.json`

**Intent**: Fail a commit that puts a literal colour back into a cleaned view.

**Contract**: Takes file paths, prints `file:line` per match and exits 1 if there is any. Uses the `/10x-ui` scan pattern plus `bg-cosmic`. lint-staged runs it for `src/pages/dashboard.astro`, `src/components/dashboard/*.astro` and `src/pages/dev/kitchen-sink.astro`. Later changes add their views to that list.

### Success Criteria:

#### Automated Verification:

- The script exits 0 on the three cleaned paths and 1 on `src/pages/import.astro`
- With `bg-purple-600` staged in `dashboard.astro`, `npx lint-staged` fails; the test edit is then reverted
- `CLAUDE.md` and `AGENTS.md` are still identical, and their 10x-cli block is unchanged
- Lint passes: `npm run lint`

#### Manual Verification:

- The UI rule is short and clear enough to follow without reading this plan

---

## Testing Strategy

### Unit Tests:

- No new unit tests: the repo's Vitest setup covers pure modules only, and this change adds none. Existing tests must stay green.

### Integration Tests:

- `npm run smoke` covers sign-in, the email on the dashboard, the `/import` page and sign-out.

### Manual Testing Steps:

1. Sign in and check the dashboard at 1280 px and 375 px.
2. Tab through both buttons and check the focus ring.
3. Open `/import`, load a CSV, pick a category, edit a record and resize the details field.
4. Sign out, then open `/dashboard` directly and check the redirect to sign-in.

## Performance Considerations

In the scratch build, CSS grew from 46 to 55 KB. Inter adds font files, of which Polish text needs latin and latin-ext (about 131 KB together). The dashboard ships no client JavaScript.

## Migration Notes

No data changes. Rollback is a revert of the change's commits followed by `npm ci`.

## References

- Related research: `context/changes/dashboard-design-system/research.md`
- Check-script pattern: `scripts/check-migrations.mjs`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Library

#### Automated

- [x] 1.1 Lint passes: `npm run lint` — 5fbfd0d
- [x] 1.2 Type check passes: `npx astro check` — 5fbfd0d
- [x] 1.3 Unit tests pass: `npm test` — 5fbfd0d
- [x] 1.4 Production build passes: `npm run build` — 5fbfd0d
- [x] 1.5 No `"use client"` and no import from `"cn"` remain in `src` — 5fbfd0d

#### Manual

- [x] 1.6 `/import` is still dark; loading a file, picking a category, editing a record and the validation error all work — 5fbfd0d
- [x] 1.7 The details field in the edit dialog can be resized — 5fbfd0d
- [x] 1.8 Sign-in and sign-up pages are still readable and work — 5fbfd0d

### Phase 2: Token Values

#### Automated

- [x] 2.1 Colour values in `global.css` differ from `preset-b27GcrRo.css` only in the 5 chart colours per theme — 25ade6d
- [x] 2.2 Lint and production build pass: `npm run lint && npm run build` — 25ade6d

#### Manual

- [x] 2.3 `/import` and the auth pages look the same as after Phase 1 — 25ade6d

### Phase 3: Dashboard

#### Automated

- [x] 3.1 The literal-colour scan finds 0 matches in `dashboard.astro` and `DashboardCard.astro`, and neither uses `bg-cosmic` — b375f35
- [x] 3.2 Lint, type check and production build pass: `npm run lint && npx astro check && npm run build` — b375f35
- [x] 3.3 Smoke test passes against a local Supabase: `npm run smoke` — b375f35
- [x] 3.4 A 60-character email causes no horizontal scroll at 375 px — b375f35

#### Manual

- [x] 3.5 The dashboard is light and readable at 1280 px and 375 px — b375f35
- [x] 3.6 "Importuj CSV" opens `/import` and "Wyloguj" signs out — b375f35

### Phase 4: States

#### Automated

- [x] 4.1 `/dev/kitchen-sink` returns 200 under `npm run dev` — ebe8d90
- [x] 4.2 `/dev/kitchen-sink` returns 404 from the production preview: `npm run build && npm run preview` — ebe8d90
- [x] 4.3 The literal-colour scan finds 0 matches in `kitchen-sink.astro` — ebe8d90
- [x] 4.4 Lint and type check pass: `npm run lint && npx astro check` — ebe8d90

#### Manual

- [x] 4.5 Default, hover, focus-visible and disabled are clearly different in the 1280 px and 375 px screenshots — ebe8d90
- [x] 4.6 Each N/A reason is still true — ebe8d90

### Phase 5: Guard

#### Automated

- [x] 5.1 The script exits 0 on the three cleaned paths and 1 on `src/pages/import.astro` — 567a0aa
- [x] 5.2 With `bg-purple-600` staged in `dashboard.astro`, `npx lint-staged` fails; the test edit is then reverted — 567a0aa
- [x] 5.3 `CLAUDE.md` and `AGENTS.md` are still identical, and their 10x-cli block is unchanged — 567a0aa
- [x] 5.4 Lint passes: `npm run lint` — 567a0aa

#### Manual

- [x] 5.5 The UI rule is short and clear enough to follow without reading this plan — 567a0aa
