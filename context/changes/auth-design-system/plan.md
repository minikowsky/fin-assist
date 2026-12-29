# Auth Pages Design System Implementation Plan

## Overview

Make sign-in, sign-up, confirm and confirm-email look like the light dashboard, using only tokens and `src/components/ui`. Fixes all 5 charges in `research.md`.

## Current State Analysis

- The auth files hold 66 literal colours plus `bg-cosmic` on 4 pages. The only shared component they use is an overridden `Button`.
- Field errors are not linked to their inputs, and the submit button's loading state never shows: two clicks send two POSTs.
- `confirm-email` claims a link was sent on any visit without `error` or `resent`.

## Desired End State

All 4 pages render in the light theme from tokens, `Card`, `Input`, `Label` and `Button`. Errors are announced, a submit shows progress and a double click sends it once, and `confirm-email` says a link was sent only when sign-up or resend led there. A commit that puts a literal colour back is blocked.

### Key Discoveries:

- `src/components/dashboard/DashboardCard.astro:12-34`: the card pattern to copy.
- `src/components/import/EditRecordDialog.tsx:20-22`: the existing field-error pattern.
- `src/components/import/FilePicker.tsx:52`: already wraps the shared `ServerError` in `role="alert"`.
- `scripts/smoke.mjs:94`: expects the exact sign-up redirect.
- `AGENTS.md` is a symlink to `CLAUDE.md`.

## What We're NOT Doing

- Restyling `/import` or `Banner.astro`, or re-applying the preset.
- Fixing the preset's low contrast on placeholders, input fill and focus border. It affects every view.
- Adding scripts or a loading state to the confirm pages, or redirecting signed-in users away from them.
- Keeping the email after a failed sign-in. It needs its own privacy decision.
- Detecting that a `?signed_up=1` URL was reopened from history: it still says a link was sent.

## Implementation Approach

Fix behaviour first without changing the look, then restyle components and pages together so no phase leaves light controls on a dark page. Then correct `confirm-email`, and finish with the states page and the guard.

## Critical Implementation Details

- **State sequencing**: do not disable the inputs while pending, because disabled inputs are left out of the POST. Reset pending on `pageshow` when `event.persisted` is true, or Back shows a stuck button. Also reset it about 10 s after the submit, because Stop fires no event; a second POST is possible after that.
- **Debug & observability**: Phases 2-4 end with screenshots at 1280 px and 375 px.

## Phase 1: Form Behaviour

### Overview

Charges 3 and 4, plus `autocomplete`. No visual change.

### Changes Required:

#### 1. Submit button

**File**: `src/components/auth/SubmitButton.tsx`

**Intent**: Replace the dead `useFormStatus` state with one the form controls.

**Contract**: New `pending: boolean` prop; `useFormStatus` is gone.

#### 2. Forms

**File**: `src/components/auth/SignInForm.tsx`, `src/components/auth/SignUpForm.tsx`, `src/components/hooks/`

**Intent**: Show progress, block a second submit, and tell the user what went wrong.

**Contract**: `pending` is set in `onSubmit` once validation passes and reset on a persisted `pageshow` or after about 10 s; shared logic goes in a hook. A failed submit focuses the first invalid field. `ServerError` is wrapped in `role="alert"` here, not inside the component. The wrapper has `tabIndex={-1}` and takes focus on load when there is a server error, because an alert already in the page is not reliably announced.

#### 3. Field

**File**: `src/components/auth/FormField.tsx`

**Intent**: Link errors and hints to their input, and help password managers.

**Contract**: `aria-invalid`, `aria-describedby` pointing at the error or the hint, and an `autoComplete` prop. The error renders inside an always-mounted `aria-live="polite"` container, so it is announced even when focus is already on the field. Sign-in: `username`, `current-password`. Sign-up: `email`, `new-password` on both password fields.

### Success Criteria:

#### Automated Verification:

- Lint, type check, unit tests and build pass: `npm run lint && npx astro check && npm test && npm run build`
- Smoke test passes against a local Supabase: `npm run smoke`
- With a stalled server, two clicks send 1 POST and the button shows its loading text (one-off browser script, not committed)

#### Manual Verification:

- An empty submit focuses the email field
- Back after a submit gives a working button
- A wrong password moves focus to the server error
- Stop during a slow submit gives a working button after about 10 s

**Implementation Note**: After automated verification passes, pause for manual confirmation before the next phase.

---

## Phase 2: Look

### Overview

Charges 1 and 2: tokens and shared components on all 4 pages.

### Changes Required:

#### 1. Cards

