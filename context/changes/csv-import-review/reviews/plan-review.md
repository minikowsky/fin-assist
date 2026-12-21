<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Import a bank CSV and review every record

- **Plan**: context/changes/csv-import-review/plan.md
- **Mode**: Deep (verification run inline, no sub-agent)
- **Date**: 2026-12-21
- **Verdict**: REVISE → SOUND after triage (all 7 findings fixed in the plan, 2026-12-21)
- **Findings**: 0 critical, 3 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | WARNING |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding

11/11 paths ✓ (auth-errors.ts, middleware.ts, dashboard.astro, global.css, Layout.astro, smoke.mjs, ci.yml, deployment-plan.md, ServerError.tsx, components.json, sample CSV). 8/8 line references ✓ (`middleware.ts:4`, `Layout.astro:14`, `global.css:4,41`, `smoke.mjs:38-49,182-186,259-278`, `deployment-plan.md:164,242`). Tooling ✓: vitest 5.1.2 peer `vite ^6.4 || ^7 || ^8`, single vite 8.3.0, `@types/node` hoisted, `allowImportingTsExtensions` in astro base tsconfig, `TextDecoder("windows-1250")` works in Node 22.14. Sample claims re-run with a simulation of the plan's rules ✓: 94 records × 12 fields; 8 `+` / 85 `-`; title sources 69/18/6; 0 runs of 6+ digits after masking; all 21 masking-table rows match the stated rules; idempotent on every cell; line-3 description exact. Brief↔plan ✓. Progress↔Phase ✓ (7/7, 7/7, 13/13, 6/6). No `lessons.md` or `contract-surfaces.md` in the repo.

## Findings

### F1: Hyphen-separated numbers are never masked

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM: real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 2 §2 Masking; Open Risks (brief)
- **Detail**: The rule "`-`, `:`, `.` and `,` never join groups" keeps dates and postcodes readable. It also leaves `600-700-800` (phone) and `1234-5678-9012-3456` (card) fully visible; both were confirmed by simulation. The bank's own fields are contiguous, so the sample is safe. The gap shows up in user-typed edits, and these descriptions go to the AI in S-05. Open Risks lists only false positives ("may hide a harmless number"). Manual check 3.9 ("a typed 9-digit phone number is masked") passes only for contiguous or space-separated input.
- **Fix A ⭐ Recommended**: Record the false negative as an accepted risk in Open Risks, the brief and the Phase 4 PRD note, and name the space-separated form in check 3.9.
  - Strength: Zero code. The bank export never uses hyphenated numbers (sample, research §2).
  - Tradeoff: A user who types `600-700-800` in an edit stores it unmasked.
  - Confidence: HIGH: simulation shows every sample cell is covered.
  - Blind spot: Whether real exports have hyphenated references in `Tytuł` is unverified (the `BANK_CSV_PATH` check would show it only as a count).
- **Fix B**: Join groups across a single `-` unless the chain matches a date (`\d{4}-\d{2}-\d{2}`, `\d{2}-\d{2}-\d{4}`) or a postcode (`\d{2}-\d{3}`).
  - Strength: Closes the phone and card gap in edits.
  - Tradeoff: More rule surface, new table rows, and a risk of masking other hyphenated ids (`PIT-28` stays safe; order numbers may not).
  - Confidence: MED: untested against real exports.
  - Blind spot: Idempotency of the extended rule is unproven.
- **Decision**: FIXED (Fix A)

### F2: The 1 MB cap runs after the whole file is read into memory

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW: quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 3 §6 `useImportReview.loadFile`; Phase 1 §6 check 1
- **Detail**: `loadFile` calls `file.arrayBuffer()`, and only then does `checkBankFile` compare the byte length. Picking a multi-GB file by mistake ("All files" in the picker) loads all of it into the tab before it is rejected.
- **Fix**: In `loadFile`, return `too_large` when `file.size > 1_048_576`, before `arrayBuffer()`. Keep the byte check in `checkBankFile` for tests and non-browser callers.
- **Decision**: FIXED

### F3: "Data waluty and Saldo stay readable inside the description" is false

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW: quick decision; fix is obvious and narrowly scoped
- **Dimension**: End-State Alignment
- **Location**: What We're NOT Doing (last-but-one bullet); Phase 4 §3 PRD note
- **Detail**: The description is `[type, ...cells[6+]]`. `Data waluty` (cell 1) and `Saldo po transakcji` (cell 5) are not in it; the Phase 2 line-3 expected description confirms this. Only `Oryginalna kwota operacji` (a fragment) stays readable. An implementer who follows the NOT-doing text would add them and break the line-3 test. The PRD note also leaves out that these two columns are dropped.
- **Fix**: Reword the bullet: "`Data waluty` and `Saldo po transakcji` are dropped; `Oryginalna kwota operacji` stays readable inside the description." Add "`Data waluty` and `Saldo po transakcji` are not imported" to the PRD note list.
- **Decision**: FIXED

### F4: A 0-byte file gets `wrong_format`, not `empty`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW: quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §6 check order; Desired End State ("an empty file")
- **Detail**: The header check (4) runs before the zero-rows check (5), so a 0-byte file, which has no header, returns `wrong_format`. The tests cover only "header only → `empty`". The plan never decides the 0-byte case.
- **Fix**: Add "no records at all (0 bytes or blank lines only) → `empty`" before check 4, plus a test row.
- **Decision**: FIXED

### F5: Title source counts can't be tested through `deriveTitle(): string`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW: quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 §3 Title; §7 `title.test.ts`
- **Detail**: The test asserts 69/18/6 per rule, but the signature returns only the text. The test would have to re-implement the rule detection.
- **Fix**: Make `deriveTitle` return `{ text, source: "location" | "counterparty" | "type" }`; the mapper uses `.text`.
- **Decision**: FIXED

### F6: `ImportSummary` names both a type and a component

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW: quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 §1 (`src/types.ts`); Phase 3 §7 (`ImportSummary.tsx`)
- **Detail**: The component file must import the `ImportSummary` type and export an `ImportSummary` function, which TypeScript rejects ("Import declaration conflicts with local declaration"). `ImportReview.tsx` would hit the same clash.
- **Fix**: Name the component `ImportSummaryPanel` (file `ImportSummaryPanel.tsx`).
- **Decision**: FIXED

### F7: The review-state contract leaves three shapes open

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW: quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 §6 Review state
- **Detail**: (a) The `ReviewState` shape is undefined, and so is whether the file error lives in the reducer or the hook. (b) "Rejecting an unknown name" in `setCategory` doesn't say whether it is a no-op or a throw. (c) The `validateRecordEdit(input)` input type is unstated: raw strings, or a `RecordEdit` with grosze already parsed.
- **Fix**: State `ReviewState = { summary: ImportSummary | null }` (the error stays in the hook), "unknown category → state unchanged", and `validateRecordEdit({ date, title, amountText, description }: strings) → { errors, edit?: RecordEdit }`.
- **Decision**: FIXED
