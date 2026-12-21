import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBankFile } from "./bank-file";
import { mapBankRows } from "./bank-records";
import { decodeBankFile } from "./decode";

const bankCsvPath = process.env.BANK_CSV_PATH ?? "";

// Local check on an unmodified real export: `BANK_CSV_PATH=<file> npm test`. The file stays outside the repo, and the
// test prints counts only, never content.
describe.skipIf(bankCsvPath === "")("real bank export (BANK_CSV_PATH)", () => {
  it("passes the file-level checks and accounts for every data row", () => {
    const bytes = readFileSync(bankCsvPath);
    const result = checkBankFile(bytes);
    // Compares the error code alone, so a failure never prints the file's rows.
    expect(result.ok ? "ok" : result.error).toBe("ok");
    if (!result.ok) return;

    const decoded = decodeBankFile(bytes);
    const encoding = decoded.ok ? decoded.encoding : decoded.error;
    const summary = mapBankRows(result.dataRows);
    // Reasons and their counts only: never a line number, whose row could be looked up in the private file.
    const reasons = new Map<string, number>();
    for (const { reason } of summary.rejectedRows) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    const perReason = [...reasons].map(([reason, count]) => `${reason}: ${count}`).join(", ");

    // eslint-disable-next-line no-console -- counts are this local check's whole output
    console.log(
      `real export: ${result.dataRows.length} data rows, encoding ${encoding}; ` +
        `${summary.records.length} records, ${summary.skippedHolds} holds, ` +
        `${summary.rejectedRows.length} rejected${perReason === "" ? "" : ` (${perReason})`}`,
    );
    // Numbers only, so a failure prints no row content.
    expect(summary.records.length + summary.skippedHolds + summary.rejectedRows.length).toBe(summary.dataRowCount);
  });
});
