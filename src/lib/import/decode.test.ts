import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeBankFile } from "./decode";

const fixture = readFileSync(new URL("./__fixtures__/pko-sample.csv", import.meta.url));
const utf8 = (text: string) => new TextEncoder().encode(text);

// Guards the committed sample: an editor that opens it as UTF-8 and saves it turns every Polish letter into U+FFFD,
// which can't be undone. Edit the fixture only in an editor set to Windows-1250.
describe("fixture integrity", () => {
  it("is not valid UTF-8", () => {
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(fixture)).toThrow(TypeError);
  });

  it("decodes as Windows-1250 with its Polish letters intact", () => {
    const text = new TextDecoder("windows-1250").decode(fixture);
    expect(text).not.toContain("\uFFFD");
    expect(text).toContain("Obciążenie");
    expect(text).toContain("Płatność kartą");
  });
});

describe("decodeBankFile", () => {
  it("falls back to Windows-1250 for the bank's export", () => {
    expect(decodeBankFile(fixture)).toEqual({
      ok: true,
      text: new TextDecoder("windows-1250").decode(fixture),
      encoding: "windows-1250",
    });
  });

  it("reads a UTF-8 re-save as UTF-8", () => {
    const text = new TextDecoder("windows-1250").decode(fixture);
    expect(decodeBankFile(utf8(text))).toEqual({ ok: true, text, encoding: "utf-8" });
  });

  it("strips a UTF-8 BOM", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8('"Data operacji","Kwota"')]);
    expect(decodeBankFile(bytes)).toEqual({ ok: true, text: '"Data operacji","Kwota"', encoding: "utf-8" });
  });

  it("rejects UTF-8 text that contains U+FFFD", () => {
    expect(decodeBankFile(utf8('"Obci\uFFFD\uFFFDenie"'))).toEqual({ ok: false, error: "damaged_encoding" });
  });

  it("rejects the fixture after an editor re-saved it as UTF-8", () => {
    // A lenient UTF-8 decode replaces each Windows-1250 letter with U+FFFD, as such an editor does.
    const damaged = utf8(new TextDecoder("utf-8").decode(fixture));
    expect(decodeBankFile(damaged)).toEqual({ ok: false, error: "damaged_encoding" });
  });
});
