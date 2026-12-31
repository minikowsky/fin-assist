import { memo, useState, type MouseEvent } from "react";
import { ChevronRight } from "lucide-react";
import { CategorySelect } from "@/components/import/CategorySelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatPln } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ImportedRecord } from "@/types";

const COLUMN_COUNT = 5;

interface RowActions {
  onCategoryChange: (id: string, category: string | null) => void;
  onEdit: (record: ImportedRecord) => void;
}

interface RecordRowProps extends RowActions {
  record: ImportedRecord;
}

// Memoized: the reducer keeps unchanged record objects, so one change re-renders one row. Needs stable callbacks.
const RecordRow = memo(function RecordRow({ record, onCategoryChange, onEdit }: RecordRowProps) {
  const { id, date, title, amountGrosze, details, category } = record;
  const [expanded, setExpanded] = useState(false);
  const detailsId = `details-${id}`;

  function toggle() {
    setExpanded((prev) => !prev);
  }

  // A click anywhere on the row toggles the details, except on its own controls. React also bubbles clicks from
  // the category list, which is portalled out of the row, so those are left out too.
  function handleRowClick(event: MouseEvent<HTMLTableRowElement>) {
    const target = event.target as Element;
    if (!event.currentTarget.contains(target) || target.closest("button")) return;
    toggle();
  }

  return (
    <>
      {/* On a phone: the date, then title and amount, then category and edit. The two half-width bases force the breaks. */}
      <TableRow
        role="row"
        className={cn("cursor-pointer max-sm:flex max-sm:flex-wrap max-sm:items-center", expanded && "border-b-0")}
        onClick={handleRowClick}
      >
        <TableCell role="cell" className="max-sm:basis-full max-sm:pb-0">
          {formatDate(date)}
        </TableCell>
        <TableCell role="cell" className="font-medium max-sm:min-w-0 max-sm:grow max-sm:basis-1/2">
          <button
            type="button"
            className="focus-visible:border-ring focus-visible:ring-ring/30 flex w-full cursor-pointer items-center gap-2 rounded-md border border-transparent text-left outline-none focus-visible:ring-3"
            aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined}
            onClick={toggle}
          >
            <ChevronRight className={cn("size-4 shrink-0 transition-transform", expanded && "rotate-90")} />
            <span className="max-sm:wrap-anywhere max-sm:whitespace-normal sm:truncate" title={title}>
              {title}
            </span>
          </button>
        </TableCell>
        <TableCell role="cell" className={cn("text-right tabular-nums", amountGrosze > 0 && "text-income")}>
          {formatPln(amountGrosze)}
        </TableCell>
        <TableCell role="cell" className="max-sm:min-w-0 max-sm:grow max-sm:basis-1/2">
          <CategorySelect
            title={title}
            value={category}
            onChange={(next) => {
              onCategoryChange(id, next);
            }}
          />
        </TableCell>
        <TableCell role="cell">
          <Button
            id={`edit-${id}`}
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Edytuj: ${title}`}
            onClick={() => {
              onEdit(record);
            }}
          >
            Edytuj
          </Button>
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow role="row" id={detailsId} className="hover:bg-transparent max-sm:block">
          <TableCell role="cell" colSpan={COLUMN_COUNT} className="px-2 pb-4 whitespace-normal max-sm:block">
            <div className="bg-muted text-foreground rounded-lg p-3">
              <p className="text-xs">Szczegóły transakcji</p>
              <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{details || "Brak szczegółów"}</p>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
});

interface RecordsTableProps extends RowActions {
  records: ImportedRecord[];
}

export function RecordsTable({ records, onCategoryChange, onEdit }: RecordsTableProps) {
  return (
    <Card>
      <CardContent>
        {/* Fixed layout: opening long details must not shift the columns. Below `sm` the same rows wrap instead; the
            roles are explicit because some browsers drop them when `display` changes. */}
        <Table role="table" className="max-sm:block sm:min-w-3xl sm:table-fixed">
          <TableHeader role="rowgroup" className="max-sm:sr-only">
            <TableRow role="row">
              <TableHead role="columnheader" className="sm:w-28">
                Data
              </TableHead>
              <TableHead role="columnheader">Tytuł</TableHead>
              <TableHead role="columnheader" className="text-right sm:w-36">
                Kwota
              </TableHead>
              <TableHead role="columnheader" className="sm:w-72">
                Kategoria
              </TableHead>
              <TableHead role="columnheader" className="sm:w-24">
                <span className="sr-only">Akcje</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody role="rowgroup" className="max-sm:block">
            {records.map((record) => (
              <RecordRow key={record.id} record={record} onCategoryChange={onCategoryChange} onEdit={onEdit} />
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
