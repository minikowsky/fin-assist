import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv, type CsvRecord } from "./csv";

const fixtureText = new TextDecoder("windows-1250").decode(
  readFileSync(new URL("./__fixtures__/pko-sample.csv", import.meta.url)),
);

function parse(text: string): CsvRecord[] {
  const result = parseCsv(text);
  if (!result.ok) throw new Error(`parseCsv failed: ${result.error}`);
  return result.records;
}

describe("parseCsv on the fixture", () => {
  it("reads 94 records of 12 fields, one per physical line", () => {
    const records = parse(fixtureText);
    expect(records).toHaveLength(94);
    expect(records.map((record) => record.line)).toEqual(Array.from({ length: 94 }, (_, i) => i + 1));
    expect(records.every((record) => record.fields.length === 12)).toBe(true);
  });

  it("reads the header with bare empty trailing cells", () => {
    expect(parse(fixtureText)[0].fields).toEqual([
      "Data operacji",
      "Data waluty",
      "Typ transakcji",
      "Kwota",
      "Waluta",
      "Saldo po transakcji",
      "Opis transakcji",
      "",
      "",
      "",
      "",
      "",
    ]);
  });

  it("keeps quoted commas inside single fields", () => {
    const records = parse(fixtureText);
    const linesWithComma = records
      .filter((record) => record.fields.some((field) => field.includes(",")))
      .map((record) => record.line);
    expect(linesWithComma).toEqual([6, 37, 64, 83, 84, 94]);

    const fieldsAt = (line: number) => records[line - 1].fields;
    expect(fieldsAt(6)[6]).toBe(
      "Tytuł: OTWARCIE LOKATY NR 12345678901234567890123456 3 M DO 28-01-2027 OPROC.ST. 3,300000%",
    );
    expect(fieldsAt(37)[8]).toBe("Adres odbiorcy: Mickiewicza 1, Gdynia");
    expect(fieldsAt(94)[9]).toBe("Nazwa i nr identyfikatora: PESEL, 12312312312");
  });
});

describe("parseCsv format variants", () => {
  it("reads unquoted fields", () => {
    expect(parse("a,b,c\n1,2,3\n")).toEqual([
      { line: 1, fields: ["a", "b", "c"] },
      { line: 2, fields: ["1", "2", "3"] },
    ]);
  });

  it("reads quoted fields with commas and doubled quotes", () => {
    expect(parse('"a, b","say ""hi""",""""\n')).toEqual([{ line: 1, fields: ["a, b", 'say "hi"', '"'] }]);
  });

  it("keeps a quoted newline in its field and shifts later line numbers", () => {
    expect(parse('h1,h2\n"one\ntwo",x\nnext,y\n')).toEqual([
      { line: 1, fields: ["h1", "h2"] },
      { line: 2, fields: ["one\ntwo", "x"] },
      { line: 4, fields: ["next", "y"] },
    ]);
  });

  it("reads CRLF line endings like LF", () => {
    expect(parse("a,b\r\n\r\nc,d\r\n")).toEqual(parse("a,b\n\nc,d\n"));
    expect(parse('h\r\n"one\r\ntwo"\r\nnext\r\n').map((record) => record.line)).toEqual([1, 2, 4]);
  });

  it("skips completely empty lines but keeps their line numbers", () => {
    expect(parse("\n\na,b\n\n\nc,d\n\n")).toEqual([
      { line: 3, fields: ["a", "b"] },
      { line: 6, fields: ["c", "d"] },
    ]);
  });

  it("reads a line of only commas or only empty quotes as a record", () => {
    expect(parse(",,,\n")).toEqual([{ line: 1, fields: ["", "", "", ""] }]);
    expect(parse('""\n')).toEqual([{ line: 1, fields: [""] }]);
  });

  it("reads a last record without a trailing newline", () => {
    expect(parse("a,b\nc,d")).toEqual([
      { line: 1, fields: ["a", "b"] },
      { line: 2, fields: ["c", "d"] },
    ]);
  });

  it("returns no records for empty input", () => {
    expect(parse("")).toEqual([]);
  });

  it("rejects an unterminated quote", () => {
    expect(parseCsv('a,"b\nc,d\n')).toEqual({ ok: false, error: "wrong_format" });
  });
});
