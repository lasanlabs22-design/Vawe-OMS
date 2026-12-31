import { Hono } from "hono";
import { z } from "zod";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { expenses, getDb, orderDrafts, orderEvents, orderFiles, orderItems, orderReturns, orders, payments, users, vendors, type Db } from "@vawe/db";
import {
  cancelSchema,
  defaultHingePosition,
  deliveryDays,
  estimate,
  estimatePreviewSchema,
  frameTypeFor,
  goesWith,
  glassProcurementNote,
  HINGE_POSITIONS,
  holdSchema,
  isDesignGlass,
  isFtcSliding,
  materialUsage,
  hingeIssue,
  hingeSpan,
  noteSchema,
  orderDraftSchema,
  ORDER_CITIES,
  ORDER_STAGES,
  orderSchema,
  PAYMENT_TERM_DAYS,
  PRODUCTION_STAGES,
  profileHingeEligible,
  sizeIssues,
  stageChangeSchema,
  stagePhase,
  STAGE_LABELS,
  type Catalog,
  type Estimate,
  type GlassGroup,
  type GlassToProcure,
  type MeasurerType,
  type OrderDraftRow,
  type OrderBoard,
  type OrderCardRow,
  type OrderDetail,
  type OrderFamily,
  type OrderInsights,
  type OrderItemData,
  type OrderListItem,
  type OrderShareLink,
  type OrderStage,
  type PricedItemInput,
  urgentSchema,
} from "@vawe/shared";
import { env } from "../env";
import { nextOrderCode } from "../lib/counters";
import { addDays, addWorkdays, daysBetween, isDay, toDay, todayIST, whenIST } from "../lib/dates";
import { fail, idParam, readBody, ticketParam } from "../lib/http";
import { parseJpegDataUrl } from "../lib/photos";
import { getDefaultRates } from "../lib/settings";
import { diagramMessage, estimateMessage, shareMessage, shareToken, toShare } from "../lib/share";
import { requireAccess } from "../middleware/auth";
import type { AppEnv } from "../types";
import { loadCatalog } from "./catalog";

export const orderRoutes = new Hono<AppEnv>();
const view = requireAccess("order", "view");
const edit = requireAccess("order", "edit");

// ---------- Reading ----------

export interface OrderFilter {
  vendorId?: string;
  stage?: OrderStage;
  phase?: "pre" | "production" | "done" | "active";
  onHold?: boolean;
  q?: string;
  from?: string;
  to?: string;
  ids?: string[];
}

export async function listOrders(db: Db, f: OrderFilter = {}): Promise<OrderListItem[]> {
  const conds: SQL[] = [];
  if (f.vendorId) conds.push(eq(orders.vendorId, f.vendorId));
  if (f.stage) conds.push(eq(orders.stage, f.stage));
  if (f.onHold !== undefined) conds.push(eq(orders.onHold, f.onHold));
  if (f.from) conds.push(gte(orders.orderDate, f.from));
  if (f.to) conds.push(lte(orders.orderDate, f.to));
  if (f.ids) conds.push(inArray(orders.id, f.ids.length ? f.ids : ["00000000-0000-0000-0000-000000000000"]));
  if (f.phase === "active") conds.push(sql`${orders.stage} not in ('delivered', 'cancelled')`);
  if (f.phase === "pre") conds.push(inArray(orders.stage, ["design", "qa", "dwg_confirmation", "estimate_confirmation", "awaiting_payment"]));
  if (f.phase === "production") conds.push(inArray(orders.stage, PRODUCTION_STAGES));
  if (f.phase === "done") conds.push(inArray(orders.stage, ["dispatched", "delivered"]));
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(orders.code, like), ilike(orders.customerName, like), ilike(orders.projectName, like), ilike(orders.location, like), ilike(vendors.firmName, like))!);
  }

  const paidSq = db
    .select({ orderId: payments.orderId, paid: sql<number>`sum(${payments.amount})`.as("paid") })
    .from(payments)
    .groupBy(payments.orderId)
    .as("paid_sq");
  const qtySq = db
    .select({ orderId: orderItems.orderId, shutters: sql<number>`sum(${orderItems.quantity})`.as("shutters") })
    .from(orderItems)
    .groupBy(orderItems.orderId)
    .as("qty_sq");

  const rows = await db
    .select({
      o: orders,
      vendorName: vendors.firmName,
      paid: sql<number>`coalesce(${paidSq.paid}, 0)`.mapWith(Number),
      shutters: sql<number>`coalesce(${qtySq.shutters}, 0)`.mapWith(Number),
    })
    .from(orders)
    .innerJoin(vendors, eq(vendors.id, orders.vendorId))
    .leftJoin(paidSq, eq(paidSq.orderId, orders.id))
    .leftJoin(qtySq, eq(qtySq.orderId, orders.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(orders.orderDate), desc(orders.createdAt))
    .limit(1000);

  return rows.map(({ o, vendorName, paid, shutters }) => ({
    id: o.id,
    code: o.code,
    vendorId: o.vendorId,
    vendorName,
    customerName: o.customerName,
    projectName: o.projectName,
    location: o.location,
    stage: o.stage,
    onHold: o.onHold,
    holdReason: o.holdReason,
    urgent: o.urgent,
    orderDate: o.orderDate,
    expectedDelivery: o.expectedDelivery,
    total: o.total,
    paid,
    shutters,
    stageChangedAt: o.stageChangedAt.toISOString(),
  }));
}

orderRoutes.get("/orders", view, async (c) => {
  const q = c.req.query();
  const db = await getDb();
  return c.json(
    await listOrders(db, {
      q: q.q?.trim() || undefined,
      stage: ORDER_STAGES.includes(q.stage as OrderStage) ? (q.stage as OrderStage) : undefined,
      phase: ["pre", "production", "done", "active"].includes(q.phase ?? "") ? (q.phase as OrderFilter["phase"]) : undefined,
      onHold: q.hold === "1" ? true : undefined,
      vendorId: q.vendorId || undefined,
      from: isDay(q.from) ? q.from : undefined,
      to: isDay(q.to) ? q.to : undefined,
    }),
  );
});

orderRoutes.get("/orders/board", view, async (c) => {
  const db = await getDb();
  const rows = await db
    .select({ stage: orders.stage, onHold: orders.onHold, expected: orders.expectedDelivery })
    .from(orders)
    .where(ne(orders.stage, "cancelled"));
  const counts = Object.fromEntries(ORDER_STAGES.map((s) => [s, 0])) as Record<OrderStage, number>;
  const today = todayIST();
  let onHold = 0;
  let overdueDelivery = 0;
  for (const r of rows) {
    counts[r.stage]++;
    if (r.onHold) onHold++;
    if (r.expected && r.expected < today && !["dispatched", "delivered"].includes(r.stage)) overdueDelivery++;
  }
  const board: OrderBoard = { counts, onHold, overdueDelivery };
  return c.json(board);
});

