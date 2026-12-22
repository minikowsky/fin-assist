import { rowRejectMessage } from "@/lib/import/import-errors";
import type { ImportSummary } from "@/types";

interface ImportSummaryPanelProps {
  summary: ImportSummary;
  uncategorizedCount: number;
}

export function ImportSummaryPanel({ summary, uncategorizedCount }: ImportSummaryPanelProps) {
  const { records, skippedHolds, rejectedRows } = summary;

  return (
    <section
      aria-label="Podsumowanie importu"
      className="space-y-3 rounded-2xl border border-white/10 bg-white/10 p-6 text-sm text-blue-100/80 backdrop-blur-xl"
    >
      <p className="flex flex-wrap gap-x-6 gap-y-1">
        <span>
          Liczba transakcji: <strong className="text-white">{records.length}</strong>
        </span>
        <span>
          Bez kategorii (?): <strong className="text-white">{uncategorizedCount}</strong>
        </span>
      </p>
      {skippedHolds > 0 && (
        <p>Pominięte blokady: {skippedHolds} (transakcje oczekujące, pojawią się w kolejnym wyciągu)</p>
      )}
      {rejectedRows.length > 0 && (
        <div className="text-red-300">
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
    </section>
  );
}
