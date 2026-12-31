---
date: 2026-12-29T22:31:58+01:00
researcher: Claude (Opus 5.6)
git_commit: b4d9613bd34b963c5c454c47da055c1655c77757
branch: improvement/ui
repository: fin-assist
topic: "Two-way UI audit of the auth pages against the design tokens and shared components"
tags: [research, ui, design-tokens, shadcn, auth, accessibility]
status: complete
last_updated: 2026-12-29
last_updated_by: Claude (Opus 5.6)
---

# Research: auth pages UI audit

## Research Question

Audit `src/pages/auth` and `src/components/auth` in two directions (source to views, view to source) against
`src/styles/global.css` and `src/components/ui`, and write 3-5 charges. Verify five candidate charges, and check the
shared `ServerError`, the "resent" note, focus, entry cases, literals the guard misses, and all 7 states per page.
Light theme only. Preset b27GcrRo is already applied. Restyling `/import` is out of scope.

## Summary

- **All five candidates are confirmed**, with one correction: the password toggle does have a visible keyboard focus,
  but it is the browser's outline, not the design-system ring.
- **The auth files use no colour tokens directly.** They hold 66 literal colours on 34 lines, plus `bg-cosmic` on each of the
  4 pages. The one `components/ui` import is `Button` in `SubmitButton.tsx:3`, and its colours are overridden.
