"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, BarChart3, Boxes, CalendarDays, Clock3, Factory, Handshake, PackageSearch, PieChart, TrendingUp, Wallet } from "lucide-react";
import { STAGE_LABELS, UNIT_LABELS, WIDGETS, type GlassToProcure, type InventoryUnit, type OrderStage, type OverviewWidget } from "@vawe/shared";
import { change, CountUp, RaceChart, type RacePoint } from "../charts";
import { MonthHero } from "../sales/month-hero";
import { BulletList, CalendarHeatmap, Donut, Ring, SegmentedBar, StageFlow, VizCard, Waffle } from "../viz";
import { WidgetSection, type WidgetMeta } from "../widgets";
import { rangeLabel, type DelayedOrder } from "./overview-top-bar";
import { cx } from "@/lib/cx";
import { dayLabel, dayLong, monthLong, monthStart, todayIST } from "@/lib/dates";
import { moneyShort } from "@/lib/format";

export interface OverviewData {
  range: { from: string; to: string; prevFrom: string; prevTo: string };
  orders?: {
    active: number;
    onHold: number;
    lateDeliveries: number;
    delayed: DelayedOrder[];
    held: { id: string; code: string; vendorName: string; stage: OrderStage; reason: string | null; daysHeld: number }[];
    glass: GlassToProcure[];
    phases: { pre: number; production: number; dispatched: number };
    stages: { stage: OrderStage; count: number }[];
    activity: { date: string; count: number }[];
  };
  sales?: {
    monthOrders: number;
    monthValue: number;
    lastMonthToDate: number;
    lastMonthTotal: number;
    daily: { date: string; value: number }[];
    inRange: { orders: number; value: number; prevOrders: number; prevValue: number };
    series: { date: string; future: boolean; orders: number; value: number; prevDate: string | null; prevOrders: number; prevValue: number }[];
  };
  finance?: { receivable: number; overdue: number; collectedThisMonth: number; receivedInRange: number; aging: { label: string; amount: number }[] };
  vendor?: { openFollowups: number; health: { good: number; watch: number; at_risk: number; new: number }; tiles: { name: string; health: "good" | "watch" | "at_risk" | "new" }[] };
  inventory: { lines: { ok: number; low: number; out: number }; lowest: { name: string; colour: string; stock: number; reorderLevel: number; unit: string }[] };
}

// Order phases keep the same colour wherever they appear (the donut and the production flow).
const PHASE = {
  pre: { label: "Before production", color: "var(--chart-1)" },
  production: { label: "In production", color: "var(--chart-2)" },
  dispatched: { label: "Dispatched", color: "var(--chart-3)" },
} as const;
const PRE = ["design", "qa", "dwg_confirmation", "estimate_confirmation", "awaiting_payment"];
const PRODUCTION: OrderStage[] = ["in_production", "cutting", "glass_cutting", "drilling", "hinge_holes", "assembly", "packaging", "route_planning"];
const short = (s: OrderStage) => STAGE_LABELS[s].replace("Waiting for ", "").replace(" confirmation", "");

// Status colours always come with their names.
const HEALTH_COLOR = { good: "var(--good)", watch: "var(--warn)", at_risk: "var(--bad)", new: "var(--line)" } as const;
const HEALTH_LABEL = { good: "Paying on time", watch: "Watch", at_risk: "At risk", new: "Nothing due yet" } as const;
const AGING_COLORS = ["var(--good)", "var(--warn)", "color-mix(in oklab, var(--bad) 70%, var(--surface))", "var(--bad)"];

function More({ href, label = "Open" }: { href: string; label?: string }) {
  return (
    <Link href={href} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-brand hover:bg-brand-soft">
      {label} <ArrowUpRight size={13} />
    </Link>
  );
}

