# Categorization Rules (S-04) Implementation Plan

## Overview

The user saves rules (text → category) on a new `/account` page. On the next import, records that match a rule arrive already categorized. This plan assumes S-03 (`first-saved-expense-set`) is merged.

## Current State Analysis

- Imports are decoded, parsed and masked only in the browser. Every record starts with `category: null` (`src/lib/import/bank-records.ts`), so rules have to be loaded into the browser and applied there.
- There is no Account page. `PROTECTED_ROUTES` holds `/dashboard` and `/import` (`src/middleware.ts`).
- Categories are a fixed list in code (`src/lib/categories.ts`) until S-06 gives each user their own.
- The S-03 plan adds `context.locals.supabase`, the first JSON endpoint, a JSON body option in `scripts/smoke.mjs`, and a 500-row import cap. None of it is implemented yet.

## Desired End State

- On `/account`, the user sees their rules, adds one, and deletes one.
- After an import, each record matched by rules for one category has that category. Records whose matching rules disagree, and records no rule matches, show `?`.
- The import summary states how many records rules categorized and how many have conflicting rules.
- If rules can't be loaded, the import stops with a clear message and no review opens.
- No user can see, add to or delete another user's rules.

### Key Discoveries:

- Numbers of 6+ digits are masked before matching (`src/lib/import/mask.ts`). A rule masked the same way still matches a complete number.
- The sample file spells "Poznan" without accents and "Inowrocław" with them, so matching ignores accents.
- `ł` has no Unicode decomposition. Stripping combining marks after NFD handles the other Polish letters but not `ł`.
- Details include the bank's labels ("Adres:", "Numer karty:"), so a rule such as "karty" matches nearly every card payment. The page hint says so.
- The PRD says a record with conflicting rules gets no prediction. S-05 therefore needs to know which records conflicted, not only how many.
- The file input is cleared after each choice (`src/components/import/FilePicker.tsx`), so choosing the same file again works as the retry.

## Decisions

- **Managing:** add and delete only. Deleting needs no confirmation, because a rule is quick to add again.
- **Text:** trimmed, whitespace runs collapsed to one space, numbers masked, then 2 to 100 Unicode code points.
- **Matching:** the rule text appears anywhere in the title or in the details, ignoring case and accents. The two fields are checked separately.
- **Several matches:** one shared category is applied; different categories leave `?`.
- **Duplicates:** one rule per text and user, compared ignoring case and accents. The error names the category already assigned.
- **When rules run:** once per import. Editing a record doesn't re-run them, and manual choices are never changed.
- **Freshness:** every import fetches the current rules.
- **Category:** stored by name; special categories are allowed. A rule whose category is not in the current list is skipped and doesn't count towards a conflict.
- **Limit:** 500 rules per user.
- **Load failure:** the import stops, and the user chooses the file again.

## What We're NOT Doing

- Editing a rule, or creating one from the review screen.
- AI predictions (S-05), or managing categories and deciding what renaming does to rules (S-06).
- Changing categories in saved sets.
- Naming the matching rules on each record.
- Removing bank labels before matching.
- Matching part of a masked number, or telling apart two numbers that mask to the same text.

## Implementation Approach

One pure module normalizes text and applies rules, and both browser and server use its normalization. The server stores the normalized form next to the rule as `match_key`, and a unique index on it refuses duplicates. The import hook parses the file first, so a bad file shows its own error, then fetches the rules, applies them and opens the review.

## Critical Implementation Details

- **Masking and smoke data:** a 13-digit `runId` inside a rule text is masked and stops being unique. The smoke test needs a run-specific suffix made of letters only, derived from `runId`.
- **Masking before sending:** the browser masks the rule text before the request, so a full number never leaves it. The server rejects text that masking would still change, as S-03 does for records.
- **Order on import:** check `latestRead` again after the rules request, or an older import could overwrite a newer one.
- **Logging:** log only a database error's `code`. Its message can contain the rule text.

## Phase 1: Database

### Overview

