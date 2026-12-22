import { useState } from "react";
import { EditRecordDialog } from "@/components/import/EditRecordDialog";
import { FilePicker } from "@/components/import/FilePicker";
import { ImportSummaryPanel } from "@/components/import/ImportSummaryPanel";
import { RecordsTable } from "@/components/import/RecordsTable";
import { useImportReview } from "@/components/hooks/useImportReview";
import type { ImportedRecord } from "@/types";

export default function ImportReview() {
  const { summary, fileError, failedSummary, uncategorizedCount, loadFile, setCategory, editRecord, reset } =
    useImportReview();
  const [editing, setEditing] = useState<ImportedRecord | null>(null);
  const shownSummary = summary ?? failedSummary;

  return (
    <div className="space-y-6">
      <FilePicker error={fileError} hasRecords={summary !== null} onFile={loadFile} onReset={reset} />
      {shownSummary && <ImportSummaryPanel summary={shownSummary} uncategorizedCount={uncategorizedCount} />}
      {summary && <RecordsTable records={summary.records} onCategoryChange={setCategory} onEdit={setEditing} />}
      {editing && (
        <EditRecordDialog
          key={editing.id}
          record={editing}
          onSave={(edit) => {
            editRecord(editing.id, edit);
            setEditing(null);
          }}
          onCancel={() => {
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