function Change({ now, before }: { now: number; before: number }) {
  const c = change(now, before);
  if (c === null) return <span className="text-[12.5px] text-ink-3">Nothing to compare yet</span>;
  return (
    <span className={cx("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[12.5px] font-semibold", c >= 0 ? "bg-good-soft text-good" : "bg-bad-soft text-bad")}>
      {c >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
      {Math.abs(Math.round(c))}%
    </span>
  );
}

const OVERVIEW_WIDGET_META: Record<OverviewWidget, WidgetMeta> = {
  "sales-month": { title: "Sales this month", subtitle: "Order value before GST", about: "This month's sales against the same days last month, with each day's value.", icon: TrendingUp, tone: "var(--chart-1)" },
  "where-orders": { title: "Where orders are", subtitle: "Orders in progress by phase", about: "Orders before production, in production and dispatched, as a ring.", icon: PieChart, tone: "var(--chart-4)" },
  "production-flow": { title: "Production flow", subtitle: "Orders waiting at each stage. Tap a stage to see them.", about: "Every stage from design to dispatch, with the orders at each.", icon: Factory, tone: "var(--chart-2)" },
  collected: { title: "Collected this month", subtitle: "Against everything still owed", about: "Money collected this month, and what is still owed and overdue.", icon: Wallet, tone: "var(--good)" },
  "order-activity": { title: "Order activity", subtitle: "New orders per day, last 12 weeks", about: "A calendar of new orders per day for the last 12 weeks.", icon: CalendarDays, tone: "var(--chart-4)" },
  "owed-by-age": { title: "Money owed, by age", subtitle: "How late the open balances are", about: "What vendors owe, split by how many days late it is.", icon: Clock3, tone: "var(--bad)" },
  "vendor-health": { title: "Vendor payment health", subtitle: "One square per vendor", about: "Each vendor as a square, coloured by how they pay.", icon: Handshake, tone: "var(--chart-3)" },
  stock: { title: "Stock levels", subtitle: "Stock lines that are fine, low or out", about: "Stock lines to reorder, and the ones closest to running out.", icon: Boxes, tone: "var(--chart-2)" },
};

export function OverviewView({ data, widgets }: { data: OverviewData; widgets: OverviewWidget[] }) {
  const { orders, sales, finance, vendor, inventory, range } = data;

  // Widgets only for the modules this person can see.
  const needs: Record<OverviewWidget, boolean> = {
    "sales-month": !!sales,
    "where-orders": !!orders,
    "production-flow": !!orders,
    collected: !!finance,
    "order-activity": !!orders,
    "owed-by-age": !!finance,
    "vendor-health": !!vendor,
    stock: true,
  };
  const available = WIDGETS.overview.filter((w) => needs[w]);

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-6">
        {sales && <OrdersVsValue sales={sales} range={range} />}
        {finance && <ReceivedVsToReceive finance={finance} range={range} />}
        {orders && <ProductionStatus orders={orders} />}
        <Procurement held={orders?.held ?? null} glass={orders?.glass ?? []} lines={inventory.lines} />
      </div>

      <WidgetSection
        page="overview"
        all={available}
        saved={widgets.filter((w) => needs[w])}
        meta={OVERVIEW_WIDGET_META}
        emptyHint="sales this month, where orders are, money owed, vendor health, stock and more"
        render={(id) => <OverviewWidgetBody id={id} data={data} />}
      />
    </>
  );
}

// ---------- The client's four cards ----------