orderRoutes.get("/orders/insights", view, async (c) => {
  const db = await getDb();
  const today = todayIST();
  const now = Date.now();
  const weekFrom = addDays(today, -6);
  // Every order not delivered yet, plus the last week's (a new order may already be delivered).
  const rows = await db
    .select({
      id: orders.id,
      code: orders.code,
      stage: orders.stage,
      onHold: orders.onHold,
      holdReason: orders.holdReason,
      heldAt: orders.heldAt,
      urgent: orders.urgent,
      orderDate: orders.orderDate,
      expected: orders.expectedDelivery,
      value: sql<number>`${orders.subtotal} - ${orders.discountAmount}`.mapWith(Number),
      stageChangedAt: orders.stageChangedAt,
      vendorName: vendors.firmName,
      isWalkIn: vendors.isWalkIn,
      customerName: orders.customerName,
    })
    .from(orders)
    .innerJoin(vendors, eq(vendors.id, orders.vendorId))
    .where(and(ne(orders.stage, "cancelled"), or(ne(orders.stage, "delivered"), gte(orders.orderDate, weekFrom))))
    .orderBy(desc(orders.orderDate), desc(orders.createdAt));
  const active = rows.filter((r) => r.stage !== "delivered");

  const daysSince = (d: Date | null) => (d ? Math.floor((now - d.getTime()) / 86_400_000) : 0);
  const pre = ["design", "qa", "dwg_confirmation", "estimate_confirmation", "awaiting_payment"];
  const stageList = ORDER_STAGES.filter((s) => s !== "delivered" && s !== "cancelled");

  const ids = rows.map((r) => r.id);
  const perType = ids.length
    ? await db
        .select({ orderId: orderItems.orderId, orderType: orderItems.orderType, shutters: sql<number>`sum(${orderItems.quantity})`.mapWith(Number) })
        .from(orderItems)
        .where(inArray(orderItems.orderId, ids))
        .groupBy(orderItems.orderId, orderItems.orderType)
    : [];
  const paidRows = ids.length
    ? await db
        .select({ orderId: payments.orderId, paid: sql<number>`sum(${payments.amount})`.mapWith(Number) })
        .from(payments)
        .where(inArray(payments.orderId, ids))
        .groupBy(payments.orderId)
    : [];
  const paidBy = new Map(paidRows.map((p) => [p.orderId, p.paid]));
  const shuttersBy = new Map<string, number>();
  for (const t of perType) shuttersBy.set(t.orderId, (shuttersBy.get(t.orderId) ?? 0) + t.shutters);

  const toRow = (r: (typeof rows)[number]): OrderCardRow => ({
    id: r.id,
    code: r.code,
    name: r.isWalkIn ? (r.customerName ?? r.vendorName) : r.vendorName,
    stage: r.stage,
    onHold: r.onHold,
    urgent: r.urgent,
    orderDate: r.orderDate,
    expectedDelivery: r.expected,
    value: Math.round(r.value),
    paid: paidBy.get(r.id) ?? 0,
    shutters: shuttersBy.get(r.id) ?? 0,
    waitingDays: daysBetween(toDay(r.stageChangedAt), today),
    daysLate: r.expected && r.expected < today && !["dispatched", "delivered"].includes(r.stage) ? daysBetween(r.expected, today) : 0,
  });
  const open = active.map(toRow);
  const notDispatched = open.filter((r) => r.stage !== "dispatched");
  const longestFirst = (a: OrderCardRow, b: OrderCardRow) => b.waitingDays - a.waitingDays;
  const at = (stage: OrderStage) => open.filter((r) => r.stage === stage).sort(longestFirst);
  const newOrders = rows.filter((r) => r.orderDate >= weekFrom).map(toRow);

  const month = today.slice(0, 7);
  const inMonth = sql`to_char(${orders.orderDate}, 'YYYY-MM') = ${month}`;
  const pending = sql`${orders.stage} <> 'delivered'`;
  const [totals] = await db
    .select({
      received: sql<number>`count(*)`.mapWith(Number),
      pending: sql<number>`count(*) filter (where ${pending})`.mapWith(Number),
      monthReceived: sql<number>`count(*) filter (where ${inMonth})`.mapWith(Number),
      monthPending: sql<number>`count(*) filter (where ${inMonth} and ${pending})`.mapWith(Number),
      weekBefore: sql<number>`count(*) filter (where ${orders.orderDate} >= ${addDays(weekFrom, -7)} and ${orders.orderDate} < ${weekFrom})`.mapWith(Number),
    })
    .from(orders)
    .where(ne(orders.stage, "cancelled"));

  const openIds = new Set(open.map((r) => r.id));
  const products = [...new Set(perType.filter((t) => openIds.has(t.orderId)).map((t) => t.orderType))].map((orderType) => {
    const list = open.flatMap((r) => {
      const t = perType.find((p) => p.orderId === r.id && p.orderType === orderType);
      return t ? [{ id: r.id, code: r.code, name: r.name, stage: r.stage, shutters: t.shutters }] : [];
    });
    const dispatched = list.filter((r) => r.stage === "dispatched").length;
    const before = list.filter((r) => pre.includes(r.stage)).length;
    return { orderType, orders: list.length, shutters: list.reduce((s, r) => s + r.shutters, 0), pre: before, production: list.length - before - dispatched, dispatched, list };
  });

  const from = addDays(today, -83);
  const perDay = await db
    .select({ date: orders.orderDate, n: sql<number>`count(*)`.mapWith(Number) })
    .from(orders)
    .where(and(ne(orders.stage, "cancelled"), gte(orders.orderDate, from)))
    .groupBy(orders.orderDate);
  const dayMap = new Map(perDay.map((r) => [r.date, r.n]));
  const intake: OrderInsights["intake"] = [];
  for (let d = from; d <= today; d = addDays(d, 1)) intake.push({ date: d, count: dayMap.get(d) ?? 0 });

  const notOut = active.filter((a) => a.stage !== "dispatched");
  const insights: OrderInsights = {
    newOrders: { today: newOrders.filter((r) => r.orderDate === today).length, weekBefore: totals!.weekBefore, list: newOrders },
    awaitingDwg: at("dwg_confirmation"),
    awaitingEstimate: at("estimate_confirmation"),
    // The ones that can go now (advance received) first.
    productionQueue: at("awaiting_payment").sort((a, b) => Number(b.paid > 0) - Number(a.paid > 0)),
    delayed: notDispatched.filter((r) => r.daysLate > 0).sort((a, b) => b.daysLate - a.daysLate),
    urgent: notDispatched.filter((r) => r.urgent).sort((a, b) => (a.expectedDelivery ?? "9999").localeCompare(b.expectedDelivery ?? "9999")),
    readyToDispatch: at("route_planning"),
    received: { overall: { received: totals!.received, pending: totals!.pending }, month: { received: totals!.monthReceived, pending: totals!.monthPending } },
    products: products.sort((a, b) => b.orders - a.orders || b.shutters - a.shutters),
    phases: {
      pre: active.filter((a) => pre.includes(a.stage)).length,
      production: active.filter((a) => !pre.includes(a.stage) && a.stage !== "dispatched").length,
      dispatched: active.filter((a) => a.stage === "dispatched").length,
    },
    stages: stageList.map((stage) => ({ stage, count: active.filter((a) => a.stage === stage).length })),
    delivery: {
      late: notOut.filter((a) => a.expected && a.expected < today).length,
      onTrack: notOut.filter((a) => a.expected && a.expected >= today).length,
      noDate: notOut.filter((a) => !a.expected).length,
    },
    onHold: active
      .filter((a) => a.onHold)
      .map((a) => ({ id: a.id, code: a.code, vendorName: a.vendorName, reason: a.holdReason, daysHeld: daysSince(a.heldAt) }))
      .sort((a, b) => b.daysHeld - a.daysHeld),
    waiting: active
      .map((a) => ({ id: a.id, code: a.code, vendorName: a.vendorName, stage: a.stage, days: daysBetween(toDay(a.stageChangedAt), today), onHold: a.onHold }))
      .sort((a, b) => b.days - a.days)
      .slice(0, 6),
    mix: products.map((p) => ({ orderType: p.orderType, shutters: p.shutters })).sort((a, b) => b.shutters - a.shutters),
    intake,
  };
  return c.json(insights);
});

