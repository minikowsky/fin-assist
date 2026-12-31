<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Import Page Design System

- **Plan**: context/changes/import-design-system/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-31
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 3 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Evidence: the literal guard, the `bg-cosmic` search, lint, type check, unit tests and build were re-run and pass on
`c415891`. `ci` and `smoke` were green on `0fee227`; `c415891` changes only documents. The manual checks were confirmed
by the user and not repeated here.

## Findings

### F1 — The picker can stay locked if a read hangs or throws

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useImportReview.ts:46-57
- **Detail**: `pending` is cleared only after `readBankFile` resolves, and the file input is disabled while pending. If
  `file.arrayBuffer()` never settles (a stalled network or cloud drive), or `importBankFile()` throws unexpectedly, the
  loading message stays until the page is reloaded. Rejected reads are handled, and no input was found that makes the
  parser throw, so this is unlikely.
- **Fix**: Wrap the load in `try/finally` and clear `pending` there when `read === latestRead.current`. This covers a
  throw, not a hang; a hang would need the input to stay enabled, which goes against the plan's contract.
- **Decision**: SKIPPED

### F2 — Focus on the summary is hard to see

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/import/ImportSummaryPanel.tsx:21
- **Detail**: After a load, focus moves to the summary card. Its only cue is `ring-ring/30`, about 1.29:1 on white, so
  a keyboard user with low vision may not see where focus went.
- **Fix**: Use `focus-visible:ring-foreground` instead of `focus-visible:ring-ring/30`.
- **Decision**: SKIPPED

### F3 — A field's edge gets lighter on focus

- **Severity**: OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/ui/input.tsx:10, src/components/ui/select.tsx:31, src/components/ui/textarea.tsx:9
- **Detail**: The resting edge (`--input-edge`) is about 3.2:1 on white, and the focused border (`--ring`) is 2.59:1.
  Focus therefore makes the border lighter, and the faint ring is the only added cue. Changing `--ring` was out of scope
  in the plan, and the manual focus checks passed.
- **Fix**: Queue a follow-up to darken `--ring` in its own change.
  - Strength: One token fixes fields, buttons and links on every view.
  - Tradeoff: The weak cue stays until then.
  - Confidence: MEDIUM — the contrast is computed; the new value still has to be chosen and looked at.
  - Blind spot: The effect on the dashboard and auth pages has not been checked.
- **Decision**: SKIPPED

## Notes

- Harmless extras in the kitchen sink: the "Wczytaj inny plik" state, a "not applicable" list and a wider table section.
- `/dev/kitchen-sink` returns 404 in production, but the build still emits its `ImportStates` script as a public asset.
  It holds only invented, masked data.