Add the rules table and prove that users are kept apart.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_categorization_rules.sql`

**Intent**: Store each user's rules, following the CLAUDE.md rules for user-owned tables.

**Contract**:

- `categorization_rules`: `id uuid` primary key with a generated default, `user_id uuid` (default `auth.uid()`, references `auth.users` with `on delete cascade`), `text`, `match_key`, `category` (all `text not null`), `created_at timestamptz not null default now()`.
- Checks: `text` is trimmed and 2 to 100 characters; `match_key` and `category` are not empty.
- Unique index on `(user_id, match_key)`.
- RLS enabled, an explicit grant to `authenticated`, and four separate policies on `(select auth.uid()) = user_id`.
- No category list in the database.

#### 2. Isolation test

**File**: `supabase/tests/database/categorization_rules_isolation.test.sql`

**Intent**: Prove that B can't read, change, delete or forge A's rules.

**Contract**: Follows `rls_isolation_fixture.test.sql`. Adds two cases: the same user can't store one `match_key` twice, and two users can each store it.

### Success Criteria:

#### Automated Verification:

- Migration guard passes: `npm run db:check`
- All migrations apply from scratch: `npx supabase db reset` (this wipes local data)
- Database tests pass: `npm run test:db`

#### Manual Verification:

- The migration has been read once against the CLAUDE.md rules for user-owned tables

**Implementation Note**: pause for manual confirmation before the next phase.

---

## Phase 2: Matching and API

### Overview

Add the matching logic and the endpoints that list, add and delete rules.

### Changes Required:

#### 1. Matching

**Files**: `src/lib/rules/match-rules.ts` with a colocated test, `src/types.ts`

**Intent**: Hold all matching behaviour in one pure module that the browser and the server can import.

**Contract**:

- `CategorizationRule` type in `src/types.ts`: `id`, `text`, `category`.
- `cleanRuleText(text)`: trims, collapses whitespace and masks numbers.
- `toMatchKey(text)`: lower case, NFD without combining marks, `ł` → `l`, runs of whitespace other than line breaks collapsed to one space.
- `applyRules(records, rules, categoryNames)`: returns new records, `appliedCount` and `conflictIds`. It fills only records whose category is `null`. Each record's title and details are normalized once, not once per rule.

#### 2. Browser-safe contract

**File**: `src/lib/rules/rules-api.ts` with a colocated test

**Intent**: Share limits, error codes and response reading without pulling zod into the browser bundle.

**Contract**: Text and rule-count limits; error codes with fixed Polish messages: `unauthenticated`, `invalid_input`, `duplicate`, `limit_reached`, `not_configured`, `unknown`. `duplicate` carries the existing category, and its message names it. An unrecognised or non-JSON response maps to `unknown`. Reuse S-03's code-point length helper.

#### 3. Validation and service

**Files**: `src/lib/services/rule-schema.ts` with a colocated test, `src/lib/services/categorization-rules.ts`

**Intent**: Validate strictly, then read and write through `locals.supabase`.

**Contract**:

- Schema: `cleanRuleText(text) === text`; 2 to 100 code points; `toMatchKey(text)` has at least 2; no line break, NUL or unpaired surrogate; category in `DEFAULT_CATEGORIES`.
- List: ordered by `match_key`, then `id`.
- Add: refuses when the user already has 500 rules. On `23505`, looks up the existing rule's category by `match_key`. Two simultaneous requests may pass the limit by a few, which is harmless below the API's 1,000 rows.
- Delete: by id. A rule that is already gone, or belongs to someone else, counts as success and reveals nothing.

#### 4. Endpoints

**Files**: `src/pages/api/rules.ts`, `src/pages/api/rules/[id].ts`

**Intent**: Connect requests to the service, always checking the user and never redirecting.

**Contract**: `prerender = false`.

- `GET /api/rules` → 200 `{ rules }` with `Cache-Control: no-store`.
- `POST /api/rules` with a small `application/json` body → 201 `{ rule }`.
- `DELETE /api/rules/[id]` → 204; an id that isn't a UUID → 400.
- Errors are `{ error: code }` with 400, 401, 409 (`duplicate` with `category`, and `limit_reached`), 500 or 503.

#### 5. Smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Cover the endpoints, and prove isolation in the cross-user block.

**Contract**: Signed out gives 401; A adds a rule (201); the same text in other capitals gives 409; B's list lacks it; B deleting it by id gives 204 and A still has it; A deletes it. The last step leaves no rule behind in production accounts. The runner needs a way to pass A's new id to later steps.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint and type checks pass: `npm run lint && npx astro check`
- Production build succeeds: `npm run build`
- Smoke test passes against the local preview: `npm run smoke`

#### Manual Verification:

- After a refused duplicate, the server log contains no rule text

**Implementation Note**: pause for manual confirmation before the next phase.

---

## Phase 3: Account Page

### Overview

Let the user see, add and delete rules.

### Changes Required:

#### 1. Page and navigation

**Files**: `src/pages/account.astro`, `src/middleware.ts`, `src/components/dashboard/DashboardCard.astro`

**Intent**: Add a protected "Konto" page with a "Reguły kategoryzacji" section and link to it from the dashboard.

**Contract**: `/account` joins `PROTECTED_ROUTES`. The page loads the rules on the server and passes them to the island, or passes a load error that can't be mistaken for an empty list.

#### 2. Rules island

**Files**: `src/components/rules/RulesManager.tsx`, `src/components/hooks/useRules.ts`, `src/components/import/CategorySelect.tsx`

**Intent**: Show the add form above the list, and keep what the user typed after any error.

**Contract**:

- The form has a text field (placeholder "np. LIDL"), a category select and an "Dodaj regułę" button. Reuse the category options from `CategorySelect` instead of copying them.
- A hint says that text matches anywhere in the title or details, including the bank's labels, and that long numbers are stored masked.
- Missing or invalid fields show a field error and take focus. `duplicate` appears on the text field.
- A new rule appears in the same order as the server list, in its masked form, and the form is cleared.
- Each delete button names its rule for screen readers. After a delete, focus moves to the section heading. A failed delete keeps the rule and shows an error.
- Buttons can't be submitted twice while a request is pending. `unauthenticated` shows a sign-in link that opens in a new tab.

#### 3. States

**Files**: `src/components/dev/RulesStates.tsx`, `src/pages/dev/kitchen-sink.astro`, `package.json`, `scripts/smoke.mjs`

**Intent**: Show every state on the development page and keep the new view on tokens.

**Contract**: List, empty, load error, field errors, duplicate, saving, delete failed, signed out and a 100-character text. Add `src/pages/account.astro` and `src/components/rules/*` to the `check-ui-literals.mjs` entry. Smoke: anonymous `/account` redirects to sign-in, and a signed-in user gets the page.

### Success Criteria:

#### Automated Verification:

- Unit tests, lint, type checks and build pass: `npm test && npm run lint && npx astro check && npm run build`
- Colour guard passes for the account, rules, dashboard and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- Smoke test passes: `npm run smoke`

#### Manual Verification:

- All rule states look right on `/dev/kitchen-sink`, on desktop and at phone width
- Rules can be added and deleted using only the keyboard, and focus is never lost
- Adding "lidl" after "LIDL" is refused and the message names the existing category
- A rule with a full account number appears masked in the list, and the request contains only the masked form

**Implementation Note**: pause for manual confirmation before the next phase.

---

## Phase 4: Rules on Import

### Overview

Apply the rules between parsing the file and opening the review.

### Changes Required:

#### 1. Loading and applying

**Files**: `src/components/hooks/useImportReview.ts`, `src/lib/import/import-errors.ts`, `src/types.ts`

**Intent**: Fetch the current rules after a file parses, apply them, then load the review.

**Contract**:

- A file error is shown without requesting rules.
- New import errors with Polish messages: `rules_signed_out` (sign in again, then choose the file again) and `rules_unavailable` (network failure, timeout after 15 seconds, or any other response).
- On either error no review opens. `importBankFile()` stays synchronous and knows nothing about rules.
- `ImportSummary` gains the rule result: `appliedCount` and `conflictIds`. Both describe the moment of import and don't change with later edits. Tests and development states that build a summary are updated.

#### 2. Messages

**Files**: `src/components/import/ImportSummaryPanel.tsx`, `src/components/import/FilePicker.tsx`

**Intent**: Show what the rules did, and why an import stopped.

**Contract**: The summary adds "Skategoryzowane przez reguły: N" and, when there are any, "Sprzeczne reguły (?): N". Both lines are hidden when no rule matched. `rules_signed_out` comes with a sign-in link that opens in a new tab.

#### 3. States and documentation

**Files**: `src/components/dev/ImportStates.tsx`, `src/pages/dev/kitchen-sink.astro`, `CLAUDE.md`

**Intent**: Show the new states, and record the rules for the next change.

**Contract**: States: summary with applied rules, summary with conflicts, and both load errors. A short "Categorization rules" section in CLAUDE.md covers matching, `match_key`, masking, the 500 limit, and that S-05 must not predict for records in `conflictIds`.

### Success Criteria:

#### Automated Verification:

- Unit tests, lint, type checks and build pass: `npm test && npm run lint && npx astro check && npm run build`
- Colour guard passes for the import and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- Smoke test passes: `npm run smoke`

#### Manual Verification:

- With the rule "bindrich → Spożywcze", importing the sample fills every matching record, and the count agrees with the table
- The rule "poznań" matches records that contain "Poznan"
- Adding "piek → Inne" leaves the records both rules match at `?` and counts them as conflicts
- A rule added in another tab applies to the next import without reloading the import page
- After signing out in another tab, choosing a file shows the sign-in message and no review; signing in and choosing it again works
- A category changed by hand stays as chosen after the record's title is edited

**Implementation Note**: pause for manual confirmation before closing the change.

---

## Testing Strategy

### Unit Tests:

- Matching: title only, details only, case, each Polish letter in both directions, no match across the title and details, one shared category, conflict, skipped unknown category, no rules
- A complete number in a rule matches the masked record; applying rules never changes any field but the category
- Schema boundaries: 1, 2, 100 and 101 characters, text that is only accents, unmasked number, line break, NUL, unknown category
- Response reading: every error code, `duplicate` with a category, and a non-JSON response

### Integration Tests:

- pgTAP for isolation and uniqueness; smoke for the endpoints, the page redirect and users A and B

### Manual Testing Steps:

1. Add "bindrich → Spożywcze" on `/account` and import the sample file.
2. Add "piek → Inne", import again and check the conflicts.
3. Delete "piek", import again and check that the conflicts are gone.
4. Sign out in another tab, choose a file and check the message.

## Performance Considerations

The largest case is 500 records against 500 rules: 250,000 rule checks of up to two text searches each, in the browser. Normalizing each record once keeps it cheap. The Worker only validates one rule or returns a short list, so the 10 ms CPU limit isn't a concern.

## Migration Notes

- The migration only adds a table. The running Worker ignores it, so rolling back the Worker is safe.
- If `master` gains a newer migration before the merge, rename this one to a fresh timestamp.
- After the merge, update the rollback target in `context/changes/deployment/deployment-plan.md`.

## Open Risks

- If S-03 lands differently from its plan, check `locals.supabase`, the code-point helper and the smoke JSON helper before phase 2.
- A change to `toMatchKey` later would leave stored keys outdated. Imports are unaffected because they normalize the rule text, but duplicate detection would need a backfill.

## References

- Roadmap: `context/foundation/roadmap.md`, S-04 (issue #5)
- Requirements: `context/foundation/prd.md`, FR-006 and Business Logic
- S-03 plan: `context/changes/first-saved-expense-set/plan.md`
- Isolation template: `supabase/tests/database/rls_isolation_fixture.test.sql`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Database

#### Automated

- [ ] 1.1 Migration guard passes: `npm run db:check`
- [ ] 1.2 All migrations apply from scratch: `npx supabase db reset` (this wipes local data)
- [ ] 1.3 Database tests pass: `npm run test:db`

#### Manual

- [ ] 1.4 The migration has been read once against the CLAUDE.md rules for user-owned tables

### Phase 2: Matching and API

#### Automated

- [ ] 2.1 Unit tests pass: `npm test`
- [ ] 2.2 Lint and type checks pass: `npm run lint && npx astro check`
- [ ] 2.3 Production build succeeds: `npm run build`
- [ ] 2.4 Smoke test passes against the local preview: `npm run smoke`

#### Manual

- [ ] 2.5 After a refused duplicate, the server log contains no rule text

### Phase 3: Account Page

#### Automated

- [ ] 3.1 Unit tests, lint, type checks and build pass: `npm test && npm run lint && npx astro check && npm run build`
- [ ] 3.2 Colour guard passes for the account, rules, dashboard and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- [ ] 3.3 Smoke test passes: `npm run smoke`

#### Manual

- [ ] 3.4 All rule states look right on `/dev/kitchen-sink`, on desktop and at phone width
- [ ] 3.5 Rules can be added and deleted using only the keyboard, and focus is never lost
- [ ] 3.6 Adding "lidl" after "LIDL" is refused and the message names the existing category
- [ ] 3.7 A rule with a full account number appears masked in the list, and the request contains only the masked form

### Phase 4: Rules on Import

#### Automated

- [ ] 4.1 Unit tests, lint, type checks and build pass: `npm test && npm run lint && npx astro check && npm run build`
- [ ] 4.2 Colour guard passes for the import and kitchen-sink files: `node scripts/check-ui-literals.mjs <files>`
- [ ] 4.3 Smoke test passes: `npm run smoke`

#### Manual

- [ ] 4.4 With the rule "bindrich → Spożywcze", importing the sample fills every matching record, and the count agrees with the table
- [ ] 4.5 The rule "poznań" matches records that contain "Poznan"
- [ ] 4.6 Adding "piek → Inne" leaves the records both rules match at `?` and counts them as conflicts
- [ ] 4.7 A rule added in another tab applies to the next import without reloading the import page
- [ ] 4.8 After signing out in another tab, choosing a file shows the sign-in message and no review; signing in and choosing it again works
- [ ] 4.9 A category changed by hand stays as chosen after the record's title is edited
