<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Import a bank CSV and review every record

- **Plan**: context/changes/csv-import-review/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-22
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 3 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | WARNING |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Success criteria evidence

- Run on 2026-12-22 at `57eb2a3`: `npm test` (122 passed, 1 skipped), `npm run lint`, `npx astro check` (0 errors), `npm run build`, `npm ls vite` (only 8.3.0). All pass.
- `npm run smoke` against a local preview and the local Supabase: all steps pass, including both `/import` steps.
- PR #21: `ci` and `smoke` are green.
- The skipped test is the real-export check (`BANK_CSV_PATH`). The review had no real export, so 1.7 and 2.7 rest on the user's own run.
- Phase 3 browser checks (3.6–3.13) and the production checks (4.4–4.6) are ticked and were not repeated. `deployment-plan.md` records the 4.4 and 4.5 results.

## Findings

### F1 — Masking is not idempotent when a lone digit sits between two numbers

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: src/lib/import/mask.ts:34
- **Detail**: The plan, CLAUDE.md and the comment in `mask.ts` all require idempotency, because the mask is re-applied on every edit. A one-digit group never joins the number before it, but it can start a new token. Once masked, that token has more than one digit and joins the number before it on the next pass. `ul. Długa 12 3 600700800` becomes `ul. Długa 12 36******00`, then `ul. Długa 12********00` after any later save, even one that changed only the date. Random input broke the rule in 374 of 1,000,000 strings. Nothing leaked: no output held 6 digits in a row. The tests check only the table inputs and fixture cells, which don't contain this shape.
- **Fix A ⭐ Recommended**: Repeat the masking pass until the text stops changing.
  - Strength: Never masks less than today; 0 failures in 500,000 random strings, and the fixture output is identical.
  - Tradeoff: Such text is over-masked at once (the house number above is swallowed), instead of on the second save.
  - Confidence: HIGH — tested outside the repo.
  - Blind spot: None significant.
- **Fix B**: Require at least 2 digits in the previous group too before joining.
  - Strength: Keeps nearby short numbers readable (`ul. Długa 12 3 60*****00`); also 0 failures in 500,000, same fixture output.
  - Tradeoff: Masks less: `1 23456` (6 digits) would stay visible, and `PL6 1090 …` would keep `PL6`.
  - Confidence: HIGH — tested outside the repo.
  - Blind spot: How often real exports hold a 6-digit number with a lone first digit.
- **Decision**: FIXED via Fix A

### F2 — Three reference numbers in the public sample look un-anonymized

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/import/**fixtures**/pko-sample.csv:21,54,56 (and the same lines in context/foundation/test_anonymized_data.csv)
- **Detail**: The repository is public and this branch is pushed. Other long numbers in the sample follow placeholder patterns such as `000000123456789`, except an 8-digit number (line 21, title of a transfer to NETIA) and two 17-digit numbers (lines 54 and 56, mobile payment references). They look like real values missed during anonymization; only the user can confirm. `61600636` (line 22) also differs, but it is part of a merchant name and a planned test case.
- **Fix**: Replace the three numbers with same-length placeholders in both files, using a byte-safe command so the Windows-1250 encoding survives.
  - Strength: Removes them from the current files; no test depends on these values.
  - Tradeoff: They stay in the pushed history (from `50a42b0`) and in PR #21. Removing them there means rewriting the branch, and GitHub may still keep the old commits.
  - Confidence: MED — the pattern mismatch is certain, but whether the values are real is not.
  - Blind spot: Names, merchants and amounts were not judged; the user knows which are real.
- **Decision**: FIXED in both files, and removed from the branch history by a rewrite on 2026-12-23 (commit hashes in the docs updated to match)

### F3 — Phone numbers typed with non-breaking spaces or dots are not masked

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/import/mask.ts:34
- **Detail**: Groups join only across one ordinary space. `600 700 800` with non-breaking spaces, common in text copied from web pages, stays fully visible, and so do `600.700.800` and numbers split by double spaces or tabs. The PRD note and the plan accept a gap only for `-`, while the edit dialog promises that numbers of 6 or more digits are masked. `parseAmountInput` already handles non-breaking spaces. Only text typed or pasted in an edit is known to be affected, but S-03 will store it and S-05 will send it to the AI model.
- **Fix**: Let groups also join across one non-breaking space (U+00A0 or U+202F), strip those in `maskToken`, add tests, and list the remaining separators in the PRD note.
  - Strength: Closes the likeliest paste case and makes the PRD note accurate.
  - Tradeoff: Dots stay unmasked on purpose, because joining across them would mask dates and amounts.
  - Confidence: HIGH — a small change to one condition and one replace.
  - Blind spot: Whether the bank's own export ever contains non-breaking spaces.
- **Decision**: FIXED

### F4 — A picked category cannot be set back to `?`

- **Severity**: 👁 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: src/components/import/CategorySelect.tsx:21
- **Detail**: The reducer supports `setCategory(id, null)` and tests it, but the picker offers no `?` option, so that path is unreachable. After a wrong pick the user can only choose another category or reload the file and lose the review. The plan never asked for the option explicitly.
- **Fix**: Add a `?` item at the top of the list that maps to `null`.
  - Strength: Uses reducer logic that already exists.
  - Tradeoff: Radix does not allow an empty item value, so it needs a sentinel value mapped to `null`.
  - Confidence: HIGH — contained in one component.
  - Blind spot: S-03 may require every `?` to be resolved before saving, which lowers the value.
- **Decision**: DISMISSED: the current state is fine; the goal is to fill every category, and S-03 saves a set only once no record has `?` (user)

### F5 — The holds notice is ungrammatical for most counts

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/import/ImportSummaryPanel.tsx:26
- **Detail**: `Pominięto {n} blokad` is wrong for 1 (`1 blokadę`) and 2–4 (`2 blokady`). The plan specified this text, so the flaw is in the plan.
- **Fix**: Use a count-neutral form like the panel's other lines: `Pominięte blokady: {n} (transakcje oczekujące, pojawią się w kolejnym wyciągu)`.
- **Decision**: FIXED

### F6 — Two deviations are not recorded in the plan

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: context/changes/csv-import-review/plan.md:605
- **Detail**: (1) S-02 was deployed by hand from the PR branch before merging, while the plan says merge first and let Workers Builds deploy. `deployment-plan.md` records this, but the plan does not. The merge will create a new version that still has to be recorded as the rollback target. (2) `description` was renamed to `details` across the PRD, roadmap and shape notes; the plan called only for the PRD guardrail note. Both are harmless.
- **Fix**: Add a short dated addendum to the plan covering both, including the step to record the new version after the merge.
- **Decision**: SKIPPED
