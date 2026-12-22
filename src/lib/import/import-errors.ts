import { MAX_DATA_ROWS, MAX_FILE_BYTES } from "./bank-file";

// Whole-file import errors. The UI shows the fixed Polish message for a code, never text taken from the file.
const IMPORT_FILE_ERROR_MESSAGES = {
  too_large: `Plik jest za duży — limit to ${MAX_FILE_BYTES / 1024 / 1024} MB.`,
  damaged_encoding:
    "Polskie litery w pliku zostały utracone przy zapisie w edytorze. Pobierz historię rachunku z banku ponownie i wczytaj ją bez otwierania w edytorze.",
  wrong_format: "To nie jest plik CSV z historią rachunku w obsługiwanym formacie (PKO BP).",
  empty: "Plik nie zawiera żadnych transakcji.",
  too_many_rows: `Plik ma za dużo wierszy — można wczytać najwyżej ${MAX_DATA_ROWS} transakcji naraz.`,
  no_valid_rows: "W pliku nie ma żadnej poprawnej transakcji.",
  read_failed: "Przeglądarka nie mogła odczytać pliku. Wybierz go ponownie.",
} as const;

export type ImportFileError = keyof typeof IMPORT_FILE_ERROR_MESSAGES;

function isImportFileError(code: string): code is ImportFileError {
  // Own keys only, so `constructor` and the like never count as a code.
  return Object.hasOwn(IMPORT_FILE_ERROR_MESSAGES, code);
}

export function importFileErrorMessage(code: string | null): string | null {
  if (code === null || !isImportFileError(code)) return null;
  return IMPORT_FILE_ERROR_MESSAGES[code];
}

// Why a single data row was skipped. The review lists the line number with this fixed message, never the row's text.
const ROW_REJECT_MESSAGES = {
  missing_fields: "Wiersz ma za mało kolumn.",
  missing_type: "Brak typu transakcji.",
  invalid_date: "Brak lub nieprawidłowa data operacji.",
  invalid_amount: "Nieprawidłowa kwota.",
  unsupported_currency: "Waluta inna niż PLN — obsługiwane są tylko transakcje w złotych.",
} as const;

export type RowRejectReason = keyof typeof ROW_REJECT_MESSAGES;

export function rowRejectMessage(reason: RowRejectReason): string {
  return ROW_REJECT_MESSAGES[reason];
}
