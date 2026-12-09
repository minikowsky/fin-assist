# Review fixes queue

Follow-ups accepted during `/10x-impl-review` triage. Each entry names its source finding and the phase that carries it.

## From reviews/impl-review-phase-1.md

- **F2 → Phase 2 (smoke) — done in 3a62ae8:** add a wrong-password sign-in with `next=/dashboard?set=<runId>` for user A, expecting the exact Location `/auth/signin?error=invalid_credentials&next=%2Fdashboard%3Fset%3D<runId>`. Prefer folding `next` into an existing wrong-password step over adding a new sign-in call (F1: per-IP sign-in budget).
- **F5 → Phase 2 (pattern) — done in 3a62ae8:** add `export const prerender = false` to `src/pages/api/auth/signout.ts` alongside signin and signup (CLAUDE.md API-route rule).
- **F6 → Phase 2 (smoke harness) — done in 3a62ae8:** the harness now matches `location` exactly and offers `locationPrefix` for prefix checks (the plan's Key Discoveries still says `startsWith`). Switch the wrong-password steps from `locationPrefix: "/auth/signin?error="` to the exact `location: "/auth/signin?error=invalid_credentials"`. `.astro` frontmatter may use a top-level `return Astro.redirect(...)`; `eslint.config.js` turns off the crashing `no-misused-promises` `returns` check for `.astro` only.

## From reviews/impl-review-phase-2.md

- **F1 → Phase 3 (copy) + Phase 4 (manual 4.10) — Phase 3 part done in 24421f5; 4.10 verified 2026-12-09 (re-sign-up with a confirmed address in production lands on "Sprawdź skrzynkę" with the "Jeśli masz już konto…" line; no email arrives):** with confirmations on in production, `signUp()` for an already-confirmed address returns a fake user and no error, so `user_already_exists` stays local-only. Keep the enumeration protection: the "Sprawdź skrzynkę" page always shows "Jeśli masz już konto z tym adresem, po prostu się zaloguj." (Phase 3 §2 contract), and Phase 4 step 4.10 records what a re-sign-up shows in production.
- **F2 → Phase 3 (confirm-email page) — done in 24421f5:** when `error` is set (`email_not_confirmed` from sign-in, `link_invalid` from confirm), hide the "Wysłaliśmy link potwierdzający…" description and the DEV "✅ Konto utworzone" variant; nothing was just sent.

## From the Phase 4 production rollout (2026-12-09)

- **4.6 adapted (user decision):** the check as written can't pass. The first "Potwierdź" on a link confirms the account, so reopening that link correctly shows `link_invalid`, and "Wyślij link ponownie" for the now-confirmed address sends no email: Supabase's `resend` answers OK without sending (no account enumeration), and the page shows the neutral "Wysłaliśmy nowy link, jeśli konto czeka na potwierdzenie." note (`?resent=1`). Verified in production. The "resend delivers a new working link" half moved to 4.7, where the account is still unconfirmed.
- **SMTP misconfiguration symptom:** a wrong Gmail app password made `/auth/v1/signup` return 500 `unexpected_failure` (the app shows `error=unknown`, "Coś poszło nie tak"). The Edge log has only the code; the Auth log has the SMTP reply. Fixed in the dashboard before 4.5 passed.