export async function loadOrderDetail(db: Db, id: string): Promise<OrderDetail | null> {
  const creator = alias(users, "creator");
  const [row] = await db
    .select({ o: orders, v: vendors, createdByName: creator.name })
    .from(orders)
    .innerJoin(vendors, eq(vendors.id, orders.vendorId))
    .leftJoin(creator, eq(creator.id, orders.createdBy))
    .where(eq(orders.id, id))
    .limit(1);
  if (!row) return null;
  const { o, v } = row;

  const [items, events, pays, rets, exps] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, id)).orderBy(asc(orderItems.position)),
    db
      .select({ e: orderEvents, userName: users.name })
      .from(orderEvents)
      .leftJoin(users, eq(users.id, orderEvents.userId))
      .where(eq(orderEvents.orderId, id))
      .orderBy(desc(orderEvents.createdAt)),
    db
      .select({ p: payments, recordedByName: users.name })
      .from(payments)
      .leftJoin(users, eq(users.id, payments.recordedBy))
      .where(eq(payments.orderId, id))
      .orderBy(desc(payments.paidOn)),
    db
      .select({ r: orderReturns, recordedByName: users.name })
      .from(orderReturns)
      .leftJoin(users, eq(users.id, orderReturns.recordedBy))
      .where(eq(orderReturns.orderId, id))
      .orderBy(desc(orderReturns.returnedOn)),
    db
      .select({ x: expenses, recordedByName: users.name })
      .from(expenses)
      .leftJoin(users, eq(users.id, expenses.recordedBy))
      .where(eq(expenses.orderId, id))
      .orderBy(desc(expenses.spentOn)),
  ]);

  const paid = pays.reduce((s, p) => s + p.p.amount, 0);
  const credited = rets.reduce((s, r) => s + r.r.amount, 0);
  return {
    id: o.id,
    code: o.code,
    vendorId: o.vendorId,
    vendorName: v.firmName,
    vendorCode: v.code,
    vendorIsWalkIn: v.isWalkIn,
    vendorPaymentTerms: v.paymentTerms,
    vendorPricingModel: v.pricingModel,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    projectName: o.projectName,
    location: o.location,
    pmName: o.pmName,
    pmPhone: o.pmPhone,
    measuredByType: o.measuredByType,
    measuredBy: o.measuredBy,
    siteVisitDate: o.siteVisitDate,
    glassProcuredAt: o.glassProcuredAt?.toISOString() ?? null,
    source: o.source,
    sourceDetail: o.sourceDetail,
    stage: o.stage,
    onHold: o.onHold,
    holdReason: o.holdReason,
    heldAt: o.heldAt?.toISOString() ?? null,
    urgent: o.urgent,
    orderDate: o.orderDate,
    expectedDelivery: o.expectedDelivery,
    deliveredAt: o.deliveredAt?.toISOString() ?? null,
    dueDate: o.dueDate,
    notes: o.notes,
    cancelReason: o.cancelReason,
    subtotal: o.subtotal,
    discountPercent: o.discountPercent,
    discountAmount: o.discountAmount,
    gstPercent: o.gstPercent,
    gstAmount: o.gstAmount,
    total: o.total,
    pricing: o.pricing,
    paid,
    credited,
    balance: Math.max(0, Math.round((o.total - paid - credited) * 100) / 100),
    shutters: items.reduce((s, i) => s + i.quantity, 0),
    stageChangedAt: o.stageChangedAt.toISOString(),
    items: items.map((i) => ({ ...i })),
    events: events.map(({ e, userName }) => ({
      id: e.id,
      kind: e.kind,
      fromStage: e.fromStage,
      toStage: e.toStage,
      note: e.note,
      userName,
      createdAt: e.createdAt.toISOString(),
    })),
    payments: pays.map(({ p, recordedByName }) => ({
      id: p.id,
      orderId: p.orderId,
      orderCode: o.code,
      vendorId: p.vendorId,
      vendorName: v.firmName,
      amount: p.amount,
      method: p.method,
      reference: p.reference,
      paidOn: p.paidOn,
      note: p.note,
      recordedByName,
    })),
    returns: rets.map(({ r, recordedByName }) => ({
      id: r.id,
      orderId: r.orderId,
      orderCode: o.code,
      vendorName: v.firmName,
      amount: r.amount,
      items: r.items,
      reason: r.reason,
      returnedOn: r.returnedOn,
      recordedByName,
    })),
    expenses: exps.map(({ x, recordedByName }) => ({
      id: x.id,
      category: x.category,
      orderId: x.orderId,
      orderCode: o.code,
      amount: x.amount,
      spentOn: x.spentOn,
      description: x.description,
      recordedByName,
    })),
    materials: materialUsage(items),
    createdByName: row.createdByName,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

orderRoutes.get("/orders/:id", view, async (c) => {
  const detail = await loadOrderDetail(await getDb(), idParam(c));
  if (!detail) fail(404, "Order not found");
  return c.json(detail);
});

// The order's share link and the WhatsApp links that send its details, estimate or drawings.
orderRoutes.get("/orders/:id/share", view, async (c) => {
  const detail = await loadOrderDetail(await getDb(), idParam(c));
  if (!detail) fail(404, "Order not found");
  const url = `${env.appOrigin}/s/${shareToken(detail.id)}`;
  const whatsapp = (text: string, to = "") => `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
  const link: OrderShareLink = {
    url,
    whatsappUrl: whatsapp(shareMessage(toShare(detail), url), env.whatsappTo ?? ""),
    estimateUrl: detail.pricing ? whatsapp(estimateMessage(detail)) : null,
    diagramUrl: whatsapp(diagramMessage(detail, url)),
  };
  return c.json(link);
});

// ---------- Pictures (measurement, design, glass reference) ----------

// The browser shrinks pictures to at most 2000 px and under this size before uploading.
const MAX_ORDER_PICTURE = 700 * 1024;

orderRoutes.post("/order-files", edit, async (c) => {
  let dataUrl: unknown;
  try {
    dataUrl = ((await c.req.json()) as { dataUrl?: unknown }).dataUrl;
  } catch {
    fail(400, "Upload a picture");
  }
  const jpeg = parseJpegDataUrl(dataUrl, MAX_ORDER_PICTURE);
  if (!jpeg) fail(400, "Upload a JPEG picture under 700 KB");
  const db = await getDb();
  // Pictures never saved with an order are dropped after a day, unless a draft still has them.
  const inDraft = sql`exists (select 1 from ${orderDrafts} where position(${orderFiles.id}::text in ${orderDrafts.draft}::text) > 0)`;
  await db.delete(orderFiles).where(and(isNull(orderFiles.orderId), lt(orderFiles.createdAt, new Date(Date.now() - 86_400_000)), sql`not ${inDraft}`));
  const [row] = await db
    .insert(orderFiles)
    .values({ jpeg, bytes: Buffer.byteLength(jpeg, "base64"), uploadedBy: c.get("user").id })
    .returning({ id: orderFiles.id });
  return c.json({ id: row!.id }, 201);
});

orderRoutes.get("/order-files/:id", view, async (c) => {
  const [f] = await (await getDb()).select({ jpeg: orderFiles.jpeg }).from(orderFiles).where(eq(orderFiles.id, idParam(c))).limit(1);
  if (!f) fail(404, "No picture");
  // A picture never changes once uploaded (a new upload gets a new id).
  return c.body(Buffer.from(f.jpeg, "base64"), 200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" });
});

/** Procurement bought the glass this order needs. */
orderRoutes.post("/orders/:id/glass-procured", edit, async (c) => {
  const id = idParam(c);
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) fail(404, "Order not found");
  const [needs] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, id), eq(orderItems.glassProcurement, true)));
  if (!needs?.n) fail(409, "This order has no glass to be procured");
  if (!o.glassProcuredAt) {
    const me = c.get("user");
    await db.update(orders).set({ glassProcuredAt: new Date(), glassProcuredBy: me.id, updatedAt: new Date() }).where(eq(orders.id, id));
    await db.insert(orderEvents).values({ orderId: id, kind: "procurement", note: "Glass procured", userId: me.id });
  }
  return c.json(await loadOrderDetail(db, id));
});

// ---------- Items: catalogue checks and pricing ----------

type ResolvedItem = OrderItemData & { family: OrderFamily; glassGroup: GlassGroup };

const SLIDING_DIVIDERS = ["top only", "bottom only", "top and bottom", "double center line", "no divider"];

/**
 * Checks each item against the catalogue, the workbook's rules and the client's shutter notes, and
 * fills in how it's priced. Fields that don't apply to the item's family are cleared.
 * `allowInactive` lets an existing order keep options that have since been switched off.
 */
function resolveItems(catalog: Catalog, items: OrderItemData[], allowInactive: Set<string>): ResolvedItem[] {
  const pick = <T extends { name: string; isActive: boolean }>(list: T[], name: string, what: string, row: number): T => {
    const found = list.find((x) => x.name === name);
    if (!found || (!found.isActive && !allowInactive.has(`${what}:${name}`))) fail(400, `Item ${row}: "${name}" isn't a current ${what}`, { field: `items.${row - 1}` });
    return found;
  };
  return items.map((it, i) => {
    const row = i + 1;
    const ot = pick(catalog.orderTypes, it.orderType, "order type", row);
    const frameType = frameTypeFor(ot.name, it.frameType);
    if (!isFtcSliding(ot.name)) {
      if (!frameType) fail(400, `Item ${row}: choose the frame type`, { field: `items.${i}` });
      pick(catalog.frameTypes, frameType, "frame type", row);
    }
    pick(catalog.frameColours, it.frameColour, "frame colour", row);
    const glass = pick(catalog.glassTypes, it.glassType, "glass type", row);
    pick(catalog.handlePositions, it.handlePosition, "handle position", row);
    pick(ot.handleTypes, it.handleType, `handle type for ${ot.name}`, row);
    pick(catalog.dividers, it.divider, "divider", row);
    // An existing order may keep a pair it was saved with.
    const profile = { orderType: ot.name, family: ot.family, frameType };
    for (const [kind, name, what] of [["colours", it.frameColour, "colour"], ["handles", it.handleType, "handle type"]] as const) {
      if (!goesWith(profile, kind, name) && !allowInactive.has(`${frameType || ot.name}:${name}`)) fail(400, `Item ${row}: ${frameType || ot.name} doesn't come with ${name}. Choose another ${what}.`, { field: `items.${i}` });
    }

    // Rules carried over from the workbook's validation.
    const pos = it.handlePosition.toLowerCase();
    const div = it.divider.toLowerCase();
    if ((pos === "top" || pos === "bottom") && div !== "no divider") {
      fail(400, `Item ${row}: with the handle at the ${pos}, the divider must be "No Divider"`, { field: `items.${i}` });
    }
    if (ot.family !== "profile_shutter" && !SLIDING_DIVIDERS.includes(div)) {
      fail(400, `Item ${row}: ${ot.name} only takes Top Only, Bottom Only, Top and Bottom, Double Center Line or No Divider`, { field: `items.${i}` });
    }

    // Client's shutter notes: sizes outside the usual limits need a confirmation.
    const field = { field: `items.${i}` };
    const issues = sizeIssues(ot.family, it.widthMm, it.heightMm);
    if (issues.length && !it.sizeConfirmed) fail(400, `Item ${row}: ${issues.join(" and ")}. Confirm the size to go ahead.`, field);

    const out: ResolvedItem = {
      ...it,
      frameType,
      family: ot.family,
      glassGroup: glass.glassGroup,
      sizeConfirmed: issues.length > 0,
      glassProcurement: glass.glassGroup !== "none" && it.glassProcurement,
      glassFileId: isDesignGlass(glass.name) ? (it.glassFileId ?? null) : null,
    };

    if (ot.family === "profile_shutter") {
      const hinge = it.hingePosition ?? defaultHingePosition(it.handlePosition);
      if (!(HINGE_POSITIONS as readonly string[]).includes(hinge)) fail(400, `Item ${row}: choose the hinge position`, field);
      if (hinge.toLowerCase() === pos) fail(400, `Item ${row}: the hinges can't be on the same side as the handle`, field);
      out.hingePosition = hinge;
      // Asked for with more than 2 hinges; with 2 they may be left out.
      out.hingePoints = it.hingePoints?.length || it.hingeHoles > 2 ? (it.hingePoints ?? []) : null;
      const wrong = out.hingePoints && hingeIssue(out.hingePoints, it.hingeHoles, hinge, hingeSpan(hinge, it.widthMm, it.heightMm));
      if (wrong) fail(400, `Item ${row}: ${wrong}`, field);
      out.hingeFrom = out.hingeMeasure = null;
      if (div !== "no divider") {
        if (!it.dividerFrom || !["Top", "Bottom"].includes(it.dividerFrom)) fail(400, `Item ${row}: say if the divider is measured from the top or bottom`, field);
        if (!it.dividerMeasure) fail(400, `Item ${row}: enter the divider measurement`, field);
      } else {
        out.dividerFrom = out.dividerMeasure = null;
      }
      out.profileHinge = profileHingeEligible(it.frameType) ? (it.profileHinge ?? false) : null;
      out.hasLock = false;
      out.sections = null;
      out.measurementFileId = out.designFileId = null;
    } else {
      out.hingePosition = out.profileHinge = out.hingePoints = out.hingeFrom = out.hingeMeasure = out.dividerFrom = out.dividerMeasure = null;
      // The design's sections, each with its insert material (any glass type). Asked once a design is uploaded.
      if (it.designFileId) {
        const sections = it.sections?.length ? it.sections : [glass.name];
        sections.forEach((name) => pick(catalog.glassTypes, name, "glass type", row));
        out.sections = sections;
      } else {
        out.sections = null;
      }
    }
    return out;
  });
}

/** Checks the pictures an order's items point at exist and belong to no other order. Run before saving. */
async function checkFiles(db: Db, orderId: string | null, items: ResolvedItem[]): Promise<string[]> {
  const ids = [...new Set(items.flatMap((i) => [i.measurementFileId, i.designFileId, i.glassFileId]).filter((x): x is string => !!x))];
  if (!ids.length) return ids;
  const found = await db.select({ id: orderFiles.id, orderId: orderFiles.orderId }).from(orderFiles).where(inArray(orderFiles.id, ids));
  if (found.length !== ids.length || found.some((f) => f.orderId && f.orderId !== orderId)) fail(400, "A picture on this order couldn't be found. Upload it again.");
  return ids;
}

/** Links the pictures to the order and drops the ones no item uses any more. */
async function attachFiles(db: Db, orderId: string, ids: string[]) {
  if (ids.length) await db.update(orderFiles).set({ orderId }).where(inArray(orderFiles.id, ids));
  await db.delete(orderFiles).where(and(eq(orderFiles.orderId, orderId), ids.length ? notInArray(orderFiles.id, ids) : undefined));
}

/** The items whose glass is to be bought in, as a key to see if that changed. */
const procurementKey = (items: { glassProcurement: boolean; orderType: string; glassType: string; widthMm: number; heightMm: number; quantity: number }[]) =>
  items
    .filter((i) => i.glassProcurement)
    .map((i) => [i.orderType, i.glassType, i.widthMm, i.heightMm, i.quantity].join("|"))
    .join(";");

/** Orders still waiting for glass to be bought in, oldest first. */
export async function glassToProcure(db: Db): Promise<GlassToProcure[]> {
  const rows = await db
    .select({
      id: orders.id,
      code: orders.code,
      vendorName: vendors.firmName,
      projectName: orders.projectName,
      customerName: orders.customerName,
      createdAt: orders.createdAt,
      orderType: orderItems.orderType,
      quantity: orderItems.quantity,
      glassType: orderItems.glassType,
      widthMm: orderItems.widthMm,
      heightMm: orderItems.heightMm,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(vendors, eq(vendors.id, orders.vendorId))
    .where(and(eq(orderItems.glassProcurement, true), isNull(orders.glassProcuredAt), sql`${orders.stage} not in ('dispatched', 'delivered', 'cancelled')`))
    .orderBy(asc(orders.createdAt), asc(orderItems.position));
  const today = todayIST();
  const byOrder = new Map<string, typeof rows>();
  for (const r of rows) byOrder.set(r.id, [...(byOrder.get(r.id) ?? []), r]);
  return [...byOrder.values()].map((list) => {
    const o = list[0]!;
    return { id: o.id, code: o.code, vendorName: o.vendorName, note: glassProcurementNote(o.projectName ?? o.customerName ?? o.vendorName, list), days: daysBetween(toDay(o.createdAt), today) };
  });
}

async function priceItems(db: Db, vendorId: string, items: PricedItemInput[]): Promise<Estimate> {
  const [v] = await db.select().from(vendors).where(eq(vendors.id, vendorId)).limit(1);
  if (!v) fail(400, "Choose a vendor", { field: "vendorId" });
  const fallback = await getDefaultRates(db);
  // Walk-in customers are priced from the default list as an RFT/SQFT vendor would be.
  return estimate(items, { pricingModel: v.pricingModel, rates: v.isWalkIn ? {} : v.rates, discountPercent: v.discountPercent }, fallback);
}

/** Live price while the order form is being filled in. Incomplete rows are skipped. */
orderRoutes.post("/orders/estimate", view, async (c) => {
  const { vendorId, items } = await readBody(c, estimatePreviewSchema);
  const catalog = await loadCatalog();
  const priced: PricedItemInput[] = [];
  for (const it of items) {
    const ot = catalog.orderTypes.find((o) => o.name === it.orderType);
    const glass = catalog.glassTypes.find((g) => g.name === it.glassType);
    if (!ot || !glass || !it.widthMm || !it.heightMm || !it.quantity) continue;
    priced.push({
      family: ot.family,
      glassGroup: glass.glassGroup,
      frameType: it.frameType ?? "",
      handleType: it.handleType ?? "",
      glassType: glass.name,
      widthMm: Number(it.widthMm),
      heightMm: Number(it.heightMm),
      quantity: Number(it.quantity),
    });
  }
  return c.json(await priceItems(await getDb(), vendorId, priced));
});

async function writeItems(db: Db, orderId: string, items: ResolvedItem[], est: Estimate) {
  await db.delete(orderItems).where(eq(orderItems.orderId, orderId));
  await db.insert(orderItems).values(
    items.map((it, i) => ({
      orderId,
      position: i + 1,
      orderType: it.orderType,
      family: it.family,
      frameType: it.frameType,
      frameColour: it.frameColour,
      glassType: it.glassType,
      glassGroup: it.glassGroup,
      widthMm: it.widthMm,
      heightMm: it.heightMm,
      handlePosition: it.handlePosition,
      handleType: it.handleType,
      // No longer asked for; the column stays for the orders that had one.
      handleColour: it.frameColour,
      divider: it.divider,
      hingeHoles: it.hingeHoles,
      quantity: it.quantity,
      sqft: est.itemSqft[i] ?? 0,
      amount: est.itemAmounts[i] ?? 0,
      toughened: it.toughened,
      hasLock: it.hasLock,
      hingePosition: it.hingePosition ?? null,
      profileHinge: it.profileHinge ?? null,
      hingePoints: it.hingePoints ?? null,
      hingeFrom: it.hingeFrom ?? null,
      hingeMeasure: it.hingeMeasure ?? null,
      dividerFrom: it.dividerFrom ?? null,
      dividerMeasure: it.dividerMeasure ?? null,
      sizeConfirmed: it.sizeConfirmed,
      glassProcurement: it.glassProcurement,
      sections: it.sections ?? null,
      measurementFileId: it.measurementFileId ?? null,
      designFileId: it.designFileId ?? null,
      glassFileId: it.glassFileId ?? null,
    })),
  );
}

const totalsOf = (est: Estimate) => ({
  subtotal: est.subtotal,
  discountPercent: est.discountPercent,
  discountAmount: est.discountAmount,
  gstPercent: est.gstPercent,
  gstAmount: est.gstAmount,
  total: est.total,
  pricing: est,
});

// ---------- Writing ----------

/** The city comes from the list. An older order keeps the location typed on it until it's changed. */
function checkCity(city: string | null | undefined, current: string | null = null) {
  if (city && city !== current && !ORDER_CITIES.some((c) => c === city)) fail(400, "Choose a city from the list", { field: "location" });
}

/** New-order forms left half-filled. Each person sees and changes only their own. */
const ownDraft = (id: string, userId: string) => and(eq(orderDrafts.id, id), eq(orderDrafts.userId, userId));

orderRoutes.get("/order-drafts", edit, async (c) => {
  const db = await getDb();
  const rows = await db.select().from(orderDrafts).where(eq(orderDrafts.userId, c.get("user").id)).orderBy(desc(orderDrafts.updatedAt));
  return c.json(rows.map((r): OrderDraftRow => ({ id: r.id, draft: r.draft, updatedAt: r.updatedAt.toISOString() })));
});

/** One draft to carry on with. Pictures cleaned up since are left out. */
orderRoutes.get("/order-drafts/:id", edit, async (c) => {
  const id = idParam(c);
  const db = await getDb();
  const [row] = await db.select().from(orderDrafts).where(ownDraft(id, c.get("user").id)).limit(1);
  if (!row) fail(404, "Draft not found");
  const files = ["measurementFileId", "designFileId", "glassFileId"];
  const ids = row.draft.items.flatMap((i) => files.map((f) => i[f])).filter((v) => z.uuid().safeParse(v).success) as string[];
  const found = ids.length ? await db.select({ id: orderFiles.id }).from(orderFiles).where(inArray(orderFiles.id, ids)) : [];
  const left = new Set<unknown>(found.map((f) => f.id));
  const items = row.draft.items.map((i) => ({ ...i, ...Object.fromEntries(files.map((f) => [f, left.has(i[f]) ? i[f] : null])) }));
  return c.json({ id, draft: { ...row.draft, items }, updatedAt: row.updatedAt.toISOString() } satisfies OrderDraftRow);
});

/** The form makes the id, so it can keep its first change without waiting for an answer. */
orderRoutes.put("/order-drafts/:id", edit, async (c) => {
  const id = idParam(c);
  const draft = await readBody(c, orderDraftSchema);
  const userId = c.get("user").id;
  const db = await getDb();
  const [row] = await db
    .insert(orderDrafts)
    .values({ id, userId, draft })
    .onConflictDoUpdate({ target: orderDrafts.id, set: { draft, updatedAt: new Date() }, setWhere: eq(orderDrafts.userId, userId) })
    .returning({ id: orderDrafts.id });
  if (!row) fail(404, "Draft not found");
  return c.json({ ok: true });
});

orderRoutes.delete("/order-drafts/:id", edit, async (c) => {
  const id = idParam(c);
  await dropDraft(await getDb(), id, c.get("user").id);
  return c.json({ ok: true });
});

const dropDraft = (db: Db, id: string, userId: string) => db.delete(orderDrafts).where(ownDraft(id, userId));

type Measured = { measuredByType?: MeasurerType | null; measuredBy?: string | null; siteVisitDate?: string | null };

/**
 * Vendor, or a Vawe team member with a name. Only the Vawe team has a site visit date. An order saved
 * before the choice existed keeps its name and date until one is chosen.
 */
function measurerOf(input: Measured, existing?: Measured) {
  const old = existing && !existing.measuredByType ? existing : null;
  const type = input.measuredByType ?? null;
  const name = input.measuredBy ?? null;
  if (type === "vendor") return { measuredByType: type, measuredBy: null, siteVisitDate: null };
  if (type === "vawe" && !name) fail(400, "Choose or enter who took the measurement", { field: "measuredBy" });
  if (!type && name && name !== old?.measuredBy) fail(400, "Choose whether the vendor or a Vawe team member measured", { field: "measuredByType" });
  return { measuredByType: type, measuredBy: name, siteVisitDate: type || old?.siteVisitDate ? (input.siteVisitDate ?? null) : null };
}

/** The Vawe team, for "Measurement taken by". Names only, for anyone who can edit orders. */
orderRoutes.get("/order-staff", edit, async (c) => {
  const db = await getDb();
  const rows = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.isActive, true)).orderBy(asc(users.name));
  return c.json(rows);
});

orderRoutes.post("/orders", edit, async (c) => {
  const me = c.get("user");
  const input = await readBody(c, orderSchema);
  if (input.sourceDetail && !input.source) fail(400, "Choose where the order came from", { field: "source" });
  checkCity(input.location);
  const measurer = measurerOf(input);
  const db = await getDb();
  // Before the file checks: a save sent again finds its pictures already attached to the saved order.
  const ticket = ticketParam(c);
  // The new-order form sends ?draft=<id>: its kept copy goes once the order is saved.
  const draftId = z.uuid().safeParse(c.req.query("draft")).data;
  if (ticket) {
    const done = await loadOrderDetail(db, ticket);
    if (done) {
      if (draftId) await dropDraft(db, draftId, me.id);
      return c.json(done);
    }
  }
  const items = resolveItems(await loadCatalog(), input.items, new Set());
  const fileIds = await checkFiles(db, null, items);
  const est = await priceItems(db, input.vendorId, items);

  const id = await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const [order] = await t
      .insert(orders)
      .values({
        id: ticket,
        code: await nextOrderCode(t, input.orderDate),
        vendorId: input.vendorId,
        customerName: input.customerName,
        customerPhone: input.customerPhone ?? null,
        projectName: input.projectName ?? null,
        location: input.location ?? null,
        pmName: input.pmName,
        pmPhone: input.pmPhone ?? null,
        ...measurer,
        source: input.source,
        sourceDetail: input.sourceDetail ?? null,
        orderDate: input.orderDate,
        expectedDelivery: input.expectedDelivery ?? addWorkdays(input.orderDate, deliveryDays(items)),
        urgent: input.urgent ?? false,
        notes: input.notes ?? null,
        createdBy: me.id,
        ...totalsOf(est),
      })
      .returning({ id: orders.id });
    await writeItems(t, order!.id, items, est);
    await attachFiles(t, order!.id, fileIds);
    if (draftId) await dropDraft(t, draftId, me.id);
    await t.insert(orderEvents).values({ orderId: order!.id, kind: "created", toStage: "design", userId: me.id });
    // Procurement is told about glass to be bought in, in the order's history and on the Overview.
    const toBuy = items.filter((i) => i.glassProcurement);
    if (toBuy.length) await t.insert(orderEvents).values({ orderId: order!.id, kind: "procurement", note: glassProcurementNote(input.projectName ?? input.customerName, toBuy), userId: me.id });
    return order!.id;
  });

  return c.json(await loadOrderDetail(db, id), 201);
});

