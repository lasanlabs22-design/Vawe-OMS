"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client-api";

/**
 * Keeps a new order that isn't saved yet on the person's own account, so a refresh, signing out or
 * another device doesn't lose it. `on` is false when editing an existing order; pass `busy` while saving.
 */
export function useOrderDraft(value: unknown, on: boolean, busy: boolean) {
  const current = JSON.stringify(value);
  const kept = useRef(current);
  const sending = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef<(() => void) | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    pending.current = null;
    if (!on || busy || current === kept.current) return;
    const keep = () => {
      clearTimeout(timer);
      pending.current = null;
      kept.current = current;
      // keepalive lets it finish while the page closes; browsers allow it up to 64 KB.
      sending.current = api("PUT", "/v1/order-draft", { draft: JSON.parse(current) }, { keepalive: current.length < 60_000 }).then(
        () => setFailed(false),
        () => {
          kept.current = "";
          setFailed(true);
        },
      );
    };
    const timer = setTimeout(keep, 300);
    pending.current = keep;
    return () => clearTimeout(timer);
  }, [current, on, busy]);

  // Leaving within that moment: keep the last change straight away. On a refresh, beforeunload comes
  // before the page is asked for again, pagehide only after; phones may send only pagehide.
  useEffect(() => {
    const flush = () => pending.current?.();
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  /** Resolves once nothing is being kept any more, so a late copy can't come back after the order is saved. */
  return { failed, settled: () => sending.current };
}
