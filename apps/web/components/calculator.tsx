"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check, Copy, Delete, X } from "lucide-react";
import { plainNumber, pressKey, prettySum, workOut } from "@vawe/shared";
import { cx } from "./ui";

type Box = { x: number; y: number; w: number; h: number };

const STORAGE_KEY = "vawe.calculator";
const MIN = { w: 220, h: 300 };
const START = { w: 280, h: 400 };
const KEYS = ["C", "back", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "00", "0", ".", "="];
const NAMES: Record<string, string> = { C: "Clear", back: "Delete last", "%": "Percent", "÷": "Divide", "×": "Multiply", "-": "Minus", "+": "Plus", ".": "Point", "=": "Equals" };
const TYPED: Record<string, string> = { "*": "×", x: "×", X: "×", "/": "÷", ",": ".", Enter: "=", Backspace: "back", Delete: "C", c: "C", C: "C" };
const CORNERS = [
  { at: "-top-2.5 -left-2.5", cursor: "cursor-nwse-resize", east: false, south: false },
  { at: "-top-2.5 -right-2.5", cursor: "cursor-nesw-resize", east: true, south: false },
  { at: "-bottom-2.5 -left-2.5", cursor: "cursor-nesw-resize", east: false, south: true },
  { at: "-right-2.5 -bottom-2.5", cursor: "cursor-nwse-resize", east: true, south: true },
];

const between = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));

/** The box kept whole on the screen, however small the window gets. */
function fit(b: Box): Box {
  const w = between(b.w, Math.min(MIN.w, innerWidth), innerWidth);
  const h = between(b.h, Math.min(MIN.h, innerHeight), innerHeight);
  return { w, h, x: between(b.x, 0, innerWidth - w), y: between(b.y, 0, innerHeight - h) };
}

function savedBox(): Box {
  try {
    const b = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Box | null;
    if (b && [b.x, b.y, b.w, b.h].every(Number.isFinite)) return fit(b);
  } catch {
    /* storage blocked or unreadable: start in the usual place */
  }
  const gap = innerWidth < 640 ? 16 : 64;
  return fit({ ...START, x: innerWidth - START.w - gap, y: innerHeight - START.h - gap });
}

/**
 * The menu's calculator, floating over the page. Drag it by its top bar, resize it from any corner; where
 * it was left is remembered on this device. The keyboard works while it's the last thing clicked.
 */
