"use client";

import { useEffect, useRef, useState } from "react";

let lastSent: Promise<unknown> = Promise.resolve();
/** Resolves once the last change made in this tab is stored. Wait for it before loading a draft. */
export const draftsKept = () => lastSent;

/**
 * Keeps a new order or vendor that isn't saved yet on the person's own account, so a refresh, signing
 * out or another device doesn't lose it. `send` stores `value`. `on` is false when editing an existing
 * record; pass `busy` while saving.
 */
export function useKeptDraft(value: unknown, send: (options: { keepalive: boolean }) => Promise<unknown>, on: boolean, busy: boolean) {
  const current = JSON.stringify(value);
  const kept = useRef(current);
  const sending = useRef<Promise<unknown>>(Promise.resolve());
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
      const sent = send({ keepalive: current.length < 60_000 }).then(
        () => setFailed(false),
        () => {
          kept.current = "";
          setFailed(true);
        },
      );
      sending.current = lastSent = Promise.all([sending.current, sent]);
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

  /** Resolves once nothing is being kept any more, so a late copy can't come back after the record is saved. */
  return { failed, settled: () => sending.current };
}
