import Link from "next/link";
import { Flame, PauseCircle } from "lucide-react";
import { stagePhase, STAGE_LABELS, type OrderListItem, type OrderStage } from "@vawe/shared";
import { dayLabel } from "@/lib/dates";
import { money } from "@/lib/format";
import { cx } from "@/lib/cx";
import { Badge, Card } from "../ui";

const PHASE_TONE = { pre: "neutral", production: "brand", done: "good", cancelled: "bad" } as const;

export function StageBadge({ stage, onHold, urgent }: { stage: OrderStage; onHold?: boolean; urgent?: boolean }) {
  // Once it's on its way, urgent no longer matters.
  const showUrgent = urgent && ["pre", "production"].includes(stagePhase(stage));
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge tone={PHASE_TONE[stagePhase(stage)]}>{STAGE_LABELS[stage]}</Badge>
      {showUrgent && (
        <Badge tone="bad">
          <Flame size={12} className="mr-1" aria-hidden /> Urgent
        </Badge>
      )}
      {onHold && (
        <Badge tone="warn">
          <PauseCircle size={12} className="mr-1" aria-hidden /> On hold
        </Badge>
      )}
    </span>
  );
}

export function OrderTable({ orders, showVendor = true, empty = "No orders yet." }: { orders: OrderListItem[]; showVendor?: boolean; empty?: string }) {
  if (!orders.length) return <Card className="p-8 text-center text-sm text-ink-3">{empty}</Card>;
  const fullyPaid = (o: OrderListItem) => o.paid >= o.total - 0.5 && o.total > 0;
  return (
    <Card className="overflow-hidden">
      {/* Phones: one card per order, so the stage and the money stay on screen. */}
      <ul className="divide-y divide-line sm:hidden">
        {orders.map((o) => (
          <li key={o.id}>
            <Link href={`/orders/${o.id}`} className="block px-4 py-3 transition-colors active:bg-surface-2/60">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium tabular-nums">{o.code}</span>
                <span className="font-medium tabular-nums">{money(o.total)}</span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="min-w-0 text-ink-2">{[showVendor ? o.vendorName : null, o.projectName ?? o.customerName].filter(Boolean).join(" · ") || "—"}</span>
                <span className={cx("shrink-0 tabular-nums", fullyPaid(o) ? "text-good" : "text-ink-3")}>{fullyPaid(o) ? "Paid" : `${money(o.paid)} paid`}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <StageBadge stage={o.stage} onHold={o.onHold} urgent={o.urgent} />
                <span className="text-[12px] text-ink-3">
                  {dayLabel(o.orderDate)} · {o.shutters} shutter{o.shutters === 1 ? "" : "s"}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-surface-2 text-left text-[12px] text-ink-3">
            <tr>
              <th className="px-4 py-2.5 font-medium sm:px-5">Order</th>
              {showVendor && <th className="px-3 py-2.5 font-medium">Vendor</th>}
              <th className="px-3 py-2.5 font-medium">Project</th>
              <th className="px-3 py-2.5 font-medium">Stage</th>
              <th className="px-3 py-2.5 text-right font-medium">Total</th>
              <th className="px-4 py-2.5 text-right font-medium sm:px-5">Paid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {orders.map((o) => (
              <tr key={o.id} className="group transition-colors hover:bg-surface-2/60">
                <td className="px-4 py-3 sm:px-5">
                  <Link href={`/orders/${o.id}`} className="font-medium tabular-nums group-hover:text-brand">
                    {o.code}
                  </Link>
                  <p className="text-[12px] text-ink-3">
                    {dayLabel(o.orderDate)} · {o.shutters} shutter{o.shutters === 1 ? "" : "s"}
                  </p>
                </td>
                {showVendor && <td className="px-3 py-3">{o.vendorName}</td>}
                <td className="px-3 py-3">
                  <p>{o.projectName ?? o.customerName ?? "—"}</p>
                  <p className="text-[12px] text-ink-3">{[o.customerName && o.projectName ? o.customerName : null, o.location].filter(Boolean).join(" · ")}</p>
                </td>
                <td className="px-3 py-3">
                  <StageBadge stage={o.stage} onHold={o.onHold} urgent={o.urgent} />
                </td>
                <td className="px-3 py-3 text-right font-medium tabular-nums">{money(o.total)}</td>
                <td className={cx("px-4 py-3 text-right tabular-nums sm:px-5", o.paid >= o.total - 0.5 ? "text-good" : "text-ink-2")}>
                  {fullyPaid(o) ? "Paid" : money(o.paid)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
