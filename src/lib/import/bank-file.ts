import { parseCsv, type CsvRecord } from "./csv";
import { decodeBankFile } from "./decode";
import type { ImportFileError } from "./import-errors";

// About 45 times the 23 KB monthly sample. Checked before decoding, so an oversized file is never turned into text.
export const MAX_FILE_BYTES = 1_048_576;
// The review table renders every row without virtualization; this is about 20 times the 93-row monthly sample.
export const MAX_DATA_ROWS = 2000;

// PKO BP iPKO "historia rachunku". Only the 7 named columns are checked: real exports carry 4–6 unnamed trailing
// columns (11–13 in total), bare or quoted as "".
const EXPECTED_HEADER = [
  "Data operacji",
  "Data waluty",
  "Typ transakcji",
  "Kwota",
  "Waluta",
  "Saldo po transakcji",
  "Opis transakcji",
] as const;

export type CheckBankFileResult = { ok: true; dataRows: CsvRecord[] } | { ok: false; error: ImportFileError };

function hasExpectedHeader(fields: string[]): boolean {
  return fields.length >= EXPECTED_HEADER.length && EXPECTED_HEADER.every((name, i) => fields[i].trim() === name);
}

// Rejects everything that isn't the supported export as a whole file, before any row is read.
export function checkBankFile(bytes: Uint8Array): CheckBankFileResult {
  if (bytes.byteLength > MAX_FILE_BYTES) return { ok: false, error: "too_large" };

  const decoded = decodeBankFile(bytes);
  if (!decoded.ok) return decoded;

  const parsed = parseCsv(decoded.text);
  if (!parsed.ok) return parsed;

  // A 0-byte file or one of blank lines only has no records at all.
  if (parsed.records.length === 0) return { ok: false, error: "empty" };
  const [header, ...dataRows] = parsed.records;
  if (!hasExpectedHeader(header.fields)) return { ok: false, error: "wrong_format" };
  if (dataRows.length === 0) return { ok: false, error: "empty" };
  if (dataRows.length > MAX_DATA_ROWS) return { ok: false, error: "too_many_rows" };
  return { ok: true, dataRows };
}
