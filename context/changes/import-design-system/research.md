---
date: 2026-12-30T23:38:56+01:00
researcher: Claude (Opus 5.6)
git_commit: 910a214e6cc32b5cdaba91684ea2c7b5b4144416
branch: improvement/ui
repository: fin-assist
topic: "Two-way UI audit of /import against the design tokens and shared components"
tags: [research, ui, design-tokens, shadcn, import, accessibility]
status: complete
last_updated: 2026-12-30
last_updated_by: Claude (Opus 5.6)
---

# Research: import page UI audit

## Research Question

Audit `/import` (`src/pages/import.astro` and `src/components/import/`) in two directions against
`src/styles/global.css` and `src/components/ui`, and write 3-5 charges. Verify five candidate charges. Also check focus,
error and rejected-row states, the first visit, the `<main>` landmark, contrast on white, one mobile width, and what
still needs `bg-cosmic` and the `dark` prop. Light theme only. Preset b27GcrRo is already applied. `Banner.astro` and
`src/lib/import/` are out of scope.

## Summary

- **All five candidates are confirmed.** The first two are merged into charge 1. `window.confirm` was a deliberate
  choice in the original plan, so it is deferred by recommendation, not an accident.
- **One charge was not on the list:** at 375 px, the category and edit controls are off-screen (charge 4).
- **The dark flag and the literals must change together.** With only the flag removed, button labels turn white on white
  and table headers black on dark (seen in the browser).
- **No new shadcn component is required.** `Card` is installed and unused here.
- **The loading problem is rendering, not reading.** Parsing 2,000 rows took 40 ms; drawing them took about 2-3 s with
  production React.
