# Save a Reviewed Import as a Named Transaction Set (S-03): Implementation Plan

## Overview

On `/import`, the user names the reviewed set and saves it once no record has `?`. The set and all its records are stored together or not at all. The user then lands on `/dashboard`, where the set appears in their list.

## Current State Analysis

- `public` has no tables. The only migration removes default privileges. The RLS catalog guard and the isolation template exist and wait for the first real table.
- The review lives only in the browser's memory (`src/components/hooks/useImportReview.ts`), and leaving the page triggers a warning.
- Existing endpoints take forms and redirect. A redirect on error would lose the review, so this slice adds the first JSON endpoint.
- The dashboard is one card with a greeting, an import link and sign-out (`src/components/dashboard/DashboardCard.astro`).

## Desired End State

- A reviewed import of 1 to 500 records can be saved under a unique name. The saved date, title, amount, details, category and order equal the reviewed ones exactly.
- The dashboard lists the user's sets, latest transactions first, with name, date range and record count.
- No failure loses the review, and no other user can see, change or add to a set.

### Key Discoveries:

- A local probe (rolled back) confirmed the schema below: rollback on a bad record, "łÓDŹ maj" rejected as a duplicate of "Łódź Maj", nothing visible to user B, and `anon` refused by the function.
- A plain `set_id` foreign key lets user B attach a record to A's set. The composite key prevents it (`research.md`, section 3).
- The middleware and each endpoint create separate Supabase clients (`src/middleware.ts:7`). Near token expiry, both may refresh the same session.
- A Postgres error can include the failing row, and Worker logs are enabled (`wrangler.jsonc:12`).
- Review records still hold `amountGrosze`, whole grosze (`src/types.ts:12`), while the Phase 1 column and function use `amount` in PLN.
- A PLN amount of at most 12 whole digits and 2 decimals survives text → JavaScript number → JSON unchanged (3 million random values and the maximum checked locally). Only arithmetic on such numbers can add an error.
- `isCalendarDate` accepts year `0000`, which Postgres rejects (`src/lib/import/bank-records.ts:22`).

## Decisions

- **Name:** trimmed, 1 to 100 characters, counted as Unicode code points everywhere, unique per user ignoring case. Capitals are stored as typed.
- **Size:** the import cap drops from 2,000 to 500 data rows, and the server enforces 1 to 500 records.
- **Type:** `type` is an enum, `INCOME`, `EXPENSE`, `INTERNAL_TRANSFER` or `CASH_WITHDRAWAL`, stored with each record. The server sets it from `DEFAULT_CATEGORIES`: `INCOME` for `Przychód` and `Zwrot`, `INTERNAL_TRANSFER` for `Przelew własny` (which also covers opening and closing a deposit: `OTWARCIE LOKATY`, `ZERWANIE LOKATY`, `WYGAŚNIĘCIE LOKATY`), `CASH_WITHDRAWAL` for `Wypłata gotówki`, `EXPENSE` otherwise.
- **Amount:** one name, unit and range everywhere: `amount`, in PLN with its sign, `numeric(14, 2)` in the database and a plain number such as `-123.45` in the app and in JSON. Nothing converts between units. This replaces `amountGrosze` (Phase 2).
- **Newest set:** the one with the latest transaction date. On a tie, the last saved comes first.
- **Repeated save:** an unchanged retry of a set that was already stored counts as saved.
- **`?` left:** the save button stays clickable, states how many remain and moves focus to the first one.
- **Expired session:** the review stays on the page, with a link that opens sign-in in a new tab.

## What We're NOT Doing

- Opening, editing or deleting a saved set (S-08, S-09), or charts and totals (S-07).
- Keeping a draft of the review in browser storage.
- Detecting that the same transactions were already saved in another set.
- Detecting that a different user signed in from the second tab. The set is saved to whoever is signed in.
- Masking numbers in the set name. It is the user's own text, not bank data.
- Moving to Workers Paid.

## Implementation Approach

Two tables, written by one `security invoker` function called once over RPC. A view computes each set's date range and record count on read, so S-08 edits can't leave a stale date behind. The server validates strictly and never changes a record's content.

## Critical Implementation Details