export function Calculator({ onClose }: { onClose: () => void }) {
  const [box, setBox] = useState<Box | null>(null);
  const [sum, setSum] = useState("");
  // The sum just worked out: its answer shows, and the next digit starts a new one.
  const [done, setDone] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    setBox(savedBox());
    const onResize = () => setBox((b) => b && fit(b));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const shown = box !== null;
  useEffect(() => {
    if (shown) panel.current?.focus({ preventScroll: true });
  }, [shown]);

  // A long sum keeps its end in view.
  useEffect(() => {
    if (line.current) line.current.scrollLeft = line.current.scrollWidth;
  }, [sum, box?.w]);

  if (!box) return null;
  const answer = workOut(sum);
  const stuck = answer === null && /÷/.test(sum);

  function press(key: string) {
    setCopied(false);
    if (key === "=") {
      if (answer === null || done !== null) return;
      setDone(sum);
      setSum(plainNumber(answer));
      return;
    }
    const fresh = done !== null && /^[\d.]/.test(key);
    setSum(pressKey(fresh ? "" : sum, key));
    setDone(null);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") return onClose();
    // Enter still presses the top bar's own buttons.
    if (e.key === "Enter" && (e.target as HTMLElement).closest("[data-bar]")) return;
    const key = TYPED[e.key] ?? e.key;
    if (!KEYS.includes(key)) return;
    e.preventDefault();
    press(key);
  }

  /** Follows the pointer until it's let go, then remembers where the box ended up. */
  function follow(e: PointerEvent<HTMLElement>, next: (from: Box, dx: number, dy: number) => Box) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    // Otherwise Safari selects the page's text along the way. It also stops the box taking the keyboard, so that's done here.
    e.preventDefault();
    panel.current?.focus({ preventScroll: true });
    const from = box!;
    const handle = e.currentTarget;
    const start = { x: e.clientX, y: e.clientY };
    let last = from;
    handle.setPointerCapture(e.pointerId);
    const following = new AbortController();
    const { signal } = following;
    const move = (m: globalThis.PointerEvent) => {
      // In case the browser didn't say the pointer was let go.
      if (!m.buttons) return stop();
      setBox((last = fit(next(from, m.clientX - start.x, m.clientY - start.y))));
    };
    const stop = () => {
      following.abort();
      if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(last));
      } catch {
        /* not remembered, still works */
      }
    };
    handle.addEventListener("pointermove", move, { signal });
    for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) handle.addEventListener(end, stop, { signal });
  }

  async function copy() {
    if (answer === null) return;
    try {
      await navigator.clipboard.writeText(plainNumber(answer));
      setCopied(true);
    } catch {
      /* the browser refused; the number is still on screen */
    }
  }

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="Calculator"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      className="fixed z-[35] animate-fade outline-none! select-none print:hidden"
    >
      <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        <div data-bar onPointerDown={(e) => follow(e, (b, dx, dy) => ({ ...b, x: b.x + dx, y: b.y + dy }))} className="flex h-11 shrink-0 cursor-grab touch-none items-center gap-1 border-b border-line bg-surface-2/60 pr-1.5 pl-4 active:cursor-grabbing">
          <p className="flex-1 truncate text-sm font-medium">Calculator</p>
          <button type="button" onClick={copy} disabled={answer === null} className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-40">
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" onClick={onClose} aria-label="Close calculator" className="rounded-lg p-2 text-ink-3 hover:bg-surface-2 hover:text-ink">
            <X size={17} />
          </button>
        </div>

        {/* Text and keys grow with the box. */}
        <div className="min-h-0 flex-1 [container-type:size]">
          <div className="flex h-full flex-col gap-[2cqmin] p-[3.5cqmin]">
            <div className="px-1 text-right tabular-nums">
              <p ref={line} className="overflow-x-hidden text-[clamp(22px,12cqmin,64px)] leading-tight font-semibold whitespace-nowrap">
                {prettySum(sum) || "0"}
              </p>
              <p aria-live="polite" className={cx("h-[1.5em] truncate text-[clamp(13px,5.5cqmin,26px)] leading-normal", stuck ? "text-bad" : "text-ink-2")}>
                {stuck ? "Can't divide by 0" : done !== null ? `${prettySum(done)} =` : answer !== null && /[-+×÷%]/.test(sum) && `= ${prettySum(plainNumber(answer))}`}
              </p>
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-5 gap-[2cqmin]">
              {KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => press(k)}
                  aria-label={NAMES[k]}
                  className={cx(
                    "flex min-h-0 touch-manipulation items-center justify-center rounded-[clamp(8px,3cqmin,18px)] text-[clamp(16px,7.5cqmin,40px)] font-medium transition active:scale-95",
                    k === "=" ? "bg-solid text-on-solid" : "÷×-+".includes(k) ? "bg-brand-soft text-brand" : /\d|\./.test(k) ? "bg-surface-2 hover:bg-line" : "bg-surface-2 text-ink-2 hover:bg-line",
                  )}
                >
                  {k === "back" ? <Delete className="size-[1.1em]" /> : k === "-" ? "−" : k}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* The corners to resize from reach a little past the box, to be easy to grab. */}
      {CORNERS.map((c) => (
        <span
          key={c.at}
          aria-hidden
          onPointerDown={(e) =>
            follow(e, (b, dx, dy) => {
              const w = between(b.w + (c.east ? dx : -dx), MIN.w, c.east ? innerWidth - b.x : b.x + b.w);
              const h = between(b.h + (c.south ? dy : -dy), MIN.h, c.south ? innerHeight - b.y : b.y + b.h);
              return { w, h, x: c.east ? b.x : b.x + b.w - w, y: c.south ? b.y : b.y + b.h - h };
            })
          }
          className={cx("absolute size-6 touch-none", c.at, c.cursor)}
        />
      ))}
      <svg aria-hidden viewBox="0 0 10 10" className="pointer-events-none absolute right-1.5 bottom-1.5 size-2.5 text-ink-3">
        <path d="M9 1 1 9M9 5 5 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    </div>
  );
}
