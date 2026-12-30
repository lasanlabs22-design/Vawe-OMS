"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiFailure, newTicket } from "@/lib/client-api";

let lastSent: Promise<unknown> = Promise.resolve();

/** A new order's or vendor's draft: its id, and what it holds so far if it was started earlier. */
export type KeptDraft<T> = { id: string; draft?: T };

/** Where each kind of draft is stored, and the page that fills it in. */
export const DRAFTS = {
  order: { path: "/v1/order-drafts", page: "/orders/new", list: "/orders" },
  vendor: { path: "/v1/vendor-drafts", page: "/vendors/new", list: "/vendors" },
};

// What a draft held when it was opened in this tab ("" for a new form), so "Don't save" can go back
// to it even after a refresh.
const beforeKey = (id: string) => `draft:${id}`;
/** Opening a draft from the list starts again from what it holds now. */
export const forgetBefore = (id: string) => sessionStorage.removeItem(beforeKey(id));

/**
 * Keeps a new order or vendor that isn't saved yet on the person's own account, so leaving the page,
 * signing out or a lost connection doesn't lose it. `value` is what's stored, and an empty form
 * (`isBlank`) removes the draft. No `kept` when editing an existing record; pass `busy` while saving.
 *
 * Leaving on purpose (Back, Cancel, a link) asks first whether to save the draft: show `leave` with
 * <LeaveDialog>. A refresh or a closed tab can't ask, so those keep the draft.
 */
export function useKeptDraft(kind: keyof typeof DRAFTS, { kept: opened, value, isBlank, busy }: { kept: KeptDraft<unknown> | undefined; value: unknown; isBlank: boolean; busy: boolean }) {
  const router = useRouter();
  const { path, page, list } = DRAFTS[kind];
  const id = opened?.id;
  const current = JSON.stringify(value);
  const kept = useRef(current);
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef<(() => void) | null>(null);
  const send = useRef(() => {});
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [before] = useState(() => (id && typeof window !== "undefined" ? sessionStorage.getItem(beforeKey(id)) : null) ?? (opened?.draft ? current : ""));
  const changed = !!id && !busy && !isBlank && current !== before;
  const changedNow = useRef(false);
  /** The page they want to go to, null for back. */
  const [asking, setAsking] = useState<{ to: string | null } | null>(null);
  const [leaveState, setLeaveState] = useState<{ working: "save" | "discard" | null; error: string | null }>({ working: null, error: null });
  const onGuard = useRef(false);
  const leaving = useRef(false);
  const left = useRef(false);

  useEffect(() => {
    pending.current = null;
    if (!id) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keep = () => {
      clearTimeout(timer);
      pending.current = null;
      kept.current = current;
      // keepalive lets it finish while the page closes; browsers allow it up to 64 KB.
      const options = { keepalive: current.length < 60_000 };
      const sent = (isBlank ? api("DELETE", `${path}/${id}`, undefined, options) : api("PUT", `${path}/${id}`, value, options)).then(
        () => setFailed(false),
        () => {
          kept.current = "";
          setFailed(true);
        },
      );
      sending.current = lastSent = Promise.all([sending.current, sent]);
    };
    send.current = keep;
    if (busy || leaving.current || current === kept.current) return;
    timer = setTimeout(keep, 300);
    pending.current = keep;
    return () => clearTimeout(timer);
  }, [current, id, busy, attempt]);

  // Couldn't be kept, usually a lost connection: try again when it's back, and every few seconds.
  useEffect(() => {
    if (!failed) return;
    const again = () => setAttempt((n) => n + 1);
    window.addEventListener("online", again);
    const timer = setInterval(again, 5000);
    return () => {
      window.removeEventListener("online", again);
      clearInterval(timer);
    };
  }, [failed]);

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
      // The list may open before the last change is kept: load its Drafts again after (not if that failed).
      if (id) void sending.current.then(() => kept.current && router.refresh());
    };
  }, []);

  // The draft's own address, so a refresh or the browser's Back button opens it again.
  useEffect(() => {
    if (!id) return;
    const url = isBlank ? page : `${page}?draft=${id}`;
    // Only when it changes: on the first load this runs before Next has set up its own history handling.
    if (location.pathname + location.search !== url) window.history.replaceState({ draftGuard: onGuard.current }, "", url);
  }, [id, isBlank]);

  // Browsers can't hold the Back button, so a changed form adds a second history entry for this page:
  // the first Back only lands on the entry below it, and the form can ask before really going back.
  useEffect(() => {
    if (!id) return;
    onGuard.current = window.history.state?.draftGuard === true;
    const onBack = () => {
      if (location.pathname !== page) return;
      const wasOnGuard = onGuard.current;
      onGuard.current = false;
      if (leaving.current || (wasOnGuard && !changedNow.current)) window.history.back();
      else if (wasOnGuard) setAsking({ to: null });
    };
    window.addEventListener("popstate", onBack);
    return () => {
      left.current = true;
      window.removeEventListener("popstate", onBack);
    };
  }, []);
  useEffect(() => {
    left.current = false;
    changedNow.current = changed;
    if (!changed || !id) return;
    try {
      sessionStorage.setItem(beforeKey(id), before);
    } catch {
      /* Full: after a refresh, "Don't save" then keeps what was typed before it. */
    }
    if (!onGuard.current && !asking && !leaving.current) {
      window.history.pushState({ ...window.history.state, draftGuard: true }, "", location.href);
      onGuard.current = true;
    }
    // Capture phase on document runs before Next's <Link> handler, so cancelling here stops the move.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      setAsking({ to: a.pathname + a.search + a.hash });
    };
    // Only when the draft couldn't be kept: the browser's own prompt on refresh or closing the tab.
    const onUnload = (e: BeforeUnloadEvent) => failed && e.preventDefault();
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [changed, asking, failed]);

  /** Leaves for `to`, or back to the page before, taking the extra history entry with it. */
  function go(to: string | null) {
    leaving.current = true;
    if (id) forgetBefore(id);
    if (to) return onGuard.current ? router.replace(to) : router.push(to);
    window.history.back();
    // Nothing to go back to, such as a page opened in a new tab.
    setTimeout(() => !left.current && location.pathname === page && router.replace(list), 1000);
  }

  async function save() {
    setLeaveState({ working: "save", error: null });
    if (kept.current !== current) send.current();
    await sending.current;
    if (kept.current === current) return go(asking?.to ?? null);
    setLeaveState({ working: null, error: "Couldn't save it. Check your internet and try again, or leave without saving." });
  }

  async function discard() {
    setLeaveState({ working: "discard", error: null });
    leaving.current = true;
    pending.current = null;
    await sending.current;
    // If this fails (no connection), the copy already in Drafts stays there to delete later.
    sending.current = lastSent = (before ? api("PUT", `${path}/${id}`, JSON.parse(before)) : api("DELETE", `${path}/${id}`)).catch(() => {});
    await sending.current;
    go(asking?.to ?? null);
  }

  return {
    failed,
    /** Resolves once nothing is being kept any more, so a late copy can't come back after the record is saved. */
    settled: () => sending.current,
    /** Opens another page once the record is saved. */
    go,
    leave: {
      open: !!asking,
      isNew: !before,
      ...leaveState,
      /** For a Cancel button. */
      ask: () => (changed ? setAsking({ to: null }) : go(null)),
      save,
      discard,
      stay: () => {
        if (leaving.current || leaveState.working) return;
        setAsking(null);
        setLeaveState({ working: null, error: null });
      },
    },
  };
}
export type Leave = ReturnType<typeof useKeptDraft>["leave"];

