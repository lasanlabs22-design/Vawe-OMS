"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, Boxes, CalendarDays, ChevronRight, ClipboardList, Factory, FileClock, Flame, Hourglass, Inbox, Layers, ListStart, PackageCheck, PauseCircle, PencilRuler, PieChart, Truck } from "lucide-react";
import { STAGE_LABELS, stagePhase, WIDGETS, type OrderCardRow, type OrderInsights, type OrdersWidget, type OrderStage } from "@vawe/shared";
import { BarList, CountUp } from "../charts";
import { Badge, cx, Dialog } from "../ui";
import { CalendarHeatmap, Donut, RadialBars, Ring, SegmentedBar, StageFlow, VizCard } from "../viz";
import { WidgetSection, type WidgetMeta } from "../widgets";
import { dayLabel, monthLong, todayIST } from "@/lib/dates";
import { moneyShort } from "@/lib/format";

// The Orders overview. The nine cards the client asked for are always shown; every earlier card is a
// widget. Phases keep the same colours as on the main Overview.

const PHASE = {
  pre: { label: "Before production", color: "var(--chart-1)" },
  production: { label: "In production", color: "var(--chart-2)" },
  dispatched: { label: "Dispatched", color: "var(--chart-3)" },
} as const;
const PHASES = ["pre", "production", "dispatched"] as const;
const phaseColor = (s: OrderStage) => (s === "dispatched" ? PHASE.dispatched.color : stagePhase(s) === "pre" ? PHASE.pre.color : PHASE.production.color);
const short = (s: OrderStage) => {
  const label = STAGE_LABELS[s].replace("Waiting for ", "").replace(" confirmation", "");
  return label[0]!.toUpperCase() + label.slice(1);
};
const LIST = 4;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function OrdersOverview({ d, widgets }: { d: OrderInsights; widgets: OrdersWidget[] }) {
  return (
    <>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-6">
        <ReceivedVsPending d={d} />
        <NewOrders d={d} />

        <OrderListCard
          icon={PencilRuler}
          tone="var(--chart-4)"
          title="Awaiting DWG confirmation"
          subtitle="Longest waiting first"
          rows={d.awaitingDwg}
          note={waitingValue(d.awaitingDwg)}
          empty="No drawing is waiting to be confirmed"
          side={waitingSide}
        />
        <OrderListCard
          icon={FileClock}
          tone="var(--warn)"
          title="Awaiting estimation"
          subtitle="Estimate not confirmed yet, longest first"
          rows={d.awaitingEstimate}
          note={waitingValue(d.awaitingEstimate)}
          empty="No estimate is waiting to be confirmed"
          side={waitingSide}
        />
        <OrderListCard
          icon={ListStart}
          tone="var(--chart-2)"
          title="In queue for production"
          subtitle="DWG and estimate confirmed, advance received first"
          rows={d.productionQueue}
          note={
            <>
              <span className="font-medium text-good">{d.productionQueue.filter((r) => r.paid > 0).length} with advance received</span>, {d.productionQueue.filter((r) => r.paid <= 0).length} waiting for it
            </>
          }
          empty="Nothing is waiting to go into production"
          side={(r) => [
            r.paid > 0 ? `${moneyShort(r.paid)} received` : "No advance yet",
            r.paid > 0 && !r.onHold ? (
              <span key="w" className="text-good">
                Can be pushed
              </span>
            ) : (
              waited(r.waitingDays)
            ),
          ]}
        />

        <OrderListCard
          icon={AlertTriangle}
          tone="var(--bad)"
          title="Delayed orders"
          subtitle="Past the expected delivery date, not dispatched"
          rows={d.delayed}
          note={d.delayed[0] && `Most late: ${plural(d.delayed[0].daysLate, "day")}`}
          empty="No order is past its delivery date"
          side={(r) => [
            <span key="l" className="font-medium text-bad">
              {plural(r.daysLate, "day")} late
            </span>,
            short(r.stage),
          ]}
        />
        <OrderListCard
          icon={Flame}
          tone="var(--brand)"
          title="Urgent orders"
          subtitle="Marked urgent, not dispatched, earliest delivery first"
          rows={d.urgent}
          note={d.urgent.some((r) => r.daysLate > 0) ? <span className="text-bad">{d.urgent.filter((r) => r.daysLate > 0).length} already late</span> : "None of them late"}
          empty="No order is marked urgent. Mark one on its page or in the order form"
          side={(r) => [
            <span key="e" className={cx(r.daysLate > 0 && "font-medium text-bad")}>
              {r.expectedDelivery ? `${r.daysLate > 0 ? "Was due" : "Due"} ${dayLabel(r.expectedDelivery)}` : "No date"}
            </span>,
            short(r.stage),
          ]}
          hideUrgent
        />
        <OrderListCard
          icon={PackageCheck}
          tone="var(--good)"
          className="md:col-span-2 xl:col-span-2"
          title="Ready to dispatch"
          subtitle="Packed and at route planning"
          rows={d.readyToDispatch}
          note={`${plural(
            d.readyToDispatch.reduce((s, r) => s + r.shutters, 0),
            "shutter",
          )} to send out`}
          empty="Nothing is ready to go out"
          side={(r) => [plural(r.shutters, "shutter"), r.expectedDelivery ? <span key="e" className={cx(r.daysLate > 0 && "text-bad")}>{`${r.daysLate > 0 ? "Was due" : "Due"} ${dayLabel(r.expectedDelivery)}`}</span> : "No date"]}
        />

        <ProductOrders d={d} />
      </div>

      <WidgetSection
        page="orders"
        all={WIDGETS.orders}
        saved={widgets}
        meta={ORDERS_WIDGET_META}
        emptyHint="where orders are, production flow, delivery promise, on hold and more"
        render={(id) => <OrdersWidgetBody id={id} d={d} />}
      />
    </>
  );
}

