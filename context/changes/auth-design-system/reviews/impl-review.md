<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Auth Pages Design System Implementation Plan

- **Plan**: context/changes/auth-design-system/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-30
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Every contract item is implemented and no "What We're NOT Doing" item was breached. One undocumented drift needs no action: the server error does not take focus if the user already reached a field before hydration.

Re-run for this review and passing: lint, `astro check`, unit tests, build, `db:check`, smoke against the production preview, the colour guard on clean and dirty files, 404 for `/dev/kitchen-sink` in production, no overflow at 1280 and 375 px, focus after an empty submit and on a server error, one POST from a double click with the loading text, and the button freed after 10 s. Not re-run: the rejected commit and the state screenshots (both done in Phase 4), and Back after a submit (confirmed by hand in Phase 1).

## Findings

### F1 — Text typed before hydration is wiped

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/auth/FormField.tsx:49-56
- **Detail**: The inputs are controlled and start from `""`. A value entered before the island hydrates stays in the field but not in state, so the next render empties it, or a submit reports "Podaj adres e-mail" on a filled field. Reproduced with the real `SignInForm` in headless Chromium. It was there before this change. Early browser autofill may behave the same; not tested.
- **Fix**: Give `FormField` an input ref and a mount-only effect that calls `onChange` when the DOM value differs from `value`.
  - Strength: One place covers both forms.
  - Tradeoff: A mount-only effect needs a justified lint exception or a ref to the callback.
  - Confidence: HIGH — the cause was traced and reproduced.
  - Blind spot: Autofill that lands after hydration without an event is not covered.
- **Decision**: FIXED — checked in headless Chromium on both forms

### F2 — The colour guard still misses some literals

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/check-ui-literals.mjs:9-19
- **Detail**: It passes `text-taupe-500` (also `mauve`, `olive`, `mist`), `decoration-*`, `accent-*`, `caret-*`, `ring-offset-*`, `bg-[red]`, `w-[50%]` and `w-[calc(…)]`. It wrongly flags `&#160;`, `#123` in a comment and `href="#add"`. No guarded file is affected today. Most of this is already queued in `context/changes/dashboard-design-system/follow-ups/review-fixes.md` (F1).
- **Fix**: Add the missing palettes, properties and units, and skip entities and `href` anchors.
  - Strength: The guard then enforces what CLAUDE.md says.
  - Tradeoff: A broader pattern can flag legitimate values, so it needs testing on the guarded files.
  - Confidence: HIGH — each case was run through the script.
  - Blind spot: Inline styles such as `style="color: red"` would still pass.
- **Decision**: FIXED — `#123` in a comment is still flagged, because it looks exactly like a colour

### F3 — The server ignores the repeated password

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/signup.ts:8-17
- **Detail**: `confirmPassword` is posted but never read. A form sent before hydration, or without JavaScript, with two different passwords creates an account with the first one. The schema predates this change.
- **Fix**: Return `invalid_input` when `confirmPassword` is present and differs, so smoke, which does not send it, keeps passing.
- **Decision**: FIXED

### F4 — Kitchen-sink forms can drift from the real ones

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: src/components/dev/AuthStates.tsx
- **Detail**: The plan asked for the real components, but the real forms have fixed ids and own their state, so `SignInState` and `SignUpState` copy their layout and texts. A later form change will not show here. The sign-up server error is not shown.
- **Fix**: Add an `idPrefix` prop to both forms, use them for the default and server-error states, and keep the copies only for field error and loading.
  - Strength: Fewer copies, and the sign-up server error is covered.
  - Tradeoff: A production prop that only the development page uses.
  - Confidence: MEDIUM — the field names must stay unprefixed, and this was not tried.
  - Blind spot: More than one live server error on the page would compete for focus on load.
- **Decision**: FIXED — the server-error forms render without their script, so they do not compete for focus

### F5 — confirm-email messages may not be announced

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/auth/ConfirmEmailCard.astro:28-37
- **Detail**: The plan notes that an alert already in the page is not reliably announced and fixes that with focus on the forms. confirm-email uses the same static `role="alert"` and `role="status"` without focus, because the plan rules out scripts there. The code follows the plan; the plan does not record the limit.
- **Fix**: Add `tabindex="-1"` and the HTML `autofocus` attribute to both messages, on the page only, not on the kitchen sink. Needs a browser check.
- **Decision**: FIXED — focus checked in headless Chromium; not checked with a screen reader
