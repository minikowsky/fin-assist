import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBankFile } from "./bank-file";
import type { CsvRecord } from "./csv";
import { deriveTitle } from "./title";

const fixture = readFileSync(new URL("./__fixtures__/pko-sample.csv", import.meta.url));

function fixtureRows(): CsvRecord[] {
  const result = checkBankFile(fixture);
  if (!result.ok) throw new Error(`checkBankFile failed: ${result.error}`);
  return result.dataRows;
}

// The same type and fragments the mapper passes: trimmed cells, fragments from index 6 on without empty ones.
function titleOf(row: CsvRecord) {
  const cells = row.fields.map((field) => field.trim());
  return deriveTitle(
    cells[2],
    cells.slice(6).filter((cell) => cell !== ""),
  );
}

describe("deriveTitle rules", () => {
  it("takes the address from a location, up to ` Miasto:` or ` Kraj:`", () => {
    expect(deriveTitle("Płatność kartą", ["Tytuł: 1", "Lokalizacja: Adres: Czeska  Hospoda  Miasto: Gliwice"])).toEqual(
      { text: "Czeska Hospoda", source: "location" },
    );
    expect(deriveTitle("Płatność kartą", ["Lokalizacja: Adres: Sklep Kraj: POLSKA Miasto: Kielce"])).toEqual({
      text: "Sklep",
      source: "location",
    });
    expect(deriveTitle("Płatność web - kod mobilny", ["Lokalizacja: Adres: uber.com"])).toEqual({
      text: "uber.com",
      source: "location",
    });
  });

  it("skips a location without `Adres:` or with an empty address", () => {
    expect(deriveTitle("Wpłata gotówki", ["Lokalizacja: Miasto: Poznań Kraj: POLSKA"])).toEqual({
      text: "Wpłata gotówki",
      source: "type",
    });
    expect(deriveTitle("Płatność kartą", ["Lokalizacja: Adres: Miasto: Kielce", "Nazwa odbiorcy: Sklep"])).toEqual({
      text: "Sklep",
      source: "counterparty",
    });
  });

  it("takes the counterparty name after its first `:`", () => {
    expect(deriveTitle("Przelew z rachunku", ["Rachunek odbiorcy: 1", "Nazwa odbiorcy: NETIA S.A."])).toEqual({
      text: "NETIA S.A.",
      source: "counterparty",
    });
    expect(deriveTitle("Przelew na konto", ["Nazwa nadawcy:  Jan   Kowalski: syn "])).toEqual({
      text: "Jan Kowalski: syn",
      source: "counterparty",
    });
  });

  it("prefers a location over a counterparty", () => {
    expect(deriveTitle("Płatność", ["Nazwa odbiorcy: Ktoś", "Lokalizacja: Adres: Sklep Miasto: X"])).toEqual({
      text: "Sklep",
      source: "location",
    });
  });

  it("falls back to the trimmed, collapsed type", () => {
    expect(deriveTitle("  Spłata   kredytu ", ["Tytuł: KAPITAŁ: 8,00", "Nazwa i nr identyfikatora: PESEL"])).toEqual({
      text: "Spłata kredytu",
      source: "type",
    });
    expect(deriveTitle("Przelew", ["Nazwa odbiorcy:   "])).toEqual({ text: "Przelew", source: "type" });
  });
});

describe("deriveTitle on the fixture", () => {
  it("takes 69 titles from a location, 18 from a counterparty and 6 from the type", () => {
    const counts = { location: 0, counterparty: 0, type: 0 };
    for (const row of fixtureRows()) counts[titleOf(row).source] += 1;
    expect(counts).toEqual({ location: 69, counterparty: 18, type: 6 });
  });

  it("derives the sample titles", () => {
    const rows = fixtureRows();
    const textAt = (line: number) => titleOf(rows[line - 2]).text;
    expect(textAt(2)).toBe("bilet.kolejeslaskie.pl");
    expect(textAt(3)).toBe("PIEK CUK. BINDRICH SP.");
    expect(textAt(5)).toBe("Jan");
    expect(textAt(32)).toBe("Opłata składki ubezpieczeniowej");
    expect(textAt(94)).toBe("URZĄD SKARBOWY");
  });
});