**File**: `src/components/auth/AuthCard.astro`, `ConfirmCard.astro`, `ConfirmEmailCard.astro` (new, same folder)

**Intent**: One card for all pages, and page content that the kitchen sink can also render.

**Contract**: `AuthCard` is a `Card` with an `h1` in `CardTitle`. No `client:*` directive in the two confirm cards. The emoji are removed. `ConfirmEmailCard` takes `variant`, `errorMessage` and `inputId` (default `email`); the page works out the variant, and the card never reads the URL or `import.meta.env.DEV`. This phase keeps today's variants; Phase 3 changes them. The resent note uses `bg-muted`, `text-foreground` (muted text on it is 4.34), a check icon and `role="status"`. The error is `ServerError` inside `role="alert"`.

#### 2. Pages

**File**: `src/pages/auth/{signin,signup,confirm,confirm-email}.astro`

**Intent**: Drop the dark look and render the cards.

**Contract**: Each page has a `<main>`. No `bg-cosmic`, gradient or literal colour. Links use `text-primary` with a permanent underline. Redirects and form fields are unchanged.

#### 3. Form components

**File**: `src/components/auth/{FormField,PasswordToggle,SubmitButton,ServerError,SignUpForm}.tsx`

**Intent**: Use the shared components instead of copies.

**Contract**: `FormField` uses `Input` and `Label`; `PasswordToggle` uses `Button` `ghost` `icon-sm`, centred with `inset-y-0 my-auto` and not a transform, because `Button`'s press style overrides `-translate-y-1/2`; `SubmitButton` has no colour overrides and uses `Loader2`. `ServerError` is `text-destructive` without a tint, because the tint fails contrast (3.97). `bg-cosmic` stays in `global.css` for `/import`.

#### 4. Guard pattern

**File**: `scripts/check-ui-literals.mjs`

**Intent**: Catch the literals the scan missed, so this phase's check can be trusted.

**Contract**: The pattern also matches `placeholder-*` and side borders such as `border-t-white`.

### Success Criteria:

#### Automated Verification:

- The updated guard finds 0 matches: `node scripts/check-ui-literals.mjs src/pages/auth/*.astro src/components/auth/*`
- The guard exits 1 on a scratch file with `placeholder-white/40` and `border-t-white`
- Lint, type check and build pass: `npm run lint && npx astro check && npm run build`
- Smoke test passes against a local Supabase: `npm run smoke`
- No auth page scrolls horizontally at 375 px (one-off browser script, not committed)

#### Manual Verification:

- All 4 pages are readable at 1280 px and 375 px
- Tab shows a visible focus on every control
- A wrong file on `/import` still shows a readable error
- The password toggle stays in place while pressed

**Implementation Note**: After automated verification passes, pause for manual confirmation before the next phase.

---

## Phase 3: Honest confirm-email

### Overview

Charge 5: say a link was sent only when one was requested.

### Changes Required:

#### 1. Sign-up marker

**File**: `src/pages/api/auth/signup.ts`, `scripts/smoke.mjs`

**Intent**: Tell the page that the visit follows a sign-up.

**Contract**: Redirect to `/auth/confirm-email?signed_up=1`. Smoke expects that location, and a new check rejects "Wysłaliśmy link" and "Konto utworzone" on a plain visit.

#### 2. Variants

**File**: `src/pages/auth/confirm-email.astro`, `src/components/auth/ConfirmEmailCard.astro`

**Intent**: Show the text that fits the visit.

**Contract**: Precedence: error, resent, signed up, neutral. The development text "Konto utworzone" also needs the marker. Error and neutral use the heading "Potwierdzenie adresu e-mail"; resent and signed up keep "Sprawdź skrzynkę". Neutral text: "Podaj adres e-mail. Wyślemy nowy link, jeśli konto czeka na potwierdzenie." Every variant keeps the resend form and the "zaloguj się" line.

#### 3. Route description

**File**: `README.md`

**Intent**: The page is no longer only a post-signup page.

**Contract**: The `/auth/confirm-email` row in "Auth routes" mentions the sign-up, resend, error and neutral variants.

### Success Criteria:

#### Automated Verification:

- Smoke test passes, including the new plain-visit check: `npm run smoke`
- Lint, type check and build pass: `npm run lint && npx astro check && npm run build`

#### Manual Verification:

- The 5 variants (error, resent, signed up, development, neutral) each show the right heading and text

**Implementation Note**: After automated verification passes, pause for manual confirmation before the next phase.

---

## Phase 4: States and Guard

### Overview

Show every auth state on the development page and block literal colours at commit time.

### Changes Required:

#### 1. Kitchen sink