orderRoutes.patch("/orders/:id", edit, async (c) => {
  const me = c.get("user");
  const id = idParam(c);
  const input = await readBody(c, orderSchema);
  const db = await getDb();
  const [existing] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!existing) fail(404, "Order not found");
  if (existing.stage === "cancelled") fail(409, "This order is cancelled");
  checkCity(input.location, existing.location);
  const measurer = measurerOf(input, existing);
  // The edit form sends the version it opened; if someone saved since, don't overwrite their change.
  const expected = Date.parse(c.req.query("expected") ?? "");
  if (!Number.isNaN(expected) && existing.updatedAt.getTime() !== expected) {
    const [last] = await db
      .select({ name: users.name })
      .from(orderEvents)
      .leftJoin(users, eq(users.id, orderEvents.userId))
      .where(and(eq(orderEvents.orderId, id), gte(orderEvents.createdAt, new Date(expected))))
      .orderBy(desc(orderEvents.createdAt))
      .limit(1);
    const who = last?.name && last.name !== me.name ? ` by ${last.name}` : "";
    fail(409, `This order was changed${who} ${whenIST(existing.updatedAt)} after you opened it. Reload to see the changes, then make yours again.`, { code: "STALE" });
  }

  const oldItems = await db.select().from(orderItems).where(eq(orderItems.orderId, id)).orderBy(asc(orderItems.position));
  const itemsChanged =
    input.vendorId !== existing.vendorId ||
    JSON.stringify(input.items.map(itemKey)) !== JSON.stringify(oldItems.map(itemKey));
  if (itemsChanged && stagePhase(existing.stage) !== "pre") {
    fail(409, `Items and vendor can only change before production. Move the order back to "${STAGE_LABELS.awaiting_payment}" first.`);
  }

  // Options already on this order may stay even if switched off in the catalogue since.
  const keep = new Set(
    oldItems.flatMap((i) => [
      `order type:${i.orderType}`,
      `frame type:${i.frameType}`,
      `frame colour:${i.frameColour}`,
      `glass type:${i.glassType}`,
      `handle position:${i.handlePosition}`,
      `handle type for ${i.orderType}:${i.handleType}`,
      `divider:${i.divider}`,
      `${frameTypeFor(i.orderType, i.frameType) || i.orderType}:${i.frameColour}`,
      `${frameTypeFor(i.orderType, i.frameType) || i.orderType}:${i.handleType}`,
      ...(i.sections ?? []).map((s) => `glass type:${s}`),
    ]),
  );
  // Read before the transaction: loadCatalog uses its own query, which would wait on the open
  // transaction forever with the single-connection dev database.
  const items = itemsChanged ? resolveItems(await loadCatalog(), input.items, keep) : null;
  const fileIds = items ? await checkFiles(db, id, items) : [];

  await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const details = {
      customerName: input.customerName,
      customerPhone: input.customerPhone ?? null,
      projectName: input.projectName ?? null,
      location: input.location ?? null,
      pmName: input.pmName,
      pmPhone: input.pmPhone ?? null,
      ...measurer,
      source: input.source,
      sourceDetail: input.sourceDetail ?? null,
      orderDate: input.orderDate,
      expectedDelivery: input.expectedDelivery ?? addWorkdays(input.orderDate, deliveryDays(items ?? oldItems)),
      urgent: input.urgent ?? existing.urgent,
      notes: input.notes ?? null,
      updatedAt: new Date(),
    };
    if (items) {
      const est = await priceItems(t, input.vendorId, items);
      // Different glass to buy in: Procurement is told again and it counts as not bought yet.
      const toBuyChanged = procurementKey(items) !== procurementKey(oldItems);
      await t
        .update(orders)
        .set({ ...details, vendorId: input.vendorId, ...totalsOf(est), ...(toBuyChanged ? { glassProcuredAt: null, glassProcuredBy: null } : {}) })
        .where(eq(orders.id, id));
      await writeItems(t, id, items, est);
      await attachFiles(t, id, fileIds);
      const toBuy = items.filter((i) => i.glassProcurement);
      if (toBuyChanged && toBuy.length) {
        await t.insert(orderEvents).values({ orderId: id, kind: "procurement", note: glassProcurementNote(input.projectName ?? input.customerName, toBuy), userId: me.id });
      }
    } else {
      await t.update(orders).set(details).where(eq(orders.id, id));
    }
    await t.insert(orderEvents).values({ orderId: id, kind: "edited", note: itemsChanged ? "Items or vendor changed; estimate recalculated" : "Details updated", userId: me.id });
  });

  return c.json(await loadOrderDetail(db, id));
});