/**
 * The draft in the address (?draft=), or a new empty one. It's loaded here rather than with the page:
 * the browser's Back button can bring back an older copy of the page, and typing in that would replace
 * the newer draft. `draft` is null while loading, or when it couldn't be loaded.
 */
export function useOpenDraft<T>(kind: keyof typeof DRAFTS): { draft: KeptDraft<T> | null; message: { text: string; tone: "bad" | "warn" } | null } {
  const wanted = useSearchParams().get("draft");
  const [draft, setDraft] = useState<KeptDraft<T> | null>(() => (wanted ? null : { id: newTicket() }));
  const [message, setMessage] = useState<{ text: string; tone: "bad" | "warn" } | null>(null);

  useEffect(() => {
    if (!wanted || wanted === draft?.id) return;
    let left = false;
    // After the last change made in this tab is stored.
    lastSent
      .then(() => api<KeptDraft<T>>("GET", `${DRAFTS[kind].path}/${encodeURIComponent(wanted)}`))
      .then(
        (found) => !left && setDraft(found),
        (err) => {
          if (left) return;
          if (err instanceof ApiFailure && err.status === 404) {
            setMessage({ text: `That draft isn't there any more: it was saved as ${kind === "order" ? "an order" : "a vendor"} or deleted. This is a new form.`, tone: "warn" });
            setDraft({ id: newTicket() });
          } else setMessage({ text: err instanceof ApiFailure ? err.message : "Couldn't open the draft", tone: "bad" });
        },
      );
    return () => {
      left = true;
    };
  }, [wanted]);

  return { draft, message };
}