- **Four choices are left for the plan** (see [Open Questions](#open-questions)).

## Charges

### 1. Missing tokens: the page forces the dark theme and paints literals over it

- **Where:** `import.astro:6-7,9,12`, `FilePicker.tsx:39,49`, `ImportSummaryPanel.tsx:15,19,22,29`,
  `RecordsTable.tsx:60-61,93-95,110`, `EditRecordDialog.tsx:37`
- **Should be:** `background`, `foreground`, `card`, `muted`, `muted-foreground`, `border`, `destructive`
  (table [below](#view-to-source)). Income has no token (`RecordsTable.tsx:61`), so one must be added or the colour dropped.
- **User impact:** the user clicks "Importuj CSV" on a light dashboard and lands on a dark blue page, as if in another app.
- **Evidence:** if the literals stayed on a white card, amounts would be unreadable: 1.92:1 for expenses and 1.52:1 for
  income, where 4.5:1 is needed.

### 2. Missing shared component: hand-built panels instead of `Card`

- **Where:** `FilePicker.tsx:39`, `ImportSummaryPanel.tsx:15`, `RecordsTable.tsx:110`, and the details box inside the
  table at `RecordsTable.tsx:93`
- **Should be:** `Card` from `src/components/ui/card.tsx` for the three panels; a plain `bg-muted` box for the details,
  so there is no card inside a card
- **User impact:** panels have a different corner, edge and padding from the dashboard card, and the three do not quite
  match each other (`bg-white/10` twice, `bg-white/5` once).

### 3. Accidental architecture: nothing shows that a file is being loaded

- **Where:** `useImportReview.ts:28-35` keeps no pending state; `FilePicker.tsx:41-48` stays unchanged and enabled
- **Should be:** a pending state from the hook, shown in `FilePicker` with a disabled input and a `role="status"` message
- **User impact:** after choosing a large file the page looks as if nothing happened, then freezes for a few seconds.
- **Evidence:** with a read slowed to 3 s, the page showed the same text as before, an enabled input and no status.
  Timings are [below](#loading).

### 4. Accidental architecture: on a phone, the main task is off-screen

- **Where:** `RecordsTable.tsx:112-121` (`min-w-3xl`, fixed column widths), `CategorySelect.tsx:29` (`w-68`)
- **Should be:** date, title, amount and category reachable at 375 px without sideways scrolling
- **User impact:** on a phone the user sees dates and titles only, and must scroll sideways to find that a category can be set.
- **Evidence:** at 375 px the table is 768 px wide in a 325 px container. "Kwota" starts at 265 px and is cut off,
  "Kategoria" starts at 409 px and "Akcje" at 697 px. The page itself does not overflow.

### 5. Accidental architecture: "load another file" asks through a browser popup (**deferred**)

- **Where:** `FilePicker.tsx:26`
- **Should be:** the app's own `Dialog`, with "Anuluj" and a clearly named destructive action
- **User impact:** the question that protects the user's work looks like a browser message, with generic OK and Cancel buttons.
- **Reason to defer:** it works, and it was chosen on purpose
  (`context/archive/2026-12-20-csv-import-review/plan.md:507`). The warning on leaving the page
  (`useImportReview.ts:52-62`) is a browser popup too and cannot be replaced. See open question 4.

## Detailed Findings

### Source to views

Counts are matches. The first column uses the `/10x-ui` scan, the second the stricter `scripts/check-ui-literals.mjs`.

| File                     | Scan   | Guard  | `components/ui` imports |
| ------------------------ | ------ | ------ | ----------------------- |
| `import.astro`           | 4      | 5      | 0                       |
| `FilePicker.tsx`         | 3      | 3      | 3                       |
| `ImportSummaryPanel.tsx` | 6      | 6      | 0                       |
| `RecordsTable.tsx`       | 8      | 8      | 2                       |
| `EditRecordDialog.tsx`   | 1      | 2      | 5                       |
| `CategorySelect.tsx`     | 0      | 0      | 1                       |
| `ImportReview.tsx`       | 0      | 0      | 0                       |
| **Total**                | **22** | **24** | **11**                  |

The guard's two extra matches are `bg-cosmic` (`import.astro:7`) and `max-h-[calc(100dvh-2rem)]`
(`EditRecordDialog.tsx:83`). The second is not a colour, but it must be replaced or moved before the file can join `lint-staged`.

### View to source

| Literal                                                   | Where                                                  | Should be                                        |
| --------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------ |
| `dark`, `bg-cosmic`, `text-white`                         | `import.astro:6-7`                                     | nothing: `body` already sets the light tokens    |
| `text-purple-300 hover:underline`                         | `import.astro:9`                                       | `Button` `link` style                            |
| `from-blue-200 to-purple-200`, gradient text              | `import.astro:12`                                      | `text-foreground`                                |
| `border-white/10 bg-white/10` or `/5`, `backdrop-blur-xl` | the three panels                                       | `Card`                                           |
| `border-white/10 bg-white/5`                              | `RecordsTable.tsx:93`                                  | `bg-muted`                                       |
| `text-blue-100/80`, `text-white` on numbers               | `ImportSummaryPanel.tsx`, `RecordsTable.tsx:95`        | `text-foreground`                                |
| `text-blue-100/60`, `/50`                                 | `FilePicker.tsx:49`, `RecordsTable.tsx:94`             | `text-muted-foreground`; see contrast on `muted` |
| `text-red-300` on errors                                  | `EditRecordDialog.tsx:37`, `ImportSummaryPanel.tsx:29` | `text-destructive`                               |
| `text-red-300` on expenses                                | `RecordsTable.tsx:60`                                  | see open question 1                              |
| `text-emerald-300` on income                              | `RecordsTable.tsx:61`                                  | no token exists, see open question 1             |

### Contrast in the light theme

Computed in Chromium from the `:root` values. WCAG AA asks for 4.5 for text of this size.

| Text                            | On card | On row hover (`muted/50`) | On `muted`         |
| ------------------------------- | ------- | ------------------------- | ------------------ |
| `destructive`                   | 4.77    | 4.57                      | 4.38 **below**     |
| `muted-foreground`              | 4.74    | 4.54                      | 4.35 **below**     |
| `emerald-700` (possible income) | 5.36    | 5.14                      | 4.92               |
| `emerald-600`                   | 3.65    | 3.50                      | 3.35 **all below** |
| `chart-2` (existing teal)       | 3.67    | 3.52                      | 3.37 **all below** |

- `destructive` and `muted-foreground` pass on the card and on a hovered row, but not on a solid `bg-muted` box. The
  "Szczegóły transakcji" label (`RecordsTable.tsx:94`) therefore needs `text-foreground`, or a `bg-muted/50` box.
- The placeholder on the `Input` fill is 4.24. The "?" of an uncategorised row uses that style (`select.tsx:31`).
- Colour is not the only sign of an expense: the minus is always printed. Income has no plus sign.

### Loading

Time from choosing a file to the table being painted, in headless Chromium on this machine. Synthetic one-line records.

| Rows  | Production React, 3 runs | Development build |
| ----- | ------------------------ | ----------------- |
| 100   | 259-334 ms               | not measured      |
| 500   | 913-1184 ms              | not measured      |
| 2,000 | 1819-2818 ms             | 5817 and 6475 ms  |

- `importBankFile()` alone took 40 ms for 2,000 rows (one run, development build), and one render task blocked the page
  for 5,760 ms. So the wait is React drawing the rows.
- **Consequence for the plan** (inferred, not tried): a pending state set just before that render may never be painted.
  It has to reach the screen first, for example by waiting a frame before `dispatch`.
- Making the table faster (paging or virtual rows) is a separate change.

### Focus

Checked with the Tab key, in the dark theme:

| Control                                        | Focus style today              |
| ---------------------------------------------- | ------------------------------ |
| "Wróć do panelu" link, row toggle              | browser outline (`auto`, 1 px) |
| "Wczytaj inny plik", category select, "Edytuj" | design-system ring             |

- The row toggle (`RecordsTable.tsx:44-55`) is visible on focus but does not match its neighbours. It is 20 px high.
- **Focus is lost when the view swaps** (read from the code): loading a file removes the file input, and "Wczytaj inny
  plik" removes itself. Nothing in `ImportReview.tsx` or the hook moves focus afterwards.
- `EditRecordDialog.tsx:67-72` does not move focus to the first wrong field after a failed save. Closing the dialog
  does return focus to the row's "Edytuj" button (`:84-88`, read from the code).

### Error and rejected-row states

- **Whole-file error:** the message is shown in `role="alert"` (`FilePicker.tsx:52`), but the input gets no
  `aria-invalid`, and its `aria-describedby` points only at the hint.
- **No valid rows:** the error appears, followed by a summary that says "Liczba transakcji: 0, Bez kategorii (?): 0".
  Only the list of rejected rows is useful there.
- **Rejected rows:** all of the text is red, so in a mixed file the skipped rows stand out more than the imported ones.
  On mobile the list is cut at `max-h-48` in the middle of a line.
- **Edit dialog:** field errors are linked correctly (`aria-invalid` and `aria-describedby`). Only the colour is a literal.
- **After a successful load** nothing is announced to a screen reader: the summary is a plain `<section>`.

### First visit and entry

- **Logged out:** redirect to `/auth/signin?next=%2Fimport`. Correct.
- **No file yet:** the picker card is the whole page, and the heading and hint explain it. That is a sufficient empty state.
  The empty alert `<div>` still takes up a gap at the bottom of the card.
- **File button text** ("Choose File", "No file chosen") comes from the browser, not the app.
- **No `<main>`:** confirmed, 0 on the page (`import.astro:7`). The dashboard has one (`dashboard.astro:9`).

### What still needs `bg-cosmic` and the `dark` prop

In `src`, `/import` is the only user of both:

| Item                    | Defined at                | Used by                             | After this change                              |
| ----------------------- | ------------------------- | ----------------------------------- | ---------------------------------------------- |
| `bg-cosmic`             | `global.css` (`@utility`) | `import.astro:7`                    | can be deleted; keep it in the guard's pattern |
| `dark` prop on `Layout` | `Layout.astro:8-9`        | `import.astro:6`                    | can be deleted                                 |
| `dark:scheme-dark`      | -                         | `EditRecordDialog.tsx:101`          | can be deleted, or kept for a future dark mode |
| `.dark` token values    | `global.css`              | `dark:` variants in `components/ui` | keep: part of the preset                       |

### The 7 states

| State         | Today                                                                    |
| ------------- | ------------------------------------------------------------------------ |
| default       | literals (charges 1 and 2)                                               |
| hover         | table rows and buttons follow tokens; the back link underlines           |
| focus-visible | mixed, see above                                                         |
| disabled      | none; needed for the picker while a file loads (charge 3)                |
| error         | file error, no valid rows, rejected rows, dialog field errors: all exist |
| empty         | the picker is the empty state                                            |
| loading       | none (charge 3)                                                          |

## Code References

- `src/components/dashboard/DashboardCard.astro`: the `Card` pattern to copy
- `src/components/import/RecordsTable.tsx:21-22`: rows are memoized and need stable callbacks
- `src/pages/dev/kitchen-sink.astro`: where the states must be shown; it has no import section yet
- `package.json:71`: the `lint-staged` list the import files must join

## Architecture Insights

- `ServerError` is shared with the auth forms and already uses `text-destructive`. It needs no change here.
- `ImportSummaryPanel`, `RecordsTable` and `EditRecordDialog` take plain props, so the kitchen sink can render the real
  components with sample data. `FilePicker` can too, once "loading" is a prop.
- When `/import` moves to tokens, line 11 of both `CLAUDE.md` and `AGENTS.md` must stop listing it as an exception.

## Historical Context (from prior changes)

- `context/archive/2026-12-20-csv-import-review/plan.md:514` requires "a visual difference between negative and
  positive" amounts. The minus sign alone may not meet that, so open question 1 should keep some visible difference.
- `context/changes/dashboard-design-system/follow-ups/review-fixes.md` (F3) assigns this change a fix: give `Input`,
  `Select` and `Textarea` a visible edge, aiming for 3:1. The auth audit measured the light `Input` fill at 1.12:1
  against a card. **Done in phase 1** (`8a0acb4`): the three controls use `border-input-edge`, about 3.2:1 on white.
- `context/changes/auth-design-system/research.md:220` kept `bg-cosmic` only for `/import`.

## Related Research

- `context/changes/auth-design-system/research.md`
- `context/changes/dashboard-design-system/research.md`

## Open Questions

1. **How should amounts look?** Recommendation: expenses in the normal text colour and income in green, through one new
   token (for example `--income`, with the `emerald-700` value, 5.36:1). Most rows are expenses, and red would make them
   look like errors. Alternative: no new token, with income shown by a plus sign and bolder text.
2. **How should the table work on a phone (charge 4)?** Recommendation: include it, by restyling the same rows below `sm`
   instead of drawing a second list, which would add to the render time. Not tried yet. It could be a separate change.
3. **Fix the field edges here (follow-up F3)?** Recommendation: yes, at the shared components or token, but it also
   changes the auth pages, so they need a new look in the kitchen sink.
4. **Replace `window.confirm` (charge 5)?** Recommendation: defer. **Decided in the plan: deferred**,
   for the reason under charge 5.

Not checked: Firefox and Safari, a real screen reader, a real phone, and focus after a load with a real file picker.
Screenshots were taken at 1280 and 375 px and are not stored in the repo.
