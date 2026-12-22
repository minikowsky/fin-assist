import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBankFile, MAX_DATA_ROWS, MAX_FILE_BYTES } from "./bank-file";
import type { CsvRecord } from "./csv";
import { importFileErrorMessage } from "./import-errors";

const fixture = readFileSync(new URL("./__fixtures__/pko-sample.csv", import.meta.url));
const utf8 = (text: string) => new TextEncoder().encode(text);

const NAMED_COLUMNS = [
  "Data operacji",
  "Data waluty",
  "Typ transakcji",
  "Kwota",
  "Waluta",
  "Saldo po transakcji",
  "Opis transakcji",
];
const HEADER = NAMED_COLUMNS.map((name) => `"${name}"`).join(",") + ",,,,,";
const ROW = '"2026-10-31","2026-10-31","Płatność kartą","-58.99","PLN",,"Tytuł: 000000123456789",,,,,';

function dataRows(bytes: Uint8Array): CsvRecord[] {
  const result = checkBankFile(bytes);
  if (!result.ok) throw new Error(`checkBankFile failed: ${result.error}`);
  return result.dataRows;
}

function errorOf(bytes: Uint8Array): string {
  const result = checkBankFile(bytes);
  return result.ok ? "ok" : result.error;
}

describe("checkBankFile on the fixture", () => {
  it("accepts the header and returns the 93 data rows from line 2 on", () => {
    const rows = dataRows(fixture);
    expect(rows).toHaveLength(93);
    expect(rows.map((row) => row.line)).toEqual(Array.from({ length: 93 }, (_, i) => i + 2));
    expect(rows.every((row) => row.fields.length === 12)).toBe(true);
  });
});

describe("checkBankFile encoding variants yield the same fields", () => {
  const reencoded = utf8(new TextDecoder("windows-1250").decode(fixture));

  it("a UTF-8 re-encode", () => {
    expect(dataRows(reencoded)).toEqual(dataRows(fixture));
  });

  it("a UTF-8 re-encode with a BOM", () => {
    expect(dataRows(new Uint8Array([0xef, 0xbb, 0xbf, ...reencoded]))).toEqual(dataRows(fixture));
  });

  it("CRLF line endings", () => {
    // In single-byte Windows-1250, 0x0A is always LF, so this rewrites line endings and nothing else.
    const crlf = new Uint8Array(Array.from(fixture).flatMap((byte) => (byte === 0x0a ? [0x0d, 0x0a] : [byte])));
    expect(dataRows(crlf)).toEqual(dataRows(fixture));
  });
});

describe("checkBankFile format variants", () => {
  it("accepts unquoted fields", () => {
    const text = `${NAMED_COLUMNS.join(",")},,,,,\n2026-10-31,2026-10-31,Płatność kartą,-58.99,PLN,,Tytuł: 000000123456789,,,,,\n`;
    expect(dataRows(utf8(text))).toEqual(dataRows(utf8(`${HEADER}\n${ROW}\n`)));
  });

  it('accepts "" empty header cells and header cells with surrounding spaces', () => {
    const quotedEmpty = NAMED_COLUMNS.map((name) => `"${name}"`).join(",") + ',"","","","",""';
    expect(dataRows(utf8(`${quotedEmpty}\n${ROW}\n`))).toHaveLength(1);
    const padded = NAMED_COLUMNS.map((name) => `" ${name} "`).join(",") + ",,,,,";
    expect(dataRows(utf8(`${padded}\n${ROW}\n`))).toHaveLength(1);
  });

  it("accepts 11 and 13 total columns", () => {
    const named = NAMED_COLUMNS.map((name) => `"${name}"`).join(",");
    const row = '"2026-10-31","2026-10-31","Płatność kartą","-58.99","PLN",,"Tytuł: 000000123456789"';
    const eleven = dataRows(utf8(`${named},,,,\n${row},,,,\n`));
    expect(eleven[0].fields).toHaveLength(11);
    const thirteen = dataRows(utf8(`${named},,,,,,\n${row},,,,,,\n`));
    expect(thirteen[0].fields).toHaveLength(13);
  });

  it("shifts later line numbers after a quoted newline", () => {
    const multiline = '"2026-10-30","2026-10-30","Przelew z rachunku","-10.00","PLN",,"Tytuł: one\ntwo",,,,,';
    const rows = dataRows(utf8(`${HEADER}\n${multiline}\n${ROW}\n`));
    expect(rows.map((row) => row.line)).toEqual([2, 4]);
    expect(rows[0].fields[6]).toBe("Tytuł: one\ntwo");
  });

  it("reads a doubled quote as one quote", () => {
    const row = '"2026-10-30","2026-10-30","Płatność kartą","-10.00","PLN",,"Tytuł: Sklep ""Pod Lipą""",,,,,';
    expect(dataRows(utf8(`${HEADER}\n${row}\n`))[0].fields[6]).toBe('Tytuł: Sklep "Pod Lipą"');
  });
});

