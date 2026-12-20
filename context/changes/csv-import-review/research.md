---
date: 2026-12-20T14:26:36+01:00
researcher: Claude (Opus 5.5) with minikowsky
git_commit: 55452185827f71522a2d324c1212de4c8cf99742
branch: roadmap/s-02_csv-import-review
repository: minikowsky/fin-assist
topic: "Bank CSV sample analysis (columns, delimiter, encoding, income/transfer signals) and codebase integration points for S-02 csv-import-review"
tags: [research, csv-import, bank-format, windows-1250, workerd, review-screen, s-02]
status: complete
last_updated: 2026-12-20
last_updated_by: Claude (Opus 5.5)
last_updated_note: "Sample amount signs fixed (15 rows), then the user hand-corrected lines 35, 48 and 59 (sign and counterparty name label); file encoding repaired back to Windows-1250 after an editor re-save. See both Follow-up sections."
---

# Research: Bank CSV sample and integration points for S-02 (csv-import-review)

**Date**: 2026-12-20T14:26:36+01:00
**Researcher**: Claude (Opus 5.5) with minikowsky
**Git Commit**: 55452185827f71522a2d324c1212de4c8cf99742
**Branch**: roadmap/s-02_csv-import-review
**Repository**: minikowsky/fin-assist

## Research Question

Analyze the anonymized bank CSV sample `context/foundation/test_anonymized_data.csv`: its columns, delimiter, encoding, how income and transfers can be told apart, and anything else S-02 depends on. The findings feed `/10x-plan csv-import-review` (roadmap S-02: upload the bank CSV, review and edit every record, pick a category from a default list, reject other formats).

## Summary

- **File format (sample bytes):** 1 header line plus 93 data lines (94 LF-terminated lines, 23,089 bytes), no BOM, LF only (0 CR). The encoding is **Windows-1250**, not UTF-8 and not ISO-8859-2. Comma is the delimiter, and every non-empty field is double-quoted. Every one of the 94 rows has exactly 12 fields.
- **Sample caveat (user, 2026-12-20):** the sample was **re-saved in a spreadsheet** during anonymization. So its line endings, quoting, trailing empty columns and possibly its encoding are evidence, not proof, of the real export. The parser should accept the plausible variants (CRLF or LF, quoted or unquoted fields, varying trailing empty fields, UTF-8 or Windows-1250).
- **Columns:** 7 named columns (`Data operacji`, `Data waluty`, `Typ transakcji`, `Kwota`, `Waluta`, `Saldo po transakcji`, `Opis transakcji`) plus 5 unnamed ones. The description spills over columns 7–12 as 1–6 `Key: value` fragments. In 93 of 93 data rows the filled fragments are contiguous, with no gaps.
- **Amounts:** in 93 of 93 rows they match `[+-]\d+\.\d{2}`: an explicit sign, a dot as decimal separator, no thousands separator. The user confirmed that **real exports use `+` for money in and `-` for money out**. Anonymization had scrambled the sample's signs. On 2026-12-20 they were fixed so that each sign follows the row's transaction type: 15 rows changed, and the user then corrected lines 35, 48 and 59 by hand (sign and counterparty label). **The sample now has 8 `+` and 85 `-`, and every sign matches its type and its counterparty labels.** The amount sizes are still shuffled between rows. See the Follow-up sections.
- **Telling income, refunds and transfers apart:** the **sign decides direction**, not the type name. Third-party PKO parsers note that PKO labels _outgoing_ phone transfers `Przelew na telefon przychodz.` too ("przychodz." means incoming). Refunds are identified by a `Zwrot…` type. Own-account transfers have no dedicated type in the sample or in any PKO parser found; prior art detects them by matching the counterparty account number against the user's own accounts. Keywords (`OTWARCIE LOKATY` for a term deposit, `środki własne` for own funds) are extra hints. See §4.
- **Not in the sample, but in real exports** (third-party parsers): pending card holds with `Typ transakcji` = `Blokada`, an **empty `Data operacji`**, and `Saldo po transakcji` = `W rozliczeniu`. The same payment later arrives as a booked row. Third-party fixtures show exports with 11, 12 or 13 columns in total (i.e. 4–6 unnamed trailing ones), so the column count must not be hard-coded. `Saldo po transakcji` is normally filled.
- **Title:** **there is no title column.** The `Tytuł:` fragment is digits only in 70 of its 91 occurrences, i.e. a transaction id, not a name. Merchant or counterparty names come from `Lokalizacja: Adres:` (69 rows) or `Nazwa odbiorcy/nadawcy` (18 rows). For the other 6 rows only the type and `Tytuł` text remain. How title and description map to the CSV is an open product decision.
- **Parser:** a quote-aware (RFC 4180) parser is required. In 6 of the 93 data rows a quoted field contains a comma (lines 6, 37, 64, 83, 84, 94), so a naive `split(",")` would break them.
- **Decoding works wherever parsing may run.** `new TextDecoder("windows-1250")` decoded Polish letters correctly in local workerd 2026-09-11 with the repo's compatibility date and flags (verified by running it), and in Node v22.14.0. Browsers support the label through the WHATWG Encoding Standard (see External sources).
- **Codebase baseline:** the repo has no CSV parser, no test runner, no `src/types.ts`, no domain tables, and only one shadcn component (`button`). zod is available through `astro/zod`. All 5 existing API routes follow the "form POST, then redirect with `?error=`" pattern. Middleware protects only `/dashboard`, by prefix match. The smoke harness can send only urlencoded bodies.
- **Infra gate:** "Upgrade to Workers Paid before CSV import ships" is still unticked (`context/changes/deployment/deployment-plan.md:242`). It blocks the production rollout, not planning or local work.
- **Privacy note for S-05:** description fragments hold masked card numbers (57 rows), phone numbers (13), account numbers (18) and, in 1 row, a PESEL (Polish national ID number). How the description is composed in S-02 decides what S-05 would send for prediction.

## Detailed Findings

### 1. File-level format

Measured on the bytes of `context/foundation/test_anonymized_data.csv` (Python `open(..., 'rb')`, `file`, `xxd`):

- **Size:** 23,089 bytes and 94 LF characters (23,090 before the 2026-12-20 label edits in 3 rows). The file ends with LF. There is no UTF-8 BOM (first bytes `22 44 61 74 61` = `"Data`), and 0 CR bytes, so line endings are LF only.
- **Encoding: Windows-1250.**
  - The file is not valid UTF-8: the first failure is byte `0xB3` at offset 137.
  - Its 10 distinct high bytes decode to Polish letters under cp1250: `0xB3`→ł (182 occurrences), `0x9C`→ś (71), `0xE6`→ć (68), `0xB9`→ą (58), `0xF1`→ń (5), `0xF3`→ó (5), `0xA3`→Ł (4), `0x9F`→ź (2), `0xBF`→ż (2), `0xA5`→Ą (1).
  - ISO-8859-2 is ruled out. It has nothing at `0x9C`/`0x9F` and maps `0xB9`→š, `0xA5`→Ľ, which would garble words such as `Obciążenie` (`0xB9 0xBF`).
