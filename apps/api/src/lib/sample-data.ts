import { randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray, ne, or, sql } from "drizzle-orm";
import {
  counters,
  expenses,
  inventoryVariants,
  orderDrafts,
  orderEvents,
  orderFiles,
  orderReturns,
  orders,
  payments,
  purchases,
  sampleRows,
  stockMovements,
  supplierPayments,
  suppliers,
  vendorDrafts,
  vendorFollowups,
  vendors,
  type Db,
} from "@vawe/db";
import {
  defaultHingePosition,
  isDesignGlass,
  goesWith,
  isFtc,
  ORDER_CITIES,
  PAYMENT_TERM_DAYS,
  type Catalog,
  type DataSummary,
  type InventoryItemView,
  type OrderDetail,
  type OrderItemInput,
  type PaymentTerms,
} from "@vawe/shared";
import { env } from "../env";
import { addDays, daysBetween, todayIST } from "./dates";
import { startInternalSession } from "./sessions";

// Sample data for trying the dashboard: fictional vendors, orders, payments, expenses, purchases and
// stock, created through the API's own routes so it passes every rule real entries do. Each row it
// creates is listed in sample_rows, so it can be removed again without touching the client's data.

export type InternalFetch = (path: string, init: RequestInit) => Response | Promise<Response>;
type SampleKind = "vendor" | "order" | "expense" | "purchase" | "supplier" | "variant";

const VENDORS: { firmName: string; pricingModel: "rft" | "sqft"; paymentTerms: PaymentTerms; contact1Name: string }[] = [
  { firmName: "Sample Modular Studio", pricingModel: "rft", paymentTerms: "net_15", contact1Name: "Anil" },
  { firmName: "Sample Home Interiors", pricingModel: "sqft", paymentTerms: "net_30", contact1Name: "Deepa" },
  { firmName: "Sample Design House", pricingModel: "rft", paymentTerms: "before_delivery", contact1Name: "Farhan" },
  { firmName: "Sample Living Spaces", pricingModel: "sqft", paymentTerms: "monthly", contact1Name: "Lakshmi" },
  { firmName: "Sample Kitchen Works", pricingModel: "rft", paymentTerms: "advance", contact1Name: "Ravi" },
  { firmName: "Sample Wardrobe Co", pricingModel: "sqft", paymentTerms: "net_15", contact1Name: "Sneha" },
];
// Each sample vendor has its own rates, so the client's default price list is never touched.
const RATES = { sqftRegular: 450, sqftFluted: 540, rftProfile: 127, rftGlassRegular: 76, rftGlassFluted: 150, ftcLacquered: 750, ftcDigitalPrint: 1000, ftcLaminateInsertion: 720, ftcCane: 1525, ftcLaminateGlass: 1240, makingCharge: 199 };
const SUPPLIERS = ["Sample Glass Traders", "Sample Aluminium Co", "Sample Hardware Mart"];
const SOURCES: [string, string | null][] = [
  ["b2b_vendor", null],
  ["b2b_vendor", null],
  ["b2b_vendor", null],
  ["social_media", "instagram_reel"],
  ["social_media", "google_ad"],
  ["offline_marketing", null],
  ["reference", "previous_customer"],
  ["reference", "existing_vendor"],
];
// The stages an order moves through, in order (design is where it starts).
const FLOW = ["qa", "dwg_confirmation", "estimate_confirmation", "awaiting_payment", "in_production", "cutting", "glass_cutting", "drilling", "hinge_holes", "assembly", "packaging", "route_planning", "dispatched", "delivered"] as const;
const STOCK = ["45mm frame", "20mm frame", "45mm I handle", "68mm G handle", "C handle", "Screws"];
const STOCK_COLOURS = ["Black", "Champion", "Rose Gold"];
const ORDERS = 36;

// One change at a time: a second click while loading would otherwise create a second set.
let busy = false;

async function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  if (busy) throw new Error("Sample data is already being changed. Wait a minute and reload.");
  busy = true;
  try {
    return await fn();
  } finally {
    busy = false;
  }
}

