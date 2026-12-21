import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBankFile } from "./bank-file";
import { decodeBankFile } from "./decode";

const bankCsvPath = process.env.BANK_CSV_PATH ?? "";

// Local check on an unmodified real export: `BANK_CSV_PATH=<file> npm test`. The file stays outside the repo, and the
// test prints counts only, never content.
describe.skipIf(bankCsvPath === "")("real bank export (BANK_CSV_PATH)", () => {
  it("passes the file-level checks", () => {
    const bytes = readFileSync(bankCsvPath);
    const result = checkBankFile(bytes);
    // Compares the error code alone, so a failure never prints the file's rows.
    expect(result.ok ? "ok" : result.error).toBe("ok");
    if (!result.ok) return;

    const decoded = decodeBankFile(bytes);
    const encoding = decoded.ok ? decoded.encoding : decoded.error;
    // eslint-disable-next-line no-console -- counts are this local check's whole output
    console.log(`real export: ${result.dataRows.length} data rows, encoding ${encoding}`);
  });
});
