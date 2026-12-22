# Import a bank CSV and review every record Implementation Plan

## Overview

Roadmap S-02 (issue #3, US-01, FR-007–FR-009): a signed-in user picks their bank's CSV export (PKO BP iPKO "historia rachunku") on a new `/import` page. The browser decodes, parses and masks it, and shows every record (date, title, amount, details) on a review screen with category `?`. The user can edit any record and pick a category from a default list that includes three special categories. A file in any other format is rejected with an error. Nothing is saved; saving a named set is S-03.

Everything runs in the browser, because the user requires that sensitive numbers be masked on the client before any data leaves it. The raw file is never uploaded.

## Current State Analysis

- No CSV parser, no encoding library, no test runner, no `src/types.ts`, no domain tables, and only one shadcn component (`src/components/ui/button.tsx`). Research: `context/changes/csv-import-review/research.md` §8–§10.
- The only interaction pattern is "native form POST, then redirect with `?error=<code>`". Codes map to fixed Polish messages through a closed map with an own-key check (`src/lib/auth-errors.ts:14-27,50-58`). React islands mount with `client:load` (`src/pages/auth/signin.astro:22`). There are no `fetch(` calls in `src`.
- Middleware protects routes by prefix: `PROTECTED_ROUTES = ["/dashboard"]` (`src/middleware.ts:4,18-21`).
- Pages hard-code a dark "cosmic" look (`src/pages/dashboard.astro:8-9`), while the shadcn tokens default to the light set. `.dark` tokens exist (`src/styles/global.css:4,41`) but are never applied.
- The sample `context/foundation/test_anonymized_data.csv` is tracked in git:
  - Windows-1250, comma-delimited, fully quoted, LF line endings, no BOM.
  - 1 header line, 93 data rows of 12 fields each. Amounts: 8 `+`, 85 `-`.
  - Real exports vary: 11–13 columns, UTF-8 after an editor re-save, pending `Blokada` holds with an empty `Data operacji` (research §1, §4, E1).
- `tsconfig` extends `astro/tsconfigs/strict`, which already sets `allowImportingTsExtensions`.
- Installed Vite is 8.3.0, and vitest 5.1.2 declares `vite ^6.4 || ^7 || ^8` as its peer.
- `@types/node` is present transitively (24.x), so tests can use `node:fs`.
- CI (`.github/workflows/ci.yml:18-26`) runs `db:check`, `astro sync`, lint, `astro check` and build. It has no unit-test step.
- The smoke harness sends only urlencoded bodies (`scripts/smoke.mjs:38-49`). Its anonymous-redirect steps start at `scripts/smoke.mjs:182`, and its isolation block is at `:259-278`.
- Infra gate: "Upgrade to Workers Paid ($5/month) before CSV import ships" is unticked (`context/changes/deployment/deployment-plan.md:242`). Browser parsing adds no Worker CPU, but the gate stays as decided (fresh-isolate CPU, `deployment-plan.md:164`).

## Desired End State

A signed-in user opens `/import`, either from a link on the dashboard or directly; an anonymous visitor is sent to sign in and back. They choose the bank CSV and see:

- a summary: number of records, number still `?`, a notice of skipped pending holds, and a list of rejected rows with line numbers and reasons;
- a table of every valid record in file order: date (`dd.mm.yyyy`), title, amount (`-12,34 zł`), details and a category picker. Every category starts as `?`;
- an `Edytuj` dialog per row for date, title, amount and details, with validation. Edited title and details text is masked again on save.

These files are rejected outright with a fixed Polish message, and no review screen is shown:
- a file in another format;
- a file damaged by an editor (contains `�`);
- an empty file;
- a file over 1 MB or over 2,000 rows;
- a file with no valid rows.

Leaving the page while a review is open triggers the browser's leave confirmation. Unit tests prove the parse is exact against the real sample: 93 records, with amounts and dates identical to the file. They also prove that no title or details holds an unmasked number of 6 or more digits.

### Key Discoveries:

- A naive `split(",")` breaks 6 sample rows (commas inside quotes at lines 6, 37, 64, 83, 84, 94), so an RFC 4180 parser is required (research §1).
- Strict UTF-8 decode of the sample fails at byte 137, and `TextDecoder("windows-1250")` works in browsers, workerd and Node (research §7, E2). Never use `iso-8859-2`.
- `Kwota` always matches `[+-]\d+\.\d{2}`, and the sign is the only reliable direction signal (research §2, §4).
- Simulating the agreed rules on the sample gives these results (checked during planning):
  - Title sources: 69 rows from `Lokalizacja: Adres:`, 18 from `Nazwa odbiorcy/nadawcy`, 6 fall back to the type.
  - After masking, 0 rows still contain a run of 6+ digits.
  - Masking is idempotent on every row.
- The sample was damaged once by an editor that re-saved it as UTF-8 (research Follow-up 2). The committed fixture needs protection from that.

## What We're NOT Doing

- **Saving or naming a set**, any database table, migration or API endpoint. That is S-03, which persists `date`, `title`, `amountGrosze`, `details` and `category` exactly as reviewed.
- **Categorization rules (S-04), AI predictions (S-05) and automatic detection of income, refunds or transfers.** Every record starts as `?`.
- **A per-user category list (S-06).** The default list is a code constant.
- **Adding, deleting or splitting records during review**, and bulk category assignment.
- **Showing unmasked numbers** anywhere, and masking columns 1–6 (`Kwota` and `Data operacji` stay exact).
- **Duplicate detection** across imports or overlapping exports.
- **Other banks' formats and multi-currency.** A non-PLN row is a rejected row.
- **Keeping a review across reloads.** It lives in memory only.
- **Server-side parsing, an upload endpoint and multipart support in the smoke test.**
- **An app header, navigation redesign or Account page.** Plain links only.
- **React component tests.** The island is verified by hand; its logic is unit-tested through the pure reducer.
- **Using `Data waluty`, `Saldo po transakcji` or `Oryginalna kwota operacji`** as record fields. `Data waluty` and `Saldo po transakcji` are dropped; `Oryginalna kwota operacji` stays readable inside the details.
- **Adding `npm test` to the Workers Builds build command.** CI gates every PR into `master`.

## Implementation Approach

Pure modules come first, then UI, then rollout. Phases 1–2 build framework-free modules in `src/lib/import/`, with no `astro:` imports, unit-tested with Vitest against a byte-exact copy of the real sample. Phase 1 owns the file-level contract: decode, parse, reject other formats. Phase 2 owns the record-level contract: map rows, mask, derive titles, keep the review state. Phase 3 wires those modules into a React island on a protected page. Phase 4 adds smoke coverage, docs, the PRD note and the production rollout behind the Workers Paid gate.

The import's output is defined, not copied. Amount and date are exact. The title is derived by a documented rule. The details are the transaction type plus every fragment. Title and details are masked. Holds and unreadable rows are skipped visibly. Phase 4 records these as deliberate exceptions to the PRD's "import is exact" guardrail.

## Critical Implementation Details

- **Fixture bytes:** an editor that opens the Windows-1250 fixture as UTF-8 and saves it replaces every Polish letter with `�`, and that cannot be recovered. The fixture gets `-text` in `.gitattributes` and an integrity test. Only edit it in an editor set to Windows-1250.
- **Date display:** never format through `new Date("YYYY-MM-DD")`. That parses as UTC midnight and can display the previous day in a timezone west of UTC. Format from the string parts.
- **Vitest config:** use a plain `vitest.config.ts`, not Astro's `getViteConfig`, which would load the Cloudflare adapter and its workerd/Vite environment into the test run. The modules under test need only the `@` alias.
- **Island SSR:** `client:load` renders the island on the server first. Decoding and parsing must run only in event handlers, never during render.
- **Dialog and Select portals:** shadcn Dialog and Select content portals into `document.body`. So the `dark` class must sit on `<html>`, not on a wrapper, or portalled content renders with light tokens.

## Phase 1: Test tooling, decoding and CSV parsing

### Overview

Add Vitest with a CI step. Commit the sample as a protected fixture. Build the file-level import contract: byte-size cap, encoding detection, RFC 4180 parsing, header check, row-count cap and fixed Polish error messages.

### Changes Required:

#### 1. Vitest

**File**: `package.json`, `vitest.config.ts` (new)

**Intent**: Add a unit-test runner that later slices can reuse, without coupling tests to the Astro/Cloudflare build.

**Contract**:
- `vitest` (^5.1, peer range includes the installed Vite 8) goes in `devDependencies`. `npm ls vite` must still show a single Vite version.
- Script `"test": "vitest run"`.
- `vitest.config.ts`: `resolve.alias` `@` → `./src`; `test.environment: "node"`; `test.include: ["src/**/*.test.ts"]`.
- Tests import `describe`/`it`/`expect` from `vitest` explicitly, so no globals and no tsconfig change are needed.

#### 2. CI step

**File**: `.github/workflows/ci.yml`

**Intent**: Run unit tests on every push and PR so the exactness tests gate merges.

**Contract**: The `ci` job gets `- run: npm test` after `npx astro check` and before `npm run build`.

#### 3. Fixture

**File**: `src/lib/import/__fixtures__/pko-sample.csv` (new, byte-exact copy of `context/foundation/test_anonymized_data.csv`), `.gitattributes` (new)

**Intent**: Test against the real sample bytes and protect them from line-ending conversion.

**Contract**:
- Copy with `cp`, never through an editor.
- `.gitattributes` contains `*.csv -text`.
- The context copy stays as research evidence.

#### 4. Decoding

**File**: `src/lib/import/decode.ts` (new)

**Intent**: Turn file bytes into text whether the user uploads the bank's Windows-1250 export or a UTF-8 re-save. Detect a re-save that already destroyed the Polish letters.

**Contract**:
- `decodeBankFile(bytes: Uint8Array): { ok: true; text: string; encoding: "utf-8" | "windows-1250" } | { ok: false; error: "damaged_encoding" }`.
- Try `new TextDecoder("utf-8", { fatal: true })` first. A UTF-8 BOM is stripped by default.
- If that succeeds and the text contains U+FFFD, return `damaged_encoding`.
- If it throws, decode with `new TextDecoder("windows-1250")`.

#### 5. CSV parser

**File**: `src/lib/import/csv.ts` (new)

**Intent**: A dependency-free RFC 4180 parser, identical in the browser and Node. About 40 lines; research E3 recommends it over papaparse and csv-parse.

**Contract**:
- `parseCsv(text: string): { ok: true; records: CsvRecord[] } | { ok: false; error: "wrong_format" }`, with `CsvRecord = { line: number; fields: string[] }`.
- Comma delimiter. A `"`-quoted field may contain commas, newlines and doubled quotes (`""` → `"`). Fields may be unquoted. LF and CRLF line endings.
- `line` is the 1-based physical line where the record starts (the header is line 1), so a quoted newline shifts later line numbers correctly.
- Completely empty lines (e.g. a trailing newline) produce no record. A line of only commas is a record.
- An unterminated quote at end of input returns `wrong_format`.

#### 6. File-level checks and error messages

**File**: `src/lib/import/bank-file.ts` (new), `src/lib/import/import-errors.ts` (new)

**Intent**: Reject everything that isn't the supported export before any row is read (US-01). User-facing messages follow the house pattern of fixed Polish text per code.

**Contract**:
- `checkBankFile(bytes: Uint8Array): { ok: true; dataRows: CsvRecord[] } | { ok: false; error: ImportFileError }`.
- Checks, in order:
  1. Byte length over `MAX_FILE_BYTES` (1,048,576, exported) → `too_large`. This runs before decoding.
  2. Decode (above).
  3. Parse (above).
  4. No records at all (a 0-byte file or blank lines only) → `empty`.
  5. The first 7 header cells, trimmed, must equal `Data operacji`, `Data waluty`, `Typ transakcji`, `Kwota`, `Waluta`, `Saldo po transakcji`, `Opis transakcji`, else `wrong_format`. The total column count is not checked; extra cells may be bare or `""`.
  6. Zero data rows → `empty`.
  7. More than 2,000 data rows → `too_many_rows`.
- `import-errors.ts` holds a closed `IMPORT_FILE_ERROR_MESSAGES` map. `ImportFileError = keyof typeof …`. The own-key check copies `src/lib/auth-errors.ts:50-58`.
- Codes:
  - `too_large`
  - `damaged_encoding`: say the Polish letters were lost by saving in an editor, and download the export again.
  - `wrong_format`: not a bank history CSV in the supported format.
  - `empty`
  - `too_many_rows`
  - `no_valid_rows`: used in Phase 2.
  - `read_failed`: the browser could not read the file; used in Phase 3.
- The Phase 2 row reasons are added to the same file.

#### 7. Tests

**File**: `src/lib/import/decode.test.ts`, `csv.test.ts`, `bank-file.test.ts`, `real-export.test.ts` (new)

**Intent**: Prove the file contract on the real sample and on every variant the research found in real exports.

**Contract**:
- **Fixture integrity:** the committed fixture is not valid UTF-8, contains no U+FFFD after Windows-1250 decoding, and contains `Obciążenie` and `Płatność kartą`.
- **Fixture parse:**
  - 94 records of 12 fields; the header passes; 93 data rows.
  - The comma-containing fields at lines 6, 37, 64, 83, 84 and 94 stay single fields.
  - `"Nazwa i nr identyfikatora: PESEL, 12312312312"` (line 94) is one field.
- **Encoding variants:** each of these yields the same fields as the original:
  - a UTF-8 re-encode of the decoded fixture;
  - the same with a UTF-8 BOM;
  - a CRLF version.
- **Damaged encoding:** UTF-8 text containing `\uFFFD` → `damaged_encoding`.
- **Format variants:**
  - unquoted fields;
  - `""` empty header cells;
  - 11 and 13 total columns;
  - a quoted field with a newline: later `line` values shift by one;
  - a doubled quote.
- **Rejections:**
  - unterminated quote → `wrong_format`;
  - a foreign header such as `Date,Amount,Description` → `wrong_format`;
  - `%PDF-1.7` followed by binary bytes → `wrong_format`;
  - header only, with or without a trailing newline → `empty`;
  - a 0-byte file, and a file of blank lines only → `empty`;
  - 1,048,577 bytes → `too_large`;
  - 2,001 data rows → `too_many_rows`.
- **`real-export.test.ts`:** `describe.skipIf(!process.env.BANK_CSV_PATH)`. It reads that file, asserts `checkBankFile` succeeds, and logs only counts (data rows, detected encoding). The real file never enters the repo or the output.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test` (fixture, encoding variants, format variants and rejections)
- Linting passes: `npm run lint`
- Type checking passes: `npx astro check`
- Production build passes: `npm run build`
- A single Vite version is installed: `npm ls vite`
- The CI `ci` job runs `npm test` and is green on the PR

#### Manual Verification:

- 👤 `BANK_CSV_PATH=<unmodified real export> npm test` passes the file-level checks and prints only counts

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 2: Record mapping and masking

### Overview

Turn data rows into review records:
- exact date and amount;
- derived title;
- details built from the type and fragments;
- masking of 6+ digit numbers;
- skipped holds and listed invalid rows.

Add the default category list and the pure review-state reducer that the island will use.

### Changes Required:

#### 1. Shared types

**File**: `src/types.ts` (new)

**Intent**: The record shape is the contract S-03 persists, so it is declared once, where CLAUDE.md puts DTOs.

**Contract**:
- `ImportedRecord { id: string; line: number; date: string; title: string; amountGrosze: number; details: string; category: string | null }`.
  - `date` is `YYYY-MM-DD`.
  - `amountGrosze` is a signed integer.
  - `category: null` is shown as `?`.
  - `id` (`line-<n>`) and `line` are review-only; the other five fields are what S-03 saves.
- `RejectedRow { line: number; reason: RowRejectReason }`.
- `ImportSummary { records: ImportedRecord[]; skippedHolds: number; rejectedRows: RejectedRow[]; dataRowCount: number }`.
- `RecordEdit { date: string; title: string; amountGrosze: number; details: string }`.

#### 2. Masking

**File**: `src/lib/import/mask.ts` (new)

**Intent**: User decision: mask every number of 6+ digits in text from column 7 onward. That covers card, phone and account numbers, PESEL and references. It happens on the client before the data can reach the DB or the AI model. The rule must be idempotent, because it is re-applied on every edit.

**Contract**:
- `maskNumbers(text: string): string`.
- **Group:** a maximal run of `[0-9*]` that contains at least one digit. The bank's own `*` belong to the group.
- **Joining:** the next group joins the token across exactly one space, when it starts with a digit and has ≥ 2 digits. Two exceptions:
  - A group directly after `<digit>,` or `<digit>.` (a decimal fraction) never joins forward.
  - `-`, `:`, `.` and `,` never join groups.
- **Threshold:** a token with ≥ 6 digits (`*` not counted) is masked.
- **Output:** remove the spaces, keep the first 2 and last 2 characters, and replace every character between them with `*`. Shorter tokens stay exactly as written.
- **Accepted gap:** groups split by `-` never join, so a hyphenated phone or card number (`600-700-800`, `1234-5678-9012-3456`) stays visible. The bank's own fields are contiguous, so the gap only affects text the user types in an edit.
- Expected results (the test table):

  | Input | Output |
  | --- | --- |
  | `12345678901234567890123456` | `12**********************56` |
  | `48 123 123 123` | `48*******23` |
  | `123456******1234` | `12************34` |
  | `McDonalds 61600636` | `McDonalds 61****36` |
  | `Spotify P123123123` | `Spotify P12*****23` |
  | `PESEL, 12312312312` | `PESEL, 12*******12` |
  | `PL61 1090 1014 0000 0712 1981 2874` | `PL61**********************74` |
  | `000000123456789000000123456789` | `00**************************89` |
  | `123456` | `12**56` |
  | `3,300000%` | `3,30**00%` |
  | `NR 12345678901234567890123456 3 M DO 28-01-2027` | `NR 12**********************56 3 M DO 28-01-2027` |
  | `KAPITAŁ: 0,00 12345678901234567890123456` | `KAPITAŁ: 0,00 12**********************56` |
  | `12345`, `2026-10-15 17:21`, `124.00`, `NETTO 4498`, `40-086 GLIWICE`, `Mickiewicza 1, Gdynia`, `26M09`, `PIT-28`, `600-700-800` | unchanged |

#### 3. Title

**File**: `src/lib/import/title.ts` (new)

**Intent**: User decision: the CSV has no title column, so the title is the merchant or counterparty, by a documented and deterministic rule.

**Contract**:
- `deriveTitle(type: string, fragments: string[]): { text: string; source: "location" | "counterparty" | "type" }`. `text` is unmasked; the mapper masks it. `source` names the rule that matched, so tests can count the sources.
- Rules, first match wins:
  1. The first fragment that starts with `Lokalizacja:` and contains `Adres:`: the text after `Adres:` up to ` Miasto:` or ` Kraj:` (or the end).
  2. The first fragment that starts with `Nazwa odbiorcy:` or `Nazwa nadawcy:`: the text after its first `:`.
  3. The trimmed `type`.
- In each case trim and collapse whitespace runs, and skip a rule that yields an empty string.
- Sample results:
  - line 2: `bilet.kolejeslaskie.pl`
  - line 3: `PIEK CUK. BINDRICH SP.`
  - line 5: `Jan`
  - line 32: `Opłata składki ubezpieczeniowej`
  - line 94: `URZĄD SKARBOWY`

#### 4. Row mapping

**File**: `src/lib/import/bank-records.ts` (new)

**Intent**: Map data rows to records with exact amounts and dates.
- Skip pending holds visibly (user decision: they come back booked in a later export).
- Skip rows that can't be read and list them with line numbers (user decision: import the valid rows).

**Contract**:
- `mapBankRows(dataRows: CsvRecord[]): ImportSummary`, in file order. All cells are trimmed before checks.
- Per row, the first check that applies decides:
  1. Fewer than 7 fields → rejected `missing_fields`.
  2. `Typ transakcji` = `Blokada` → `skippedHolds += 1`. This is checked before the date, because a hold's date is empty.
  3. Empty type → `missing_type`.
  4. `Data operacji` not `^\d{4}-\d{2}-\d{2}$`, or not a real calendar date → `invalid_date`.
  5. `Kwota` not `^[+-]?\d{1,12}\.\d{2}$` → `invalid_amount`. Grosze are computed with string arithmetic, never floats.
  6. `Waluta` ≠ `PLN` → `unsupported_currency`.
- Fragments: cells from index 6 on, trimmed, empty ones dropped.
- `title = maskNumbers(deriveTitle(type, fragments).text)`.
- `details = maskNumbers([type, ...fragments].join("\n"))`, one detail per line.
- `category = null`.
- Invariant: `records.length + skippedHolds + rejectedRows.length === dataRowCount`.
- `import-errors.ts` gains a closed `ROW_REJECT_MESSAGES` map: `missing_fields`, `missing_type`, `invalid_date`, `invalid_amount`, `unsupported_currency`.
- Sample details, line 3 (`\n` is a line break): `Płatność kartą\nTytuł: 00**************************89\nLokalizacja: Adres: PIEK CUK. BINDRICH SP. Miasto: Kielce Kraj: POLSKA\nData wykonania operacji: 2026-10-30\nOryginalna kwota operacji: 124.00\nNumer karty: 12************34`.

**File**: `src/lib/import/import-bank-file.ts` (new)

**Intent**: The single entry point the UI calls.

**Contract**:
- `importBankFile(bytes: Uint8Array): { ok: true; summary: ImportSummary } | { ok: false; error: ImportFileError; summary?: ImportSummary }`.
- Runs `checkBankFile`, then `mapBankRows`.
- Zero records → `no_valid_rows`, with the summary attached so the UI can list the rejected rows and skipped holds.

#### 5. Default categories

**File**: `src/lib/categories.ts` (new)

**Intent**: S-02's category list (user decision). S-06 later seeds each user's own list from it.

**Contract**: `DEFAULT_CATEGORIES: readonly { name: string; special: boolean }[]`.
- Spending, in this order: Spożywcze, Restauracje i jedzenie na mieście, Transport, Mieszkanie i rachunki, Zdrowie, Ubrania, Dom i wyposażenie, Rozrywka i hobby, Podróże, Edukacja, Podatki i opłaty, Kredyty, Inne.
- Special: Przychód, Zwrot, Przelew własny.
- `?` is not a category.

#### 6. Review state

**File**: `src/lib/import/review-state.ts` (new)

**Intent**: Keep all review logic pure and unit-tested, including the rule that edited text is re-masked. The island stays thin.

**Contract**:
- `reviewReducer(state: ReviewState, action)`, with `ReviewState = { summary: ImportSummary | null }`. The file error lives in the hook, not here. Actions:
  - `load(summary)`;
  - `setCategory(id, category | null)`: the category must be a `DEFAULT_CATEGORIES` name or null; an unknown name leaves the state unchanged;
  - `editRecord(id, RecordEdit)`: applies `maskNumbers` to title and details and leaves every other record untouched;
  - `reset()`.
- Helpers:
  - `uncategorizedCount(records)`.
  - `parseAmountInput(text): number | null`. It strips spaces, including NBSP, then accepts `^[+-]?\d{1,12}([.,]\d{1,2})?$`. For example, `-12,34` → `-1234`, `12.3` → `1230`, `+5` → `500`, `1 234,56` → `123456`, and `12,345`, `abc` or an empty string → null.
  - `validateRecordEdit(input: { date: string; title: string; amountText: string; details: string }): { errors: Partial<Record<"date" | "title" | "amount" | "details", string>>; edit?: RecordEdit }`. It returns per-field Polish errors, and `edit` (trimmed title, grosze from `parseAmountInput`) only when there are none. The date must be a real `YYYY-MM-DD`. The title must be 1–200 characters after trimming. The amount must parse. The details may be at most 2,000 characters.

#### 7. Tests

**File**: `src/lib/import/mask.test.ts`, `title.test.ts`, `bank-records.test.ts`, `review-state.test.ts` (new); extend `real-export.test.ts`

**Intent**: Prove exactness and masking on the real sample, and every row rule on hand-made rows.

**Contract**:
- **`mask.test.ts`:**
  - The masking table above.
  - Idempotency: `maskNumbers(maskNumbers(x)) === maskNumbers(x)` for every fixture cell and every table input.
- **`title.test.ts`:**
  - Each rule.
  - Fixture source counts: 69 from `Lokalizacja`, 18 from `Nazwa`, 6 from the type.
  - The sample titles above.
- **`bank-records.test.ts`, fixture:**
  - 93 records, 0 holds, 0 rejected, ids unique, file order kept.
  - Every `amountGrosze` equals that row's `Kwota` as integer grosze: 8 positive, 85 negative.
  - Every `date` equals `Data operacji`.
  - No title or details matches `/\d{6,}/`.
  - The line-3 details above.
- **`bank-records.test.ts`, hand-made rows:**
  - A `Blokada` row with an empty date is counted as a hold, not rejected.
  - An empty date on another type → `invalid_date`; so does `2026-02-30`.
  - `12,34` → `invalid_amount`.
  - `EUR` → `unsupported_currency`.
  - 6 fields → `missing_fields`.
  - A mixed file keeps its valid rows in order, and the rejected line numbers stay correct after an earlier quoted newline.
  - All rows invalid → `importBankFile` returns `no_valid_rows` with the summary.
  - The accounting invariant holds.
- **`review-state.test.ts`:**
  - `setCategory`, including an unknown name leaving the state unchanged; `uncategorizedCount`; `reset`.
  - `editRecord` masks `telefon 600 700 800` → `telefon 60*****00` and leaves other records unchanged.
  - The `parseAmountInput` cases; `validateRecordEdit` errors.
- **`real-export.test.ts`:** also logs record, hold and rejected counts, with rejected counts per reason only, and asserts the accounting invariant.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test` (masking table and idempotency, title rules, fixture mapping, hand-made row rules, review-state)
- Fixture mapping yields 93 records with 8 positive and 85 negative amounts, 0 holds and 0 rejected rows (test)
- No title or details mapped from the fixture contains a run of 6+ digits (test)
- Linting passes: `npm run lint`
- Type checking passes: `npx astro check`
- Production build passes: `npm run build`

#### Manual Verification:

- 👤 `BANK_CSV_PATH=<unmodified real export> npm test` reports 0 rejected rows, and records + holds = data rows

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Import page and review screen

### Overview

Add the protected `/import` page and a dashboard link. Build the React island: file picker, summary, records table, category picker per row, edit dialog, and a warning before leaving the page. Style the new shadcn components to match the dark look.

### Changes Required:

#### 1. shadcn components

**File**: `src/components/ui/{dialog,select,input,label,table,textarea}.tsx` (new)

**Intent**: Building blocks for the table, picker and dialog.

**Contract**: Installed with `npx shadcn@latest add dialog select input label table textarea` (new-york style, per `components.json`). Any radix packages the CLI adds land in `dependencies`.

#### 2. Dark tokens for the page

**File**: `src/layouts/Layout.astro`

**Intent**: Make shadcn components, including portalled dialog and select content, render with the existing `.dark` tokens on the import page.

**Contract**: An optional `dark?: boolean` prop puts `class="dark"` on `<html>` (`Layout.astro:14`). Other pages are unchanged.

#### 3. Route protection and navigation

**File**: `src/middleware.ts`, `src/pages/dashboard.astro`

**Intent**: Only signed-in users reach `/import`, and the dashboard links to it.

**Contract**:
- `PROTECTED_ROUTES = ["/dashboard", "/import"]` (`middleware.ts:4`). An anonymous `/import` redirects to `/auth/signin?next=%2Fimport`.
- The dashboard card gets an "Importuj CSV" link to `/import`.

#### 4. Import page

**File**: `src/pages/import.astro` (new)

**Intent**: Host the island in the app's look.

**Contract**:
- Layout `title="Import CSV"`, with `dark`.
- Cosmic background as on the dashboard.
- An `<h1>` reading "Import wyciągu z banku"; the smoke test matches on it.
- A back link to `/dashboard`.
- `<ImportReview client:load />`.

#### 5. Formatting helpers

**File**: `src/lib/format.ts` (new)

**Intent**: Polish display of money and dates. No `Intl` usage exists yet.

**Contract**:
- `formatPln(grosze)` uses `Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" })`.
- `formatDate(iso)` → `dd.mm.yyyy`, built from string parts (see Critical Implementation Details).
- `groszeToInput(grosze)` → e.g. `-12,34`, to prefill the edit dialog.

#### 6. Review hook

**File**: `src/components/hooks/useImportReview.ts` (new)

**Intent**: Connect `reviewReducer` to React and the browser.

**Contract**:
- `useReducer(reviewReducer)`.
- `loadFile(file: File)` first returns `too_large` when `file.size > MAX_FILE_BYTES`, so an oversized file is never read into memory. It then reads `file.arrayBuffer()` (`read_failed` on rejection) and calls `importBankFile`. It keeps either the summary or the file error, plus the summary that comes with `no_valid_rows`.
- A `beforeunload` listener is registered only while records are loaded.
- Exposes state, the actions and `uncategorizedCount`.

#### 7. Review island

**File**: `src/components/import/ImportReview.tsx`, plus `FilePicker.tsx`, `ImportSummaryPanel.tsx`, `RecordsTable.tsx`, `CategorySelect.tsx`, `EditRecordDialog.tsx` in `src/components/import/` (new)

**Intent**: The review screen from the Desired End State.

**Contract**:
- **`FilePicker`:**
  - `<input type="file" accept=".csv,text/csv">` with a label.
  - A whole-file error shows as a red pill with the fixed message, reusing `@/components/auth/ServerError`.
  - With records loaded, a "Wczytaj inny plik" button resets after a `window.confirm`.
- **`ImportSummaryPanel`** (named so it doesn't clash with the `ImportSummary` type):
  - Record count and `?` count.
  - When `skippedHolds > 0`: "Pominięto N blokad (transakcje oczekujące, pojawią się w kolejnym wyciągu)".
  - When there are rejected rows: a list of line number and Polish reason. It is also shown for `no_valid_rows`.
- **`RecordsTable`:**
  - Columns Data, Tytuł, Kwota, Kategoria, plus an `Edytuj` button.
  - The amount is formatted, with a visual difference between negative and positive.
  - Clicking a record opens its full masked details ("Szczegóły transakcji") under it, across the whole table width.
  - Rows are memoized, so one change does not re-render every row.
- **`CategorySelect`:**
  - The trigger shows `?` when the category is null.
  - Groups "Wydatki" and "Specjalne" from `DEFAULT_CATEGORIES`.
  - `aria-label` "Kategoria: <title>".
- **`EditRecordDialog`:**
  - Fields: date (`type="date"`), title, amount (text, Polish format) and details (textarea).
  - Errors from `validateRecordEdit` appear inline.
  - "Zapisz" dispatches `editRecord`, which re-masks. "Anuluj" discards.
- **Polish copy throughout.** No save button: S-03 adds it.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Linting passes: `npm run lint`
- Type checking passes: `npx astro check`
- Production build passes: `npm run build`
- Existing smoke still passes against the preview: `npm run preview` + `npm run smoke`

#### Manual Verification:

- Anonymous `/import` redirects to sign-in and, after signing in, returns to `/import`; the dashboard link opens it
- Uploading the sample shows 93 records, all `?`; dates, amounts and titles match the file on spot-checked rows (e.g. lines 3, 5, 46, 94); numbers are masked
- Picking categories lowers the `?` count; the special categories appear in their own group
- The edit dialog changes date, title, amount and details; a typed 9-digit phone number (contiguous or space-separated) is masked on save; invalid date or amount and an empty title show inline errors
- A UTF-8 re-saved copy of the sample shows the same 93 records; the damaged U+FFFD copy shows the damaged-file message; an `.xlsx`, PDF or other CSV shows the wrong-format message
- A copy of the sample with one row changed to `Blokada` and one row's amount broken shows 91 records, the holds notice and the rejected line with its reason
- Reloading or leaving with records loaded asks for confirmation
- Dialog, select and table are readable in the dark styling in Chrome and Firefox (plus Edge and Safari where available)

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 4: Smoke test, docs and production rollout

### Overview

Cover `/import` in the smoke test, document the import module and test command, and record the import's deliberate exceptions in the PRD. Then ship to production behind the Workers Paid gate.

### Changes Required:

#### 1. Smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Catch a broken route or protection on `/import` in CI and production smoke runs. The import itself is client-side and covered by unit tests.

**Contract**:
- An anonymous step next to "dashboard redirects anonymous user" (`smoke.mjs:182-186`): `/import` → `302`, `location: "/auth/signin?next=%2Fimport"`.
- A signed-in step for A, after A's sign-in steps and before the isolation block: `/import` → `200`, `bodyIncludes: ["Import wyciągu z banku"]`.
- A comment in the isolation block notes that S-02 stores no data and that S-03 adds the A/B assertions.

#### 2. Docs

**File**: `CLAUDE.md`

**Intent**: Future sessions know about the test command, the import module and the fixture's encoding trap.

**Contract**:
- Commands: `npm test` (Vitest, colocated `src/**/*.test.ts`, pure modules; `BANK_CSV_PATH=<file>` runs the local real-export check).
- Architecture, new "CSV import" subsection:
  - Browser-only decode, parse and mask in `src/lib/import/`; entry point `importBankFile`; the raw file is never uploaded.
  - The masking rule in one line.
  - The fixture must be edited only as Windows-1250.
- CI line: mention the unit-test step.

#### 3. PRD note

**File**: `context/foundation/prd.md`

**Intent**: Record the user's decisions that knowingly narrow the "Import is exact" guardrail, so S-03 and later readers don't treat them as bugs.

**Contract**: A dated `> Revised 2026-12-20 (S-02):` note under `### Guardrails`:
- the import masks numbers of 6+ digits in title and details; a number split by `-` (e.g. `600-700-800`) is not masked, so one typed in an edit is stored as typed;
- the title is derived (merchant or counterparty, else the type);
- pending holds (`Blokada`) are skipped with a visible count;
- unreadable rows are skipped with a visible list of line numbers;
- `Data waluty` and `Saldo po transakcji` are not imported;
- amount and date are never changed.

#### 4. Production rollout

**File**: `context/changes/deployment/deployment-plan.md`

**Intent**: Ship S-02 the way the deployment plan requires.

**Contract**:
1. 👤 Check if Free Worker is enough and upgrade to Paid if needed. *(Revised 2026-12-22, user decision: was "upgrade before merging". Free is enough for now; the open follow-up stays in `deployment-plan.md:242`.)*
2. Merge the PR with `ci` and `smoke` green. Workers Builds deploys it, and there is no migration for `db:deploy`.
3. Production smoke with the existing accounts (`SMOKE_*` variables).
4. Record the new version as the rollback target in `deployment-plan.md`.
5. Run `npx wrangler tail` during a manual import and check for exceptions.

### Success Criteria:

#### Automated Verification:

- Smoke passes locally against the preview, including the two new `/import` steps: `npm run preview` + `npm run smoke`
- Linting passes: `npm run lint`
- The CI `ci` and `smoke` jobs are green on the PR

#### Manual Verification:

- 👤 Check if Free Worker is enough and upgrade to Paid if needed
- Production smoke with the existing accounts passes on the new version, and the rollback target is recorded
- 👤 In production, importing the sample and a real export shows the correct review screen, and `wrangler tail` shows no exceptions for `/import`

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful.

---

## Testing Strategy

### Unit Tests:

- File level (Phase 1):
  - the fixture integrity check;
  - Windows-1250, UTF-8, UTF-8 with BOM, CRLF, unquoted fields, 11 or 13 columns, `""` header cells, quoted newlines and doubled quotes;
  - every whole-file rejection code.
- Record level (Phase 2):
  - exact amounts and dates for all 93 sample rows;
  - the title source counts;
  - the masking table and idempotency, and no 6+ digit run left;
  - hold skipping, each row reject reason with correct line numbers, `no_valid_rows`, and the accounting invariant.
- Review state (Phase 2): category changes, re-masking on edit, amount input parsing and edit validation.

### Integration Tests:

- Smoke (Phase 4): `/import` is protected, renders for a signed-in user, and the existing auth and isolation flow still passes.
- The local real-export check (`BANK_CSV_PATH`): runs the full pipeline on an unmodified export and prints only counts.

### Manual Testing Steps:

1. Sign out, open `/import`, sign in, and land back on `/import`.
2. Upload the sample, then spot-check lines 3, 5, 46 and 94 against the file: date, amount, title, masked details.
3. Categorize a few records and watch the `?` count drop. Edit a record, type a phone number into the details, save, and see it masked.
4. Upload a UTF-8 re-save, the damaged copy, an `.xlsx`, and a copy with a `Blokada` row and a bad row. Check each message, notice and list.
5. Reload with records loaded and confirm the browser asks.

## Performance Considerations

- Parsing happens in the browser. A 1 MB file (the cap) parses in milliseconds, and the import adds no Worker CPU: `/import` is a plain SSR page like the dashboard.
- Up to 2,000 rows each carry a Select. Radix renders Select content only when open, and rows are memoized, so a single category change re-renders one row. The table is not virtualized: the cap and the 93-row monthly sample make that unnecessary.

## Migration Notes

None. No table, no migration and no stored data. Rollback is a Worker version rollback to the target recorded in Phase 4.

## References

- Research: `context/changes/csv-import-review/research.md`
- Roadmap item: `context/foundation/roadmap.md` (S-02)
- PRD: `context/foundation/prd.md` (US-01, FR-007–FR-009, Guardrails, NFR prediction privacy)
- Error-code pattern: `src/lib/auth-errors.ts:14-27,50-58`
- Route protection: `src/middleware.ts:4,18-21`
- Island mounting: `src/pages/auth/signin.astro:22`
- Smoke structure: `scripts/smoke.mjs:38-49,182-186,259-278`
- Workers gate: `context/changes/deployment/deployment-plan.md:164,242`
- Prior plan structure: `context/archive/2026-12-01-open-signup-and-return/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Test tooling, decoding and CSV parsing

#### Automated

- [x] 1.1 Unit tests pass: `npm test` (fixture, encoding variants, format variants and rejections) — bc3b777
- [x] 1.2 Linting passes: `npm run lint` — bc3b777
- [x] 1.3 Type checking passes: `npx astro check` — bc3b777
- [x] 1.4 Production build passes: `npm run build` — bc3b777
- [x] 1.5 A single Vite version is installed: `npm ls vite` — bc3b777
- [x] 1.6 The CI `ci` job runs `npm test` and is green on the PR — bc3b777

#### Manual

- [x] 1.7 👤 `BANK_CSV_PATH=<unmodified real export> npm test` passes the file-level checks and prints only counts — bc3b777

### Phase 2: Record mapping and masking

#### Automated

- [x] 2.1 Unit tests pass: `npm test` (masking table and idempotency, title rules, fixture mapping, hand-made row rules, review-state) — cea3e7a
- [x] 2.2 Fixture mapping yields 93 records with 8 positive and 85 negative amounts, 0 holds and 0 rejected rows (test) — cea3e7a
- [x] 2.3 No title or details mapped from the fixture contains a run of 6+ digits (test) — cea3e7a
- [x] 2.4 Linting passes: `npm run lint` — cea3e7a
- [x] 2.5 Type checking passes: `npx astro check` — cea3e7a
- [x] 2.6 Production build passes: `npm run build` — cea3e7a

#### Manual

- [x] 2.7 👤 `BANK_CSV_PATH=<unmodified real export> npm test` reports 0 rejected rows, and records + holds = data rows — cea3e7a

### Phase 3: Import page and review screen

#### Automated

- [x] 3.1 Unit tests pass: `npm test` — f9cb784
- [x] 3.2 Linting passes: `npm run lint` — f9cb784
- [x] 3.3 Type checking passes: `npx astro check` — f9cb784
- [x] 3.4 Production build passes: `npm run build` — f9cb784
- [x] 3.5 Existing smoke still passes against the preview: `npm run preview` + `npm run smoke` — f9cb784

#### Manual

- [x] 3.6 Anonymous `/import` redirects to sign-in and, after signing in, returns to `/import`; the dashboard link opens it — f9cb784
- [x] 3.7 Uploading the sample shows 93 records, all `?`; dates, amounts and titles match the file on spot-checked rows (e.g. lines 3, 5, 46, 94); numbers are masked — f9cb784
- [x] 3.8 Picking categories lowers the `?` count; the special categories appear in their own group — f9cb784
- [x] 3.9 The edit dialog changes date, title, amount and details; a typed 9-digit phone number (contiguous or space-separated) is masked on save; invalid date or amount and an empty title show inline errors — f9cb784
- [x] 3.10 A UTF-8 re-saved copy of the sample shows the same 93 records; the damaged U+FFFD copy shows the damaged-file message; an `.xlsx`, PDF or other CSV shows the wrong-format message — f9cb784
- [x] 3.11 A copy of the sample with one row changed to `Blokada` and one row's amount broken shows 91 records, the holds notice and the rejected line with its reason — f9cb784
- [x] 3.12 Reloading or leaving with records loaded asks for confirmation — f9cb784
- [x] 3.13 Dialog, select and table are readable in the dark styling in Chrome and Firefox (plus Edge and Safari where available) — f9cb784

### Phase 4: Smoke test, docs and production rollout

#### Automated

- [x] 4.1 Smoke passes locally against the preview, including the two new `/import` steps: `npm run preview` + `npm run smoke` — bba0650
- [x] 4.2 Linting passes: `npm run lint` — bba0650
- [x] 4.3 The CI `ci` and `smoke` jobs are green on the PR — bba0650

#### Manual

- [x] 4.4 👤 Check if Free Worker is enough and upgrade to Paid if needed — 9bf7d50
- [x] 4.5 Production smoke with the existing accounts passes on the new version, and the rollback target is recorded — bba0650
- [x] 4.6 👤 In production, importing the sample and a real export shows the correct review screen, and `wrangler tail` shows no exceptions for `/import` — bba0650