**File**: `src/pages/dev/kitchen-sink.astro`, `src/components/dev/AuthStates.tsx` (new)

**Intent**: Make the auth states reviewable side by side, using the real components.

**Contract**: Shows default, field error, server error, loading, disabled and each confirm-email variant, plus the reasons for states that don't apply. Field error and loading live in the React file, because `.astro` files can't pass React icons as props. Every field on the page has a unique id (`inputId` for the cards).

#### 2. Guard

**File**: `package.json`

**Intent**: Run the guard on the auth files at commit time.

**Contract**: The `lint-staged` entry adds the auth pages, auth components and `src/components/dev`.

#### 3. UI rule

**File**: `CLAUDE.md`

**Intent**: The auth pages are no longer an exception.

**Contract**: Remove "the auth pages" from the old-literals sentence in "UI colours".

### Success Criteria:

#### Automated Verification:

- `node scripts/check-ui-literals.mjs` passes on every file the `lint-staged` entry lists, and `npx lint-staged` fails while an auth file with a literal colour is staged
- `/dev/kitchen-sink` returns 200 under `npm run dev` and 404 from the production preview
- Lint, type check and build pass: `npm run lint && npx astro check && npm run build`

#### Manual Verification:

- Hover, focus, disabled, error and loading are clearly different in screenshots at 1280 px and 375 px

---

## Testing Strategy

### Unit Tests:

- No new ones: Vitest covers pure modules only. Existing tests must stay green.

### Integration Tests:

- `npm run smoke` covers the auth flow and the new plain-visit check.

### Manual Testing Steps:

1. Submit each form empty, then with a wrong password.
2. Sign up and check the confirm-email page, then open it without parameters.
3. Tab through each page.

## Migration Notes

No data changes. Rollback is a revert of the change's commits.

## References

- Related research: `context/changes/auth-design-system/research.md`
- Similar implementation: `context/changes/dashboard-design-system/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Form Behaviour

#### Automated

- [x] 1.1 Lint, type check, unit tests and build pass: `npm run lint && npx astro check && npm test && npm run build` — b390097
- [x] 1.2 Smoke test passes against a local Supabase: `npm run smoke` — b390097
- [x] 1.3 With a stalled server, two clicks send 1 POST and the button shows its loading text (one-off browser script, not committed) — b390097

#### Manual

- [x] 1.4 An empty submit focuses the email field — b390097
- [x] 1.5 Back after a submit gives a working button — b390097
- [x] 1.6 A wrong password moves focus to the server error — b390097
- [x] 1.7 Stop during a slow submit gives a working button after about 10 s — b390097

### Phase 2: Look

#### Automated

- [x] 2.1 The updated guard finds 0 matches: `node scripts/check-ui-literals.mjs src/pages/auth/*.astro src/components/auth/*` — fca1fb3
- [x] 2.2 The guard exits 1 on a scratch file with `placeholder-white/40` and `border-t-white` — fca1fb3
- [x] 2.3 Lint, type check and build pass: `npm run lint && npx astro check && npm run build` — fca1fb3
- [x] 2.4 Smoke test passes against a local Supabase: `npm run smoke` — fca1fb3
- [x] 2.5 No auth page scrolls horizontally at 375 px (one-off browser script, not committed) — fca1fb3

#### Manual

- [x] 2.6 All 4 pages are readable at 1280 px and 375 px — fca1fb3
- [x] 2.7 Tab shows a visible focus on every control — fca1fb3
- [x] 2.8 A wrong file on `/import` still shows a readable error — fca1fb3
- [x] 2.9 The password toggle stays in place while pressed — fca1fb3

### Phase 3: Honest confirm-email

#### Automated

- [x] 3.1 Smoke test passes, including the new plain-visit check: `npm run smoke` — b1f2f56
- [x] 3.2 Lint, type check and build pass: `npm run lint && npx astro check && npm run build` — b1f2f56

#### Manual

- [x] 3.3 The 5 variants (error, resent, signed up, development, neutral) each show the right heading and text — b1f2f56

### Phase 4: States and Guard

#### Automated

- [x] 4.1 `node scripts/check-ui-literals.mjs` passes on every file the `lint-staged` entry lists, and `npx lint-staged` fails while an auth file with a literal colour is staged — b718ef2
- [x] 4.2 `/dev/kitchen-sink` returns 200 under `npm run dev` and 404 from the production preview — b718ef2
- [x] 4.3 Lint, type check and build pass: `npm run lint && npx astro check && npm run build` — b718ef2

#### Manual

- [x] 4.4 Hover, focus, disabled, error and loading are clearly different in screenshots at 1280 px and 375 px — b718ef2
