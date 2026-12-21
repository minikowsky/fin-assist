import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBankFile } from "./bank-file";
import { isCalendarDate, mapBankRows, toGrosze } from "./bank-records";
import type { CsvRecord } from "./csv";
import { importBankFile } from "./import-bank-file";
import { rowRejectMessage, type RowRejectReason } from "./import-errors";

const fixture = readFileSync(new URL("./__fixtures__/pko-sample.csv", import.meta.url));
const utf8 = (text: string) => new TextEncoder().encode(text);

const HEADER =
  '"Data operacji","Data waluty","Typ transakcji","Kwota","Waluta","Saldo po transakcji","Opis transakcji",,,,,';

function fixtureRows(): CsvRecord[] {
  const result = checkBankFile(fixture);
  if (!result.ok) throw new Error(`checkBankFile failed: ${result.error}`);
  return result.dataRows;
}

interface Cells {
  date?: string;
  type?: string;
  amount?: string;
  currency?: string;
  title?: string;
}

function cells({
  date = "2026-10-31",
  type = "Płatność kartą",
  amount = "-58.99",
  currency = "PLN",
  title = "Tytuł: 000000123456789",
}: Cells = {}): string[] {
  return [date, date, type, amount, currency, "", title, "Lokalizacja: Adres: Sklep Miasto: Kielce", "", "", "", ""];
}

const row = (line: number, values: Cells = {}): CsvRecord => ({ line, fields: cells(values) });
const csvLine = (fields: string[]) => fields.map((field) => `"${field.replace(/"/g, '""')}"`).join(",");

function expectAccounted(summary: ReturnType<typeof mapBankRows>) {
  expect(summary.records.length + summary.skippedHolds + summary.rejectedRows.length).toBe(summary.dataRowCount);
}

describe("mapBankRows on the fixture", () => {
  const rows = fixtureRows();
  const summary = mapBankRows(rows);

  it("maps all 93 rows to records, in file order, with unique ids", () => {
    expect(summary.records).toHaveLength(93);
    expect(summary.skippedHolds).toBe(0);
    expect(summary.rejectedRows).toEqual([]);
    expect(summary.dataRowCount).toBe(93);
    expect(summary.records.map((record) => record.line)).toEqual(rows.map((source) => source.line));
    expect(new Set(summary.records.map((record) => record.id)).size).toBe(93);
    expect(summary.records.every((record) => record.category === null)).toBe(true);
    expectAccounted(summary);
  });

  it("keeps every amount exact: Kwota as integer grosze, 8 positive and 85 negative", () => {
    summary.records.forEach((record, i) => {
      expect(record.amountGrosze).toBe(Number(rows[i].fields[3].replace(".", "")));
      expect(Number.isInteger(record.amountGrosze)).toBe(true);
    });
    expect(summary.records.filter((record) => record.amountGrosze > 0)).toHaveLength(8);
    expect(summary.records.filter((record) => record.amountGrosze < 0)).toHaveLength(85);
  });

  it("keeps every date as Data operacji", () => {
    summary.records.forEach((record, i) => {
      expect(record.date).toBe(rows[i].fields[0]);
    });
  });

  it("leaves no run of 6 or more digits in any title or description", () => {
    for (const record of summary.records) {
      expect(record.title).not.toMatch(/\d{6,}/);
      expect(record.description).not.toMatch(/\d{6,}/);
    }
  });

  it("builds the description from the type and fragments, masked", () => {
    const line3 = summary.records.find((record) => record.line === 3);
    expect(line3?.description).toBe(
      "Płatność kartą | Tytuł: 00**************************89 | Lokalizacja: Adres: PIEK CUK. BINDRICH SP. Miasto: Kielce Kraj: POLSKA | Data wykonania operacji: 2026-10-30 | Oryginalna kwota operacji: 124.00 | Numer karty: 12************34",
    );
    expect(line3?.title).toBe("PIEK CUK. BINDRICH SP.");
  });

  it("masks numbers in titles", () => {
    const titleAt = (line: number) => summary.records.find((record) => record.line === line)?.title;
    expect(titleAt(22)).toBe("McDonalds 61****36");
    expect(titleAt(78)).toBe("Spotify P12*****23");
  });
});

