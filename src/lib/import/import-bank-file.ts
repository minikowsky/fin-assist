import type { ImportSummary } from "@/types";
import { checkBankFile } from "./bank-file";
import { mapBankRows } from "./bank-records";
import type { ImportFileError } from "./import-errors";

export type ImportBankFileResult =
  { ok: true; summary: ImportSummary } | { ok: false; error: ImportFileError; summary?: ImportSummary };

// The single entry point the UI calls, in the browser: the raw file is never uploaded.
export function importBankFile(bytes: Uint8Array): ImportBankFileResult {
  const checked = checkBankFile(bytes);
  if (!checked.ok) return checked;

  const summary = mapBankRows(checked.dataRows);
  // The summary comes along, so the UI can still list the rejected rows and skipped holds.
  if (summary.records.length === 0) return { ok: false, error: "no_valid_rows", summary };
  return { ok: true, summary };
}