- **No new shadcn component is required.** `Card`, `Input`, `Label` and `Button` are installed and cover the copies.
- **The sign-in button never shows its loading state.** In a browser test, two clicks sent two POSTs.
- **Two choices are left for the plan:** how to show success, and how far to fix `confirm-email`
  (see [Open Questions](#open-questions)).

## Charges

### 1. Missing tokens: every colour on the auth pages is a literal

- **Where:** `signin.astro:17-25`, `signup.astro:15-23`, `confirm.astro:16-28`, `confirm-email.astro:31-76`,
  `FormField.tsx:6,37,41,53,59`, `PasswordToggle.tsx:13`, `ServerError.tsx:11`, `SignUpForm.tsx:59`,
  `SubmitButton.tsx:18,22`
- **Should be:** `background`, `card`, `foreground`, `muted-foreground`, `primary`, `destructive`, `border`, `ring`
  (table [below](#view-to-source))
- **User impact:** the user signs in on a dark purple page and lands on a light neutral dashboard, as if on another site.

### 2. Missing shared component: hand-built card, input, label and button

- **Where:**
  - card: `signin.astro:18`, `signup.astro:16`, `confirm.astro:17`, `confirm-email.astro:32`
  - input and label: `FormField.tsx:37-55`, `confirm-email.astro:56-67`
  - button: `confirm.astro:26-31`, `confirm-email.astro:69-74`; overridden `Button` at `SubmitButton.tsx:18`
- **Should be:** `Card`, `Input`, `Label` and `Button` from `src/components/ui`
- **User impact:** the same action looks different from page to page: submit buttons are 32 px high on sign-in and
  sign-up, 36 px on the two confirm pages, and all of them sit next to or near 42 px inputs.

### 3. Missing shared component: errors are not linked to their fields

- **Where:** `FormField.tsx:42-62` (field errors), `ServerError.tsx:10-14`, `confirm-email.astro:37-46`
- **Should be:** `Input` with `aria-invalid` (its error style is already built in, `input.tsx:10`), `aria-describedby`
  pointing at the message, and `role="alert"` / `role="status"` on page-level messages. `EditRecordDialog.tsx:21`
  already does the field part.
- **User impact:** after an empty submit, a screen reader user gets no sign of what went wrong or in which field.
- **Evidence:** after submitting an empty sign-in form, both inputs had no `aria-invalid` or `aria-describedby`, the
  page had no live region, and focus moved to no field.

### 4. Accidental architecture: the loading state is dead code

- **Where:** `SubmitButton.tsx:12,17,20-24`, used by `SignInForm.tsx:45,86` and `SignUpForm.tsx:65,128`
- **Should be:** pending state set in the form's own `onSubmit` after validation passes, passed to `Button` as `disabled`
- **User impact:** on a slow connection nothing shows that the click worked, and a second click sends the form again.
- **Evidence:** React 19.3.0 starts the pending state only when the form action is a function, or when a handler
  prevented the submit inside a transition. These forms have a URL action. In the browser test, with a server that
  never answered, the button still read "Zaloguj się" and was enabled 0.6 s after each of two clicks; the server got
  2 POSTs. The sign-up form uses the same component but was not run.

### 5. Accidental architecture: `confirm-email` guesses why the user is there

- **Where:** `confirm-email.astro:9,13-27`
- **Should be:** the "we sent a link" text shown only when sign-up redirects with an explicit marker, as resend already
  does with `?resent=1` (`resend.ts:29`), and a neutral "send the link again" view otherwise
- **User impact:** someone who opens the page from history or a bookmark is told a link was sent and waits for an email
  that is not coming.
- **Evidence:** a visit with neither `error` nor `resent` counts as "after sign-up" (`:9`), and `signup.ts:28` adds no
  marker. In development the same visit says "Konto utworzone" (seen in the browser); the production text was read
  from the code. The heading also stays "Sprawdź skrzynkę" above the error "Link potwierdzający wygasł…".

## Detailed Findings

### Source to views

Counts come from the `/10x-ui` hardcoded-value scan and are matches, not lines.

| File                  | Literals | `bg-cosmic` | `components/ui` imports |
| --------------------- | -------- | ----------- | ----------------------- |
| `signin.astro`        | 7        | 1           | 0                       |
| `signup.astro`        | 7        | 1           | 0                       |
| `confirm.astro`       | 9        | 1           | 0                       |
| `confirm-email.astro` | 24       | 1           | 0                       |
| `FormField.tsx`       | 9        | 0           | 0                       |
| `PasswordToggle.tsx`  | 2        | 0           | 0                       |
| `ServerError.tsx`     | 3        | 0           | 0                       |
| `SignInForm.tsx`      | 0        | 0           | 0                       |
| `SignUpForm.tsx`      | 1        | 0           | 0                       |
| `SubmitButton.tsx`    | 4        | 0           | 1 (`Button`)            |
| **Total**             | **66**   | **4**       | **1**                   |

### View to source

| Literal                                                               | Where                                             | Should be                                               |
| --------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------- |
| `bg-cosmic`                                                           | the 4 pages                                       | nothing: `body` already has `bg-background`             |
| `border-white/10 bg-white/10 text-white backdrop-blur-xl rounded-2xl` | the 4 pages                                       | `Card`                                                  |
| `from-blue-200 to-purple-200`, gradient text                          | the 4 headings                                    | `CardTitle` around an `h1`, as in `DashboardCard.astro` |
| `text-blue-100/80`, `/60`, `/50`                                      | pages, `FormField.tsx:37`, `SignUpForm.tsx:59`    | `Label` for labels, `text-muted-foreground` for text    |
| `text-purple-300 hover:underline`                                     | links on 3 pages                                  | `text-primary` with underline, or `Button` `link`       |
| `bg-purple-600 hover:bg-purple-500`                                   | `SubmitButton.tsx:18`, `confirm*.astro`           | `Button` default variant, no overrides                  |
| input colours and `focus:ring-purple-400`                             | `FormField.tsx:6,53`, `confirm-email.astro:66`    | `Input`                                                 |
| `text-white/40` icons                                                 | `FormField.tsx:41`, `PasswordToggle.tsx:13`       | `text-muted-foreground`                                 |
| `border-red-400/60`, `text-red-300`, `bg-red-900/30`                  | `FormField.tsx`, `ServerError.tsx`, confirm-email | `destructive`                                           |
| `border-green-500/30 bg-green-900/30 text-green-300`                  | `confirm-email.astro:43`                          | no token exists, see Open Questions                     |
| `border-white/30 border-t-white` spinner                              | `SubmitButton.tsx:22`                             | an icon in the current text colour (`Loader2`)          |

### Literals the guard misses

Neither the `/10x-ui` scan nor `scripts/check-ui-literals.mjs:14-20` matches these 3 occurrences:

- `placeholder-white/40` at `FormField.tsx:6` and `confirm-email.astro:66`
- `border-t-white` at `SubmitButton.tsx:22`

The guard's property list has no `placeholder`, and it expects the colour right after `border-`. Extend it
before adding the auth files to `lint-staged` (`package.json:71`).

### `ServerError` is shared with `/import`

`FilePicker.tsx:53` renders it, already inside `role="alert"` (`:52`).

- **Colour:** `/import` sets `dark` on `<html>` (`import.astro:6`), so `destructive` tokens would take their dark values
  there. The message will look slightly different on `/import`, but should stay readable. This was not rendered.
- **Role:** adding `role="alert"` inside the component would nest two alerts on `/import`. Remove the wrapper in
  `FilePicker`, or put the role at the auth call sites. The wrapper is there before the message, which is the more
  reliable pattern for messages that appear later.
- **Limit:** auth server errors arrive with a full page load, and screen readers do not reliably announce an alert that
  is already in the page. The role helps less there than on field errors.

### Token contrast in the light theme

Computed in Chromium from the `:root` values, on a white card. WCAG AA asks for 4.5 for this text size and 3 for
control edges.

| Pair                                          | Ratio | Result    |
| --------------------------------------------- | ----- | --------- |
| `destructive` text on card                    | 4.77  | pass      |
| `destructive` text on a 10% destructive tint  | 3.97  | **below** |
| `muted-foreground` on card                    | 4.74  | pass      |
| placeholder on the `Input` fill               | 4.24  | **below** |
| `ring` border on card (focused input)         | 2.58  | **below** |
| `Input` fill against card (no visible border) | 1.12  | **below** |

- Show errors as `destructive` text on the plain card, not on a tint.
- The last three come from the preset and affect every view, so they are not auth-only fixes.

### Focus

Checked with the Tab key on the sign-in page:

| Control                | Focus style today                                       |
| ---------------------- | ------------------------------------------------------- |
| Email, password inputs | 2 px literal purple ring                                |
| Password toggle        | browser outline (`auto`, 1 px), clearly visible on dark |
| Submit                 | design-system ring (from `Button`)                      |
| "Załóż konto" link     | browser outline                                         |

The toggle is a 16 px icon button. `Button` `variant="ghost" size="icon-sm"` gives it the shared ring and a 28 px target.

### Entry cases

| Page            | Logged out, direct link                                             | Logged in                                              |
| --------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| `signin`        | Form                                                                | Redirect to `next` or the dashboard (`:11-13`)         |
| `signup`        | Form                                                                | Redirect to the dashboard (`:7-9`)                     |
| `confirm`       | No token: redirect to `confirm-email?error=link_invalid` (`:10-12`) | No redirect; same page                                 |
| `confirm-email` | Claims a link was sent (charge 5)                                   | No redirect; still offers to resend a link and sign in |

Logged-in cases were read from the code, not run.

### The 7 states per page

| State         | signin / signup                                                 | confirm                                      | confirm-email                                                  |
| ------------- | --------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------- |
| default       | literals (charge 1)                                             | literals                                     | literals; 4 variants: after sign-up, dev, resent, error        |
| hover         | purple literal; links underline                                 | purple literal                               | purple literal; links underline                                |
| focus-visible | mixed, see above                                                | browser default (no focus class in the code) | purple ring on input, browser default on button and links      |
| disabled      | only through the loading state, so never seen                   | none                                         | none                                                           |
| error         | visible, not linked to the field (charge 3)                     | N/A: failures redirect to `confirm-email`    | visible, no role; required and email format use browser popups |
| empty         | N/A: empty form is the default; submitting it is the error case | N/A: no token redirects away                 | N/A: no data list                                              |
| loading       | dead code (charge 4)                                            | none: plain page with no script              | none: plain page with no script                                |

### Smaller findings

- `FormField` passes no `autocomplete`, so sign-in and sign-up do not tell password managers which field is which.
  `confirm-email.astro:64` does set it.
- After a failed sign-in the email field is empty again, because the error returns through a redirect
  (`signin.ts:21`) and the form starts from `""` (`SignInForm.tsx:15`).
- None of the 4 pages has a `<main>` element; the dashboard does (`dashboard.astro:9`).
- No horizontal overflow at 375 px in the 7 inspected page variants.

## Code References

- `src/components/dashboard/DashboardCard.astro:12-34`: the pattern to copy (`Card` in Astro, `h1` in `CardTitle`)
- `src/components/import/EditRecordDialog.tsx:21`: the existing field-error pattern
- `src/pages/dev/kitchen-sink.astro`: where the states must be shown
- `scripts/check-ui-literals.mjs:14-20`: the guard's pattern
- `scripts/smoke.mjs:94`: expects sign-up to redirect to exactly `/auth/confirm-email`, so a marker (charge 5) means
  updating this line. Line 253 checks that the page has the resend form

## Architecture Insights

- `Card`, `Input`, `Label` and `Button` render in `.astro` without a `client:*` directive, so `confirm` and
  `confirm-email` can stay script-free.
- The pages do not pass `dark`, so they already get light tokens. Only the literals keep them dark.
- `bg-cosmic` must stay in `global.css` until `/import` is moved (`import.astro:7`).
- When the auth files move to tokens, the "UI colours" rule in `CLAUDE.md` and `AGENTS.md` that lists the auth pages as
  exceptions must change, and `lint-staged` must include them.

## Historical Context (from prior changes)

- `context/archive/2026-12-01-open-signup-and-return/plan.md:220` already states that `useFormStatus` never reports
  pending for a native form POST, and kept `confirm-email` script-free for that reason. Supported by this research. The
  sign-in and sign-up forms kept the dead state anyway.
- The same plan, `:224`, decided that `confirm-email` always shows the resend form and the "log in if you already have
  an account" line. The second exists because sign-up with a confirmed address returns no error. Keep both.
- `context/changes/dashboard-design-system/research.md:60` deferred the auth card copies to this change.

## Related Research

- `context/changes/dashboard-design-system/research.md`

## Open Questions

1. **How should the "resent" success note look?** There is no success token. Recommendation: neutral (`bg-muted`, a
   check icon, `role="status"`), which adds nothing to the palette. The alternative is a new `--success` token.
2. **How far should charge 5 go?** Recommendation: include it, since it is a small change: one marker on the sign-up
   redirect plus a neutral variant. It does change behaviour, so it could be deferred instead.
3. **Include `autocomplete` and keeping the email after a failed sign-in?** Recommendation: include `autocomplete`, defer
   the email, which needs its own privacy decision (the address would have to travel in a URL or cookie).

Not checked: Firefox and Safari, a real screen reader, logged-in entry, and `/import` with a restyled `ServerError`.