- **Delimiter and quoting:**
  - Comma is the delimiter. All 94 rows parse to exactly 12 fields with an RFC 4180 reader.
  - Every non-empty field is double-quoted (0 unquoted non-empty fields). Empty fields are bare (`,,`), including the 5 unnamed header cells (`…,"Opis transakcji",,,,,` at line 1).
  - No field contains a double quote or a newline. 6 fields contain a comma inside quotes, at lines 6, 37, 64, 83, 84 and 94 (e.g. `"Adres odbiorcy: Mickiewicza 1, Gdynia"` at line 37, `"Nazwa i nr identyfikatora: PESEL, 12312312312"` at line 94).
- **Row shape:**
  - 92 of the 93 data rows end with a trailing comma, i.e. an empty 12th field.
  - Line 94 fills all 6 description fields and has no trailing comma.
  - The longest physical line is 284 characters, quotes included. An earlier version said 262, which measured the fields without their quotes. The longest description, with its fragments joined by spaces, is 211 characters.
- **Order:** rows are sorted neither by `Data operacji` nor by `Data waluty`; both sequences contain inversions. File order is the only stable order, so the parser should keep a row index.
- **Caveat:** because the sample went through a spreadsheet (user answer, 2026-12-20), the all-quoted text fields, the LF endings and the 5 trailing empty columns may be artifacts of that save. Treat them as unconfirmed for the real export.
  - Third-party sources describe real iPKO exports as fully quoted, comma-delimited, Windows-1250, no BOM, header on line 1, no preamble or footer (External sources §E1).
  - The micode-ai fixture quotes its empty header cells (`…,"Opis transakcji","","","","",""`). The sample's bare `,,` cells are therefore likely the spreadsheet's doing, and the parser must accept both forms.
  - The number of trailing empty columns differs between real exports: 11, 12 and 13 total columns appear in third-party fixtures. Parsers check the first 7 header cells and treat column 7 onward as description fragments.
  - No source states the line endings. The sample and one third-party Windows-1250 fixture both use LF. Accept both LF and CRLF.

### 2. Columns

All counts are over the 93 data rows (lines 2–94).

| #    | Header                        | Observed values                                                       | Notes                                                                                                                                                                                                                                                                                                    |
| ---- | ----------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `Data operacji`               | `YYYY-MM-DD` in 93/93; 2026-10-01 … 2026-11-01                        | Booking date. The export appears filtered on this column: every value is in 2026-10-01 to 2026-11-01. **Empty on pending `Blokada` rows** in real exports (not in the sample; External sources §E1), so a "date required" rule would reject a whole real file that contains a hold.                      |
| 2    | `Data waluty`                 | `YYYY-MM-DD` in 93/93; 2026-09-14 … 2026-10-31                        | Value date. `Data waluty ≤ Data operacji` in 93/93 (equal in 33). For the 57 rows with a `Data wykonania operacji` fragment it equals that fragment's date in 57/57, so for card payments it is the purchase date. Line 93 (a card refund) has `Data waluty` 2026-09-14, outside the booking-date range. |
| 3    | `Typ transakcji`              | 12 distinct values, never empty                                       | See §4.                                                                                                                                                                                                                                                                                                  |
| 4    | `Kwota`                       | `[+-]\d+\.\d{2}` in 93/93; 8 `+`, 85 `-` (after the 2026-12-20 fixes) | Sign is always explicit. Range in sample: -7640.09 … +135.00 (lines 22, 81). No thousands separator. The sizes are shuffled between rows by anonymization, so a size says nothing about the merchant.                                                                                                    |
| 5    | `Waluta`                      | `PLN` in 93/93                                                        | Multi-currency is a PRD non-goal. A non-PLN row has no defined handling yet.                                                                                                                                                                                                                             |
| 6    | `Saldo po transakcji`         | empty in 93/93                                                        | Real exports fill it on booked rows with an explicit sign (e.g. `+8008.71`), and with `W rozliczeniu` on pending holds (External sources §E1). So the empty values are most likely an anonymization artifact. Not needed by the PRD.                                                                     |
| 7–12 | `Opis transakcji` + 5 unnamed | 1–6 non-empty fragments per row                                       | Fragment counts per row: 5 (72 rows), 4 (11), 1 (5), 3 (4), 6 (1). 0 rows have an empty field followed by a filled one.                                                                                                                                                                                  |

### 3. Description fragments (columns 7–12)

Each fragment is mostly `Key: value`. These are the keys and their counts across all fragments of the 93 rows:

`Tytuł` 91 · `Lokalizacja` 70 · `Data wykonania operacji` 57 · `Oryginalna kwota operacji` 57 · `Numer karty` 57 · `Numer referencyjny` 15 · `Numer telefonu` 13 · `Operacja` 13 · `Nazwa odbiorcy` 12 · `Rachunek odbiorcy` 12 · `Referencje własne zleceniodawcy` 9 · `Rachunek nadawcy` 6 · `Nazwa nadawcy` 6 · `Adres odbiorcy` 3 · `Adres nadawcy` 2 · `Nazwa i nr identyfikatora` 1 · `Symbol formularza` 1 · `Okres płatności` 1 · one fragment with no key (`I123456789`, line 32).

Fragment sets by type in the sample:

- **`Płatność kartą`** (55 rows): `Tytuł`, `Lokalizacja`, `Data wykonania operacji`, `Oryginalna kwota operacji`, `Numer karty`. The merchant name sits inside `Lokalizacja: Adres: <name> Miasto: <city> Kraj: <country>` (e.g. line 3).
- **`Płatność web - kod mobilny`** (13 rows): `Tytuł`, `Numer telefonu`, `Lokalizacja`, `'Operacja`, `Numer referencyjny`. Here `Lokalizacja: Adres:` holds a domain, e.g. `uber.com` (line 34). All 13 `Operacja` fragments start with an apostrophe (`'Operacja: …`, line 2). That looks like a spreadsheet text prefix, but the same `'Operacja:` appears in two third-party test fixtures modeled on real exports (OldValencia `statement_data.py:29`; micode-ai `pko.csv` line 4). So it is very likely part of the real format: keep it verbatim.
- **Transfers** (`Przelew …`, 18 rows): `Rachunek odbiorcy|nadawcy`, `Nazwa odbiorcy|nadawcy`, optionally `Adres …`, `Tytuł`, `Referencje własne zleceniodawcy` / `Numer referencyjny`. Line 94 (`Przelew podatkowy`) has tax-specific keys and no `Tytuł`.
- **Single-fragment rows** (5): `Obciążenie` ×2 and `Spłata kredytu` ×2 (only `Tytuł`, lines 6, 64, 83, 84), plus `Opłata składki ubezpieczeniowej` ×1 (only the unkeyed fragment, line 32).

