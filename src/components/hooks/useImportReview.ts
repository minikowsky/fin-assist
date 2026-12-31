import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { MAX_FILE_BYTES } from "@/lib/import/bank-file";
import { importBankFile, type ImportBankFileResult } from "@/lib/import/import-bank-file";
import { initialReviewState, reviewReducer, uncategorizedCount } from "@/lib/import/review-state";
import type { RecordEdit } from "@/types";

type ImportFailure = Extract<ImportBankFileResult, { ok: false }>;

async function readBankFile(file: File): Promise<ImportBankFileResult> {
  // Checked on the metadata, so an oversized file is never read into memory.
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: "too_large" };

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return { ok: false, error: "read_failed" };
  }
  return importBankFile(new Uint8Array(buffer));
}

// Animation frames stop in a hidden tab, so the wait for a paint ends after this long anyway.
const PAINT_TIMEOUT_MS = 200;

// Resolves once the browser has painted the state set so far.
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    const fallback = window.setTimeout(resolve, PAINT_TIMEOUT_MS);
    requestAnimationFrame(() => {
      // The callback runs just before the paint; a new task runs after it.
      window.setTimeout(() => {
        window.clearTimeout(fallback);
        resolve();
      });
    });
  });
}

export function useImportReview() {
  const [{ summary }, dispatch] = useReducer(reviewReducer, initialReviewState);
  const [failure, setFailure] = useState<ImportFailure | null>(null);
  const [pending, setPending] = useState(false);
  // Only the newest read may change the state; an older one that finishes later is dropped.
  const latestRead = useRef(0);

  const loadFile = useCallback(async (file: File) => {
    const read = ++latestRead.current;
    setFailure(null);
    setPending(true);
    const result = await readBankFile(file);
    // Drawing a large table blocks the page for seconds, so the loading message has to be on screen first.
    if (result.ok) await nextPaint();
    if (read !== latestRead.current) return;
    if (result.ok) dispatch({ type: "load", summary: result.summary });
    else setFailure(result);
    setPending(false);
  }, []);

  const setCategory = useCallback((id: string, category: string | null) => {
    dispatch({ type: "setCategory", id, category });
  }, []);

  const editRecord = useCallback((id: string, edit: RecordEdit) => {
    dispatch({ type: "editRecord", id, edit });
  }, []);

  const reset = useCallback(() => {
    latestRead.current += 1;
    setFailure(null);
    setPending(false);
    dispatch({ type: "reset" });
  }, []);

  const hasRecords = summary !== null;
  useEffect(() => {
    if (!hasRecords) return;
    // The review lives in memory only, so the browser asks before the page goes away.
    function confirmLeave(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", confirmLeave);
    return () => {
      window.removeEventListener("beforeunload", confirmLeave);
    };
  }, [hasRecords]);

  return {
    summary,
    pending,
    fileError: failure?.error ?? null,
    // Comes with `no_valid_rows` only: why no row could be imported.
    failedSummary: failure?.summary ?? null,
    uncategorizedCount: summary ? uncategorizedCount(summary.records) : 0,
    loadFile,
    setCategory,
    editRecord,
    reset,
  };
}
