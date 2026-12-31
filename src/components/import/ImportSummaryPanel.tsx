import type { Ref } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { rowRejectMessage } from "@/lib/import/import-errors";
import type { ImportSummary } from "@/types";

interface ImportSummaryPanelProps {
  summary: ImportSummary;
  uncategorizedCount: number;
  ref?: Ref<HTMLDivElement>;
}

export function ImportSummaryPanel({ summary, uncategorizedCount, ref }: ImportSummaryPanelProps) {
  const { records, skippedHolds, rejectedRows } = summary;

  return (
    <Card
      ref={ref}
      role="region"
      aria-label="Podsumowanie importu"
      tabIndex={-1}
      className="focus-visible:ring-ring/30 outline-none focus-visible:ring-3"
    >
      <CardContent className="space-y-3">
        <p className="flex flex-wrap gap-x-6 gap-y-1">
          <span>
            Liczba transakcji: <strong>{records.length}</strong>
          </span>
          <span>
            Bez kategorii (?): <strong>{uncategorizedCount}</strong>
          </span>
        </p>
        {skippedHolds > 0 && (
          <p>Pominięte blokady: {skippedHolds} (transakcje oczekujące, pojawią się w kolejnym wyciągu)</p>
        )}
        {rejectedRows.length > 0 && (
          <div className="text-destructive">
            <p>Odrzucone wiersze: {rejectedRows.length}</p>
            <ul className="mt-1 max-h-48 list-inside list-disc overflow-y-auto">
              {rejectedRows.map(({ line, reason }) => (
                <li key={line}>
                  Linia {line}: {rowRejectMessage(reason)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