/**
 * What an item is, to tell if the items changed. Items saved before hinge position existed count as
 * hinged across from the handle, and FTC Sliding items saved with a frame type count as having none.
 */
function itemKey(i: OrderItemData | typeof orderItems.$inferSelect) {
  return JSON.stringify([
    i.orderType,
    frameTypeFor(i.orderType, i.frameType),
    i.frameColour,
    i.glassType,
    Number(i.widthMm),
    Number(i.heightMm),
    i.handlePosition,
    i.handleType,
    i.divider,
    Number(i.hingeHoles),
    Number(i.quantity),
    i.toughened,
    i.hasLock,
    i.hingePosition ?? defaultHingePosition(i.handlePosition),
    i.profileHinge ?? false,
    i.hingePoints ?? null,
    i.hingeFrom ?? null,
    i.hingeMeasure ?? null,
    i.dividerFrom ?? null,
    i.dividerMeasure ?? null,
    i.sizeConfirmed,
    i.glassProcurement,
    i.sections ?? null,
    i.measurementFileId ?? null,
    i.designFileId ?? null,
    i.glassFileId ?? null,
  ]);
}

/** Recalculate with the vendor's current rates (e.g. after a price change), before production only. */
orderRoutes.post("/orders/:id/reprice", edit, async (c) => {
  const id = idParam(c);
  const db = await getDb();
  const [existing] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!existing) fail(404, "Order not found");
  if (stagePhase(existing.stage) !== "pre") fail(409, "Prices are fixed once production starts");
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, id)).orderBy(asc(orderItems.position));
  const est = await priceItems(db, existing.vendorId, items);
  await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    await t.update(orders).set({ ...totalsOf(est), updatedAt: new Date() }).where(eq(orders.id, id));
    for (const [i, it] of items.entries()) {
      await t.update(orderItems).set({ sqft: est.itemSqft[i] ?? 0, amount: est.itemAmounts[i] ?? 0 }).where(eq(orderItems.id, it.id));
    }
    await t.insert(orderEvents).values({ orderId: id, kind: "edited", note: "Estimate recalculated with current rates", userId: c.get("user").id });
  });
  return c.json(await loadOrderDetail(db, id));
});