describe("mapBankRows row rules", () => {
  const reasonOf = (values: Cells) => {
    const summary = mapBankRows([row(2, values)]);
    expectAccounted(summary);
    return summary.rejectedRows[0]?.reason;
  };

  it("maps a valid row to a record", () => {
    expect(mapBankRows([row(7)]).records).toEqual([
      {
        id: "line-7",
        line: 7,
        date: "2026-10-31",
        title: "Sklep",
        amountGrosze: -5899,
        description: "Płatność kartą | Tytuł: 00***********89 | Lokalizacja: Adres: Sklep Miasto: Kielce",
        category: null,
      },
    ]);
  });

  it("trims every cell before the checks", () => {
    const summary = mapBankRows([
      { line: 2, fields: cells({ date: " 2026-10-31 ", type: " Przelew ", amount: " +1.50 ", currency: " PLN " }) },
    ]);
    expect(summary.records[0]).toMatchObject({ date: "2026-10-31", amountGrosze: 150, title: "Sklep" });
    expect(summary.records[0].description).toMatch(/^Przelew \| /);
  });

  it("counts a Blokada row with an empty date as a hold, not a rejection", () => {
    const summary = mapBankRows([row(2, { type: "Blokada", date: "", amount: "" })]);
    expect(summary).toEqual({ records: [], skippedHolds: 1, rejectedRows: [], dataRowCount: 1 });
  });

  it("rejects fewer than 7 fields as missing_fields", () => {
    const summary = mapBankRows([{ line: 5, fields: cells().slice(0, 6) }]);
    expect(summary.rejectedRows).toEqual([{ line: 5, reason: "missing_fields" }]);
  });

  it("rejects an empty type as missing_type", () => {
    expect(reasonOf({ type: "  " })).toBe("missing_type");
  });

  it("rejects an empty, malformed or impossible date as invalid_date", () => {
    expect(reasonOf({ date: "" })).toBe("invalid_date");
    expect(reasonOf({ date: "2026-02-30" })).toBe("invalid_date");
    expect(reasonOf({ date: "2026-13-01" })).toBe("invalid_date");
    expect(reasonOf({ date: "31.10.2026" })).toBe("invalid_date");
    expect(reasonOf({ date: "2026-1-31" })).toBe("invalid_date");
  });

  it("rejects an amount that isn't signed digits with 2 decimals as invalid_amount", () => {
    expect(reasonOf({ amount: "12,34" })).toBe("invalid_amount");
    expect(reasonOf({ amount: "" })).toBe("invalid_amount");
    expect(reasonOf({ amount: "-12.3" })).toBe("invalid_amount");
    expect(reasonOf({ amount: "1 234.00" })).toBe("invalid_amount");
    expect(reasonOf({ amount: "1234567890123.00" })).toBe("invalid_amount");
  });

  it("rejects a currency other than PLN as unsupported_currency", () => {
    expect(reasonOf({ currency: "EUR" })).toBe("unsupported_currency");
    expect(reasonOf({ currency: "" })).toBe("unsupported_currency");
  });

  it("applies the first rule that matches", () => {
    expect(reasonOf({ type: "", date: "", amount: "x" })).toBe("missing_type");
    expect(reasonOf({ date: "", amount: "x", currency: "EUR" })).toBe("invalid_date");
    expect(reasonOf({ amount: "x", currency: "EUR" })).toBe("invalid_amount");
  });

  it("computes exact grosze for the edges of the amount format", () => {
    const amountOf = (amount: string) => mapBankRows([row(2, { amount })]).records[0].amountGrosze;
    expect(amountOf("999999999999.99")).toBe(99999999999999);
    expect(amountOf("-999999999999.99")).toBe(-99999999999999);
    expect(amountOf("0.01")).toBe(1);
    expect(amountOf("+0.10")).toBe(10);
    expect(Object.is(amountOf("-0.00"), 0)).toBe(true);
  });
});