const waited = (days: number) => (days === 0 ? "since today" : plural(days, "day"));
const waitingValue = (rows: OrderCardRow[]) => `${moneyShort(rows.reduce((s, r) => s + r.value, 0))} of orders, before GST`;
const waitingSide = (r: OrderCardRow): [ReactNode, ReactNode] => [
  moneyShort(r.value),
  <span key="w" className={cx(r.waitingDays >= 7 ? "text-bad" : r.waitingDays >= 3 && "text-warn")}>
    {waited(r.waitingDays)}
  </span>,
];

// ---------- The client's nine cards ----------

function OrderRows({ rows, side, hideUrgent }: { rows: OrderCardRow[]; side: (r: OrderCardRow) => [ReactNode, ReactNode]; hideUrgent?: boolean }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const [top, bottom] = side(r);
        return (
          <li key={r.id} className="flex items-baseline justify-between gap-3 text-[13px]">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <Link href={`/orders/${r.id}`} className="font-medium tabular-nums hover:text-brand">
                  {r.code}
                </Link>
                {r.urgent && !hideUrgent && <Badge tone="bad">Urgent</Badge>}
                {r.onHold && <Badge tone="warn">On hold</Badge>}
              </p>
              <p className="truncate text-[12px] text-ink-3">{r.name}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="tabular-nums">{top}</p>
              <p className="text-[12px] text-ink-3">{bottom}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** A count and the first few orders behind it; "See all" opens the whole list. */
function OrderListCard({
  icon,
  tone,
  title,
  subtitle,
  rows,
  note,
  empty,
  side,
  hideUrgent,
  className = "xl:col-span-2",
}: {
  icon: ComponentType<{ size?: number }>;
  tone: string;
  title: string;
  subtitle: string;
  rows: OrderCardRow[];
  note: ReactNode;
  empty: string;
  /** The two lines at the right of each order. */
  side: (r: OrderCardRow) => [ReactNode, ReactNode];
  hideUrgent?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <VizCard
      icon={icon}
      tone={tone}
      title={title}
      subtitle={subtitle}
      className={className}
      action={
        rows.length > LIST && (
          <button type="button" onClick={() => setOpen(true)} aria-label={`See all: ${title}`} className="shrink-0 text-[13px] font-medium text-brand hover:underline">
            See all
          </button>
        )
      }
    >
      <CountUp value={rows.length} className="block text-[30px] font-semibold tracking-tight tabular-nums" />
      <p className="text-[13px] text-ink-3">{rows.length ? note : empty}</p>
      {rows.length > 0 && (
        <div className="mt-4">
          <OrderRows rows={rows.slice(0, LIST)} side={side} hideUrgent={hideUrgent} />
          {rows.length > LIST && <p className="mt-2.5 text-[12px] text-ink-3">and {rows.length - LIST} more</p>}
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={title} description={`${plural(rows.length, "order")}. ${subtitle}.`} wide>
        <OrderRows rows={rows} side={side} hideUrgent={hideUrgent} />
      </Dialog>
    </VizCard>
  );
}

function NewOrders({ d }: { d: OrderInsights }) {
  const { today, weekBefore, list } = d.newOrders;
  return (
    <OrderListCard
      icon={Inbox}
      tone="var(--chart-1)"
      title="New orders"
      subtitle="Placed in the last 7 days, newest first"
      rows={list}
      note={
        <>
          <span className="font-medium text-ink">{today} today</span>, {weekBefore} in the 7 days before
        </>
      }
      empty={`None in the last 7 days, ${weekBefore} in the 7 days before`}
      side={(r) => [moneyShort(r.value), r.orderDate === todayIST() ? "Today" : dayLabel(r.orderDate)]}
    />
  );
}

function ReceivedVsPending({ d }: { d: OrderInsights }) {
  return (
    <VizCard icon={ClipboardList} tone="var(--chart-3)" title="Overall orders received vs pending" subtitle="Pending: received but not delivered yet. Cancelled orders are left out" className="md:col-span-2 xl:col-span-4">
      <div className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
        <ReceivedPanel label="All orders" {...d.received.overall} />
        <ReceivedPanel label={`Received in ${monthLong(todayIST().slice(0, 7))}`} {...d.received.month} />
      </div>
      {d.received.overall.pending > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="mb-2.5 text-[12.5px] text-ink-3">Where all pending orders are</p>
          <SegmentedBar parts={PHASES.map((k) => ({ label: PHASE[k].label, value: d.phases[k], color: PHASE[k].color }))} />
        </div>
      )}
    </VizCard>
  );
}

function ReceivedPanel({ label, received, pending }: { label: string; received: number; pending: number }) {
  const delivered = received - pending;
  return (
    <div className="min-w-0">
      <p className="text-[13px] font-medium">{label}</p>
      <dl className="mt-3 grid grid-cols-2 gap-4">
        <div>
          <dt className="text-[12.5px] text-ink-3">Received</dt>
          <dd className="text-[2rem] leading-tight font-semibold tracking-tight tabular-nums">
            <CountUp value={received} />
          </dd>
        </div>
        <div>
          <dt className="text-[12.5px] text-ink-3">Pending</dt>
          <dd className={cx("text-[2rem] leading-tight font-semibold tracking-tight tabular-nums", pending > 0 && "text-warn")}>
            <CountUp value={pending} />
          </dd>
        </div>
      </dl>
      <div className="mt-3 flex h-3 gap-[2px] overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${delivered} delivered, ${pending} pending`}>
        {delivered > 0 && <div className="h-full bg-good" style={{ flex: delivered }} />}
        {pending > 0 && <div className="h-full bg-warn" style={{ flex: pending }} />}
      </div>
      <p className="mt-2 text-[12.5px] text-ink-3">
        {received ? (
          <>
            <span className="font-semibold text-good">{delivered} delivered</span>, {Math.round((delivered / received) * 100)}% of received
          </>
        ) : (
          "No orders yet"
        )}
      </p>
    </div>
  );
}

function ProductOrders({ d }: { d: OrderInsights }) {
  const max = Math.max(1, ...d.products.map((p) => p.orders));
  return (
    <VizCard icon={Boxes} tone="var(--chart-2)" title="Product level order view" subtitle="Pending orders by product and where they are. Open a product for its orders" className="md:col-span-2 xl:col-span-6">
      {d.products.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">No pending orders.</p>
      ) : (
        <>
          <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-ink-2">
            {PHASES.map((k) => (
              <li key={k} className="flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: PHASE[k].color }} />
                {PHASE[k].label}
              </li>
            ))}
          </ul>
          <div className="divide-y divide-line">
            {d.products.map((p) => (
              <details key={p.orderType} className="group py-3 first:pt-0 last:pb-0">
                <summary className="grid cursor-pointer list-none grid-cols-[15px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-[13px] sm:grid-cols-[15px_minmax(0,14rem)_minmax(0,1fr)_9.5rem] [&::-webkit-details-marker]:hidden">
                  <ChevronRight size={15} aria-hidden className="text-ink-3 transition-transform group-open:rotate-90" />
                  <span className="font-medium sm:truncate">{p.orderType}</span>
                  <span className="text-right tabular-nums sm:order-last">
                    <span className="font-semibold">{plural(p.orders, "order")}</span> <span className="text-ink-3">· {plural(p.shutters, "shutter")}</span>
                  </span>
                  <span className="col-span-3 sm:col-span-1" role="img" aria-label={PHASES.map((k) => `${PHASE[k].label}: ${p[k]}`).join(", ")}>
                    <span className="flex h-5 gap-[2px] overflow-hidden rounded-md" style={{ width: `${(p.orders / max) * 100}%` }}>
                      {PHASES.map(
                        (k) =>
                          p[k] > 0 && <span key={k} title={`${PHASE[k].label}: ${p[k]}`} className="h-full min-w-1.5" style={{ flex: p[k], background: PHASE[k].color }} />,
                      )}
                    </span>
                  </span>
                </summary>
                <ul className="mt-3 grid max-h-72 gap-x-8 gap-y-2.5 overflow-y-auto pl-[27px] md:grid-cols-2 xl:grid-cols-3">
                  {p.list.map((o) => (
                    <li key={o.id} className="flex items-baseline justify-between gap-3 text-[13px]">
                      <div className="min-w-0">
                        <Link href={`/orders/${o.id}`} className="font-medium tabular-nums hover:text-brand">
                          {o.code}
                        </Link>
                        <p className="truncate text-[12px] text-ink-3">{o.name}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p>{plural(o.shutters, "shutter")}</p>
                        <p className="flex items-center justify-end gap-1.5 text-[12px] text-ink-3">
                          <span aria-hidden className="size-2 rounded-[2px]" style={{ background: phaseColor(o.stage) }} />
                          {short(o.stage)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </>
      )}
    </VizCard>
  );
}

// ---------- Widgets (the earlier Orders cards) ----------

const ORDERS_WIDGET_META: Record<OrdersWidget, WidgetMeta> = {
  "where-orders": { title: "Where orders are", subtitle: "Active orders by phase", about: "Orders before production, in production and dispatched, as a ring.", icon: PieChart, tone: "var(--chart-4)" },
  "production-flow": { title: "Production flow", subtitle: "Orders waiting at each stage. Tap a stage to see them.", about: "Every stage from design to dispatch, with the orders at each.", icon: Factory, tone: "var(--chart-2)" },
  "delivery-promise": { title: "Delivery promise", subtitle: "Orders not yet dispatched, against their expected date", about: "The share of orders on track for their expected delivery date.", icon: Truck, tone: "var(--good)" },
  "on-hold": { title: "On hold for procurement", subtitle: "Waiting for materials, longest first", about: "Orders waiting for materials, what is missing and for how long.", icon: PauseCircle, tone: "var(--warn)" },
  "waiting-longest": { title: "Waiting longest", subtitle: "Days at the current stage", about: "The six orders that have sat longest at one stage.", icon: Hourglass, tone: "var(--bad)" },
  "being-made": { title: "What's being made", subtitle: "Shutters in active orders, by order type", about: "Shutters in active orders, split by order type.", icon: Layers, tone: "var(--chart-1)" },
  intake: { title: "Order intake", subtitle: "New orders per day, last 12 weeks", about: "A calendar of new orders per day for the last 12 weeks.", icon: CalendarDays, tone: "var(--chart-4)" },
};

function OrdersWidgetBody({ id, d }: { id: OrdersWidget; d: OrderInsights }) {
  switch (id) {
    case "where-orders": {
      const active = d.phases.pre + d.phases.production + d.phases.dispatched;
      return <Donut size={150} stacked slices={PHASES.map((k) => ({ label: PHASE[k].label, value: d.phases[k], color: PHASE[k].color }))} center={{ value: String(active), label: "active" }} />;
    }
    case "production-flow":
      return (
        <StageFlow
          stages={d.stages.map((s) => ({ label: short(s.stage), count: s.count, href: `/orders?tab=all&stage=${s.stage}`, color: phaseColor(s.stage) }))}
          groups={[
            { label: "Before production", span: 5, color: PHASE.pre.color },
            { label: "Production route", span: 8, color: PHASE.production.color },
            { label: "Out", span: 1, color: PHASE.dispatched.color },
          ]}
        />
      );
    case "delivery-promise": {
      const promised = d.delivery.onTrack + d.delivery.late;
      const onTrackShare = promised ? d.delivery.onTrack / promised : 1;
      return (
        <div className="flex items-center gap-4">
          <Ring ratio={onTrackShare} value={`${Math.round(onTrackShare * 100)}%`} label="on track" color={onTrackShare >= 0.8 ? "var(--good)" : "var(--warn)"} />
          <ul className="space-y-1.5 text-[13px]">
            <li>
              <span className="font-semibold text-good">{d.delivery.onTrack}</span> <span className="text-ink-2">on track</span>
            </li>
            <li>
              <span className="font-semibold text-bad">{d.delivery.late}</span> <span className="text-ink-2">past expected date</span>
            </li>
            {d.delivery.noDate > 0 && (
              <li>
                <span className="font-semibold">{d.delivery.noDate}</span> <span className="text-ink-2">without a date</span>
              </li>
            )}
          </ul>
        </div>
      );
    }
    case "on-hold":
      return d.onHold.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">Nothing is waiting for materials.</p>
      ) : (
        <ul className="space-y-3">
          {d.onHold.slice(0, 5).map((h) => (
            <li key={h.id}>
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <Link href={`/orders/${h.id}`} className="font-medium tabular-nums hover:text-brand">
                  {h.code}
                </Link>
                <span className="text-ink-3">{h.daysHeld === 0 ? "today" : plural(h.daysHeld, "day")}</span>
              </div>
              <p className="truncate text-[12.5px] text-ink-2">{h.reason ?? "No reason given"}</p>
              <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-warn" style={{ width: `${Math.min(100, Math.max(6, (h.daysHeld / 14) * 100))}%` }} />
              </div>
            </li>
          ))}
        </ul>
      );
    case "waiting-longest":
      return (
        <BarList
          rows={d.waiting.map((w) => ({ label: `${w.code} · ${short(w.stage)}`, value: w.days, sub: `${w.vendorName}${w.onHold ? " · on hold" : ""}` }))}
          format={(n) => plural(n, "day")}
          empty="No active orders"
        />
      );
    case "being-made":
      return <RadialBars rows={d.mix.slice(0, 6).map((m) => ({ label: m.orderType, value: m.shutters }))} color="var(--chart-1)" size={150} format={(n) => `${n} shutters`} />;
    case "intake":
      return <CalendarHeatmap days={d.intake} label="orders" color="var(--chart-4)" />;
  }
}