Values inside fragments:

- **Whitespace:** 34 rows contain a field with leading or trailing whitespace (e.g. `"Tytuł:  000000123456789 "`, line 10), and 46 rows contain a double space. Whether the import keeps or normalizes whitespace is a decision for the exactness guardrail (see Open Questions).
- **`Tytuł`:** digits only in 70 of 91 fragments, e.g. card and web transaction ids. The micode-ai fixture, modeled on a real export, shows the same thing for a card payment (`"Tytuł:  74838496143365049879610 "`), so the opaque card title is very likely genuine, not an anonymization artifact. The other 21 carry text such as `ZAKUPY  OD: … DO: …` (10), `OTWARCIE LOKATY …` (2), `KAPITAŁ: … ODSETKI: …` (2), `Wyjazd` (2), `środki wlasne`, `Październik`, `KRAKOW`, `PRZELEW BLIK NA TELEFON`, `PKO BP …`.
- **`Oryginalna kwota operacji`:** equals `|Kwota|` in 0 of 57 rows. Line 52 has 3 decimals (`10.002`). The values were anonymized and cannot be used to cross-check amounts.
- **Dates inside fragments:** one `Data wykonania operacji` includes a time (`2026-10-15 17:21`, line 46).

### 4. Transaction types and how income, refunds and transfers can be told apart

The English glosses are translations of the Polish type names, not taken from a source. Under the user's confirmed convention (+ in, − out), the "expected sign" column is what real exports should show. That column is inference from the type name, except for the phone-transfer rows, where third-party parsers report that the label doesn't fix the direction.

The "sample signs" column shows the signs **after the 2026-12-20 fixes** (Follow-up sections). Those signs were set from this same type logic, so they agree with the "expected sign" column by construction and are not independent evidence. In the 12 phone-transfer rows, the account label, the name label and the sign now agree in every row: `Rachunek/Nazwa nadawcy` (sender) with `+`, `Rachunek/Nazwa odbiorcy` (recipient) with `-`.

| `Typ transakcji`                     | Rows | Gloss                                                  | Expected sign                                                                                                                           | Sample signs            | Special-category signal                                                                                   |
| ------------------------------------ | ---- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `Płatność kartą`                     | 55   | card payment                                           | −                                                                                                                                       | 55 −                    | spending                                                                                                  |
| `Płatność web - kod mobilny`         | 13   | online BLIK (mobile code) payment                      | −                                                                                                                                       | 13 −                    | spending                                                                                                  |
| `Przelew na telefon przychodz. wew.` | 8    | BLIK phone transfer, "wew." = same bank                | **either**: per third-party parsers, PKO uses this label for outgoing transfers too, so the sign tells direction (External sources §E1) | 2 + (lines 26, 59), 6 − | + → income or family/own transfer; − → spending or family transfer                                        |
| `Przelew na telefon przychodz. zew.` | 4    | same, other bank ("zew.")                              | **either** (as above)                                                                                                                   | 2 + (lines 35, 81), 2 − | as above                                                                                                  |
| `Przelew z rachunku`                 | 3    | outgoing transfer                                      | −                                                                                                                                       | 3 −                     | spending, or own-account transfer if the recipient is the user                                            |
| `Przelew na konto`                   | 2    | incoming transfer                                      | +                                                                                                                                       | 2 + (lines 5, 73)       | income. Line 5 has `Tytuł: środki wlasne` ("own funds"): an own-account transfer hint                     |
| `Obciążenie`                         | 2    | debit                                                  | −                                                                                                                                       | 2 −                     | both are `OTWARCIE LOKATY` (opening a term deposit), i.e. money moved to the user's own deposit: transfer |
| `Spłata kredytu`                     | 2    | loan repayment (principal / interest split in `Tytuł`) | −                                                                                                                                       | 2 −                     | undecided: spending or transfer                                                                           |
| `Opłata składki ubezpieczeniowej`    | 1    | insurance premium                                      | −                                                                                                                                       | 1 −                     | spending                                                                                                  |
| `Wpłata gotówki we wpłatomacie`      | 1    | cash deposit at a deposit machine                      | +                                                                                                                                       | 1 + (line 46)           | own money coming back in: transfer (undecided)                                                            |
| `Zwrot płatności kartą`              | 1    | card payment refund                                    | +                                                                                                                                       | 1 + (line 93)           | refund                                                                                                    |
| `Przelew podatkowy`                  | 1    | tax transfer                                           | −                                                                                                                                       | 1 −                     | spending (taxes)                                                                                          |

What this means for detection (inference; the categorization itself belongs to S-04 and S-05, not S-02):

- **Direction:** the sign of `Kwota` (user-confirmed: + in, − out; third-party parsers agree). Type names are not enough, because of the `przychodz.` gotcha above.
- **Income:** a positive amount that is not a refund and not an own-account transfer, typically on `Przelew na konto` or `Przelew na telefon przychodz.*`.
- **Refund:** a `Zwrot…` type. Third-party parsers list `Zwrot płatności kartą` and `Zwrot w terminalu` and class them as refunds, not income. A positive amount on a payment type is a weaker signal.
- **Own-account transfer:** no dedicated type exists in the sample. None of the third-party PKO parsers the external worker read has one either; "Przelew własny" turned up only as an mBank label.
  - Prior art compares the counterparty account (`Rachunek odbiorcy` when the amount is below 0, `Rachunek nadawcy` when it is above 0) against the user's own account numbers.
  - Weaker signals: keywords (`OTWARCIE LOKATY`, `środki własne`) and cash deposits.
  - A user rule (S-04) such as "contains `OTWARCIE LOKATY` → Transfer" covers the deposit case.
- **Counterparty labels follow direction:** the 12 `przychodz.` rows carry recipient labels (`Rachunek/Nazwa odbiorcy`) on outgoing transfers (8 rows, `-`) and sender labels (`Rachunek/Nazwa nadawcy`) on incoming ones (4 rows: lines 26, 35, 59, 81, `+`).
  - Until 2026-12-20, lines 35, 48 and 59 mixed an account label of one kind with a name label of the other. The user corrected them by hand (second Follow-up section).
  - So in this sample the counterparty label agrees with the sign. In real exports the sign remains the primary direction signal (third-party parsers).
- **Pending holds (`Blokada`):** a hold is not a final transaction; the same payment arrives later as a booked row (third-party parsers). Importing both would double-count. Skipping holds conflicts with the literal "no record dropped" guardrail. This is an open decision.
- **Type values are an open set.** Third-party parsers list about 30 PKO types: e.g. `Zakup w terminalu - kod mobilny`, `Wypłata z bankomatu`, `Uznanie`, `Naliczenie odsetek`, `Zlecenie stałe`, `Przelew natychmiastowy`, `Prowizja`, `Blokada`, plus code-like values (`TRANSPORT_TICKET_PAYMENT`). Three of the sample's 12 types (`Spłata kredytu`, `Przelew podatkowy`, `Opłata składki ubezpieczeniowej`) appear in none of them. So format validation should not whitelist type values.
- **What S-02 needs:** S-02 itself only has to keep the sign and the type, and offer the special categories in the picker. No automatic classification is in S-02's scope (roadmap S-02 outcome: every record starts as `?`).