/** Creates the sample data as `userId`, who must have edit access everywhere. */
export function loadSampleData(db: Db, userId: string, fetch: InternalFetch): Promise<void> {
  return exclusive(async () => {
    const session = await startInternalSession(db, userId);
    try {
      await create(db, call(fetch, session.cookie));
    } finally {
      await session.end();
    }
  });
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

function call(fetch: InternalFetch, cookie: string): Call {
  return async <T>(method: string, path: string, body?: unknown) => {
    const res = await fetch(path, {
      method,
      headers: { "content-type": "application/json", origin: env.appOrigin, cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok) throw new Error(`Couldn't create the sample data (${method} ${path.split("?")[0]}): ${data?.error ?? res.status}`);
    return data as T;
  };
}

async function track(db: Db, kind: SampleKind, rowId: string): Promise<void> {
  await db.insert(sampleRows).values({ kind, rowId }).onConflictDoNothing();
}

/** An id chosen up front (the route's ?ticket=) and recorded before the row exists. */
async function ticket(db: Db, kind: SampleKind): Promise<string> {
  const id = randomUUID();
  await track(db, kind, id);
  return id;
}

async function create(db: Db, api: Call): Promise<void> {
  // Same numbers every time, so the sample looks alike on every load.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const between = (a: number, b: number) => Math.round(a + rand() * (b - a));
  const today = todayIST();
  const notAfterToday = (day: string) => (day > today ? today : day);

  const catalog = await api<Catalog>("GET", "/v1/catalog");
  const active = <T extends { name: string; isActive: boolean }>(list: T[], prefer?: readonly string[]): T[] => {
    const on = list.filter((x) => x.isActive && (!prefer || prefer.includes(x.name)));
    if (!on.length) throw new Error(`The catalogue has none of ${prefer?.join(", ") ?? "these options"} switched on, which the sample orders need.`);
    return on;
  };
  const profileType = active(catalog.orderTypes.filter((o) => o.family === "profile_shutter"))[0]!;
  const slidingType = active(catalog.orderTypes.filter((o) => o.family === "sliding" && isFtc(o.name)))[0]!;
  const colours = active(catalog.frameColours, ["Black", "Champion", "Rose Gold", "Gold", "Brush Gold", "CP Brush", "Grey", "Brown", "Teal Green"]);
  const glassFor = (groups: string[]) => active(catalog.glassTypes.filter((g) => groups.includes(g.glassGroup) && !isDesignGlass(g.name)));
  const profileGlass = glassFor(["regular", "fluted"]);
  const slidingGlass = glassFor(["regular", "fluted", "lacquered", "laminate_insertion", "cane", "laminate_glass"]);
  const noDivider = active(catalog.dividers, ["No Divider"])[0]!.name;

  function profileItem(): OrderItemInput {
    const handlePosition = pick(active(catalog.handlePositions, ["Right", "Left"])).name;
    const hingePosition = defaultHingePosition(handlePosition);
    const hingeHoles = rand() < 0.6 ? 2 : between(3, 4);
    const divider = rand() < 0.7 ? noDivider : pick(active(catalog.dividers, ["Single Center Line", "Double Center Line"])).name;
    const frameType = pick(active(catalog.frameTypes, ["45 MM", "20 MM", "20 MM CNC", "50 MM Bella", "55 MM Leather"])).name;
    const profile = { orderType: profileType.name, family: profileType.family, frameType };
    const heightMm = between(700, 2400);
    return {
      orderType: profileType.name,
      frameType,
      frameColour: pick(active(colours.filter((c) => goesWith(profile, "colours", c.name)))).name,
      glassType: pick(profileGlass).name,
      widthMm: between(380, 600),
      heightMm,
      handlePosition,
      handleType: pick(active(profileType.handleTypes.filter((h) => goesWith(profile, "handles", h.name)))).name,
      divider,
      hingeHoles,
      quantity: between(1, 6),
      hingePosition,
      ...(hingeHoles > 2 ? { hingePoints: Array.from({ length: hingeHoles }, (_, i) => Math.round(100 + (i * (heightMm - 200)) / (hingeHoles - 1))) } : {}),
      ...(divider !== noDivider ? { dividerFrom: "Top", dividerMeasure: "1050 mm" } : {}),
    };
  }

  function slidingItem(): OrderItemInput {
    const profile = { orderType: slidingType.name, family: slidingType.family, frameType: "" };
    return {
      orderType: slidingType.name,
      frameType: "",
      frameColour: pick(active(colours.filter((c) => goesWith(profile, "colours", c.name)))).name,
      glassType: pick(slidingGlass).name,
      widthMm: between(600, 1200),
      heightMm: between(1900, 2700),
      handlePosition: pick(active(catalog.handlePositions, ["Right", "Left"])).name,
      handleType: pick(active(slidingType.handleTypes.filter((h) => goesWith(profile, "handles", h.name)))).name,
      divider: pick(active(catalog.dividers, ["No Divider", "Double Center Line", "Top and Bottom"])).name,
      hingeHoles: 2,
      quantity: between(1, 3),
      glassProcurement: rand() < 0.3,
    };
  }

  // Vendors, each with its own rates.
  const vendorList: { id: string; paymentTerms: PaymentTerms }[] = [];
  for (const v of VENDORS) {
    const row = await api<{ id: string }>("POST", "/v1/vendors", { ...v, rates: RATES, city: "Bengaluru", state: "Karnataka", remarks: "Sample vendor. Ops → Data removes it." });
    await track(db, "vendor", row.id);
    vendorList.push({ id: row.id, paymentTerms: v.paymentTerms });
  }
  await api("POST", `/v1/vendors/${vendorList[0]!.id}/followups`, { reason: "Ask about the next kitchen project", dueDate: addDays(today, 3) });
  await api("POST", `/v1/vendors/${vendorList[3]!.id}/followups`, { reason: "Remind about the pending balance", dueDate: addDays(today, -2) });

  // Orders over the last four months, older ones further along. Two are on hold for materials.
  let holds = 0;
  for (let i = 0; i < ORDERS; i++) {
    const ago = Math.floor(rand() * 120);
    const orderDate = addDays(today, -ago);
    const vendor = pick(vendorList);
    const [source, sourceDetail] = pick(SOURCES);
    const items = Array.from({ length: between(1, 3) }, () => (rand() < 0.7 ? profileItem() : slidingItem()));
    const order = await api<OrderDetail>("POST", `/v1/orders?ticket=${await ticket(db, "order")}`, {
      vendorId: vendor.id,
      customerName: `${pick(["Rahul", "Priya", "Arjun", "Meera", "Kiran", "Anita", "Suresh", "Divya"])} ${pick(["K", "R", "S", "M", "N"])}`,
      projectName: `${pick(["Villa", "Apartment", "Office", "Penthouse", "Studio"])} ${between(1, 40)}`,
      location: pick(ORDER_CITIES),
      pmName: pick(["Anil", "Deepa", "Farhan", "Lakshmi"]),
      source,
      sourceDetail,
      orderDate,
      expectedDelivery: addDays(orderDate, between(10, 20)),
      urgent: i % 9 === 0,
      notes: "Sample order",
      items,
    });

    let lastDay = orderDate;
    if (i === 5) {
      await api("POST", `/v1/orders/${order.id}/cancel`, { reason: "Client changed plans" });
      lastDay = notAfterToday(addDays(orderDate, 2));
    } else {
      // Orders older than a month are delivered; newer ones are as far along as their age allows.
      const steps = ago > 30 ? FLOW.length : Math.min(FLOW.length - 1, Math.floor((ago / 30) * FLOW.length * (0.6 + 0.5 * rand())));
      const needsGlass = items.some((it) => it.glassProcurement);
      let reached = 0;
      for (const stage of FLOW.slice(0, steps)) {
        if (stage === "in_production" && needsGlass) await api("POST", `/v1/orders/${order.id}/glass-procured`);
        await api("POST", `/v1/orders/${order.id}/stage`, { stage });
        reached++;
        if (stage === "cutting" && holds < 2 && steps < FLOW.length) {
          holds++;
          await api("POST", `/v1/orders/${order.id}/hold`, { reason: holds === 1 ? "Waiting for profile delivery" : "Glass not in stock" });
          break;
        }
      }
      const delivered = reached === FLOW.length;
      lastDay = delivered ? notAfterToday(addDays(orderDate, between(9, 20))) : reached ? notAfterToday(addDays(orderDate, Math.max(1, ago - between(0, 2)))) : orderDate;

      // An advance once the estimate is confirmed, and the balance on most delivered orders.
      if (reached >= 4) {
        const advance = Math.round(order.total * pick([0.3, 0.5, 0.5]));
        await api("POST", `/v1/payments?ticket=${randomUUID()}`, { orderId: order.id, amount: advance, method: pick(["upi", "bank_transfer", "cash"]), paidOn: notAfterToday(addDays(orderDate, between(1, 4))) });
        if (delivered && rand() < 0.65) {
          await api("POST", `/v1/payments?ticket=${randomUUID()}`, { orderId: order.id, amount: Math.round((order.total - advance) * 100) / 100, method: pick(["bank_transfer", "upi", "cheque"]), paidOn: notAfterToday(addDays(lastDay, between(0, 20))) });
        }
      }
      if (reached >= 13) {
        await api("POST", `/v1/expenses?ticket=${await ticket(db, "expense")}`, { category: "porter", orderId: order.id, amount: between(400, 1800), spentOn: lastDay });
      }
      if (i === 30 && delivered) {
        await api("POST", `/v1/returns?ticket=${randomUUID()}`, { orderId: order.id, amount: 1500, items: "1 shutter", reason: "Glass chipped in transit", returnedOn: notAfterToday(addDays(lastDay, 2)) });
      }
    }
    await backdate(db, order.id, orderDate, lastDay, vendor.paymentTerms);
  }

  // Daily production costs, the odd factory bill, and material purchases.
  for (let d = 0; d < 60; d++) {
    const day = addDays(today, -d);
    if (new Date(`${day}T00:00:00Z`).getUTCDay() === 0) continue;
    await api("POST", `/v1/expenses?ticket=${await ticket(db, "expense")}`, { category: "production", amount: between(2500, 6500), spentOn: day, description: "Labour and consumables" });
    if (rand() < 0.12) await api("POST", `/v1/expenses?ticket=${await ticket(db, "expense")}`, { category: "factory", amount: between(1500, 9000), spentOn: day, description: pick(["Electricity", "Machine service", "Rent share"]) });
  }
  const existingSuppliers = new Set((await db.select({ name: suppliers.name }).from(suppliers)).map((s) => s.name.toLowerCase()));
  for (let n = 0; n < 8; n++) {
    const day = addDays(today, -(3 + n * 11));
    const supplierName = SUPPLIERS[n % SUPPLIERS.length]!;
    const old = daysBetween(day, today) > 40;
    const p = await api<{ supplierId: string }>("POST", `/v1/purchases?ticket=${await ticket(db, "purchase")}`, {
      supplierName,
      purchasedOn: day,
      amount: between(15000, 90000),
      description: "Sample purchase",
      ...(old ? { paidMethod: "bank_transfer" } : { dueOn: addDays(day, 30) }),
    });
    if (!existingSuppliers.has(supplierName.toLowerCase())) await track(db, "supplier", p.supplierId);
  }

  // Stock: new colour lines on a few items, an opening count and usage since.
  const inventory = await api<InventoryItemView[]>("GET", "/v1/inventory");
  for (const name of STOCK) {
    const item = inventory.find((x) => x.name === name);
    if (!item) continue;
    for (const colour of STOCK_COLOURS) {
      if (item.variants.some((v) => v.colour.toLowerCase() === colour.toLowerCase())) continue;
      const variant = await api<{ id: string }>("POST", `/v1/inventory/items/${item.id}/variants`, { colour, reorderLevel: between(15, 30), unitCost: between(600, 1800) });
      await track(db, "variant", variant.id);
      await api("POST", `/v1/inventory/movements?ticket=${randomUUID()}`, { kind: "in", variantId: variant.id, quantity: between(60, 160), reason: "Opening stock", movedOn: addDays(today, -95) });
      for (let d = 90; d > 0; d -= between(3, 8)) {
        await api("POST", `/v1/inventory/movements?ticket=${randomUUID()}`, { kind: "out", variantId: variant.id, quantity: between(1, 4), reason: "Production", movedOn: addDays(today, -d) });
      }
    }
  }
}

/**
 * The routes stamp each step with the current time. Spread an order's history between its order date
 * and `lastDay` instead, and set delivery and the payment due date to match, as if it happened then.
 */
async function backdate(db: Db, orderId: string, orderDate: string, lastDay: string, terms: PaymentTerms): Promise<void> {
  const at = (day: string, minutes = 0) => new Date(new Date(`${day}T10:00:00+05:30`).getTime() + minutes * 60_000);
  const span = daysBetween(orderDate, lastDay);
  const events = await db.select({ id: orderEvents.id, kind: orderEvents.kind }).from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.createdAt));
  const later = events.filter((e) => e.kind !== "created");
  let last = at(orderDate);
  for (const e of events) {
    if (e.kind === "created") {
      await db.update(orderEvents).set({ createdAt: at(orderDate) }).where(eq(orderEvents.id, e.id));
      continue;
    }
    const n = later.indexOf(e) + 1;
    last = at(addDays(orderDate, Math.round((n * span) / later.length)), n);
    await db.update(orderEvents).set({ createdAt: last }).where(eq(orderEvents.id, e.id));
  }
  const [o] = await db.select({ stage: orders.stage, onHold: orders.onHold }).from(orders).where(eq(orders.id, orderId));
  const delivered = o?.stage === "delivered";
  await db
    .update(orders)
    .set({
      createdAt: at(orderDate),
      stageChangedAt: last,
      ...(o?.onHold ? { heldAt: last } : {}),
      ...(delivered ? { deliveredAt: last, dueDate: addDays(lastDay, terms === "custom" ? 0 : PAYMENT_TERM_DAYS[terms]) } : {}),
    })
    .where(eq(orders.id, orderId));
}

const sampleIds = (db: Db, kind: SampleKind) => db.select({ id: sampleRows.rowId }).from(sampleRows).where(eq(sampleRows.kind, kind));

/**
 * Removes the sample data and anything later attached to it (an order placed with a sample vendor,
 * a payment on a sample order). The client's own entries otherwise stay.
 */
export function removeSampleData(db: Db): Promise<void> {
  return exclusive(() =>
    db.transaction(async (t) => {
      const tx = t as unknown as Db;
      const sampleVendors = sampleIds(tx, "vendor");
      const orderIds = (await tx.select({ id: orders.id }).from(orders).where(or(inArray(orders.id, sampleIds(tx, "order")), inArray(orders.vendorId, sampleVendors)))).map((r) => r.id);
      if (orderIds.length) {
        await tx.delete(payments).where(inArray(payments.orderId, orderIds));
        await tx.delete(orderReturns).where(inArray(orderReturns.orderId, orderIds));
        await tx.delete(expenses).where(inArray(expenses.orderId, orderIds));
        await tx.delete(orders).where(inArray(orders.id, orderIds));
      }
      await tx.delete(payments).where(inArray(payments.vendorId, sampleVendors));
      await tx.delete(orderReturns).where(inArray(orderReturns.vendorId, sampleVendors));
      await tx.delete(expenses).where(inArray(expenses.id, sampleIds(tx, "expense")));
      await tx.delete(vendors).where(and(inArray(vendors.id, sampleVendors), eq(vendors.isWalkIn, false)));
      await tx.delete(supplierPayments).where(inArray(supplierPayments.purchaseId, sampleIds(tx, "purchase")));
      await tx.delete(purchases).where(inArray(purchases.id, sampleIds(tx, "purchase")));
      await tx.delete(suppliers).where(inArray(suppliers.id, sampleIds(tx, "supplier")));
      await tx.delete(inventoryVariants).where(inArray(inventoryVariants.id, sampleIds(tx, "variant")));
      await tx.delete(sampleRows);
      await resetCounters(tx);
    }),
  );
}

/**
 * Removes every order, vendor (but the walk-in), payment, expense, return, purchase, supplier and stock
 * movement. Keeps people and access, the catalogue, the stock list and its colour lines (at zero), the
 * price list and company details, and the activity log.
 */
export function removeAllData(db: Db): Promise<void> {
  return exclusive(() =>
    db.transaction(async (t) => {
      const tx = t as unknown as Db;
      await tx.delete(inventoryVariants).where(inArray(inventoryVariants.id, sampleIds(tx, "variant")));
      await tx.delete(stockMovements);
      await tx.update(inventoryVariants).set({ stock: 0 });
      await tx.delete(supplierPayments);
      await tx.delete(purchases);
      await tx.delete(suppliers);
      await tx.delete(payments);
      await tx.delete(orderReturns);
      await tx.delete(expenses);
      await tx.delete(orders);
      await tx.delete(orderFiles);
      await tx.delete(orderDrafts);
      await tx.delete(vendorDrafts);
      await tx.delete(vendorFollowups);
      await tx.delete(vendors).where(eq(vendors.isWalkIn, false));
      await tx.delete(sampleRows);
      await tx.delete(counters);
    }),
  );
}

/** Order and vendor numbers carry on from the highest one left, so codes stay without gaps. */
async function resetCounters(db: Db): Promise<void> {
  await db.delete(counters).where(or(eq(counters.key, "vendor"), sql`${counters.key} like 'order:%'`));
  await db.execute(sql`
    insert into counters (key, value)
    select 'order:' || substring(code from 4 for 4), max(substring(code from 9)::int) from orders where code ~ '^VW-[0-9]{4}-[0-9]+$' group by 1
    union all
    select 'vendor', max(substring(code from 5)::int) from vendors where code ~ '^VND-[0-9]+$' having count(*) > 0`);
}

export async function dataSummary(db: Db): Promise<DataSummary> {
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const tracked = (kind: SampleKind, table: typeof vendors | typeof orders | typeof expenses | typeof purchases | typeof suppliers | typeof inventoryVariants) =>
    n(db.select({ n: count() }).from(table).where(inArray(table.id, sampleIds(db, kind))));
  const [sVendors, sOrders, sExpenses, sPurchases, sSuppliers, sStock] = await Promise.all([
    tracked("vendor", vendors),
    tracked("order", orders),
    tracked("expense", expenses),
    tracked("purchase", purchases),
    tracked("supplier", suppliers),
    tracked("variant", inventoryVariants),
  ]);
  const [aVendors, aOrders, aPayments, aExpenses, aPurchases, aSuppliers, aMovements] = await Promise.all([
    n(db.select({ n: count() }).from(vendors).where(ne(vendors.isWalkIn, true))),
    n(db.select({ n: count() }).from(orders)),
    n(db.select({ n: count() }).from(payments)),
    n(db.select({ n: count() }).from(expenses)),
    n(db.select({ n: count() }).from(purchases)),
    n(db.select({ n: count() }).from(suppliers)),
    n(db.select({ n: count() }).from(stockMovements)),
  ]);
  return {
    busy,
    sample: { vendors: sVendors, orders: sOrders, expenses: sExpenses, purchases: sPurchases, suppliers: sSuppliers, stockLines: sStock },
    all: { vendors: aVendors, orders: aOrders, payments: aPayments, expenses: aExpenses, purchases: aPurchases, suppliers: aSuppliers, stockMovements: aMovements },
  };
}