describe("isCalendarDate and toGrosze", () => {
  it("accepts real days only", () => {
    expect(isCalendarDate("2024-02-29")).toBe(true);
    expect(isCalendarDate("2000-02-29")).toBe(true);
    expect(isCalendarDate("1900-02-29")).toBe(false);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2026-04-31")).toBe(false);
    expect(isCalendarDate("2026-12-31")).toBe(true);
    expect(isCalendarDate("2026-12-00")).toBe(false);
    expect(isCalendarDate("2026-10-31 ")).toBe(false);
  });

  it("joins the digits and pads the fraction", () => {
    expect(toGrosze("-", "12", "34")).toBe(-1234);
    expect(toGrosze("", "12", "3")).toBe(1230);
    expect(toGrosze("+", "5", "")).toBe(500);
  });
});

describe("importBankFile", () => {
  it("returns the fixture summary", () => {
    const result = importBankFile(fixture);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.summary.records).toHaveLength(93);
  });

  it("keeps a mixed file's valid rows in order and the right line numbers after a quoted newline", () => {
    const text = [
      HEADER,
      csvLine(cells({ title: "Tytuł: one\ntwo" })), // lines 2–3
      csvLine(cells({ amount: "12,34" })), // line 4
      csvLine(cells({ amount: "+10.00" })), // line 5
      csvLine(cells({ type: "Blokada", date: "", amount: "-1.00" })), // line 6
      csvLine(cells({ currency: "EUR" })), // line 7
      csvLine(cells({ amount: "-2.50" })), // line 8
    ].join("\n");
    const result = importBankFile(utf8(text));
    if (!result.ok) throw new Error(`importBankFile failed: ${result.error}`);
    const { summary } = result;
    expect(summary.records.map((record) => [record.id, record.amountGrosze])).toEqual([
      ["line-2", -5899],
      ["line-5", 1000],
      ["line-8", -250],
    ]);
    expect(summary.records[0].description).toContain("Tytuł: one\ntwo");
    expect(summary.skippedHolds).toBe(1);
    expect(summary.rejectedRows).toEqual([
      { line: 4, reason: "invalid_amount" },
      { line: 7, reason: "unsupported_currency" },
    ]);
    expect(summary.dataRowCount).toBe(6);
    expectAccounted(summary);
  });

  it("returns no_valid_rows with the summary when every row is skipped or rejected", () => {
    const text = [
      HEADER,
      csvLine(cells({ date: "2026-02-30" })),
      csvLine(cells({ type: "Blokada", date: "" })),
      csvLine(cells().slice(0, 6)),
    ].join("\n");
    expect(importBankFile(utf8(text))).toEqual({
      ok: false,
      error: "no_valid_rows",
      summary: {
        records: [],
        skippedHolds: 1,
        rejectedRows: [
          { line: 2, reason: "invalid_date" },
          { line: 4, reason: "missing_fields" },
        ],
        dataRowCount: 3,
      },
    });
  });

  it("passes a whole-file error through without a summary", () => {
    expect(importBankFile(utf8(HEADER))).toEqual({ ok: false, error: "empty" });
    expect(importBankFile(utf8("Date,Amount\n2026-10-31,-1.00\n"))).toEqual({ ok: false, error: "wrong_format" });
  });
});

describe("rowRejectMessage", () => {
  it("has a fixed Polish message for every reason", () => {
    const reasons: RowRejectReason[] = [
      "missing_fields",
      "missing_type",
      "invalid_date",
      "invalid_amount",
      "unsupported_currency",
    ];
    for (const reason of reasons) expect(rowRejectMessage(reason)).toMatch(/\S/);
    expect(rowRejectMessage("unsupported_currency")).toContain("PLN");
  });
});