### 5. What the anonymized sample cannot be trusted for

- **Amount signs:** fixed on 2026-12-20 to follow the transaction type. Lines 35, 48 and 59 were set by the user, who knows the original data (Follow-up sections). They are consistent now, but most were derived, not recovered. Use the user's confirmation of the convention, not the sample, as the source.
- **Amount sizes:** still shuffled between rows by anonymization (user, 2026-12-20). E.g. line 22 is a 7,640.09 PLN card payment at a fast-food outlet. Fine for parsing tests, but not realistic data for stats (S-07) or prediction (S-05) checks.
- **`Oryginalna kwota operacji`:** anonymized (§3).
- **Byte-level structure:** quoting, line endings, trailing empty columns and possibly the encoding passed through a spreadsheet save (user answer). Third-party fixtures settle some of it (§1, External sources §E1): fully quoted, Windows-1250, the column count varies, and the `'Operacja` apostrophe is genuine. One cheap check would confirm the real structure without sharing content: run `file` on an unmodified real export and look at its first line in a hex dump.
- **`Saldo po transakcji`:** empty everywhere, while real exports fill it (§2), so it was most likely blanked.
- **Coverage of row kinds:** the sample has no `Blokada` hold, no ATM withdrawal and no `Uznanie` (credit). Real months can contain types the sample lacks (§4).
- **Concrete values:** `Tytuł` digit strings, account and phone numbers, and the counterparty labels were possibly rewritten. Their _form_ (an opaque digit `Tytuł` on card rows) matches third-party fixtures (§3).

### 6. Record mapping candidates (evidence only, no decision)

The PRD record has date, title, amount and description (`context/foundation/prd.md`, FR-008). No document defines how CSV columns map onto them (context-docs sweep, see Historical Context).

- **Date:** `Data operacji` (booking) or `Data waluty` (for card payments, the purchase date; §2).
- **Amount:** `Kwota`, sign preserved. Integer grosze avoid float rounding, which matters for the "import is exact" guardrail and for S-07's totals.
- **Title** candidates, with coverage in the sample:
  - (a) Merchant or counterparty, extracted from `Lokalizacja: Adres:` (69 rows) or `Nazwa odbiorcy/nadawcy` (18 rows), falling back to the type or `Tytuł` text for the other 6 rows (lines 6, 32, 46, 64, 83, 84).
  - (b) The `Typ transakcji` value.
  - (c) The raw `Tytuł` value, which is digits only in 70 of 91 cases.
  - The guardrail forbids the import from altering the title (`context/foundation/shape-notes.md:124`). A title derived by the parser therefore has to be deterministic and documented: the source never had a "title" field.
- **Description:** the non-empty fragments of columns 7–12 joined with a separator, in their original order. Rules (S-04) match text in title **or** description, case-insensitively (PRD Business Logic). So keeping all fragments in the description keeps every rule target available, whatever the title choice.

### 7. Decoding and parsing: where it can run

- **workerd:** a local workerd binary (`workerd 2026-09-11`, from `node_modules/@cloudflare/workerd-linux-64`) ran with the repo's `compatibility_date` 2026-05-08 and `nodejs_compat` (`wrangler.jsonc:5-6`). `new TextDecoder("windows-1250")` and `"cp1250"` both decoded `0xB9 0x9C 0xB3 0xA5 0xBF 0x9F 0xE6 0xF1 0xF3 0xA3` to `ąśłĄżźćńóŁ`. This is local evidence: the production runtime version was not checked.
- **Node v22.14.0** (`.nvmrc`): the same decode works.
- **workerd source:** maps `cp1250`, `windows-1250` and `x-cp1250` to an ICU-backed decoder, with no compatibility flag needed. Cloudflare's runtime-API page still calls `TextDecoder` "a UTF-8 decoder", which is out of date (External sources §E2).
- **Browser:** the WHATWG Encoding Standard requires windows-1250 support, and `TextDecoder` has been Baseline since January 2020 (External sources §E2).
- **Encoding detection:** the header is pure ASCII, so it cannot reveal the encoding. A file the user re-saved as UTF-8 would decode wrongly under cp1250.
  - Prior art: four third-party PKO parsers try a strict UTF-8 decode first and fall back to cp1250 (External sources §E1). In JavaScript that is `new TextDecoder("utf-8", { fatal: true })`, falling back to `"windows-1250"`.
  - A cp1250 file containing Polish letters is, in practice, not valid UTF-8; for the sample the strict decode fails at offset 137.
  - Never use the `iso-8859-2` label. It turns `ą` into `š` (§1), and one parser's type table keeps exactly such broken spellings (`Obcišżenie`).
- **Where to parse.** Each option differs in Worker CPU use, testability and future reuse:
  - **Browser** (React island decodes and parses the `File`): costs no Worker CPU and needs no upload endpoint in S-02. S-03 will still need server-side validation of the reviewed records. The parser can't be exercised by `scripts/smoke.mjs` over HTTP, so it needs unit tests.
  - **Server** (multipart POST to an API route, which returns JSON or renders the review page): one trusted parser that smoke can test with the sample file. It costs Worker CPU (the Free-plan gate, §11). It would be the first endpoint that doesn't redirect, or the first page that handles a POST. The smoke harness needs multipart support.
  - **Shared module:** a pure parser in `src/lib/` (no `@/` or `astro:` imports) can run in both places and in `node --test` (§10).

### 8. Codebase integration points: server side

- **Endpoint convention:** every route uses `export const prerender = false` and `export const POST: APIRoute`, reads `context.request.formData()`, validates with a module-level `astro/zod` schema via `safeParse`, and on failure redirects with `?error=<code>` (`src/pages/api/auth/signin.ts:2,7,9-13,15-16,21,29`). All 5 routes in `src/pages/api/auth/` (signin, signup, confirm, resend, signout) are POST-only and none returns JSON (API worker sweep; signin.ts inspected directly).
- **Error codes:** a closed map from code to fixed Polish message, with an own-key check, so text from the URL is never echoed (`src/lib/auth-errors.ts:12-27,50-58`). Import errors such as "wrong format", "empty file" or "file too large" can copy this pattern.
- **Auth and protection:**
  - Middleware resolves the user on every request (`src/middleware.ts:6-16`).
  - It gates only `PROTECTED_ROUTES = ["/dashboard"]` (`:4`), by `startsWith` prefix (`:18`), redirecting to `/auth/signin?next=…` (`:20`).
  - A new `/import` page must be added to that list. A path under `/dashboard/…` would be covered by the prefix.
  - For an `/api/import` endpoint, middleware gating would answer anonymous callers with a 302 to HTML. The alternative is checking `context.locals.user` inside the endpoint (typed in `src/env.d.ts:3`).
