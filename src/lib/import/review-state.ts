import { DEFAULT_CATEGORIES } from "@/lib/categories";
import type { ImportedRecord, ImportSummary, RecordEdit } from "@/types";
import { isCalendarDate, toGrosze } from "./bank-records";
import { maskNumbers } from "./mask";

// All review logic lives here, pure and unit-tested; the island only dispatches. The whole-file error lives in the
// hook, not in this state.
export interface ReviewState {
  summary: ImportSummary | null;
}

export type ReviewAction =
  | { type: "load"; summary: ImportSummary }
  | { type: "setCategory"; id: string; category: string | null }
  | { type: "editRecord"; id: string; edit: RecordEdit }
  | { type: "reset" };

export const initialReviewState: ReviewState = { summary: null };

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;

const isCategory = (name: string) => DEFAULT_CATEGORIES.some((category) => category.name === name);

// Replaces one record and keeps every other record object as it was, so memoized rows don't re-render.
function updateRecord(state: ReviewState, id: string, update: (record: ImportedRecord) => ImportedRecord): ReviewState {
  const { summary } = state;
  if (!summary?.records.some((record) => record.id === id)) return state;
  const records = summary.records.map((record) => (record.id === id ? update(record) : record));
  return { summary: { ...summary, records } };
}

export function reviewReducer(state: ReviewState, action: ReviewAction): ReviewState {
  switch (action.type) {
    case "load":
      return { summary: action.summary };
    case "setCategory": {
      const { category } = action;
      if (category !== null && !isCategory(category)) return state;
      return updateRecord(state, action.id, (record) => ({ ...record, category }));
    }
    case "editRecord": {
      const { edit } = action;
      // Edited text is masked again: a number the user types must not reach the database in full either.
      return updateRecord(state, action.id, (record) => ({
        ...record,
        date: edit.date,
        title: maskNumbers(edit.title),
        amountGrosze: edit.amountGrosze,
        description: maskNumbers(edit.description),
      }));
    }
    case "reset":
      return initialReviewState;
  }
}

export function uncategorizedCount(records: readonly ImportedRecord[]): number {
  return records.filter((record) => record.category === null).length;
}

const AMOUNT_INPUT_PATTERN = /^([+-]?)(\d{1,12})(?:[.,](\d{1,2}))?$/;

// Polish or dotted input, e.g. `-12,34`, `12.3`, `+5` or `1 234,56` (spaces and NBSP as thousands separators).
export function parseAmountInput(text: string): number | null {
  const match = AMOUNT_INPUT_PATTERN.exec(text.replace(/\s/g, ""));
  if (match === null) return null;
  const [, sign, whole, fraction = ""] = match;
  return toGrosze(sign, whole, fraction);
}

export interface RecordEditInput {
  date: string;
  title: string;
  amountText: string;
  description: string;
}

export type RecordEditErrors = Partial<Record<"date" | "title" | "amount" | "description", string>>;

// Per-field Polish errors for the edit dialog, and the edit itself only when there are none.
export function validateRecordEdit(input: RecordEditInput): { errors: RecordEditErrors; edit?: RecordEdit } {
  const errors: RecordEditErrors = {};

  if (!isCalendarDate(input.date)) errors.date = "Podaj prawidłową datę.";

  const title = input.title.trim();
  if (title === "") errors.title = "Podaj tytuł.";
  else if (title.length > MAX_TITLE_LENGTH) errors.title = `Tytuł może mieć najwyżej ${MAX_TITLE_LENGTH} znaków.`;

  const amountGrosze = parseAmountInput(input.amountText);
  if (amountGrosze === null) errors.amount = "Podaj kwotę, np. -12,34.";

  if (input.description.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Opis może mieć najwyżej ${MAX_DESCRIPTION_LENGTH} znaków.`;
  }

  if (amountGrosze === null || Object.keys(errors).length > 0) return { errors };
  return { errors, edit: { date: input.date, title, amountGrosze, description: input.description } };
}
