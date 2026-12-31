# Import Page Design System Implementation Plan

## Overview

Move `/import` from its forced dark look to the light tokens and `Card`, like the dashboard. Also fix what the audit found: no loading message, lost focus, and a table that hides its main controls on a phone.

## Current State Analysis

- `import.astro` sets `dark` and `bg-cosmic`; the page and island hold 24 literals (guard count) and hand-built panels.
- Reading 2,000 rows takes about 40 ms, but drawing them blocks the page for 2-3 s, with nothing on screen to say so.
- After a load or a reset, the focused control is removed and focus is lost.
- At 375 px the table is 768 px wide, so "Kategoria" and "Akcje" are off-screen.
- `Input`, `Select` and `Textarea` have a transparent border. Follow-up F3 assigns that fix to this change.

## Desired End State

Going from the dashboard to `/import` looks like one site. A load shows a message at once, focus always lands somewhere useful, and a category can be set at 375 px without sideways scrolling. Every state is visible in `/dev/kitchen-sink`, and literal colours are blocked on commit.

### Key Discoveries:

- The dark flag and the literals must change together: either one alone gives unreadable text.
- `--input` (1.26:1) and `--ring` (2.59:1) both miss 3:1 on white, so the field edge needs its own token.
- `RecordsTable.tsx:21`: rows are memoized and need stable callbacks.
- `/import` is the only user of `bg-cosmic` and of the `dark` prop on `Layout`.

## Decisions

- **Amounts:** income is green through a new `--income` token; expenses use the normal text colour.
- **Phone:** restack the same rows below `sm`; no second list.
- **Field edges:** fixed in the shared components, so the auth pages change too.
- **Rejected rows:** the whole block stays red, now with `text-destructive`.
- **Popup (charge 5):** deferred; `window.confirm` stays.

## What We're NOT Doing

- Replacing `window.confirm`, or changing `Banner.astro` or `src/lib/import/`.
- Changing the rejected-row content: the zero counts and the scrolling list stay.
- Making the table draw faster (paging or virtual rows).
- Restacking between `sm` and the table's 768 px minimum width: sideways scrolling stays there.
- Re-applying the preset, changing `--ring`, or adding a dark mode or a test tool.

## Implementation Approach

Tokens first, then the look in one commit, then behaviour, then the untried phone layout on its own, then states and guard.

## Critical Implementation Details

- **Loading:** a pending state set just before the rows are drawn may never be painted. Wait for a paint before `dispatch`, with a timer fallback because animation frames stop in a hidden tab. Repeat the `latestRead` check after the wait.
- **Focus:** move it from `ImportReview` or the hook, only after a user action. The display components must not take focus on mount, or the kitchen sink will jump.
- **Table semantics:** changing `display` on table elements can remove their roles in some browsers, so set the roles explicitly.

## Phase 1: Tokens and Field Edges

### Overview

Add the two missing tokens and make fields recognisable everywhere.

### Changes Required:

#### 1. Tokens

**File**: `src/styles/global.css`

**Intent**: Add an income colour and a field edge, with a comment saying they are additions to the preset.

**Contract**: `--income`: `oklch(0.508 0.118 165.612)` light, `oklch(0.765 0.177 163.223)` dark. `--input-edge`: `oklch(0.65 0 0)` light (about 3.2:1 on white), `oklch(0.55 0 0)` dark. Both are published in `@theme inline` as `--color-*`.

#### 2. Shared fields

**File**: `src/components/ui/input.tsx`, `src/components/ui/select.tsx`, `src/components/ui/textarea.tsx`

**Intent**: Give the three controls a visible edge.

**Contract**: `border-transparent` becomes `border-input-edge`. The focus and invalid borders still win.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Type check passes: `npx astro check`

#### Manual Verification:

- Fields on the sign-in, sign-up and confirm-email pages have a clear edge
- Focused and invalid fields are still easy to tell from normal ones

---

## Phase 2: Light Import Page

### Overview

Replace the look in one commit, so no step leaves unreadable text.

### Changes Required:

#### 1. Page

**File**: `src/pages/import.astro`

**Intent**: Use the light page and add the missing landmark.

**Contract**: No `dark` prop. The wrapper is `<main>`. The back link uses the `Button` link style, and the heading uses normal text colour.

#### 2. Panels

**File**: `src/components/import/FilePicker.tsx`, `ImportSummaryPanel.tsx`, `RecordsTable.tsx`

**Intent**: Replace the three hand-built panels with `Card` and the literals with tokens.

**Contract**: The rejected block is `text-destructive`. Positive amounts are `text-income`; the rest have no colour class. The details box is `bg-muted` with `text-foreground`, not a nested card. The row toggle gets the same focus ring as its neighbours.

