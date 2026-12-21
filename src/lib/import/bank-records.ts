import type { ImportedRecord, ImportSummary, RejectedRow } from "@/types";
import type { CsvRecord } from "./csv";
import type { RowRejectReason } from "./import-errors";
import { maskNumbers } from "./mask";
import { deriveTitle } from "./title";

// Column positions in the PKO BP export (see EXPECTED_HEADER in bank-file.ts). Cells from index 6 on are the
// detail fragments: `Opis transakcji` plus the unnamed trailing columns.
const DATE = 0;
const TYPE = 2;
const AMOUNT = 3;
const CURRENCY = 4;
const FIRST_FRAGMENT = 6;

// A pending card hold: it has no date yet and comes back booked in a later export.
const HOLD_TYPE = "Blokada";

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// `YYYY-MM-DD` that names a real day, so `2026-02-30` fails. Checked on the parts, never through `Date`, which rolls
// an impossible day over into the next month.
export function isCalendarDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return day <= (month === 2 && leap ? 29 : DAYS_IN_MONTH[month - 1]);
}

// Exact grosze from the text parts: the digits are joined as a string, so no float ever holds the amount. Callers
// cap `whole` at 12 digits, far inside Number's exact integer range. `-0.00` is 0, not -0.
export function toGrosze(sign: string, whole: string, fraction: string): number {
  const grosze = Number(whole + fraction.padEnd(2, "0"));
  return sign === "-" && grosze !== 0 ? -grosze : grosze;
}

const AMOUNT_PATTERN = /^([+-]?)(\d{1,12})\.(\d{2})$/;

type MappedRow = { record: ImportedRecord } | { hold: true } | { rejected: RowRejectReason };

function mapRow(row: CsvRecord): MappedRow {
  const cells = row.fields.map((field) => field.trim());
  if (cells.length < FIRST_FRAGMENT + 1) return { rejected: "missing_fields" };

  const type = cells[TYPE];
  // Before the date check, because a hold's date is empty.
  if (type === HOLD_TYPE) return { hold: true };
  if (type === "") return { rejected: "missing_type" };

  const date = cells[DATE];
  if (!isCalendarDate(date)) return { rejected: "invalid_date" };

  const amount = AMOUNT_PATTERN.exec(cells[AMOUNT]);
  if (amount === null) return { rejected: "invalid_amount" };
  if (cells[CURRENCY] !== "PLN") return { rejected: "unsupported_currency" };

  const fragments = cells.slice(FIRST_FRAGMENT).filter((cell) => cell !== "");
  return {
    record: {
      id: `line-${row.line}`,
      line: row.line,
      date,
      title: maskNumbers(deriveTitle(type, fragments).text),
      amountGrosze: toGrosze(amount[1], amount[2], amount[3]),
      // One detail per line, so the review and the edit field show them as a list.
      details: maskNumbers([type, ...fragments].join("\n")),
      category: null,
    },
  };
}

// Data rows to review records, in file order. Holds are counted and skipped; rows that can't be read are listed with
// their line numbers, and the valid rows are still imported.
export function mapBankRows(dataRows: CsvRecord[]): ImportSummary {
  const records: ImportedRecord[] = [];
  const rejectedRows: RejectedRow[] = [];
  let skippedHolds = 0;

  for (const row of dataRows) {
    const mapped = mapRow(row);
    if ("record" in mapped) records.push(mapped.record);
    else if ("hold" in mapped) skippedHolds += 1;
    else rejectedRows.push({ line: row.line, reason: mapped.rejected });
  }

  return { records, skippedHolds, rejectedRows, dataRowCount: dataRows.length };
}
