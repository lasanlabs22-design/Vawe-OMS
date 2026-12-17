import { Hono } from "hono";
import { and, eq, gte, ne, sql } from "drizzle-orm";
import { getDb, inventoryItems, inventoryVariants, orders, payments, vendorFollowups, vendors } from "@vawe/db";
import { canView, PRODUCTION_STAGES, PRE_PRODUCTION_STAGES, type GlassToProcure, type OrderStage } from "@vawe/shared";
import { addDays, daysBetween, eachDay, isDay, monthBounds, shiftMonth, todayIST } from "../lib/dates";
import { daysOverdue, loadLedger, outstandingOf, vendorStats } from "../lib/ledger";
import { glassToProcure } from "./orders";
import type { AppEnv } from "../types";

// Everything the Overview draws, only for the modules this person can see. Shaped for pictures:
// series, shares and distributions rather than single totals.
export const overviewRoutes = new Hono<AppEnv>();

export interface OverviewData {
  /** The range picked at the top of the page (this month so far unless chosen). */
  range: { from: string; to: string; prevFrom: string; prevTo: string };
  orders?: {
    active: number;
    onHold: number;
    lateDeliveries: number;
    /** Not dispatched yet and past their expected delivery date, the most late first. */
    delayed: { id: string; code: string; vendorName: string; stage: OrderStage; expected: string; daysLate: number }[];
    /** On hold for procurement, longest held first. */
    held: { id: string; code: string; vendorName: string; stage: OrderStage; reason: string | null; daysHeld: number }[];
    /** Glass to be bought in (FTC, or taller than stock glass), oldest first. */
    glass: GlassToProcure[];
    phases: { pre: number; production: number; dispatched: number };
    stages: { stage: OrderStage; count: number }[];
    /** Orders created per day, last 12 weeks (84 days, oldest first). */
    activity: { date: string; count: number }[];
  };
  sales?: {
    monthOrders: number;
    monthValue: number;
    lastMonthToDate: number;
    lastMonthTotal: number;
    daily: { date: string; value: number }[];
    /** Orders placed in the picked range, against the period before it. */
    inRange: { orders: number; value: number; prevOrders: number; prevValue: number };
    /**
     * The range per day, each with the matching day of the period before. A month so far lists the
     * whole month (days to come marked `future`) against the whole of last month.
     */
    series: { date: string; future: boolean; orders: number; value: number; prevDate: string | null; prevOrders: number; prevValue: number }[];
  };
  finance?: {
    receivable: number;
    overdue: number;
    collectedThisMonth: number;
    /** Payments received in the picked range. */
    receivedInRange: number;
    aging: { label: string; amount: number }[];
  };
  vendor?: {
    openFollowups: number;
    health: { good: number; watch: number; at_risk: number; new: number };
    /** One entry per vendor with orders, for the waffle. */
    tiles: { name: string; health: "good" | "watch" | "at_risk" | "new" }[];
  };
  inventory: {
    lines: { ok: number; low: number; out: number };
    lowest: { name: string; colour: string; stock: number; reorderLevel: number; unit: string }[];
  };
}

const valueSql = sql<number>`coalesce(sum(${orders.subtotal} - ${orders.discountAmount}), 0)`.mapWith(Number);

/** The range from the query: valid days, oldest first, not past today, at most a year. Defaults to this month so far. */
function pickRange(q: Record<string, string>, today: string): { from: string; to: string } {
  let to = isDay(q.to) && q.to <= today ? q.to : today;
  let from = isDay(q.from) ? q.from : `${today.slice(0, 7)}-01`;
  if (from > to) [from, to] = [to, from];
  if (daysBetween(from, to) > 365) from = addDays(to, -365);
  return { from, to };
}

/**
 * What the range is measured against. A range inside one month that starts on the 1st (a month so
 * far, or a whole month) is compared with the same days of the month before. Any other range is
 * compared with the same number of days just before it.
 */
