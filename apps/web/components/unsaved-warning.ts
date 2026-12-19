"use client";

import { useEffect, useRef } from "react";

const MESSAGE = "You have unsaved changes. Leave this page?";

/**
 * Warns before a half-filled form is lost: the browser's own prompt on refresh or closing the tab,
 * and a confirm on any link in the app. `value` is the form's current state; the warning is on
 * once it differs from what the form started with. Pass `off` while saving.
 */
export function useUnsavedWarning(value: unknown, off = false) {
  const current = JSON.stringify(value);
  const initial = useRef(current);
  const dirty = !off && current !== initial.current;

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    // Capture phase on document runs before Next's <Link> handler, so cancelling here stops the move.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const to = new URL(a.href, location.href);
      if (to.pathname === location.pathname && to.search === location.search) return;
      if (!window.confirm(MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
}
