// Development only: the import components with invented data, for `/dev/kitchen-sink`. Titles and details are written
// the way the import leaves them, so every long number is already masked.
import { useCallback, useReducer, useState } from "react";
import { EditRecordDialog, EditRecordFields } from "@/components/import/EditRecordDialog";
import { FilePicker } from "@/components/import/FilePicker";
import { ImportSummaryPanel } from "@/components/import/ImportSummaryPanel";
import { RecordsTable } from "@/components/import/RecordsTable";
import { Card, CardContent } from "@/components/ui/card";
import type { ImportFileError } from "@/lib/import/import-errors";
import { reviewReducer, uncategorizedCount, validateRecordEdit, type RecordEditInput } from "@/lib/import/review-state";
import type { ImportedRecord, ImportSummary, RejectedRow } from "@/types";

const SAMPLE_RECORDS: ImportedRecord[] = [
  {
    id: "line-2",
    line: 2,
    date: "2026-11-30",
    title: "Przykładowa Firma",
    amountGrosze: 650000,
    details:
      "Przelew na konto\nRachunek nadawcy: 12**********************34\nNazwa nadawcy: Przykładowa Firma\nTytuł: wynagrodzenie",
    category: "Przychód",
  },
  {
    id: "line-3",
    line: 3,
    date: "2026-11-28",
    title: "SKLEP TESTOWY",
    amountGrosze: -12345,
    details:
      "Płatność kartą\nTytuł: 00**************************89\nLokalizacja: Adres: SKLEP TESTOWY Miasto: Przykładowo Kraj: POLSKA\nNumer karty: 12************34",
    category: "Spożywcze",
  },
  {
    id: "line-4",
    line: 4,
    date: "2026-11-27",
    title: "Naliczenie odsetek",
    amountGrosze: 0,
    details: "Naliczenie odsetek",
    category: "Inne",
  },
  {
    id: "line-5",
    line: 5,
    date: "2026-11-26",
    title: "PRZYKŁADOWA RESTAURACJA Z BARDZO DŁUGĄ NAZWĄ, KTÓRA NIE MIEŚCI SIĘ W JEDNEJ LINII TABELI ANI NA TELEFONIE",
    amountGrosze: -8990,
    details:
      "Płatność web - kod mobilny\nTytuł: 00***********89\nNumer telefonu: 48*******23\nLokalizacja: Adres: PRZYKŁADOWA RESTAURACJA Z BARDZO DŁUGĄ NAZWĄ, KTÓRA NIE MIEŚCI SIĘ W JEDNEJ LINII TABELI ANI NA TELEFONIE",
    category: "Restauracje i jedzenie na mieście",
  },
  {
    id: "line-6",
    line: 6,
    date: "2026-11-25",
    title: "bilety.example.com",
    amountGrosze: -4200,
    details: "",
    category: null,
  },
];

const REJECTED_ROWS: RejectedRow[] = [
  { line: 7, reason: "invalid_date" },
  { line: 9, reason: "invalid_amount" },
  { line: 12, reason: "unsupported_currency" },
];

function summaryOf(records: ImportedRecord[], rejectedRows: RejectedRow[] = [], skippedHolds = 0): ImportSummary {
  return { records, skippedHolds, rejectedRows, dataRowCount: records.length + skippedHolds + rejectedRows.length };
}

const SUMMARIES = {
  normal: summaryOf(SAMPLE_RECORDS),
  mixed: summaryOf(SAMPLE_RECORDS, REJECTED_ROWS, 2),
  noValidRows: summaryOf([], REJECTED_ROWS),
};

// The page renders everything but the table without a client directive, so nothing ever calls these.
function ignore() {
  return undefined;
}

function ignoreFile() {
  return Promise.resolve();
}

interface PickerStateProps {
  idPrefix: string;
  error?: ImportFileError | null;
  pending?: boolean;
  hasRecords?: boolean;
}

export function PickerState({ idPrefix, error = null, pending = false, hasRecords = false }: PickerStateProps) {
  return (
    <FilePicker
      idPrefix={idPrefix}
      error={error}
      pending={pending}
      hasRecords={hasRecords}
      onFile={ignoreFile}
      onReset={ignore}
    />
  );
}

export function SummaryState({ variant }: { variant: keyof typeof SUMMARIES }) {
  const summary = SUMMARIES[variant];
  return <ImportSummaryPanel summary={summary} uncategorizedCount={uncategorizedCount(summary.records)} />;
}

// Live, with the real reducer: categories can be set, and "Edytuj" opens the real dialog.
export function TableState() {
  const [{ summary }, dispatch] = useReducer(reviewReducer, { summary: SUMMARIES.normal });
  const [editing, setEditing] = useState<ImportedRecord | null>(null);

  // Stable, because the rows are memoized.
  const setCategory = useCallback((id: string, category: string | null) => {
    dispatch({ type: "setCategory", id, category });
  }, []);

  return (
    <>
      {summary && <RecordsTable records={summary.records} onCategoryChange={setCategory} onEdit={setEditing} />}
      {editing && (
        <EditRecordDialog
          key={editing.id}
          record={editing}
          onSave={(edit) => {
            dispatch({ type: "editRecord", id: editing.id, edit });
            setEditing(null);
          }}
          onCancel={() => {
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

const INVALID_INPUT: RecordEditInput = {
  date: "",
  title: "",
  amountText: "12,345",
  details: "Zbyt długi opis przykładowej transakcji. ".repeat(50),
};

export function EditFieldsErrorState({ idPrefix }: { idPrefix: string }) {
  return (
    <Card className="max-w-md">
      <CardContent className="space-y-4">
        <EditRecordFields
          idPrefix={idPrefix}
          input={INVALID_INPUT}
          errors={validateRecordEdit(INVALID_INPUT).errors}
          onChange={ignore}
        />
      </CardContent>
    </Card>
  );
}
