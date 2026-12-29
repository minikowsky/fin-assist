import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { flushSync } from "react-dom";

// The browser's Stop button fires no event, so a pending form frees itself after this long.
const PENDING_TIMEOUT_MS = 10_000;

/**
 * Submit behaviour shared by the auth forms, which POST natively and leave the page.
 * `validate` stores the field errors in state and returns whether the form may be sent.
 */
export function useAuthForm(validate: () => boolean) {
  const [pending, setPending] = useState(false);
  const timeoutRef = useRef<number | undefined>(undefined);
  const serverErrorRef = useRef<HTMLDivElement>(null);

  // An alert already in the page at load is not reliably announced, so it takes focus,
  // unless the user has reached a field before hydration.
  useEffect(() => {
    if (document.activeElement === document.body) serverErrorRef.current?.focus();
  }, []);

  useEffect(() => {
    // Back can restore the page exactly as it was left, still pending.
    function handlePageShow(e: PageTransitionEvent) {
      if (e.persisted) setPending(false);
    }

    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      window.clearTimeout(timeoutRef.current);
    };
  }, []);

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    if (pending) {
      e.preventDefault();
      return;
    }

    // Render the errors first, so the field is already described by its error when it takes focus.
    const valid = flushSync(validate);
    if (!valid) {
      e.preventDefault();
      e.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }

    setPending(true);
    window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => {
      setPending(false);
    }, PENDING_TIMEOUT_MS);
  }

  return { pending, serverErrorRef, handleSubmit };
}