describe("checkBankFile rejections", () => {
  it("rejects an unterminated quote as wrong_format", () => {
    expect(errorOf(utf8(`${HEADER}\n"2026-10-31","Tytuł: no end\n`))).toBe("wrong_format");
  });

  it("rejects a foreign header as wrong_format", () => {
    expect(errorOf(utf8("Date,Amount,Description\n2026-10-31,-58.99,Coffee\n"))).toBe("wrong_format");
    const sixNamed = NAMED_COLUMNS.slice(0, 6).join(",");
    expect(errorOf(utf8(`${sixNamed}\n2026-10-31,2026-10-31,Płatność kartą,-58.99,PLN,\n`))).toBe("wrong_format");
  });

  it("rejects a PDF as wrong_format", () => {
    const allBytes = Array.from({ length: 256 }, (_, i) => i);
    const pdf = new Uint8Array([...utf8("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, ...allBytes, ...allBytes]);
    expect(errorOf(pdf)).toBe("wrong_format");
  });

  it("rejects UTF-8 text that contains U+FFFD as damaged_encoding", () => {
    expect(errorOf(utf8(`${HEADER}\n${ROW.replace("ł", "\uFFFD")}\n`))).toBe("damaged_encoding");
  });

  it("rejects a header without data rows as empty", () => {
    expect(errorOf(utf8(HEADER))).toBe("empty");
    expect(errorOf(utf8(`${HEADER}\n`))).toBe("empty");
  });

  it("rejects a 0-byte file and a file of blank lines as empty", () => {
    expect(errorOf(new Uint8Array(0))).toBe("empty");
    expect(errorOf(utf8("\n\n\r\n\n"))).toBe("empty");
  });

  it("rejects a file over MAX_FILE_BYTES as too_large, before decoding", () => {
    // Blank lines would be `empty` if decoded, so `too_large` shows the size check runs first.
    expect(errorOf(new Uint8Array(MAX_FILE_BYTES + 1).fill(0x0a))).toBe("too_large");
    expect(errorOf(new Uint8Array(MAX_FILE_BYTES).fill(0x0a))).toBe("empty");
  });

  it("rejects more than MAX_DATA_ROWS data rows as too_many_rows", () => {
    const file = (rows: number) => utf8([HEADER, ...Array<string>(rows).fill(ROW)].join("\n"));
    expect(errorOf(file(MAX_DATA_ROWS + 1))).toBe("too_many_rows");
    expect(dataRows(file(MAX_DATA_ROWS))).toHaveLength(MAX_DATA_ROWS);
  });
});

describe("importFileErrorMessage", () => {
  it("has a fixed message for every whole-file code", () => {
    const codes = [
      "too_large",
      "damaged_encoding",
      "wrong_format",
      "empty",
      "too_many_rows",
      "no_valid_rows",
      "read_failed",
    ];
    for (const code of codes) expect(importFileErrorMessage(code)).toMatch(/\S/);
    expect(importFileErrorMessage("too_large")).toContain("1 MB");
    expect(importFileErrorMessage("too_many_rows")).toContain("2000");
  });

  it("returns null for anything that is not an own code", () => {
    expect(importFileErrorMessage(null)).toBeNull();
    expect(importFileErrorMessage("constructor")).toBeNull();
    expect(importFileErrorMessage("toString")).toBeNull();
    expect(importFileErrorMessage("unknown")).toBeNull();
  });
});
