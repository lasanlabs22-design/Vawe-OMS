"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarRange, CheckCircle2, ChevronDown, Clock } from "lucide-react";
import { STAGE_LABELS, type OrderStage } from "@vawe/shared";
import { Button, Dialog } from "../ui";
import { DateRange } from "../url-state";
import { cx } from "@/lib/cx";
import { dayLabel, dayLong, rangePresets } from "@/lib/dates";

// The strip at the top right of the Overview: today's date and the time, the range the cards use,
// and the orders past their expected delivery date.

export type DelayedOrder = { id: string; code: string; vendorName: string; stage: OrderStage; expected: string; daysLate: number };

/** "1 Dec to 4 Dec", or one day. */
export function rangeLabel(from: string, to: string): string {
  return from === to ? dayLabel(from) : `${dayLabel(from)} to ${dayLabel(to)}`;
}

const pill = "flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-[13px] shadow-[0_1px_2px_rgb(0_0_0/0.04)]";

export function OverviewTopBar({ from, to, delayed }: { from: string; to: string; delayed: DelayedOrder[] | null }) {
  return (
    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
      <Now />
      <RangeButton from={from} to={to} />
      {delayed && <DelayedButton delayed={delayed} />}
    </div>
  );
}

function Now() {
  // Rendered after mount, so the server's clock and the browser's never disagree.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  const opts = { timeZone: "Asia/Kolkata" } as const;
  return (
    <div className={cx(pill, "min-w-[13.5rem]")} aria-live="off">
      <Clock size={15} className="shrink-0 text-ink-3" />
      {now ? (
        <>
          <span className="font-medium">{new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", ...opts }).format(now)}</span>
          <span className="text-ink-3">·</span>
          <span className="tabular-nums">{new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, ...opts }).format(now)}</span>
        </>
      ) : (
        <span className="text-ink-3">&nbsp;</span>
      )}
    </div>
  );
}

function RangeButton({ from, to }: { from: string; to: string }) {
  const [open, setOpen] = useState(false);
  const presets = rangePresets().slice(0, 3);
  const preset = presets.find((p) => p.from === from && p.to === to);
  // A preset closes the picker once it has loaded; typed dates leave it open for the other end.
  const presetKey = preset?.label;
  useEffect(() => {
    if (presetKey) setOpen(false);
  }, [from, to, presetKey]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx(pill, "transition-colors hover:bg-surface-2")} aria-label={`Range: ${rangeLabel(from, to)}. Change range`}>
        <CalendarRange size={15} className="shrink-0 text-ink-3" />
        {preset && <span className="font-medium">{preset.label}</span>}
        <span className={preset ? "text-ink-3" : "font-medium"}>{rangeLabel(from, to)}</span>
        <ChevronDown size={14} className="shrink-0 text-ink-3" />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Range" description="Orders, order value and money received on this page are counted for these dates.">
        <DateRange from={from} to={to} presets={presets} />
        <div className="mt-5 flex justify-end">
          <Button size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function DelayedButton({ delayed }: { delayed: DelayedOrder[] }) {
  const [open, setOpen] = useState(false);
  const n = delayed.length;
  if (n === 0) {
    return (
      <span className={cx(pill, "text-good")}>
        <CheckCircle2 size={15} className="shrink-0" /> No delayed orders
      </span>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx(pill, "border-bad/30 bg-bad-soft font-medium text-bad transition-colors hover:border-bad/60")}>
        <AlertTriangle size={15} className="shrink-0" />
        {n} delayed order{n === 1 ? "" : "s"}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Delayed orders" description="Not dispatched yet and past their expected delivery date, the most late first." wide>
        <ul className="divide-y divide-line">
          {delayed.map((d) => (
            <li key={d.id}>
              <Link href={`/orders/${d.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium tabular-nums">
                    {d.code} <span className="font-normal text-ink-2">· {d.vendorName}</span>
                  </span>
                  <span className="block text-[12.5px] text-ink-3">
                    {STAGE_LABELS[d.stage]} · expected {dayLong(d.expected)}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-bad-soft px-2.5 py-1 text-[12px] font-semibold text-bad tabular-nums">
                  {d.daysLate} day{d.daysLate === 1 ? "" : "s"} late
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