orderRoutes.post("/orders/:id/stage", edit, async (c) => {
  const me = c.get("user");
  const id = idParam(c);
  const { stage, note } = await readBody(c, stageChangeSchema);
  if (stage === "cancelled") fail(400, "Use cancel to cancel an order");
  const db = await getDb();
  const [o] = await db
    .select({ o: orders, terms: vendors.paymentTerms, days: vendors.paymentDays })
    .from(orders)
    .innerJoin(vendors, eq(vendors.id, orders.vendorId))
    .where(eq(orders.id, id))
    .limit(1);
  if (!o) fail(404, "Order not found");
  if (o.o.stage === "cancelled") fail(409, "This order is cancelled");
  if (o.o.stage === stage) return c.json(await loadOrderDetail(db, id));
  if (o.o.onHold && stagePhase(stage) === "production" && stagePhase(o.o.stage) === "production" && ORDER_STAGES.indexOf(stage) > ORDER_STAGES.indexOf(o.o.stage)) {
    fail(409, "This order is on hold for procurement. Release the hold before moving it forward.");
  }

  const patch: Partial<typeof orders.$inferInsert> = { stage, stageChangedAt: new Date(), updatedAt: new Date() };
  if (stage === "delivered") {
    const today = todayIST();
    const termDays = o.terms === "custom" ? (o.days ?? 0) : PAYMENT_TERM_DAYS[o.terms];
    patch.deliveredAt = new Date();
    patch.dueDate = addDays(today, termDays);
    patch.onHold = false;
  } else if (o.o.stage === "delivered") {
    // Moved back from delivered: it isn't due any more.
    patch.deliveredAt = null;
    patch.dueDate = null;
  }
  await db.update(orders).set(patch).where(eq(orders.id, id));
  await db.insert(orderEvents).values({ orderId: id, kind: "stage", fromStage: o.o.stage, toStage: stage, note: note ?? null, userId: me.id });
  return c.json(await loadOrderDetail(db, id));
});