#### 3. Dialog and category select

**File**: `src/components/import/EditRecordDialog.tsx`, `CategorySelect.tsx`, `src/components/ui/dialog.tsx`

**Intent**: Remove the last literals, and make the "?" of an uncategorised row readable (4.24:1 today).

**Contract**: Field errors use `text-destructive`. The maximum height and scrolling move into `DialogContent`. `dark:scheme-dark` is removed. The "?" uses `text-foreground`.

#### 4. Clean-up

**File**: `src/layouts/Layout.astro`, `src/styles/global.css`

**Intent**: Delete what nothing uses any more.

**Contract**: The `dark` prop and the `bg-cosmic` utility are gone. The `.dark` token values stay, and so does the guard's `bg-cosmic` pattern.

### Success Criteria:

#### Automated Verification:

- No literals: `node scripts/check-ui-literals.mjs src/pages/import.astro src/components/import/*`
- `bg-cosmic` appears in `src` nowhere: `! grep -rn bg-cosmic src`
- Lint, type check, unit tests and build pass

#### Manual Verification:

- `/import` matches the dashboard at 1280 px and 375 px, before and after loading a file
- Income is green, expenses are normal text, and rejected rows are red
- The category list and the edit dialog are light and readable

---

## Phase 3: Loading and Focus

### Overview

Show that work is happening, and keep keyboard and screen reader users in place.

### Changes Required:

#### 1. Pending state

**File**: `src/components/hooks/useImportReview.ts`

**Intent**: Tell the page that a file is loading, and let that reach the screen before the rows are drawn.

**Contract**: Returns `pending: boolean`. It is true from file choice until the result is applied, and is cleared on success, error and reset.

#### 2. Picker

**File**: `src/components/import/FilePicker.tsx`

**Intent**: Show loading, and link a file error to the field.

**Contract**: New `pending` prop: input disabled, "Wczytywanie pliku…" in an always-mounted `role="status"`. On error the input has `aria-invalid`, and `aria-describedby` names both the hint and the error. An empty alert leaves no gap.

#### 3. Focus moves

**File**: `src/components/import/ImportReview.tsx`, `ImportSummaryPanel.tsx`, `EditRecordDialog.tsx`

**Intent**: Put focus on the next useful thing whenever the focused control disappears.

**Contract**: After a load, focus goes to the summary (`tabIndex={-1}`); after a reset or a file error, to the file input; after a failed save, to the first invalid field.

### Success Criteria:

#### Automated Verification:

- Lint, type check, unit tests and build pass

#### Manual Verification:

- With a file of about 2,000 rows, the loading message appears before the page freezes
- A bad file shows its error, and the same file can be chosen again
- Using only the keyboard, focus is correct after a load, a reset, a file error and a failed save
- A load started just before switching tabs still finishes

---

## Phase 4: Phone Layout

### Overview

Make the main task reachable at 375 px with the same row elements.

### Changes Required:

#### 1. Rows

**File**: `src/components/import/RecordsTable.tsx`, `CategorySelect.tsx`

**Intent**: Below `sm`, each row wraps: date, title and amount first, then category and edit. From `sm` up nothing changes.

**Contract**: Classes only, with no second list and no width check in JavaScript. The minimum width and fixed columns apply from `sm`. The header is visually hidden below `sm`, table roles are explicit, and the select fills its cell.

### Success Criteria:

#### Automated Verification:

- No literals in the import files, using the Phase 2 command
- Lint, type check and build pass

#### Manual Verification:

- At 375 px, date, title, amount, category and edit are visible without sideways scrolling
- Long titles, open details and the category list work at 375 px
- The browser's accessibility tree still shows a table with rows, headers and cells at 375 px
- The desktop table is unchanged, and 2,000 rows do not load noticeably slower than after Phase 3

**If it fails**: if roles or load time cannot be kept, stop, revert this phase and defer charge 4.

---

## Phase 5: States and Guard

### Overview

Show every state, and stop the literals from coming back.

### Changes Required:

#### 1. Kitchen sink

**File**: `src/pages/dev/kitchen-sink.astro`, `src/components/dev/ImportStates.tsx` (new), `FilePicker.tsx`, `EditRecordDialog.tsx`

**Intent**: Show the real import components in all 7 states with invented data.

**Contract**: Picker: default, loading/disabled, error. Summary: normal, mixed with rejected rows, no valid rows. Table: income, expense, zero, long title, uncategorised, with a live edit dialog. Dialog fields with errors are shown inline, which needs the fields split from the dialog. An id prefix prevents repeated ids. "Empty" is the default picker.

#### 2. Guard and rules