- **Origin check:** Astro's default is `security.checkOrigin: true` (`node_modules/astro/dist/core/config/schemas/defaults.js:43-44`). A non-GET `multipart/form-data` request whose `Origin` doesn't match the site is forbidden (`node_modules/astro/dist/core/app/origin-check.js:2-21`). Same-origin browser uploads pass. The smoke harness already sends `Origin` (`scripts/smoke.mjs:45`).
  - On Astro's `main` branch, the check has moved to `Sec-Fetch-Site` logic (External sources §E4).
  - The installed 7.3.2 code quoted here is what this repo runs. Under it, a form-type POST without a matching `Origin` header is refused.
- **Body size:** `astro.config.mjs` has no `security` block. The 1 MiB defaults (`defaults.js:47-48`) apply to Actions and server islands, not API routes. The API worker found no body limit in the Cloudflare adapter. The app should enforce its own file-size and row-count caps (S-01 precedent: `MAX_NEXT_LENGTH` in `src/lib/redirect.ts`).
- **`formData()` and Content-Type:** per the S-01 review (phase 1, F4, reported by the context-docs worker), `request.formData()` throws on a non-form Content-Type, which returns a 500. An upload endpoint should catch that.
- **Dependencies** (`package.json`, API worker): no CSV parser (papaparse and csv-parse don't resolve), no encoding library, no test runner, no date library. zod 4.6.2 arrives with astro 7.3.2 and is used as `astro/zod`; roadmap Baseline line 72 ("no input-validation library") is stale.
- **Shared types:** `src/types.ts`, `src/lib/services/` and `src/components/hooks/` do not exist. CLAUDE.md names all three as the homes for DTOs, business logic and hooks.
- **Database:** the only migration is `supabase/migrations/20261125223737_revoke_anon_default_privileges.sql`, which creates no tables. With no categories table, S-02's default category list has to be a code constant. S-06 later turns it into a per-user list.

### 9. Codebase integration points: UI side (UI worker sweep)

- **Pages:** `index.astro` (redirects to `/dashboard`), `dashboard.astro`, and `auth/{signin,signup,confirm,confirm-email}.astro`. The single layout `src/layouts/Layout.astro` sets `<html lang="pl">` (`:14`) and has one `<slot />` (`:36`).
- **No header or nav exists.** The PRD's "Account · Import CSV" header (PRD Success Criteria step 1) is not built. `dashboard.astro` is a centred card with "Witaj, {email}" and a sign-out form.
- **React islands:** mounted only with `client:load` (e.g. `src/pages/auth/signin.astro:22`). Forms are native `<form method="POST">`, with client-side validation that calls `preventDefault` only on error (`src/components/auth/SignInForm.tsx`). There are 0 `fetch(` calls in `src`.
- **shadcn/ui:** only `src/components/ui/button.tsx` is installed. Table, select, input, label, card, alert, dialog and popover would all be new (`npx shadcn@latest add …`).
- **Visual style:** pages hard-code a dark "cosmic" look (`bg-cosmic`, `bg-white/10`, purple buttons), while the shadcn tokens in `src/styles/global.css` are the light neutral set, and `.dark` is never applied. New shadcn components will need restyling or a dark wrapper to match.
- **Polish copy:** written directly in components; there is no i18n library. There is no `Intl` or `toLocale*` usage, so PLN amount and date formatting need a new helper (`Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" })` is the standard API).
- **Errors:** server errors arrive as `?error=` codes mapped to Polish text, rendered by `ServerError.tsx` (a red pill with a lucide icon). Field errors render inline under the input.

### 10. Testing

- **Smoke:** `scripts/smoke.mjs` is dependency-free.
  - `request()` sends only urlencoded bodies (`:38-49`).
  - The "Cross-user isolation steps" block (`:259-278`) is where slices append A/B assertions.
  - An upload step needs `request()` to accept a `FormData` body. `FormData` and `Blob` would also have to be added to the `scripts/**/*.mjs` ESLint globals (`eslint.config.js:79`).
- **Unit tests:** none in the app. The only precedent is `node:test` in vendored skill scripts, which ESLint ignores (`eslint.config.js:86`).
  - On Node v22.14.0, `node --test x.test.ts` fails with `ERR_UNKNOWN_FILE_EXTENSION`.
  - `node --experimental-strip-types --test x.test.ts` passes (verified in the scratchpad), but prints an ExperimentalWarning.
  - A parser module importing `@/…` or `astro:*` would not resolve under plain Node. The alternative is adding vitest.
- **pgTAP:** not applicable to S-02, which creates no table. The isolation-test rule starts with S-03.
- **CI** (`.github/workflows/ci.yml`): jobs `ci` (lint, `astro check`, build) and `smoke` (local Supabase, `test:db`, preview, smoke). There is no unit-test step, so one would have to be added.
- **Fixture:** the sample is untracked (git status at session start). Committing it as a test fixture is a choice for the plan. It is anonymized, but it mentions the bank name (line 46).

### 11. Infrastructure constraints

- **Workers plan:** the Free plan allows 10 ms CPU and 50 subrequests per request; Paid allows 30 s CPU and 10k subrequests (`context/foundation/infrastructure.md:35-36`).
  - A fresh isolate already uses 13–31 ms of CPU on auth pages (`context/changes/deployment/deployment-plan.md:164`).
  - The Paid upgrade gate before CSV import ships is unticked (`deployment-plan.md:15,242`).
  - `astro dev` doesn't enforce CPU limits (`infrastructure.md:93`). A server-side parse should be measured in `npm run preview` or production logs, not in dev.
- **workerd is not Node:** an npm dependency that touches an unpolyfilled Node API throws `[unenv] … not implemented`, and only in the Worker build (`infrastructure.md:89`). Any CSV library needs a workerd check, e.g. in CI's preview smoke.
- **Data volume:** the sample has 93 rows and about 23 KB (23,089 bytes) for one booking month. That is a ballpark for open question #1 (issue #11). The infrastructure research expected several hundred rows per import and recommended measuring CPU on a 500-row import (`infrastructure.md:85,126`).

## External sources

Gathered by a web-research worker on 2026-12-20. **There is no official PKO documentation of this export.** §E1 rests on third-party open-source parsers and fixtures built from real exports. Two decisive claims were spot-checked in the downloaded copies: the outgoing-`przychodz.` note (OldValencia `tests/statement_data.py:23`) and the `Blokada` hold row (`:17`; expensior `transaction_types.py:10`).

### E1. Bank export format (PKO BP iPKO "historia rachunku")

**Layout, encoding and columns:**

- **Header, quoting, preamble:** 7 named columns, then unnamed ones. Comma-delimited, every field quoted, header on line 1, no preamble. Sources: [ai-budget.pl guide](https://ai-budget.pl/blog/pl/import-wyciagu-pko-bp/), [micode-ai pko.parser.ts](https://github.com/micode-ai/ai-budget-assistant/blob/main/apps/api/src/modules/import-bank/parsers/pko.parser.ts), [Coffer sprint log](https://github.com/bartoszclapinski/Coffer/blob/main/.ai/sprints/sprint-7/log.md) ("Windows-1250 encoding, no BOM").
- **Total column count varies:**
  - 11 columns: [worthmytime ipko.csv fixture](https://github.com/worthmytime/worthmytime-frontend/blob/dev/e2e/fixtures/ipko.csv), Windows-1250 and LF; the worker checked its bytes.
  - 12 columns: Coffer, and this sample.
  - 13 columns: [OldValencia statement_data.py](https://github.com/OldValencia/pko-statistics/blob/main/tests/statement_data.py).
- **Encoding fallback:** strict UTF-8 first, cp1250 fallback, in [OldValencia reader.py](https://github.com/OldValencia/pko-statistics/blob/main/src/pkostat/ingest/statement/reader.py) ("accept UTF-8 too in case the file was re-saved by an editor"), [expensior decoding.py](https://github.com/terleckimaciej/expensior-v2/blob/main/src/expensior/domain/statements/decoding.py) and [worthmytime PR #82](https://github.com/worthmytime/worthmytime-frontend/pull/82).

**Values:**

- **`Kwota`:** signed, dot-decimal; negative means out, positive means in (ai-budget.pl FAQ, micode-ai, Coffer). This matches the user's confirmation.
- **`Saldo po transakcji`:** filled with a sign on booked rows.
- **Pending holds:** `Typ transakcji` = `Blokada`, `Data operacji` empty, `Saldo` = `W rozliczeniu`; the payment re-appears later as a booked row. Sources: OldValencia `is_pending()`, [worthmytime ipko.ts](https://github.com/worthmytime/worthmytime-frontend/blob/dev/src/lib/ipko.ts), expensior `HOLD_TYPE`.
- **Card-use date:** the fragment `Data wykonania operacji: YYYY-MM-DD[ HH:MM]` holds it ([OldValencia parser.py](https://github.com/OldValencia/pko-statistics/blob/main/src/pkostat/ingest/statement/parser.py) `_when`).
- **Fragment keys** seen beyond the sample's: `Data i czas operacji:`, `Kod`, `Bankomat:` ([Finance-View ipko.py](https://github.com/KarolBorecki/Finance-View/blob/main/backend/app/importers/ipko.py)). The leading apostrophe in `'Operacja:` also appears in third-party fixtures (verified in OldValencia `statement_data.py:29` and micode-ai `pko.csv` line 4), so it is unlikely to be just a spreadsheet artifact.

**Transaction types and direction:**

- **Type lists:** [expensior transaction_types.py](https://github.com/terleckimaciej/expensior-v2/blob/main/src/expensior/domain/statements/transaction_types.py), [wachuuu enum](https://github.com/wachuuu/expenses/blob/main/src/app/enums/transaction-type.enum.ts), [FastCategory parser](https://github.com/FlameHorizon/FastCategory/blob/main/Core/BankStatementParser.cs).
- **Phone-transfer direction:** PKO labels outgoing phone transfers `przychodz.` too; only the sign gives direction (OldValencia `classify()` and `statement_data.py:23`).
- **Refunds:** `Zwrot…` types are refunds (expensior, OldValencia).
- **Own-account transfers:** detected by counterparty account against the user's own accounts ([homelab bank_csv_import.py](https://github.com/pawellinkshell/homelab/blob/main/.ai/modules/firefly/kod/finanse/bank_csv_import.py) `load_pko`, Finance-View README).

**Other:**

- **No header or footer lines:** the period is not inside the file. One parser reads it from the file name (`dd.mm.yyyy - dd.mm.yyyy`) or from the min/max dates (OldValencia).
- **Not confirmed:**
  - line endings (accept LF and CRLF);
  - a dedicated own-account transfer type;
  - the types `Spłata kredytu`, `Przelew podatkowy` and `Opłata składki ubezpieczeniowej` in any third-party CSV parser (they exist in this user's sample).

### E2. `TextDecoder("windows-1250")`

- **workerd source:** [encoding.c++](https://github.com/cloudflare/workerd/blob/main/src/workerd/api/encoding.c++) maps `cp1250`, `windows-1250` and `x-cp1250` to `Windows_1250` and decodes through ICU.
  - Tests: [encoding-test.js](https://github.com/cloudflare/workerd/blob/main/src/workerd/api/tests/encoding-test.js) (around lines 718–720).
  - The only compat flags referenced in that file (`text_decoder_cjk_decoder`, `text_decoder_replace_surrogates`) concern CJK and UTF-16.
  - The ICU decoder has been present since the open-source import (2022).
- **Cloudflare docs:** [runtime-apis/encoding](https://developers.cloudflare.com/workers/runtime-apis/encoding/) still says "a UTF-8 decoder". The source, the tests and the local run in §7 contradict it.
- **Browsers:** the [WHATWG Encoding Standard](https://encoding.spec.whatwg.org/) lists windows-1250 with "User agents must support". [MDN](https://developer.mozilla.org/en-US/docs/Web/API/TextDecoder/TextDecoder) marks `TextDecoder` Baseline since January 2020, supported in Chrome 38+, Edge 79+, Firefox 20+ and Safari 10.1+. Per-browser windows-1250 tests were not run.

### E3. CSV parser options

- **papaparse 5.7.2:**
  - No dependencies; UMD/CJS only, with no `exports` field; 19,025 bytes minified (about 6.9 KB gzipped).
  - Its `encoding` option applies only to FileReader-read local files ([docs](https://www.papaparse.com/docs)).
  - `header: true` renames the duplicate empty trailing headers, so array mode is the usual choice (micode-ai).
  - String parsing should run in workerd (inference, not externally confirmed).
  - [Issue #1056](https://github.com/mholt/PapaParse/issues/1056) is a Cloudflare build bug that appears Nuxt/Nitro-specific (inference).
- **csv-parse 7.0.3:** `csv-parse/sync` uses the global `Buffer`, and the main entry imports Node `stream`. The browser ESM build is about 25.7 KB gzipped. It needs `nodejs_compat` in Workers; the repo has it on (`wrangler.jsonc:6`). Heavier, and subject to the unenv risk (§11).
- **Hand-written RFC 4180 parser** ([RFC 4180](https://www.rfc-editor.org/rfc/rfc4180)):
  - About 40 lines, no dependencies, identical in workerd, browser and Node.
  - Prior art: worthmytime `parseCsv` in `src/lib/ipko.ts` (quotes, doubled quotes, newlines in fields; UTF-8 `fatal` with windows-1250 fallback).
  - The worker recommends this option as lowest-risk (inference). It is consistent with the sample: no quotes or newlines inside fields, 6 commas inside quoted fields.

### E4. Astro / Workers file upload

- **Reading the upload:** an API route reads `await request.formData()` ([Astro endpoints](https://docs.astro.build/en/guides/endpoints/), [forms recipe](https://docs.astro.build/en/recipes/build-forms-api/)), and `File.arrayBuffer()` gives the bytes. On Workers, file fields arrive as `File` because `formdata_parser_supports_files` has been the default since 2021-11-03 ([compat flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/)).
- **Alternative:** Astro Actions with `accept: 'form'` and `z.instanceof(File)` ([Actions](https://docs.astro.build/en/guides/actions/)). Actions are capped by `actionBodySizeLimit` (1 MB default).
- **Limits:** Astro documents no body limit for API routes ([config reference](https://docs.astro.build/en/reference/configuration-reference/)). Workers allow request bodies up to 100 MB on Free/Pro, 128 MB memory per isolate, and 10 ms CPU on Free versus 30 s default on Paid ([limits](https://developers.cloudflare.com/workers/platform/limits/)).
- **`checkOrigin`:** see §8. The worker read Astro `main`, whose `Sec-Fetch-Site` logic differs from the installed 7.3.2 code.

## Code References

- `context/foundation/test_anonymized_data.csv:1`: header, 7 named and 5 empty columns
- `context/foundation/test_anonymized_data.csv:3`: typical card payment (`Lokalizacja: Adres: … Miasto: … Kraj: …`)
- `context/foundation/test_anonymized_data.csv:2`: web/BLIK payment with the `'Operacja` apostrophe prefix
- `context/foundation/test_anonymized_data.csv:6,37,64,83,84,94`: commas inside quoted fields
- `context/foundation/test_anonymized_data.csv:94`: the only row filling all 6 description fields (tax transfer, PESEL fragment)
- `context/foundation/test_anonymized_data.csv:93`: card refund whose value date (2026-09-14) is outside the booking range
- `src/middleware.ts:4,18,20`: protected-route list, prefix match, sign-in redirect
- `src/pages/api/auth/signin.ts:2,7,9-13,16,21,29`: endpoint, zod and redirect-on-error pattern
- `src/lib/auth-errors.ts:12-27,50-58`: closed error-code map with fixed Polish messages
- `src/layouts/Layout.astro:14,36`: `lang="pl"`, single slot, no header
- `src/components/ui/button.tsx`: the only installed shadcn component
- `scripts/smoke.mjs:38-49`: urlencoded-only `request()`
- `scripts/smoke.mjs:259-278`: cross-user isolation block
- `eslint.config.js:79`: globals allowed in `scripts/**/*.mjs`
- `wrangler.jsonc:5-6`: compatibility date and `nodejs_compat`
- `node_modules/astro/dist/core/config/schemas/defaults.js:43-48`: `checkOrigin: true`; body limits apply to Actions and server islands only
- `node_modules/astro/dist/core/app/origin-check.js:2-21`: cross-origin form POST rejection
- `context/changes/deployment/deployment-plan.md:15,164,242`: Free-plan gate and measured CPU
- `context/foundation/infrastructure.md:35-36,85-89,126`: Workers limits, the CPU cliff, unenv risk

## Architecture Insights

- **Form-post-and-redirect is the only established interaction pattern.** A review screen with about 100 editable rows held in client state (nothing is saved until S-03) is the first case that needs a stateful React island and possibly a JSON contract. Whatever record shape S-02 defines is the contract S-03 persists exactly (roadmap S-03 risk).
- **Pure-module boundary:** a parser free of `@/` and `astro:` imports can run in workerd, the browser and `node --test`. That keeps the "import is exact" guardrail testable against the real sample.
- **Error-code maps** (`auth-errors.ts`) are the house pattern for user-facing Polish errors, including format rejection.
- **The default category list must be a code constant in S-02.** No table exists, and S-06 later turns the list into per-user data seeded from that constant.

## Historical Context (from prior changes)

- **`context/changes/deployment/deployment-plan.md:15,242`:** the decision to start on Workers Free with a hard gate before CSV import. Still open.
- **`context/archive/2026-12-01-open-signup-and-return/`** (context-docs worker):
  - Conventions to reuse: `astro/zod` instead of a new zod dependency; `?error=` codes mapped to fixed Polish text; a plain `<form method="POST">` unless interactivity is needed; capping untrusted input length; shared constants declared once in `src/lib/`.
  - Phases each leave CI green, with Automated and Manual success criteria, 👤/🤖 step markers, and production rollout last.
- **`context/archive/2026-11-21-user-data-isolation/`** (context-docs worker): slices append A/B checks to the smoke isolation block; every fetch carries a 30 s timeout; values unique to the run use `smoke-<runId>-…`. Each password sign-in in smoke spends from Supabase's 30-per-5-minutes-per-IP budget.
- **No prior document defines** the default category contents, the CSV→title/description mapping, or upload size limits (context-docs worker sweep of shape-notes, tech-stack, infrastructure, deployment-plan, bootstrap verification, tasks-github, both archives, and issue #3).
- **Document contradictions found:**
  - Special categories: shape-notes and FR-008 name three kinds (income, refunds, own-account transfers); roadmap S-02 and issue #3 name two (income, transfer).
  - The guardrail's bracketed list (amount, date, title) omits description (`shape-notes.md:124`).
  - `tech-stack.md:24` calls the AI SDK "already installed", but package.json has no AI SDK. That matters for S-05, not S-02.

## Related Research

Not applicable: this is the first `research.md` under `context/changes/` or `context/archive/`.

## Open Questions

These are product and plan decisions for `/10x-plan`. The research supplies the evidence but does not choose.

1. **Title mapping:** merchant or counterparty extracted from fragments, `Typ transakcji`, or raw `Tytuł`? (§6). The guardrail says the import must not alter the title, so a derived title has to be defined as the import's output.
2. **Description composition:** all fragments joined, with which separator? Should sensitive fragments (`Numer karty`, `Numer telefonu`, `Rachunek …`, PESEL) be kept? Keeping everything maximizes rule matching (S-04); dropping some reduces what S-05 sends out. Keep or trim whitespace?
3. **Date column:** `Data operacji` or `Data waluty`?
4. **Amount representation:** integer grosze with the sign kept (recommended by the exactness and totals reasoning in §6), or a decimal string?
5. **Default category list:** contents in Polish, and which special categories exist (income, refund?, transfer)? This resolves the two-versus-three contradiction.
6. **Parse location:** browser, server or shared module (§7), and so whether S-02 has an upload endpoint at all.
7. **Rejection rules:** exact header names for the first 7 columns (not the total column count, which varies from 11 to 13); minimum fields per row; date and amount regexes (`Data operacji` is empty on `Blokada` rows); no whitelist of type values (§4); non-PLN currency; empty file or header-only file; maximum file size and row count; whether "rejected" means the whole file or individual rows. The US-01 acceptance criterion says the whole file is rejected.
8. **Encoding strategy:** Windows-1250 only, or strict UTF-8 first with a Windows-1250 fallback (§7)? The fallback is what four third-party PKO parsers do.
9. **Test approach:** `node --experimental-strip-types --test` (no dependency, experimental warning) or vitest, plus a CI step; commit the sample as a fixture?
10. **Confirm the real export's structure:** line endings and encoding of an unmodified export (§5). Third-party fixtures already cover quoting and column count. This is a cheap user check, and it doesn't block the plan if the parser is tolerant.
11. **Workers Paid upgrade timing:** required before production rollout if parsing runs on the server. Arguably still required for page CPU even if parsing runs in the browser (`deployment-plan.md:164`).
12. **Pending holds (`Blokada`):** import them like any record (literal guardrail; risks double-counting when the booked row arrives in a later export), skip them with a visible notice, or reject the file? The sample has none, but real exports can contain them (§4, External sources §E1).
13. **Parser implementation:** a hand-written RFC 4180 parser (about 40 lines, no dependency; recommended by the external worker), papaparse (UMD, 19 KB minified), or csv-parse (needs `Buffer`/`stream` polyfills)? See External sources §E3.

## Follow-up 2026-12-20: sample amount signs fixed

**Request (user):** the user had shuffled the amount values while anonymizing and forgot to keep the signs consistent, so the sign had no link to the transaction type. Fix only the `Kwota` column.

**What changed** in `context/foundation/test_anonymized_data.csv`:

- Only the sign character of `Kwota` changed, in 15 rows. A byte comparison against a pre-fix copy shows 15 bytes differing: 8 `+`→`-` and 7 `-`→`+`.
- The file size stayed 23,090 bytes, the encoding stayed Windows-1250, and nothing else changed (digits, other columns, quoting, line endings).
- Rows changed:
  - `+`→`-`: lines 9, 22, 40, 62, 65, 75 (`Płatność kartą`); lines 56, 91 (`Płatność web - kod mobilny`).
  - `-`→`+`: lines 5, 73 (`Przelew na konto`); line 46 (`Wpłata gotówki we wpłatomacie`); line 93 (`Zwrot płatności kartą`); lines 26, 48, 81 (`Przelew na telefon przychodz.*`, counterparty labelled `Nazwa nadawcy`). _(Lines 35, 48 and 59 were later corrected by the user; see the next Follow-up section.)_

**Rule applied:**

- `-` for `Płatność kartą`, `Płatność web - kod mobilny`, `Przelew z rachunku`, `Obciążenie`, `Spłata kredytu`, `Opłata składki ubezpieczeniowej`, `Przelew podatkowy`.
- `+` for `Przelew na konto`, `Zwrot płatności kartą`, `Wpłata gotówki we wpłatomacie`.
- For `Przelew na telefon przychodz. wew./zew.`: `+` when the row names a `Nazwa nadawcy` (sender), `-` when it names a `Nazwa odbiorcy` (recipient). Every one of the 12 rows has exactly one of the two. This decided the 3 rows whose account label contradicted the name label (lines 35, 48, 59). _Superseded: the user corrected those rows by hand (next Follow-up section)._

**Superseded conclusions** (updated in place above):

- Summary "Amounts" bullet: "all 8 `+` amounts sit on payment types, and all 16 rows whose type means money in carry `-`". This described the pre-fix file. After this fix it had 7 `+` and 86 `-`; after the user's correction (next section) it has 8 `+` and 85 `-`.
- §2 `Kwota` row: counts were 8 `+` / 85 `-` and the range was -5000.00 … +7640.09. After this fix they were 7 / 86 and -7640.09 … +135.00; they are now 8 / 85 with the same range.
- §4 "Sample signs" column: was the scrambled signs; now the fixed ones. They match "Expected sign" by construction.
- §5: "Amount signs: scrambled" is replaced by "fixed, derived"; the "Amount sizes still shuffled" caveat was added.

**Unchanged:** all other findings, including every count outside the `Kwota` sign, all format, encoding and quoting findings, and the open questions.

## Follow-up 2026-12-20 (2): manual correction of lines 35, 48 and 59, and an encoding repair

**Request (user):** the user corrected lines 35, 48 and 59 of the sample by hand.

**What the user changed** (verified by comparing against the post-fix copy, with only ASCII characters changed):

- **Line 35** (`Przelew na telefon przychodz. zew.`): `-35.64` → `+35.64`, and `Nazwa odbiorcy: MAREK` → `Nazwa nadawcy: MAREK`. It is now consistent with `Rachunek nadawcy`: incoming.
- **Line 48** (`… przychodz. wew.`): `+61.99` → `-61.99`, and `Nazwa nadawcy: NIKODEM` → `Nazwa odbiorcy: NIKODEM`. It is now consistent with `Rachunek odbiorcy`: outgoing.
- **Line 59** (`… przychodz. wew.`): `-14.00` → `+14.00`, and `Nazwa odbiorcy: MACIEJ` → `Nazwa nadawcy: MACIEJ`. It is now consistent with `Rachunek nadawcy`: incoming.
- In effect the user resolved the label conflicts in favour of the account label. They also edited the name label, which goes beyond the `Kwota` column, as the user intended for these rows.

**Encoding damage and repair:**

- The editor used for the manual edit opened the Windows-1250 file as UTF-8 and saved it as UTF-8. Each of the 398 Polish letters became U+FFFD (`�`), and the file grew to 23,885 bytes.
- The 398 replacement characters mapped one-to-one, in order, onto the 398 non-ASCII characters of the post-fix copy. So the file was rebuilt losslessly: the user's three edits are kept, and the Polish letters are restored in Windows-1250.
- Checks on the rebuilt file:
  - Masking non-ASCII characters gives exactly the user's saved text.
  - Compared with the post-fix copy, only lines 35, 48 and 59 differ.
  - Result: 23,089 bytes, LF only, no BOM, 12 fields in all 94 rows.
- The user's UTF-8 save is kept as a scratch backup for this session only. Editing this file again needs an editor set to Windows-1250 (in VS Code: "Reopen with Encoding" → Windows 1250), or the damage repeats.
- This incident is real evidence for Open Question 8: a user who opens the export in an editor can save it as UTF-8. In that case the Polish letters may already be replaced by U+FFFD, which no decoder can recover.

**Current sample statistics** (recomputed after this follow-up): 8 `+` (lines 5, 26, 35, 46, 59, 73, 81, 93) and 85 `-`; range -7640.09 … +135.00; `Nazwa odbiorcy` 12, `Nazwa nadawcy` 6, `Rachunek odbiorcy` 12, `Rachunek nadawcy` 6. All other counts in this document are unchanged.