orderRoutes.post("/orders/:id/hold", edit, async (c) => {
  const id = idParam(c);
  const { reason } = await readBody(c, holdSchema);
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) fail(404, "Order not found");
  if (["delivered", "cancelled", "dispatched"].includes(o.stage)) fail(409, "Only orders still being made can be put on hold");
  await db.update(orders).set({ onHold: true, holdReason: reason, heldAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, id));
  await db.insert(orderEvents).values({ orderId: id, kind: "hold", note: reason, userId: c.get("user").id });
  return c.json(await loadOrderDetail(db, id));
});

orderRoutes.post("/orders/:id/release", edit, async (c) => {
  const id = idParam(c);
  const { note } = await readBody(c, noteSchema);
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) fail(404, "Order not found");
  if (!o.onHold) return c.json(await loadOrderDetail(db, id));
  await db.update(orders).set({ onHold: false, holdReason: null, heldAt: null, updatedAt: new Date() }).where(eq(orders.id, id));
  await db.insert(orderEvents).values({ orderId: id, kind: "release", note: note ?? "Materials arrived", userId: c.get("user").id });
  return c.json(await loadOrderDetail(db, id));
});

orderRoutes.post("/orders/:id/urgent", edit, async (c) => {
  const id = idParam(c);
  const { urgent } = await readBody(c, urgentSchema);
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) fail(404, "Order not found");
  if (["delivered", "cancelled", "dispatched"].includes(o.stage)) fail(409, "Only orders not dispatched yet can be marked urgent");
  if (o.urgent !== urgent) {
    await db.update(orders).set({ urgent, updatedAt: new Date() }).where(eq(orders.id, id));
    await db.insert(orderEvents).values({ orderId: id, kind: "urgent", note: urgent ? "Marked urgent" : "No longer urgent", userId: c.get("user").id });
  }
  return c.json(await loadOrderDetail(db, id));
});

orderRoutes.post("/orders/:id/cancel", edit, async (c) => {
  const id = idParam(c);
  const { reason } = await readBody(c, cancelSchema);
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!o) fail(404, "Order not found");
  if (o.stage === "delivered") fail(409, "Delivered orders can't be cancelled; record a return instead");
  if (o.stage === "cancelled") return c.json(await loadOrderDetail(db, id));
  await db.update(orders).set({ stage: "cancelled", cancelReason: reason, onHold: false, stageChangedAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, id));
  await db.insert(orderEvents).values({ orderId: id, kind: "cancelled", fromStage: o.stage, toStage: "cancelled", note: reason, userId: c.get("user").id });
  return c.json(await loadOrderDetail(db, id));
});
