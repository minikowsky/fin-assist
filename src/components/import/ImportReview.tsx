import { useEffect, useRef, useState } from "react";
import { EditRecordDialog } from "@/components/import/EditRecordDialog";
import { FilePicker } from "@/components/import/FilePicker";
import { ImportSummaryPanel } from "@/components/import/ImportSummaryPanel";
import { RecordsTable } from "@/components/import/RecordsTable";
import { useImportReview } from "@/components/hooks/useImportReview";
import type { ImportedRecord } from "@/types";

export default function ImportReview() {
  const { summary, pending, fileError, failedSummary, uncategorizedCount, loadFile, setCategory, editRecord, reset } =
    useImportReview();
  const [editing, setEditing] = useState<ImportedRecord | null>(null);
  const shownSummary = summary ?? failedSummary;
  const hasRecords = summary !== null;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  // Set by the user's load or reset only, so nothing takes focus when the page opens.
  const shouldMoveFocus = useRef(false);

  // A load or a reset removes or disables the focused control, so focus moves on once the result is on the page.
  useEffect(() => {
    if (pending || !shouldMoveFocus.current) return;
    shouldMoveFocus.current = false;
    if (hasRecords) summaryRef.current?.focus();
    else fileInputRef.current?.focus();
  }, [pending, hasRecords]);

  function handleFile(file: File) {
    shouldMoveFocus.current = true;
    return loadFile(file);
  }

  function handleReset() {
    shouldMoveFocus.current = true;
    reset();
  }

  return (
    <div className="space-y-6">
      <FilePicker
        error={fileError}
        pending={pending}
        hasRecords={hasRecords}
        onFile={handleFile}
        onReset={handleReset}
        inputRef={fileInputRef}
      />
      {shownSummary && (
        <ImportSummaryPanel summary={shownSummary} uncategorizedCount={uncategorizedCount} ref={summaryRef} />
      )}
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
