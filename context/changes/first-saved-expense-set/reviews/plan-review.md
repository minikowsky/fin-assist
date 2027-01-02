<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Save a Reviewed Import as a Named Expense Set (S-03)

- **Plan**: `context/changes/first-saved-expense-set/plan.md`
- **Mode**: Deep (checked inline, no sub-agent)
- **Date**: 2026-12-31
- **Verdict**: REVISE (SOUND after triage on 2027-01-02)
- **Findings**: 0 critical, 3 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | WARNING |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding

6/6 paths ✓, symbols ✓, brief↔plan ✓, Progress↔phases ✓

## Findings

### F1 — Editing after a lost response leads to a false "name taken"

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: End-State Alignment
- **Location**: Critical Implementation Details; Phase 4; Open Risks
- **Detail**: The set is stored, but the response is lost. The user fixes one category and retries with the same name. The edit creates a new id, so the server answers `name_taken`, and the user has no hint that the older version was saved. They can't delete it until S-09. Open Risks covers only a changed name. The message also differs: Phase 4 says "trying again is safe", while Open Risks says it asks for a retry without changes.
- **Fix A ⭐ Recommended**: Explain it in the messages. After an attempt with an unknown result, `name_taken` says the set may already be saved and links to the dashboard in a new tab. The failure message always asks for a retry without changes.
  - Strength: Small; the user can find out what happened.
  - Tradeoff: An outdated or second set can still be stored.
  - Confidence: HIGH — only needs a flag in the save hook.
  - Blind spot: None significant.
- **Fix B**: Lock the review until a retry gives a definite answer.
  - Strength: Prevents outdated and second sets.
  - Tradeoff: If saves keep failing, the user can't edit, so it also needs a way to unlock.
  - Confidence: MEDIUM — the unlock brings back the same case.
  - Blind spot: How often production saves end without an answer.
- **Decision**: FIXED (Fix A)

### F2 — The biggest unknown, production CPU, is measured last

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 4, step 4.9; Performance Considerations
- **Detail**: 500 records cost about 8 ms on a laptop before Astro and Supabase, against a 10 ms limit. Fresh production requests already use 13–47 ms (`research.md`, section 2). The plan measures the endpoint only after everything is merged, when users already have the save button. A 1102 error would then reopen the cap or Workers Paid decision on a live feature.
- **Fix**: Merge Phases 1–2 as their own PR, then measure 93 and 500 records with a smoke account before starting Phase 4.
  - Strength: The endpoint has no UI yet, so users can't hit the failure, and the migration is additive.
  - Tradeoff: One more PR, and the 500-row import cap ships early.
  - Confidence: HIGH — every merge to `master` already deploys.
  - Blind spot: A few test saves may not show how Cloudflare treats repeated overruns.
- **Decision**: ACCEPTED (the user will handle the CPU limit only if it is actually exceeded)

### F3 — The retry-id rule has no automated test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 4, change 1; Testing Strategy
- **Detail**: The plan calls this rule critical: a mistake reports an edited set as saved when the old one was stored. It lives in a React hook, and this repo tests only pure modules. Manual step 4.8 checks only an unchanged retry, never an edited one.
- **Fix**: Put the "reuse or create id" decision in a pure function in `src/lib/expense-set.ts`, with tests for an unchanged retry, a changed name and a changed record. `src/lib/import/review-state.ts` already follows this pattern.
- **Decision**: FIXED

### F4 — A NUL character passes import but blocks the save

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: End-State Alignment
- **Location**: Phase 2, changes 1 and 4
- **Detail**: `src/lib/import/decode.ts` and `csv.ts` let NUL through, but the server rejects it with a general `invalid_input`. The user reviews everything, then can't save or tell which record is at fault. The plan closes this same gap for year `0000`, but not for NUL. It should be very rare.
- **Fix**: Reject a file containing NUL at import as `wrong_format`, and add a test.
- **Decision**: FIXED (differently: the row with NUL is skipped and listed with its own reject reason; the rest of the file is imported)

### F5 — Some existing texts become misleading

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phases 3 and 4
- **Detail**: `src/components/import/FilePicker.tsx` says the file "nie jest nigdzie wysyłany". That stays true of the raw file, but saving now sends the masked records. `src/pages/dev/kitchen-sink.astro` also says the dashboard has no error state (`notApplicable`) and that only the file input is ever disabled (`importNotApplicable`).
- **Fix**: Add to the hint that saving stores the reviewed transactions with long numbers masked. Update both kitchen-sink notes.
- **Decision**: FIXED

### F6 — Two details of the name field are undecided

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Decisions (Name); Phase 4, change 2
- **Detail**: "100 characters" has no unit: JavaScript's `length` counts most emoji as 2 or more, while Postgres `char_length` counts code points. Also, only the picker and table are locked while saving, so the name can change after it was sent.
- **Fix**: Count code points everywhere through one shared helper, and make the name field read-only while saving.
- **Decision**: FIXED (differently: code points are counted everywhere; the name field stays editable while saving)