function OrdersVsValue({ sales, range }: { sales: NonNullable<OverviewData["sales"]>; range: OverviewData["range"] }) {
  const thisMonth = range.from === monthStart(todayIST()) && range.to === todayIST();
  const { inRange: r, series } = sales;
  const [hover, setHover] = useState<number | null>(null);
  // A month so far or a whole month runs against last month; any other range against the days before it.
  const monthView = range.from.endsWith("-01") && range.from.slice(0, 7) === range.to.slice(0, 7);
  const monthName = (day: string) => monthLong(day.slice(0, 7)).split(" ")[0]!;
  const nowName = monthView ? monthName(range.from) : "this range";
  const prevName = monthView ? `in ${monthName(range.prevFrom)}` : "before";
  const avg = r.orders ? r.value / r.orders : 0;
  const prevAvg = r.prevOrders ? r.prevValue / r.prevOrders : 0;

  // Running totals, day by day.
  const run = { n: 0, v: 0, pn: 0, pv: 0 };
  const totals = series.map((p) => {
    run.n += p.orders;
    run.v += p.value;
    run.pn += p.prevOrders;
    run.pv += p.prevValue;
    return { ...p, n: run.n, v: run.v, pn: run.pn, pv: run.pv };
  });
  const race = (key: "orders" | "value"): RacePoint[] =>
    totals.map((t) => ({
      label: dayLabel(t.date),
      title: `By ${dayLong(t.date)}`,
      now: t.future ? null : key === "orders" ? t.n : t.v,
      prev: t.prevDate === null ? null : key === "orders" ? t.pn : t.pv,
      prevTitle: t.prevDate ? dayLabel(t.prevDate) : null,
    }));
  const by = `by ${dayLabel(range.prevTo)}`;

  return (
    <VizCard
      icon={BarChart3}
      tone="var(--chart-1)"
      title={thisMonth ? "Current month orders vs order value" : "Orders vs order value"}
      subtitle={`${rangeLabel(range.from, range.to)}, against ${rangeLabel(range.prevFrom, range.prevTo)}`}
      className="lg:col-span-4"
      action={<More href="/sales" />}
    >
      <div className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
        <RacePanel label="Orders" total={<CountUp value={r.orders} />} change={<Change now={r.orders} before={r.prevOrders} />} before={`${r.prevOrders} ${by}`}>
          <RaceChart points={race("orders")} color="var(--chart-4)" nowName={nowName} prevName={prevName} hover={hover} onHover={setHover} />
        </RacePanel>
        <RacePanel
          label="Order value, before GST"
          total={<CountUp value={r.value} format="moneyShort" />}
          change={<Change now={r.value} before={r.prevValue} />}
          before={`${moneyShort(r.prevValue)} ${by}`}
        >
          <RaceChart points={race("value")} color="var(--chart-1)" format="moneyShort" nowName={nowName} prevName={prevName} hover={hover} onHover={setHover} />
        </RacePanel>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-4 text-[12.5px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-ink-2">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-[3px] w-4 rounded-full bg-ink-2" /> {monthView ? `${monthName(range.from)}${thisMonth ? " so far" : ""}` : rangeLabel(range.from, range.to)}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="w-4 border-t-[1.5px] border-dashed border-ink-3" /> {monthView ? monthName(range.prevFrom) : rangeLabel(range.prevFrom, range.prevTo)}
          </span>
        </div>
        <p className="flex flex-wrap items-center gap-1.5 text-ink-3">
          Average order <span className="font-semibold text-ink">{r.orders ? moneyShort(avg) : "none yet"}</span>
          {r.orders > 0 && <Change now={avg} before={prevAvg} />}
          {prevAvg > 0 && <span>vs {moneyShort(prevAvg)}</span>}
        </p>
      </div>
    </VizCard>
  );
}

function RacePanel({ label, total, change, before, children }: { label: string; total: ReactNode; change: ReactNode; before: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[12.5px] text-ink-3">{label}</p>
      <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1.5">
        <span className="text-[2rem] leading-none font-semibold tracking-tight tabular-nums">{total}</span>
        <span className="flex flex-wrap items-center gap-1.5 pb-0.5 text-[12.5px] text-ink-3">
          {change} vs {before}
        </span>
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function ReceivedVsToReceive({ finance, range }: { finance: NonNullable<OverviewData["finance"]>; range: OverviewData["range"] }) {
  const received = finance.receivedInRange;
  const toReceive = finance.receivable;
  const share = received + toReceive > 0 ? received / (received + toReceive) : 0;
  return (
    <VizCard icon={Wallet} tone="var(--good)" title="Finance" subtitle="Amount received vs amount to be received" className="lg:col-span-2" action={<More href="/finance" />}>
      <div className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <p className="text-[12.5px] text-ink-3">Received</p>
          <CountUp value={received} format="moneyShort" className="mt-1 block text-[1.6rem] leading-none font-semibold tracking-tight text-good tabular-nums" />
          <p className="mt-1.5 text-[12px] text-ink-3">{rangeLabel(range.from, range.to)}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[12.5px] text-ink-3">To be received</p>
          <CountUp value={toReceive} format="moneyShort" className="mt-1 block text-[1.6rem] leading-none font-semibold tracking-tight tabular-nums" />
          <p className="mt-1.5 text-[12px] text-ink-3">Owed to Vawe today</p>
        </div>
      </div>
      <div className="mt-5">
        <div className="flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Received ${moneyShort(received)}, to be received ${moneyShort(toReceive)}`}>
          {received > 0 && <div className="h-full rounded-l-full bg-good transition-[width] duration-700" style={{ width: `${share * 100}%` }} />}
          {toReceive > 0 && <div className="h-full flex-1 rounded-r-full bg-warn" />}
        </div>
        <p className="mt-2 flex justify-between text-[12px] text-ink-3">
          <span>
            <span className="font-semibold text-good">{Math.round(share * 100)}%</span> received
          </span>
          <span>
            <span className="font-semibold text-warn">{Math.round((1 - share) * 100)}%</span> to be received
          </span>
        </p>
      </div>
      {finance.overdue > 0 && (
        <p className="mt-4 flex items-center justify-between gap-2 rounded-lg bg-bad-soft px-3 py-2 text-[13px]">
          <span className="text-ink-2">Of that, overdue</span>
          <Link href="/finance?tab=receivables" className="font-semibold text-bad hover:underline">
            {moneyShort(finance.overdue)}
          </Link>
        </p>
      )}
    </VizCard>
  );
}

function ProductionStatus({ orders }: { orders: NonNullable<OverviewData["orders"]> }) {
  const count = (s: OrderStage) => orders.stages.find((x) => x.stage === s)?.count ?? 0;
  const inProduction = PRODUCTION.reduce((n, s) => n + count(s), 0);
  const lateInProduction = orders.delayed.filter((d) => PRODUCTION.includes(d.stage)).length;
  const heldInProduction = orders.held.filter((h) => PRODUCTION.includes(h.stage)).length;
  return (
    <VizCard icon={Factory} tone="var(--chart-2)" title="Production status" subtitle="Orders at each step of the production route. Tap a step to see them." className="lg:col-span-4" action={<More href="/orders?tab=production" />}>
      <dl className="mb-5 flex flex-wrap gap-x-8 gap-y-3">
        <Stat label="In production" value={inProduction} />
        <Stat label="Dispatched" value={orders.phases.dispatched} hint="not yet delivered" />
        <Stat label="Past delivery date" value={lateInProduction} tone={lateInProduction ? "bad" : undefined} />
        <Stat label="On hold" value={heldInProduction} tone={heldInProduction ? "warn" : undefined} />
      </dl>
      <StageFlow
        stages={PRODUCTION.map((s) => ({ label: short(s), count: count(s), href: `/orders?tab=all&stage=${s}`, color: PHASE.production.color }))}
        groups={[{ label: "Production route", span: PRODUCTION.length, color: PHASE.production.color }]}
      />
    </VizCard>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "bad" | "warn" }) {
  return (
    <div>
      <dt className="text-[12.5px] text-ink-3">{label}</dt>
      <dd className={cx("text-[1.5rem] leading-tight font-semibold tabular-nums", tone === "bad" && "text-bad", tone === "warn" && "text-warn")}>
        {value}
        {hint && <span className="ml-1.5 text-[11.5px] font-normal text-ink-3">{hint}</span>}
      </dd>
    </div>
  );
}

function Procurement({ held, glass, lines }: { held: NonNullable<OverviewData["orders"]>["held"] | null; glass: GlassToProcure[]; lines: OverviewData["inventory"]["lines"] }) {
  const toReorder = lines.low + lines.out;
  return (
    <VizCard
      icon={PackageSearch}
      tone="var(--warn)"
      title="Procurement"
      subtitle={held ? (held.length ? `${held.length} order${held.length === 1 ? "" : "s"} waiting for materials` : "No order is waiting for materials") : "Stock to reorder"}
      className="lg:col-span-2"
      action={held && held.length > 0 ? <More href="/orders?tab=hold" /> : undefined}
    >
      {held && held.length > 0 && (
        <ul className="mb-4 space-y-3">
          {held.slice(0, 3).map((h) => (
            <li key={h.id}>
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <Link href={`/orders/${h.id}`} className="font-medium tabular-nums hover:text-brand">
                  {h.code} <span className="font-normal text-ink-3">· {h.vendorName}</span>
                </Link>
                <span className="shrink-0 text-ink-3">{h.daysHeld === 0 ? "today" : `${h.daysHeld} day${h.daysHeld === 1 ? "" : "s"}`}</span>
              </div>
              <p className="truncate text-[12.5px] text-ink-2">{h.reason ?? "No reason given"}</p>
              <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-warn" style={{ width: `${Math.min(100, Math.max(6, (h.daysHeld / 14) * 100))}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {held && held.length === 0 && glass.length === 0 && <p className="mb-4 rounded-lg bg-good-soft px-3 py-2 text-[13px] text-good">All orders have their materials.</p>}
      {glass.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 text-[12px] font-medium tracking-wide text-ink-3 uppercase">Glass to be procured · {glass.length}</p>
          <ul className="space-y-2.5">
            {glass.slice(0, 3).map((g) => (
              <li key={g.id} className="text-[13px]">
                <div className="flex items-baseline justify-between gap-2">
                  <Link href={`/orders/${g.id}`} className="font-medium tabular-nums hover:text-brand">
                    {g.code} <span className="font-normal text-ink-3">· {g.vendorName}</span>
                  </Link>
                  <span className="shrink-0 text-ink-3">{g.days === 0 ? "today" : `${g.days} day${g.days === 1 ? "" : "s"}`}</span>
                </div>
                <p className="line-clamp-2 text-[12.5px] text-ink-2">{g.note}</p>
              </li>
            ))}
          </ul>
          {glass.length > 3 && <p className="mt-2 text-[12px] text-ink-3">and {glass.length - 3} more</p>}
        </div>
      )}
      <Link href="/inventory" className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 transition-colors hover:bg-surface-2">
        <span className="text-[13px]">
          <span className="font-semibold">{toReorder}</span> <span className="text-ink-2">stock line{toReorder === 1 ? "" : "s"} to reorder</span>
          <span className="block text-[12px] text-ink-3">
            {lines.out} out · {lines.low} low
          </span>
        </span>
        <ArrowUpRight size={15} className="shrink-0 text-ink-3" />
      </Link>
    </VizCard>
  );
}

// ---------- Widgets (the earlier Overview cards) ----------

function OverviewWidgetBody({ id, data }: { id: OverviewWidget; data: OverviewData }) {
  const { orders, sales, finance, vendor, inventory } = data;
  switch (id) {
    case "sales-month":
      return sales ? (
        <MonthHero value={sales.monthValue} orders={sales.monthOrders} before={sales.lastMonthToDate} lastMonthTotal={sales.lastMonthTotal} daily={sales.daily} caption="Order value per day, last 30 days" />
      ) : null;
    case "where-orders":
      return orders ? (
        <Donut
          size={150}
          stacked
          slices={(["pre", "production", "dispatched"] as const).map((k) => ({ label: PHASE[k].label, value: orders.phases[k], color: PHASE[k].color }))}
          center={{ value: String(orders.active), label: "in progress" }}
        />
      ) : null;
    case "production-flow":
      return orders ? (
        <StageFlow
          stages={orders.stages.map((s) => ({
            label: short(s.stage),
            count: s.count,
            href: `/orders?tab=all&stage=${s.stage}`,
            color: PRE.includes(s.stage) ? PHASE.pre.color : s.stage === "dispatched" ? PHASE.dispatched.color : PHASE.production.color,
          }))}
          groups={[
            { label: "Before production", span: 5, color: PHASE.pre.color },
            { label: "Production route", span: 8, color: PHASE.production.color },
            { label: "Out", span: 1, color: PHASE.dispatched.color },
          ]}
        />
      ) : null;
    case "collected": {
      if (!finance) return null;
      const share = finance.collectedThisMonth / Math.max(1, finance.collectedThisMonth + finance.receivable);
      return (
        <div className="flex items-center gap-4">
          <Ring ratio={share} value={moneyShort(finance.collectedThisMonth)} label="collected" color="var(--good)" />
          <div className="min-w-0 space-y-2 text-[13px]">
            <p>
              <span className="text-ink-3">Still owed</span>
              <br />
              <span className="text-lg font-semibold">{moneyShort(finance.receivable)}</span>
            </p>
            {finance.overdue > 0 && (
              <p className="text-bad">
                {moneyShort(finance.overdue)} <span className="text-ink-3">overdue</span>
              </p>
            )}
          </div>
        </div>
      );
    }
    case "order-activity":
      return orders ? <CalendarHeatmap days={orders.activity} label="orders" color="var(--chart-4)" /> : null;
    case "owed-by-age":
      return finance ? (
        <>
          <p className="mb-4">
            <CountUp value={finance.receivable} format="moneyShort" className="text-[1.9rem] leading-none font-semibold tracking-tight tabular-nums" />
            <span className="ml-2 text-[13px] text-ink-3">owed to Vawe</span>
          </p>
          <SegmentedBar parts={finance.aging.map((a, i) => ({ label: a.label, value: a.amount, color: AGING_COLORS[i]! }))} format={moneyShort} />
        </>
      ) : null;
    case "vendor-health":
      return vendor ? (
        <Waffle
          tiles={vendor.tiles.map((t) => ({ label: `${t.name}: ${HEALTH_LABEL[t.health]}`, color: HEALTH_COLOR[t.health] }))}
          legend={(["at_risk", "watch", "good", "new"] as const).map((h) => ({ label: HEALTH_LABEL[h], color: HEALTH_COLOR[h], count: vendor.health[h] }))}
        />
      ) : null;
    case "stock": {
      const total = inventory.lines.ok + inventory.lines.low + inventory.lines.out;
      if (!total) return <p className="py-4 text-center text-sm text-ink-3">Add colours and stock in Inventory.</p>;
      return (
        <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
          <Donut
            size={128}
            thickness={16}
            slices={[
              { label: "OK", value: inventory.lines.ok, color: "var(--good)" },
              { label: "Low", value: inventory.lines.low, color: "var(--warn)" },
              { label: "Out", value: inventory.lines.out, color: "var(--bad)" },
            ]}
            center={{ value: String(inventory.lines.low + inventory.lines.out), label: "to reorder" }}
          />
          <div className="min-w-0">
            <p className="mb-2 text-[12px] font-medium tracking-wide text-ink-3 uppercase">Closest to running out</p>
            <BulletList
              color="var(--chart-3)"
              rows={inventory.lowest.map((l) => ({ label: l.name, sub: l.colour === "Standard" ? undefined : l.colour, value: l.stock, target: l.reorderLevel, unit: UNIT_LABELS[l.unit as InventoryUnit] ?? l.unit }))}
            />
          </div>
        </div>
      );
    }
  }
}