- **Never log the full database error.** Log only its `code`; `message` and `details` can contain transaction data.
- **No arithmetic on `amount` in the app.** Parsing, comparing, formatting and sending are exact; adding is not (`0.1 + 0.2`). Later totals (S-07) come from `sum(amount)` in the database.
- **Retry id:** the browser creates a UUID for a specific name and set of records, and reuses it only while both are unchanged. Any edit creates a new id. Otherwise an edited retry could be reported as saved although the older version was stored.
- **Order on success:** turn off the leave warning synchronously, then navigate. A React state update alone may come too late.

## Phase 1: Database

### Overview

Create the tables, view and save function, and prove isolation and rollback.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_transaction_sets.sql`

**Intent**: Add storage for sets and their records, following the CLAUDE.md rules for user-owned tables.

**Contract**:

- `transaction_sets`: `id uuid` primary key, `user_id` (default `auth.uid()`, references `auth.users` with `on delete cascade`), `name`, `created_at`. Checks: trimmed and 1 to 100 characters. Unique `(id, user_id)`; unique index on `(user_id, lower(name))`.
- `transaction_records`: `id uuid` primary key, `set_id`, `user_id` (default `auth.uid()`), `position integer`, `date date`, `title text`, `amount numeric(14, 2)`, `details text`, `category text`, `type transaction_type` (enum `INCOME`, `EXPENSE`, `INTERNAL_TRANSFER`, `CASH_WITHDRAWAL`), all `not null`. Checks: non-empty title and category. Unique `(set_id, position)`; index on `(user_id, type)`. Foreign key `(set_id, user_id)` to `transaction_sets (id, user_id)` with `on delete cascade`.
- Both tables: RLS, an explicit grant to `authenticated`, and four separate policies on `(select auth.uid()) = user_id`.
- View `transaction_set_summaries` (`security_invoker = true`): `id`, `name`, `created_at`, `record_count`, `first_date`, `last_date`. Left join, so a set without records still appears. Grant `select` to `authenticated` only.
- Function `save_transaction_set(p_id uuid, p_name text, p_records jsonb) returns void`: `security invoker`, `search_path = ''`, rejects anything but an array of 1 to 500, inserts the set, then the records with `position` from `with ordinality`. Revoke execute from `public` and `anon`; grant it to `authenticated`.
- No uniqueness on record content, no non-zero amount check and no category list in the database.

#### 2. Database tests

**Files**: `supabase/tests/database/transaction_sets_isolation.test.sql`, `transaction_records_isolation.test.sql`, `save_transaction_set.test.sql`

**Intent**: Prove users are kept apart, and that a save is exact and all-or-nothing.

**Contract**:

- The isolation files follow the template. The records file adds one case: B inserts a B-owned record into A's set and is rejected. B also gets no rows from the view.
- The function file covers: exact content and order (double spaces, line breaks, zero, `-999999999999.99`, two identical records); a bad second record leaves no set; empty list and 501 records rejected; duplicate name with other capitals rejected; two users may use the same name; `anon` can't execute it.

### Success Criteria:

#### Automated Verification:

- Migration guard passes: `npm run db:check`
- All migrations apply from scratch: `npx supabase db reset` (this wipes local data)
- Database tests pass: `npm run test:db`

#### Manual Verification:

- The migration has been read once against the CLAUDE.md rules for user-owned tables

**Implementation Note**: pause for manual confirmation before the next phase.

---

## Phase 2: Amounts in PLN

### Overview

Replace `amountGrosze` with `amount` across the app, so a review record holds the same value as the database column. What the user sees doesn't change.

### Changes Required:

#### 1. Record types

**File**: `src/types.ts`

**Intent**: Give the amount the same name and unit as in `transaction_records`.

**Contract**: `ImportedRecord.amount` and `RecordEdit.amount`, both `number`, replace `amountGrosze`. The comment states: signed PLN, at most 2 decimals and 12 whole digits, as `numeric(14, 2)`.

#### 2. Parsing

**Files**: `src/lib/import/bank-records.ts`, `src/lib/import/review-state.ts`

**Intent**: Read bank rows and edited amounts straight into PLN.

**Contract**: `toGrosze` becomes `toAmount(sign, whole, fraction)`. It builds one decimal string and converts it once, never dividing or adding, and still returns `0` rather than `-0`. `mapRow`, `parseAmountInput`, `validateRecordEdit` and the edit in the review reducer use `amount`. The accepted input patterns and error messages stay the same.

#### 3. Formatting and views

**Files**: `src/lib/format.ts`, `src/components/import/RecordsTable.tsx`, `src/components/import/EditRecordDialog.tsx`, `src/components/dev/ImportStates.tsx`

**Intent**: Show the same text as before from the new value.

**Contract**: `formatPln(amount)` no longer divides by 100. `groszeToInput` becomes `amountToInput`, built from `toFixed(2)` with a decimal comma (`-12,34`), and `parseAmountInput` still reads it back exactly. The sample records on the development page are rewritten in PLN (`-12345` becomes `-123.45`).

#### 4. Tests and documentation

**Files**: `src/lib/import/bank-records.test.ts`, `src/lib/import/review-state.test.ts`, `src/lib/format.test.ts` (new), `CLAUDE.md`

**Intent**: Move the exactness tests to PLN and record the rule for later slices.

**Contract**:

- Every sample amount equals its text in the file, to 2 decimals. The edges `±999999999999.99`, `0.01`, `+0.10` and `-0.00` keep their tests.
- The new file covers `formatPln`, and `amountToInput` read back by `parseAmountInput` for zero, `-0.05` and both extremes.
- The "CSV import" section of CLAUDE.md gains one line: amounts are `amount` in PLN everywhere, and totals are computed in the database.

### Success Criteria:

#### Automated Verification:

- Unit tests pass with amounts in PLN: `npm test`
- No grosze left in the app code: `! grep -rni "grosz" src`
- Lint, type checks and build pass: `npm run lint && npx astro check && npm run build`

#### Manual Verification:

- On `/import`, the sample file shows the same amounts as in the file, and an amount edited to `-12,34` shows correctly in the table and when the dialog is reopened

**Implementation Note**: pause for manual confirmation before the next phase.

---

## Phase 3: Save Endpoint

### Overview

Add `POST /api/transaction-sets`, which validates a reviewed set, saves it and returns JSON.

### Changes Required:

#### 1. Import limits

**Files**: `src/lib/import/bank-file.ts`, `src/lib/import/bank-records.ts`, `src/lib/import/import-errors.ts`, their tests, `src/components/import/CategorySelect.tsx`

**Intent**: Lower `MAX_DATA_ROWS` to 500 so every accepted file can be saved. Make `isCalendarDate` reject year `0000`, so such a row is listed as rejected at import instead of blocking the save later. Do the same for a row that contains a NUL character.

**Contract**: The user-facing message already uses the constant. Update the test that expects "2000" and the comments that mention the old cap. NUL gets its own row reject reason, `invalid_characters`, with a Polish message in `ROW_REJECT_MESSAGES`. `mapRow` checks for it after the hold check, so the row is skipped and listed with its line number while the other rows are imported.

#### 2. Shared Supabase client

**Files**: `src/middleware.ts`, `src/env.d.ts`

**Intent**: Expose the middleware's client as `context.locals.supabase` (or `null`), so one request refreshes a session at most once. Existing auth endpoints stay as they are.

#### 3. Browser-safe contract

**File**: `src/lib/transaction-set.ts` with a colocated test

**Intent**: Hold what the browser and server share, without pulling zod into the browser bundle.

**Contract**: Name limit, a code-point length helper used by the form and the schema (matches Postgres `char_length`; no `maxLength` attribute or zod `.max()` on the name, because both count UTF-16 units), record limit, payload builder (keeps date, title, amount, details and category; drops `id` and `line`), and error codes with fixed Polish messages: `unauthenticated`, `invalid_input`, `too_large`, `name_taken`, `not_configured`, `unknown`. An unrecognised or non-JSON response maps to `unknown`.

#### 4. Validation and service

**Category**: add `Wypłata gotówki` to `DEFAULT_CATEGORIES` in `src/lib/categories.ts` as a special (non-spending) category, so `CASH_WITHDRAWAL` can be picked.

**Files**: `src/lib/services/transaction-set-schema.ts` with a colocated test, `src/lib/services/transaction-sets.ts`

**Intent**: Reject bad input without altering good input, then make the single RPC call.

**Contract**:

- Schema: UUID id; trimmed name; 1 to 500 records; real date; non-empty title; amount a number within ±999999999999.99 and with at most 2 decimals (`Number(amount.toFixed(2)) === amount`), because Postgres would silently round a third one; category in `DEFAULT_CATEGORIES`; `maskNumbers(x) === x` for title and details; no NUL or unpaired surrogate in any text. Records are never trimmed and have no length limit beyond the body size.
- The service adds `type` to each record, passes `amount` on unchanged and calls `save_transaction_set`. On `23505` it looks up the id among the user's own sets: found means already saved, otherwise `name_taken`.

#### 5. Endpoint

**File**: `src/pages/api/transaction-sets.ts`

**Intent**: Connect request, validation and service, always answering with JSON.

**Contract**: `prerender = false`, uppercase `POST`. Requires `application/json` and a body of at most 4 MiB. Checks the user itself, because `PROTECTED_ROUTES` redirects. Returns 201 for a new save and 200 for a repeated one, both with `{ id }`; errors are `{ error: code }` with 400, 401, 409, 413, 500 or 503.

#### 6. API smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Extend the request helper with a JSON body and cover the endpoint with run-specific set names.

**Contract**: Signed out gives 401; a record without a category gives 400; a valid save gives 201; the same request again gives 200; a new id with the same name in other capitals gives 409. Against production, each run leaves a small set in the test accounts until S-09 adds deletion.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including one that valid records leave the schema unchanged: `npm test`
- Lint and type checks pass: `npm run lint && npx astro check`
- Production build succeeds: `npm run build`
- Smoke test passes against the local preview: `npm run smoke`

#### Manual Verification:

- After a rejected save, the server log shows an error code and no transaction data

**Implementation Note**: pause for manual confirmation before the next phase.

---

## Phase 4: Dashboard List

### Overview

Show the user's saved sets on the dashboard.

### Changes Required:

#### 1. List query

**Files**: `src/lib/services/transaction-sets.ts`, `src/types.ts`

**Intent**: Read the summaries through `locals.supabase`, and distinguish "no sets" from "could not load".

**Contract**: An `TransactionSetSummary` type. Order: `last_date` descending with nulls last, then `created_at` descending, then `id`.

#### 2. List component

**Files**: `src/components/dashboard/SavedSets.astro`, `src/pages/dashboard.astro`

**Intent**: Render each set's name, date range (`formatDate`) and "Liczba transakcji: N" below the existing card. Items aren't links yet.

**Contract**: Three states: list, empty with a hint to import a CSV, and load error. Long names wrap. Only token classes are used.

#### 3. States and isolation

**Files**: `src/pages/dev/kitchen-sink.astro`, `scripts/smoke.mjs`

**Intent**: Show every state on the development page, replacing its "deferred to S-03" note and the note that the dashboard has no error state (`notApplicable`). Add A/B steps to the isolation block.

**Contract**: A's dashboard shows A's run-specific set and not B's; B's shows B's and not A's; A still sees its own afterwards. Update the comment that says S-03 will add these.

### Success Criteria:

#### Automated Verification:

- Lint, type checks and build pass: `npm run lint && npx astro check && npm run build`
- Colour guard passes for the dashboard and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- Smoke test passes with the new isolation steps: `npm run smoke`

#### Manual Verification:

- List, empty, error and 100-character-name states look right on `/dev/kitchen-sink`, on desktop and at phone width
- A set with older transactions, saved last, appears below a set with newer ones

**Implementation Note**: pause for manual confirmation before the next phase.

---

## Phase 5: Saving from the Import Page

### Overview

Add the name form and complete the flow from bank file to dashboard.

### Changes Required:

#### 1. Save logic

**Files**: `src/components/hooks/useSaveTransactionSet.ts`, `src/components/hooks/useImportReview.ts`, `src/lib/transaction-set.ts` and its test

**Intent**: Send the set, keep the review after any failure, and leave cleanly on success.

**Contract**:

- Holds the retry id described under Critical Implementation Details. A pure function in `src/lib/transaction-set.ts` decides whether to reuse it or create a new one; the hook only calls it.
- Blocks a second submit while pending and times out after 30 seconds.
- Remembers that an attempt ended without a definite answer (timeout, network failure or `unknown`), until a save succeeds or a new file is imported.
- On success it turns off the leave warning and opens `/dashboard`. If Back restores the page from the browser cache, the saved review is cleared.

#### 2. Save form

**Files**: `src/components/import/SaveSetForm.tsx`, `src/components/import/ImportReview.tsx`, `src/components/import/CategorySelect.tsx`, `src/components/import/RecordsTable.tsx`, `src/components/import/FilePicker.tsx`

**Intent**: Place the name field (placeholder "np. Maj 2026") and the "Zapisz zestaw" button between the summary and the table, near the `?` count.

**Contract**:

- A missing or too long name shows a field error and takes focus. `name_taken` appears on the same field. If an earlier attempt ended without a definite answer, it also says that the set may already be saved and links to `/dashboard` in a new tab.
- With `?` left, nothing is sent: a message gives the count and focus moves to the first such record's category control, which needs a stable id.
- While saving, the picker and table are inert, so the records can't differ from what was sent. The name field stays editable: the set is saved under the name that was sent, and a later change applies only to the next attempt. `name_taken` states the name that was refused, because the field may already show another one.
- `unauthenticated` shows a sign-in link that opens in a new tab. After an attempt without a definite answer, the message asks for a retry without changes.
- Errors are announced to screen readers, as in `FilePicker`.
- The `FilePicker` hint still says the file itself is never sent, and adds that saving stores the reviewed transactions with long numbers masked.

#### 3. States and documentation

**Files**: `src/components/dev/ImportStates.tsx`, `src/pages/dev/kitchen-sink.astro`, `CLAUDE.md`

**Intent**: Show the form's default, name error, `?` left, saving, signed-out and failed states. Update the note that only the file input is ever disabled (`importNotApplicable`). Add a short "Transaction sets" section to CLAUDE.md covering the RPC, the composite key, exactness and error logging.

### Success Criteria:

#### Automated Verification:

- Unit tests, lint, type checks and build pass: `npm test && npm run lint && npx astro check && npm run build`
- Colour guard passes for the import and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- Smoke test passes: `npm run smoke`

#### Manual Verification:

- The sample month imports, saves and appears on the dashboard, with no leave warning on success
- In the local database, the saved sample has the reviewed record count and total amount, and an edited record matches the screen
- With `?` left, saving sends nothing and focus lands on the first such record
- After signing out in another tab, saving keeps the review, and signing in again lets the same review be saved
- With the network cut after sending, an unchanged retry reaches the dashboard and only one set exists
- After deployment, `wrangler tail` CPU is recorded for saves of 93 and about 500 records in `deployment-plan.md`, with no 1102 error

**Implementation Note**: the last item needs the merged change in production. If 1102 appears, stop and choose between Workers Paid and a lower cap.

---

## Testing Strategy

### Unit Tests:

- Schema: unchanged output for valid records, plus each rejection rule at its boundary (500 and 501 records, 100- and 101-character names, 100 emoji accepted, amounts `±999999999999.99` accepted and `1000000000000` and `0.001` rejected, unmasked number, year `0000`, NUL)
- Amounts in PLN: parsing, formatting and reading back an edited amount, at the edges of the format
- Payload builder and error mapping, including a non-JSON response
- Retry id: reused for an unchanged retry, new after a changed name and after a changed record
- New import cap and date rule; a row with NUL is rejected with its own reason and the other rows are kept

### Integration Tests:

- pgTAP for isolation, rollback and exactness; smoke for the endpoint, the dashboard and users A and B

### Manual Testing Steps:

1. Import the sample file, leave one `?`, press save and check the focus.
2. Resolve it, save as "Maj 2026" and check the dashboard.
3. Import again, save as "maj 2026" and check the name error.
4. Repeat with an expired session and with the network cut.

## Performance Considerations

Workers Free allows 10 ms CPU per request. Parsing and validating 500 records took about 8 ms on a first run on the development laptop, before Astro and Supabase overhead. A save near the cap may therefore still exceed the limit and rely on Cloudflare's tolerance. The 500-record cap also stays below the local API limit of 1,000 rows that S-07 and S-08 would otherwise meet.

## Migration Notes

- The migration only adds objects and is applied before the new Worker is deployed. The current Worker ignores them, so rolling back the Worker is safe.
- If `master` gains a newer migration before the merge, rename this one to a fresh timestamp.
- Deleting an account in Supabase also deletes its sets.
- After the merge, update the rollback target in `context/changes/deployment/deployment-plan.md`.

## Open Risks

- Production CPU for the new endpoint is unknown until it is measured.
- If a response is lost and the user then edits before retrying, a changed name stores a second set, and a changed record with the same name gives `name_taken` while the older version stays stored. Neither can be deleted until S-09. The messages therefore ask for a retry without changes and point to the dashboard.

## References

- Research: `context/changes/first-saved-expense-set/research.md`
- Roadmap: `context/foundation/roadmap.md`, S-03 (issue #4)
- Isolation template: `supabase/tests/database/rls_isolation_fixture.test.sql`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Database

#### Automated

- [x] 1.1 Migration guard passes: `npm run db:check` — fba1509
- [x] 1.2 All migrations apply from scratch: `npx supabase db reset` (this wipes local data) — fba1509
- [x] 1.3 Database tests pass: `npm run test:db` — fba1509

#### Manual

- [x] 1.4 The migration has been read once against the CLAUDE.md rules for user-owned tables — fba1509

### Phase 2: Amounts in PLN

#### Automated

- [ ] 2.1 Unit tests pass with amounts in PLN: `npm test`
- [ ] 2.2 No grosze left in the app code: `! grep -rni "grosz" src`
- [ ] 2.3 Lint, type checks and build pass: `npm run lint && npx astro check && npm run build`

#### Manual

- [ ] 2.4 On `/import`, the sample file shows the same amounts as in the file, and an amount edited to `-12,34` shows correctly in the table and when the dialog is reopened

### Phase 3: Save Endpoint

#### Automated

- [ ] 3.1 Unit tests pass, including one that valid records leave the schema unchanged: `npm test`
- [ ] 3.2 Lint and type checks pass: `npm run lint && npx astro check`
- [ ] 3.3 Production build succeeds: `npm run build`
- [ ] 3.4 Smoke test passes against the local preview: `npm run smoke`

#### Manual

- [ ] 3.5 After a rejected save, the server log shows an error code and no transaction data

### Phase 4: Dashboard List

#### Automated

- [ ] 4.1 Lint, type checks and build pass: `npm run lint && npx astro check && npm run build`
- [ ] 4.2 Colour guard passes for the dashboard and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- [ ] 4.3 Smoke test passes with the new isolation steps: `npm run smoke`

#### Manual

- [ ] 4.4 List, empty, error and 100-character-name states look right on `/dev/kitchen-sink`, on desktop and at phone width
- [ ] 4.5 A set with older transactions, saved last, appears below a set with newer ones

### Phase 5: Saving from the Import Page

#### Automated

- [ ] 5.1 Unit tests, lint, type checks and build pass: `npm test && npm run lint && npx astro check && npm run build`
- [ ] 5.2 Colour guard passes for the import and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- [ ] 5.3 Smoke test passes: `npm run smoke`

#### Manual

- [ ] 5.4 The sample month imports, saves and appears on the dashboard, with no leave warning on success
- [ ] 5.5 In the local database, the saved sample has the reviewed record count and total amount, and an edited record matches the screen
- [ ] 5.6 With `?` left, saving sends nothing and focus lands on the first such record
- [ ] 5.7 After signing out in another tab, saving keeps the review, and signing in again lets the same review be saved
- [ ] 5.8 With the network cut after sending, an unchanged retry reaches the dashboard and only one set exists
- [ ] 5.9 After deployment, `wrangler tail` CPU is recorded for saves of 93 and about 500 records in `deployment-plan.md`, with no 1102 error
