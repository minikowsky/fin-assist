import type { RowRejectReason } from "@/lib/import/import-errors";

// One transaction from the bank file, as the review shows it. `id` (`line-<n>`) and `line` are review-only; the
// other five fields are what S-03 saves. Title and description are already masked.
export interface ImportedRecord {
  id: string;
  line: number;
  // `YYYY-MM-DD`, exactly as in `Data operacji`.
  date: string;
  title: string;
  // Signed integer grosze, computed from the text without floats.
  amountGrosze: number;
  description: string;
  // A `DEFAULT_CATEGORIES` name; `null` is shown as `?`.
  category: string | null;
}

export interface RejectedRow {
  line: number;
  reason: RowRejectReason;
}

// Every data row ends up in exactly one place: records.length + skippedHolds + rejectedRows.length === dataRowCount.
export interface ImportSummary {
  records: ImportedRecord[];
  skippedHolds: number;
  rejectedRows: RejectedRow[];
  dataRowCount: number;
}

// The fields the review's edit dialog may change.
export interface RecordEdit {
  date: string;
  title: string;
  amountGrosze: number;
  description: string;
}
