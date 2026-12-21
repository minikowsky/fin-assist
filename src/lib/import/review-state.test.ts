import { describe, expect, it } from "vitest";
import type { ImportedRecord, ImportSummary } from "@/types";
import {
  initialReviewState,
  parseAmountInput,
  reviewReducer,
  uncategorizedCount,
  validateRecordEdit,
  type ReviewState,
} from "./review-state";

function record(line: number): ImportedRecord {
  return {
    id: `line-${line}`,
    line,
    date: "2026-10-31",
    title: "Sklep",
    amountGrosze: -5899,
    description: "Płatność kartą | Tytuł: 00***********89",
    category: null,
  };
}

const summary: ImportSummary = {
  records: [record(2), record(3), record(4)],
  skippedHolds: 1,
  rejectedRows: [{ line: 5, reason: "invalid_amount" }],
  dataRowCount: 5,
};

const loaded: ReviewState = reviewReducer(initialReviewState, { type: "load", summary });

describe("reviewReducer", () => {
  it("loads a summary and resets to empty", () => {
    expect(loaded).toEqual({ summary });
    expect(reviewReducer(loaded, { type: "reset" })).toEqual({ summary: null });
  });

  it("sets a default category on one record and clears it with null", () => {
    const set = reviewReducer(loaded, { type: "setCategory", id: "line-3", category: "Spożywcze" });
    expect(set.summary?.records.map((item) => item.category)).toEqual([null, "Spożywcze", null]);
    expect(set.summary?.records[0]).toBe(loaded.summary?.records[0]);
    expect(set.summary?.records[2]).toBe(loaded.summary?.records[2]);
    expect(set.summary?.skippedHolds).toBe(1);

    const special = reviewReducer(set, { type: "setCategory", id: "line-2", category: "Przelew własny" });
    expect(special.summary?.records[0].category).toBe("Przelew własny");

    const cleared = reviewReducer(set, { type: "setCategory", id: "line-3", category: null });
    expect(cleared.summary?.records[1].category).toBeNull();
  });

  it("leaves the state unchanged for an unknown category, `?` or an unknown id", () => {
    expect(reviewReducer(loaded, { type: "setCategory", id: "line-2", category: "Nieznana" })).toBe(loaded);
    expect(reviewReducer(loaded, { type: "setCategory", id: "line-2", category: "?" })).toBe(loaded);
    expect(reviewReducer(loaded, { type: "setCategory", id: "line-2", category: "constructor" })).toBe(loaded);
    expect(reviewReducer(loaded, { type: "setCategory", id: "line-99", category: "Inne" })).toBe(loaded);
    expect(reviewReducer(initialReviewState, { type: "setCategory", id: "line-2", category: "Inne" })).toBe(
      initialReviewState,
    );
  });

  it("applies an edit, re-masks title and description, and leaves the other records untouched", () => {
    const categorized = reviewReducer(loaded, { type: "setCategory", id: "line-3", category: "Zdrowie" });
    const edited = reviewReducer(categorized, {
      type: "editRecord",
      id: "line-3",
      edit: {
        date: "2026-11-02",
        title: "Apteka 123456789",
        amountGrosze: 1234,
        description: "telefon 600 700 800",
      },
    });
    expect(edited.summary?.records[1]).toEqual({
      id: "line-3",
      line: 3,
      date: "2026-11-02",
      title: "Apteka 12*****89",
      amountGrosze: 1234,
      description: "telefon 60*****00",
      category: "Zdrowie",
    });
    expect(edited.summary?.records[0]).toBe(categorized.summary?.records[0]);
    expect(edited.summary?.records[2]).toBe(categorized.summary?.records[2]);
  });

  it("leaves the state unchanged when editing an unknown id", () => {
    const edit = { date: "2026-11-02", title: "X", amountGrosze: 1, description: "" };
    expect(reviewReducer(loaded, { type: "editRecord", id: "line-99", edit })).toBe(loaded);
  });
});

describe("uncategorizedCount", () => {
  it("counts the records shown as `?`", () => {
    expect(uncategorizedCount(summary.records)).toBe(3);
    const set = reviewReducer(loaded, { type: "setCategory", id: "line-2", category: "Transport" });
    expect(uncategorizedCount(set.summary?.records ?? [])).toBe(2);
    expect(uncategorizedCount([])).toBe(0);
  });
});

describe("parseAmountInput", () => {
  it.each([
    ["-12,34", -1234],
    ["12.3", 1230],
    ["+5", 500],
    ["1 234,56", 123456],
    ["1\u00a0234,56", 123456],
    [" -0,5 ", -50],
    ["0", 0],
  ])("parses %j as %d grosze", (text, grosze) => {
    expect(parseAmountInput(text)).toBe(grosze);
  });

  it.each(["12,345", "abc", "", "  ", "12,", ",50", "1.234,56", "--1", "1234567890123"])("rejects %j", (text) => {
    expect(parseAmountInput(text)).toBeNull();
  });

  it("never returns -0", () => {
    expect(Object.is(parseAmountInput("-0,00"), 0)).toBe(true);
  });
});

describe("validateRecordEdit", () => {
  const valid = { date: "2026-10-31", title: "  Sklep  ", amountText: "-12,34", description: "Opis" };

  it("returns the edit with a trimmed title and grosze when there are no errors", () => {
    expect(validateRecordEdit(valid)).toEqual({
      errors: {},
      edit: { date: "2026-10-31", title: "Sklep", amountGrosze: -1234, description: "Opis" },
    });
    expect(validateRecordEdit({ ...valid, title: "x".repeat(200), description: "y".repeat(2000) }).edit).toBeDefined();
  });

  it("rejects an empty, malformed or impossible date", () => {
    for (const date of ["", "2026-02-30", "31.10.2026"]) {
      const result = validateRecordEdit({ ...valid, date });
      expect(Object.keys(result.errors)).toEqual(["date"]);
      expect(result.edit).toBeUndefined();
    }
  });

  it("rejects an empty or too long title", () => {
    expect(validateRecordEdit({ ...valid, title: "   " }).errors.title).toMatch(/\S/);
    expect(validateRecordEdit({ ...valid, title: "x".repeat(201) }).errors.title).toContain("200");
  });

  it("rejects an amount that does not parse", () => {
    expect(validateRecordEdit({ ...valid, amountText: "12,345" }).errors.amount).toMatch(/\S/);
  });

  it("rejects a description over 2000 characters", () => {
    expect(validateRecordEdit({ ...valid, description: "y".repeat(2001) }).errors.description).toContain("2000");
  });

  it("reports every invalid field at once and no edit", () => {
    const result = validateRecordEdit({ date: "", title: "", amountText: "abc", description: "y".repeat(2001) });
    expect(Object.keys(result.errors).sort()).toEqual(["amount", "date", "description", "title"]);
    expect(result.edit).toBeUndefined();
  });
});