**File**: `package.json`, `CLAUDE.md`, `AGENTS.md`

**Intent**: Put the import files under the commit check, and stop naming `/import` as an exception.

**Contract**: The `lint-staged` glob gains `src/pages/import.astro` and `src/components/import/*`. The rule in both documents names only `Banner.astro`, and mentions `--income` for positive amounts.

#### 3. Records

**File**: `context/changes/import-design-system/research.md`, `context/changes/dashboard-design-system/follow-ups/review-fixes.md`

**Intent**: Keep the audit trail correct.

**Contract**: F3 is marked done here. Charge 5 stays marked deferred with its reason.

### Success Criteria:

#### Automated Verification:

- No literals in the import files, `src/components/dev/*` and the kitchen sink
- Lint, type check, unit tests and build pass
- `ci` and `smoke` are green on the pull request

#### Manual Verification:

- The kitchen sink shows every import state at 1280 px and 375 px
- Hover and focus-visible are clear on every import control
- A trial commit with `text-red-300` in an import file is blocked

---

## Testing Strategy

- **Unit tests:** no new ones. The repo tests only pure modules, and `src/lib/import/` does not change.
- **By hand:** use the committed fixture for normal checks and an invented file of about 2,000 rows for loading. Pause for your check after every phase.

## Performance Considerations

Loading gets one extra painted frame. The number of row elements must not grow, and memoized rows keep their stable callbacks.

## Migration Notes

No data changes. Reverting the commits restores the old page.

## References

- Research: `context/changes/import-design-system/research.md`
- Pattern: `src/components/dashboard/DashboardCard.astro`, `src/components/dev/AuthStates.tsx`
- Follow-up F3: `context/changes/dashboard-design-system/follow-ups/review-fixes.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Tokens and Field Edges

#### Automated

- [x] 1.1 Lint passes: `npm run lint` — 8a0acb4
- [x] 1.2 Type check passes: `npx astro check` — 8a0acb4

#### Manual

- [x] 1.3 Fields on the sign-in, sign-up and confirm-email pages have a clear edge — 8a0acb4
- [x] 1.4 Focused and invalid fields are still easy to tell from normal ones — 8a0acb4

### Phase 2: Light Import Page

#### Automated

- [x] 2.1 No literals: `node scripts/check-ui-literals.mjs src/pages/import.astro src/components/import/*` — 49053d9
- [x] 2.2 `bg-cosmic` appears in `src` nowhere: `! grep -rn bg-cosmic src` — 49053d9
- [x] 2.3 Lint, type check, unit tests and build pass — 49053d9

#### Manual

- [x] 2.4 `/import` matches the dashboard at 1280 px and 375 px, before and after loading a file — 49053d9
- [x] 2.5 Income is green, expenses are normal text, and rejected rows are red — 49053d9
- [x] 2.6 The category list and the edit dialog are light and readable — 49053d9

### Phase 3: Loading and Focus

#### Automated

- [x] 3.1 Lint, type check, unit tests and build pass — 77a8cb3

#### Manual

- [x] 3.2 With a file of about 2,000 rows, the loading message appears before the page freezes — 77a8cb3
- [x] 3.3 A bad file shows its error, and the same file can be chosen again — 77a8cb3
- [x] 3.4 Using only the keyboard, focus is correct after a load, a reset, a file error and a failed save — 77a8cb3
- [x] 3.5 A load started just before switching tabs still finishes — 77a8cb3

### Phase 4: Phone Layout

#### Automated

- [x] 4.1 No literals in the import files, using the Phase 2 command — 416afa3
- [x] 4.2 Lint, type check and build pass — 416afa3

#### Manual

- [x] 4.3 At 375 px, date, title, amount, category and edit are visible without sideways scrolling — 416afa3
- [x] 4.4 Long titles, open details and the category list work at 375 px — 416afa3
- [x] 4.5 The browser's accessibility tree still shows a table with rows, headers and cells at 375 px — 416afa3
- [x] 4.6 The desktop table is unchanged, and 2,000 rows do not load noticeably slower than after Phase 3 — 416afa3

### Phase 5: States and Guard

#### Automated

- [x] 5.1 No literals in the import files, `src/components/dev/*` and the kitchen sink — 0fee227
- [x] 5.2 Lint, type check, unit tests and build pass — 0fee227
- [x] 5.3 `ci` and `smoke` are green on the pull request — 0fee227

#### Manual

- [x] 5.4 The kitchen sink shows every import state at 1280 px and 375 px — 0fee227
- [x] 5.5 Hover and focus-visible are clear on every import control — 0fee227
- [x] 5.6 A trial commit with `text-red-300` in an import file is blocked — 0fee227
