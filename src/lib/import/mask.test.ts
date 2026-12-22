import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { maskNumbers } from "./mask";

const fixtureText = new TextDecoder("windows-1250").decode(
  readFileSync(new URL("./__fixtures__/pko-sample.csv", import.meta.url)),
);

const MASKED: [string, string][] = [
  ["12345678901234567890123456", "12**********************56"],
  ["48 123 123 123", "48*******23"],
  ["123456******1234", "12************34"],
  ["McDonalds 61600636", "McDonalds 61****36"],
  ["Spotify P123123123", "Spotify P12*****23"],
  ["PESEL, 12312312312", "PESEL, 12*******12"],
  ["PL61 1090 1014 0000 0712 1981 2874", "PL61**********************74"],
  ["000000123456789000000123456789", "00**************************89"],
  ["123456", "12**56"],
  ["3,300000%", "3,30**00%"],
  ["NR 12345678901234567890123456 3 M DO 28-01-2027", "NR 12**********************56 3 M DO 28-01-2027"],
  ["KAPITAŁ: 0,00 12345678901234567890123456", "KAPITAŁ: 0,00 12**********************56"],
  // A lone digit between two numbers: one pass would leave `12 36******00`, which the next edit would mask further.
  ["ul. Długa 12 3 600700800", "ul. Długa 12********00"],
];

const UNCHANGED = [
  "12345",
  "2026-10-15 17:21",
  "124.00",
  "NETTO 4498",
  "40-086 GLIWICE",
  "Mickiewicza 1, Gdynia",
  "26M09",
  "PIT-28",
  "600-700-800",
];

function fixtureCells(): string[] {
  const parsed = parseCsv(fixtureText);
  if (!parsed.ok) throw new Error(`parseCsv failed: ${parsed.error}`);
  return parsed.records.flatMap((record) => record.fields);
}

describe("maskNumbers", () => {
  it.each(MASKED)("masks %j as %j", (input, output) => {
    expect(maskNumbers(input)).toBe(output);
  });

  it.each(UNCHANGED)("leaves %j unchanged", (input) => {
    expect(maskNumbers(input)).toBe(input);
  });

  it("joins groups across exactly one space only", () => {
    expect(maskNumbers("telefon 600 700 800")).toBe("telefon 60*****00");
    expect(maskNumbers("600\u00a0700\u00a0800")).toBe("60*****00");
    expect(maskNumbers("600\u202f700 800")).toBe("60*****00");
    expect(maskNumbers("600  700  800")).toBe("600  700  800");
    expect(maskNumbers("600.700.800")).toBe("600.700.800");
    // A one-digit group never joins: `3 M` after an account number stays as written.
    expect(maskNumbers("12345 6")).toBe("12345 6");
  });

  it("does not treat a run of `*` alone as a number", () => {
    expect(maskNumbers("****** 123")).toBe("****** 123");
  });
});

describe("maskNumbers idempotency", () => {
  it("is stable on every table input", () => {
    for (const input of [...MASKED.map(([text]) => text), ...UNCHANGED]) {
      const once = maskNumbers(input);
      expect(maskNumbers(once)).toBe(once);
    }
  });

  it("is stable on every fixture cell", () => {
    for (const cell of fixtureCells()) {
      const once = maskNumbers(cell);
      expect(maskNumbers(once)).toBe(once);
    }
  });
});
