# Import a bank CSV and review every record — Plan Brief

> Full plan: `context/changes/csv-import-review/plan.md`
> Research: `context/changes/csv-import-review/research.md`

## What & Why

Roadmap S-02 (US-01, FR-007–FR-009). A signed-in user uploads their bank's CSV export and sees every record (date, title, amount, description) on a review screen with category `?`. They can edit any record and pick a category from a default list that includes special categories. Any other format is rejected. Together with S-03 (save a named set), this is the north-star flow: bank CSV in, categorized set out.

## Starting Point

The app has auth, a placeholder dashboard and one shadcn component. There is no CSV parsing, no test runner, no shared types and no domain data. The research established the real export format from an anonymized sample:
- Windows-1250, comma-delimited, quoted fields;
- 7 named columns plus 4–6 description fragments;
- a signed dot-decimal `Kwota`;
- pending `Blokada` holds in real exports.

## Desired End State

On a protected `/import` page, the user picks the CSV. The browser decodes, parses and masks it, and shows a summary plus a table of every valid record:
- the summary gives the record count, the `?` count, skipped holds and rejected rows with line numbers;
- each row has a category picker and an edit dialog.

Unit tests prove the import is exact against the real sample: 93 records, amounts and dates identical to the file. They also prove that no title or description keeps an unmasked number of 6 or more digits.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Where parsing runs | Browser only; the raw file is never uploaded | Masking must happen on the client before data can reach the DB or AI | Plan (user: client-side masking) |
| Masking | Numbers with 6+ digits (space-separated groups and the bank's `*` count) → `12****56` style, length kept, spaces dropped | Hides card, phone and account numbers and PESEL while dates, amounts and store numbers stay readable | Plan |
| When masking runs | When the file is parsed, and again on every edit | Unmasked numbers never sit in app state, so S-03 and S-05 can't leak them | Plan |
| Title | Merchant (`Lokalizacja: Adres:`), else counterparty name, else transaction type | The CSV has no title column, and `Tytuł` is digits-only in 70 of 91 rows | Research + Plan |
| Description | Transaction type + every fragment, ends trimmed, joined with ` \| ` | Keeps every word S-04 rules and S-05 could match, including the type | Plan |
| Date | `Data operacji` (booking date) | Matches how the export period is filtered | Plan |
| Amount | Signed integer grosze, computed with string arithmetic | Exact, with no float rounding, for S-03 and S-07 | Research |
| Encoding | Strict UTF-8 first, else Windows-1250; `�` in the text → rejected as damaged | Handles editor re-saves the way four third-party parsers do | Research |
| Pending holds | Skipped, with a visible count | The booked row arrives in a later export, so nothing is lost and nothing is counted twice | Plan |
| Invalid rows | Valid rows are imported; invalid ones are listed with line and reason | User choice; file-format problems still reject the whole file | Plan |
| Categories | 13 spending + Przychód, Zwrot, Przelew własny | Follows the PRD's three special kinds; refunds aren't income | Plan |
| Editing UX | Table with a category picker per row + an edit dialog | Category is one click; validation and re-masking live in one place | Plan |
| Review state | Memory only, with a warning before leaving | No financial data in storage on shared family devices | Plan |
| Tests | Vitest + a CI step; the sample as a byte-exact fixture | Standard for Vite/Astro and reusable by later slices | Plan |
| CSV parser | Hand-written RFC 4180, no dependency | About 40 lines, identical in the browser and Node | Research |

## Scope

**In scope:**
- The protected `/import` page, a dashboard link, and the React review island.
- Pure modules for decoding, parsing, mapping, masking, title, review state and categories.
- Vitest with fixture and variant tests, plus a CI step.
- Smoke steps for `/import`, CLAUDE.md, and a PRD guardrail note.
- Production rollout behind the Workers Paid gate.

**Out of scope:**
- Saving or naming sets, any table or endpoint (S-03).
- Rules (S-04) and AI predictions (S-05).
- A per-user category list (S-06).
- Adding or deleting records, and bulk categorization.
- Showing unmasked numbers.
- Duplicate detection, other banks and multi-currency.
- Keeping a review across reloads.
- Server-side parsing, a header redesign, and React component tests.

## Architecture / Approach

`File` → `importBankFile(bytes)` runs entirely in the browser:
1. size cap;
2. UTF-8 / Windows-1250 decode;
3. RFC 4180 parse;
4. header check on the first 7 cells;
5. row cap;
6. per-row mapping: holds skipped, invalid rows listed, title derived, description built, both masked.

The result is an `ImportSummary` held by a pure `reviewReducer`, which `useImportReview` wires to React. `ImportedRecord` in `src/types.ts` is the contract S-03 will persist: date, title, amountGrosze, description, category.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Test tooling, decoding and CSV parsing | Vitest + CI step, protected fixture, file-level accept/reject with Polish messages | A real export differs from the sample (checked locally with `BANK_CSV_PATH`) |
| 2. Record mapping and masking | Exact records, title rule, masking, holds and invalid rows, categories, review reducer | Masking false positives or misses on real data |
| 3. Import page and review screen | `/import` island: summary, table, category picker, edit dialog, leave warning | shadcn styling in the dark look; up to 2,000 rows |
| 4. Smoke test, docs and production rollout | `/import` smoke steps, CLAUDE.md, PRD note, production deploy | Workers Paid gate must be done first (👤) |

**Prerequisites:** the anonymized sample (in the repo); an unmodified real export on your machine for the local check; the Workers Paid upgrade before the Phase 4 merge.
**Estimated effort:** about 3–4 sessions across 4 phases.

## Open Risks & Assumptions

- Real exports may contain types, fragment keys or layouts the sample lacks. The parser does not whitelist types, and the local `BANK_CSV_PATH` check catches layout surprises before rollout.
- Masking may hide a harmless number of 6+ digits (e.g. a store id or interest-rate digits). This was accepted when choosing the threshold.
- Masking misses numbers split by `-` (`600-700-800`, `1234-5678-9012-3456`), which keeps dates and postcodes readable. The bank's own fields are contiguous, so only text the user types in an edit is exposed. Accepted in plan review (F1).
- Skipping holds and invalid rows knowingly narrows the PRD's "no record dropped" guardrail. Both are visible to the user and recorded in the PRD in Phase 4.
- Line endings and encoding of an unmodified real export are unconfirmed. The parser accepts both variants.

## Success Criteria (Summary)

- A user can upload their real bank CSV and see every booked record correctly dated, priced and titled, with sensitive numbers masked.
- Any record can be edited and given a category from the default list, and edits stay masked.
- A file in any other format, or a damaged file, is rejected with a clear Polish message.