function previousPeriod(from: string, to: string): { from: string; to: string } {
  const month = from.slice(0, 7);
  if (from.endsWith("-01") && to.slice(0, 7) === month) {
    const prev = monthBounds(shiftMonth(month, -1));
    const wholeMonth = to === monthBounds(month).to;
    const day = Math.min(Number(to.slice(8, 10)), Number(prev.to.slice(8, 10)));
    return { from: prev.from, to: wholeMonth ? prev.to : addDays(prev.from, day - 1) };
  }
  const days = daysBetween(from, to) + 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}

overviewRoutes.get("/overview", async (c) => {
  const me = c.get("user");
  const db = await getDb();
  const today = todayIST();
  const { from: rangeFrom, to: rangeTo } = pickRange(c.req.query(), today);
  const before = previousPeriod(rangeFrom, rangeTo);
  const data: OverviewData = {
    range: { from: rangeFrom, to: rangeTo, prevFrom: before.from, prevTo: before.to },
    inventory: { lines: { ok: 0, low: 0, out: 0 }, lowest: [] },
  };

  if (canView(me, "order")) {
    const now = Date.now();
    const rows = await db
      .select({
        id: orders.id,
        code: orders.code,
        stage: orders.stage,
        onHold: orders.onHold,
        holdReason: orders.holdReason,
        heldAt: orders.heldAt,
        expected: orders.expectedDelivery,
        vendorName: vendors.firmName,
      })
      .from(orders)
      .innerJoin(vendors, eq(vendors.id, orders.vendorId))
      .where(sql`${orders.stage} not in ('delivered', 'cancelled')`);
    const from = addDays(today, -83);
    const perDay = await db
      .select({ date: orders.orderDate, n: sql<number>`count(*)`.mapWith(Number) })
      .from(orders)
      .where(and(ne(orders.stage, "cancelled"), gte(orders.orderDate, from)))
      .groupBy(orders.orderDate);
    const dayMap = new Map(perDay.map((r) => [r.date, r.n]));
    const stageList = [...PRE_PRODUCTION_STAGES, ...PRODUCTION_STAGES, "dispatched"] as OrderStage[];
    data.orders = {
      active: rows.length,
      onHold: rows.filter((r) => r.onHold).length,
      lateDeliveries: rows.filter((r) => r.expected && r.expected < today && r.stage !== "dispatched").length,
      delayed: rows
        .filter((r) => r.expected && r.expected < today && r.stage !== "dispatched")
        .map((r) => ({ id: r.id, code: r.code, vendorName: r.vendorName, stage: r.stage, expected: r.expected!, daysLate: daysBetween(r.expected!, today) }))
        .sort((a, b) => b.daysLate - a.daysLate),
      held: rows
        .filter((r) => r.onHold)
        .map((r) => ({ id: r.id, code: r.code, vendorName: r.vendorName, stage: r.stage, reason: r.holdReason, daysHeld: r.heldAt ? Math.floor((now - r.heldAt.getTime()) / 86_400_000) : 0 }))
        .sort((a, b) => b.daysHeld - a.daysHeld),
      glass: await glassToProcure(db),
      phases: {
        pre: rows.filter((r) => PRE_PRODUCTION_STAGES.includes(r.stage)).length,
        production: rows.filter((r) => PRODUCTION_STAGES.includes(r.stage)).length,
        dispatched: rows.filter((r) => r.stage === "dispatched").length,
      },
      stages: stageList.map((stage) => ({ stage, count: rows.filter((r) => r.stage === stage).length })),
      activity: eachDay(from, today).map((date) => ({ date, count: dayMap.get(date) ?? 0 })),
    };
  }

  if (canView(me, "sales")) {
    const month = today.slice(0, 7);
    const prev = monthBounds(shiftMonth(month, -1));
    const dayOfMonth = Number(today.slice(8, 10));
    const prevToDate = addDays(prev.from, Math.min(dayOfMonth, Number(prev.to.slice(8, 10))) - 1);
    const sum = async (fromD: string, toD: string) =>
      (await db.select({ v: valueSql }).from(orders).where(and(ne(orders.stage, "cancelled"), gte(orders.orderDate, fromD), sql`${orders.orderDate} <= ${toD}`)))[0]?.v ?? 0;
    const [m] = await db
      .select({ n: sql<number>`count(*)`.mapWith(Number), v: valueSql })
      .from(orders)
      .where(and(ne(orders.stage, "cancelled"), gte(orders.orderDate, `${month}-01`)));
    const from = addDays(today, -29);
    const perDay = await db
      .select({ date: orders.orderDate, v: valueSql })
      .from(orders)
      .where(and(ne(orders.stage, "cancelled"), gte(orders.orderDate, from)))
      .groupBy(orders.orderDate);
    const map = new Map(perDay.map((r) => [r.date, r.v]));

    const between = (fromD: string, toD: string) => and(ne(orders.stage, "cancelled"), gte(orders.orderDate, fromD), sql`${orders.orderDate} <= ${toD}`);
    const count = sql<number>`count(*)`.mapWith(Number);
    const perDayIn = (fromD: string, toD: string) =>
      db.select({ date: orders.orderDate, n: count, v: valueSql }).from(orders).where(between(fromD, toD)).groupBy(orders.orderDate);
    // A month so far is drawn over the whole month: this month up to today, last month in full
    // (the line to beat). Any other range is drawn against the same number of days before it.
    const monthView = rangeFrom.endsWith("-01") && rangeTo.slice(0, 7) === rangeFrom.slice(0, 7);
    const prevChart = monthView ? monthBounds(before.from.slice(0, 7)) : before;
    const [inRange, prevRange, rangeDays, prevDays] = await Promise.all([
      db.select({ n: count, v: valueSql }).from(orders).where(between(rangeFrom, rangeTo)),
      db.select({ n: count, v: valueSql }).from(orders).where(between(before.from, before.to)),
      perDayIn(rangeFrom, rangeTo),
      perDayIn(prevChart.from, prevChart.to),
    ]);
    const cur = new Map(rangeDays.map((r) => [r.date, r]));
    const old = new Map(prevDays.map((r) => [r.date, r]));
    const days = eachDay(rangeFrom, monthView ? monthBounds(rangeFrom.slice(0, 7)).to : rangeTo);
    const prevList = eachDay(prevChart.from, prevChart.to);
    // Day 1 lines up with day 1. If last month was longer, its extra days count on the last day.
    const points: NonNullable<OverviewData["sales"]>["series"] = days.map((date, i) => {
      const prevSpan = i === days.length - 1 ? prevList.slice(i) : prevList.slice(i, i + 1);
      return {
        date,
        future: date > rangeTo,
        orders: cur.get(date)?.n ?? 0,
        value: Math.round(cur.get(date)?.v ?? 0),
        prevDate: prevSpan[0] ?? null,
        prevOrders: prevSpan.reduce((s, d) => s + (old.get(d)?.n ?? 0), 0),
        prevValue: Math.round(prevSpan.reduce((s, d) => s + (old.get(d)?.v ?? 0), 0)),
      };
    });

    data.sales = {
      monthOrders: m?.n ?? 0,
      monthValue: Math.round(m?.v ?? 0),
      lastMonthToDate: Math.round(await sum(prev.from, prevToDate)),
      lastMonthTotal: Math.round(await sum(prev.from, prev.to)),
      daily: eachDay(from, today).map((date) => ({ date, value: Math.round(map.get(date) ?? 0) })),
      inRange: { orders: inRange[0]?.n ?? 0, value: Math.round(inRange[0]?.v ?? 0), prevOrders: prevRange[0]?.n ?? 0, prevValue: Math.round(prevRange[0]?.v ?? 0) },
      series: points,
    };
  }

  // Vendors and finance both need the ledger; load it once.
  const needLedger = canView(me, "finance") || canView(me, "vendor");
  const ledger = needLedger ? await loadLedger(db) : [];

  if (canView(me, "finance")) {
    const buckets = [0, 0, 0, 0];
    for (const o of ledger) {
      const owing = outstandingOf(o);
      if (owing <= 0) continue;
      const d = daysOverdue(o, today);
      buckets[d === 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3]! += owing;
    }
    const paid = sql<number>`coalesce(sum(${payments.amount}), 0)`.mapWith(Number);
    const [[collected], [received]] = await Promise.all([
      db.select({ v: paid }).from(payments).where(gte(payments.paidOn, `${today.slice(0, 7)}-01`)),
      db.select({ v: paid }).from(payments).where(and(gte(payments.paidOn, rangeFrom), sql`${payments.paidOn} <= ${rangeTo}`)),
    ]);
    data.finance = {
      receivable: Math.round(buckets.reduce((s, b) => s + b, 0)),
      overdue: Math.round(buckets[1]! + buckets[2]! + buckets[3]!),
      collectedThisMonth: Math.round(collected?.v ?? 0),
      receivedInRange: Math.round(received?.v ?? 0),
      aging: ["Not due yet", "1–30 days late", "31–60 days late", "60+ days late"].map((label, i) => ({ label, amount: Math.round(buckets[i]!) })),
    };
  }

  if (canView(me, "vendor")) {
    const [f] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(vendorFollowups).where(eq(vendorFollowups.status, "open"));
    const list = await db.select({ id: vendors.id, name: vendors.firmName }).from(vendors).where(and(eq(vendors.isActive, true), eq(vendors.isWalkIn, false)));
    const byVendor = new Map<string, typeof ledger>();
    for (const o of ledger) byVendor.set(o.vendorId, [...(byVendor.get(o.vendorId) ?? []), o]);
    const tiles = list.map((v) => ({ name: v.name, health: vendorStats(byVendor.get(v.id) ?? [], today).health }));
    const order = { at_risk: 0, watch: 1, good: 2, new: 3 } as const;
    tiles.sort((a, b) => order[a.health] - order[b.health] || a.name.localeCompare(b.name));
    data.vendor = {
      openFollowups: f?.n ?? 0,
      health: {
        good: tiles.filter((t) => t.health === "good").length,
        watch: tiles.filter((t) => t.health === "watch").length,
        at_risk: tiles.filter((t) => t.health === "at_risk").length,
        new: tiles.filter((t) => t.health === "new").length,
      },
      tiles,
    };
  }

  const lines = await db
    .select({ name: inventoryItems.name, unit: inventoryItems.unit, colour: inventoryVariants.colour, stock: inventoryVariants.stock, reorderLevel: inventoryVariants.reorderLevel })
    .from(inventoryVariants)
    .innerJoin(inventoryItems, eq(inventoryItems.id, inventoryVariants.itemId))
    .where(and(eq(inventoryVariants.isActive, true), eq(inventoryItems.isActive, true)));
  const tracked = lines.filter((l) => l.reorderLevel > 0 || l.stock > 0);
  data.inventory = {
    lines: {
      out: tracked.filter((l) => l.stock <= 0).length,
      low: tracked.filter((l) => l.stock > 0 && l.reorderLevel > 0 && l.stock <= l.reorderLevel).length,
      ok: tracked.filter((l) => l.stock > 0 && !(l.reorderLevel > 0 && l.stock <= l.reorderLevel)).length,
    },
    // Closest to running out, relative to their reorder level.
    lowest: tracked
      .filter((l) => l.reorderLevel > 0)
      .sort((a, b) => a.stock / a.reorderLevel - b.stock / b.reorderLevel)
      .slice(0, 6)
      .map((l) => ({ name: l.name, colour: l.colour, stock: l.stock, reorderLevel: l.reorderLevel, unit: l.unit })),
  };

  return c.json(data);
});
