import { Hono, type Context } from "hono";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, users, vendorDrafts, vendorFollowups, vendors, type Db, type Vendor } from "@vawe/db";
import {
  checkGstin,
  followupSchema,
  followupUpdateSchema,
  settingsAccess,
  vendorDraftSchema,
  vendorSchema,
  type Followup,
  type OrderListItem,
  type VendorDetail,
  type VendorDraft,
  type VendorListItem,
} from "@vawe/shared";
import { nextVendorCode } from "../lib/counters";
import { shiftMonth, todayIST, whenIST } from "../lib/dates";
import { gstApiOn, lookupGstin, rememberedLookup } from "../lib/gst";
import { fail, idParam, readBody } from "../lib/http";
import { takeAttempt } from "../lib/rate-limit";
import { loadLedger, vendorStats, type LedgerOrder } from "../lib/ledger";
import { requireAccess } from "../middleware/auth";
import type { AppEnv, AuthedUser } from "../types";
import { listOrders } from "./orders";

export const vendorRoutes = new Hono<AppEnv>();
const view = requireAccess("vendor", "view");
const edit = requireAccess("vendor", "edit");

function listItem(v: Vendor, stats: VendorListItem["stats"], openFollowups: number): Omit<VendorListItem, "month"> {
  return {
    id: v.id,
    code: v.code,
    firmName: v.firmName,
    isWalkIn: v.isWalkIn,
    isActive: v.isActive,
    gstin: v.gstin,
    state: v.state,
    contact1Name: v.contact1Name,
    contact1Phone: v.contact1Phone,
    pricingModel: v.pricingModel,
    paymentTerms: v.paymentTerms,
    stats,
    createdAt: v.createdAt.toISOString(),
    openFollowups,
  };
}

/**
 * This month so far, against the same days of last month (up to today's day of the month), so early
 * in a month a few days aren't compared with a whole month. "-31" in a 30-day month covers all of it.
 */
function monthFigures(orders: LedgerOrder[], today: string): VendorListItem["month"] {
  const thisMonth = today.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, -1);
  const sameDayLastMonth = `${lastMonth}-${today.slice(8)}`;
  const now = orders.filter((o) => o.orderDate.startsWith(thisMonth));
  const sum = (list: LedgerOrder[]) => Math.round(list.reduce((s, o) => s + o.total, 0));
  return {
    billed: sum(now),
    orders: now.length,
    lastToDate: sum(orders.filter((o) => o.orderDate.startsWith(lastMonth) && o.orderDate <= sameDayLastMonth)),
  };
}

async function openFollowupCounts(db: Db): Promise<Map<string, number>> {
  const rows = await db
    .select({ vendorId: vendorFollowups.vendorId, n: sql<number>`count(*)`.mapWith(Number) })
    .from(vendorFollowups)
    .where(eq(vendorFollowups.status, "open"))
    .groupBy(vendorFollowups.vendorId);
  return new Map(rows.map((r) => [r.vendorId, r.n]));
}

async function loadFollowups(db: Db, where?: ReturnType<typeof and>): Promise<Followup[]> {
  const assignee = alias(users, "assignee");
  const creator = alias(users, "creator");
  const rows = await db
    .select({ f: vendorFollowups, vendorName: vendors.firmName, assignedName: assignee.name, createdByName: creator.name })
    .from(vendorFollowups)
    .innerJoin(vendors, eq(vendors.id, vendorFollowups.vendorId))
    .leftJoin(assignee, eq(assignee.id, vendorFollowups.assignedTo))
    .leftJoin(creator, eq(creator.id, vendorFollowups.createdBy))
    .where(where)
    .orderBy(asc(vendorFollowups.status), sql`${vendorFollowups.dueDate} asc nulls last`, desc(vendorFollowups.createdAt));
  return rows.map(({ f, vendorName, assignedName, createdByName }) => ({
    id: f.id,
    vendorId: f.vendorId,
    vendorName,
    reason: f.reason,
    notes: f.notes,
    dueDate: f.dueDate,
    assignedTo: f.assignedTo,
    assignedName,
    status: f.status,
    outcome: f.outcome,
    createdByName,
    createdAt: f.createdAt.toISOString(),
    doneAt: f.doneAt?.toISOString() ?? null,
  }));
}

vendorRoutes.get("/vendors", view, async (c) => {
  const db = await getDb();
  const [rows, ledger, followups] = await Promise.all([
    db.select().from(vendors).orderBy(desc(vendors.isActive), asc(vendors.isWalkIn), asc(vendors.firmName)),
    loadLedger(db),
    openFollowupCounts(db),
  ]);
  const today = todayIST();
  const byVendor = new Map<string, typeof ledger>();
  for (const o of ledger) byVendor.set(o.vendorId, [...(byVendor.get(o.vendorId) ?? []), o]);
  return c.json(
    rows.map((v): VendorListItem => {
      const own = byVendor.get(v.id) ?? [];
      return { ...listItem(v, vendorStats(own, today), followups.get(v.id) ?? 0), month: monthFigures(own, today) };
    }),
  );
});

/** Short list for pickers (order form, finance). Anyone who can create orders needs it. */
vendorRoutes.get("/vendor-options", async (c) => {
  const db = await getDb();
  const rows = await db
    .select({ id: vendors.id, code: vendors.code, firmName: vendors.firmName, isWalkIn: vendors.isWalkIn, pricingModel: vendors.pricingModel })
    .from(vendors)
    .where(eq(vendors.isActive, true))
    .orderBy(desc(vendors.isWalkIn), asc(vendors.firmName));
  return c.json(rows);
});

vendorRoutes.post("/gst/lookup", view, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { gstin?: unknown };
  if (typeof body.gstin !== "string") fail(400, "Send { gstin }");
  const remembered = rememberedLookup(body.gstin);
  if (remembered) return c.json(remembered);
  // Each lookup that reaches the paid API costs money: at most 30 per person per 15 minutes.
  if (gstApiOn() && checkGstin(body.gstin).valid) {
    const wait = takeAttempt(`gst:${c.get("user").id}`);
    if (wait) fail(429, `Too many GST lookups. Try again in ${Math.ceil(wait / 60)} minutes.`);
  }
  return c.json(await lookupGstin(body.gstin));
});

// Prices and discounts belong to Catalogue & prices: admins with edit access there.
function onlyAdminsSetPrices(user: AuthedUser, input: { rates?: unknown; discountPercent?: number }, existing?: Vendor) {
  if (settingsAccess(user) === "edit") return;
  const ratesChanged = input.rates !== undefined && JSON.stringify(input.rates) !== JSON.stringify(existing?.rates ?? {});
  const discountChanged = input.discountPercent !== undefined && input.discountPercent !== (existing?.discountPercent ?? 0);
  if (ratesChanged || discountChanged) fail(403, "Only admins with edit access to Catalogue & prices can change a vendor's prices or discount");
}

/**
 * Another vendor with this GSTIN: refused once with a warning, and allowed when the form sends the
 * save again with ?sameGstin=1 (branches of one firm in a state share a GSTIN).
 */
async function warnSameGstin(c: Context<AppEnv>, db: Db, gstin: string, exceptId?: string) {
  if (c.req.query("sameGstin") === "1") return;
  const [other] = await db
    .select({ code: vendors.code, firmName: vendors.firmName })
    .from(vendors)
    .where(and(eq(vendors.gstin, gstin.toUpperCase()), exceptId ? ne(vendors.id, exceptId) : undefined))
    .limit(1);
  if (other) {
    fail(409, `${other.code} ${other.firmName} already has this GSTIN. Press Save again to keep both (for example, a branch of the same firm).`, { field: "gstin", code: "SAME_GSTIN" });
  }
}

vendorRoutes.post("/vendors", edit, async (c) => {
  const me = c.get("user");
  const input = await readBody(c, vendorSchema);
  onlyAdminsSetPrices(me, { rates: input.rates && Object.keys(input.rates).length ? input.rates : undefined, discountPercent: input.discountPercent || undefined });
  const db = await getDb();
  const dupe = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(sql`lower(${vendors.firmName}) = ${input.firmName.toLowerCase()}`)
    .limit(1);
  if (dupe.length) fail(409, "A vendor with this name already exists", { field: "firmName" });
  if (input.gstin) await warnSameGstin(c, db, input.gstin);
  const code = await nextVendorCode(db);
  const draftId = c.req.query("draft");
  const row = await db.transaction(async (tx) => {
    const [saved] = await tx
      .insert(vendors)
      .values({ ...input, gstin: input.gstin?.toUpperCase() ?? null, rates: input.rates ?? {}, code, createdBy: me.id, isActive: input.isActive ?? true })
      .returning();
    if (z.uuid().safeParse(draftId).success) await tx.delete(vendorDrafts).where(ownDraft(draftId!, me.id));
    return saved;
  });
  return c.json(row, 201);
});

/** Add-vendor forms left half-filled. Each person sees and changes only their own. */
const ownDraft = (id: string, userId: string) => and(eq(vendorDrafts.id, id), eq(vendorDrafts.userId, userId));
const draftRow = (d: typeof vendorDrafts.$inferSelect): VendorDraft => ({ id: d.id, draft: d.draft, updatedAt: d.updatedAt.toISOString() });

vendorRoutes.get("/vendor-drafts", edit, async (c) => {
  const db = await getDb();
  const rows = await db.select().from(vendorDrafts).where(eq(vendorDrafts.userId, c.get("user").id)).orderBy(desc(vendorDrafts.updatedAt));
  return c.json(rows.map(draftRow));
});

vendorRoutes.get("/vendor-drafts/:id", edit, async (c) => {
  const id = idParam(c);
  const db = await getDb();
  const [row] = await db.select().from(vendorDrafts).where(ownDraft(id, c.get("user").id)).limit(1);
  if (!row) fail(404, "Draft not found");
  return c.json(draftRow(row));
});

/** The form makes the id, so it can keep its first change without waiting for an answer. */
vendorRoutes.put("/vendor-drafts/:id", edit, async (c) => {
  const id = idParam(c);
  const draft = await readBody(c, vendorDraftSchema);
  const userId = c.get("user").id;
  const db = await getDb();
  const [row] = await db
    .insert(vendorDrafts)
    .values({ id, userId, draft })
    .onConflictDoUpdate({ target: vendorDrafts.id, set: { draft, updatedAt: new Date() }, setWhere: eq(vendorDrafts.userId, userId) })
    .returning({ id: vendorDrafts.id });
  if (!row) fail(404, "Draft not found");
  return c.json({ ok: true });
});

vendorRoutes.delete("/vendor-drafts/:id", edit, async (c) => {
  const id = idParam(c);
  const db = await getDb();
  await db.delete(vendorDrafts).where(ownDraft(id, c.get("user").id));
  return c.json({ ok: true });
});

vendorRoutes.get("/vendors/:id", view, async (c) => {
  const id = idParam(c);
  const db = await getDb();
  const [v] = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
  if (!v) fail(404, "Vendor not found");

  const ledger = await loadLedger(db, { vendorIds: [id] });
  const stats = vendorStats(ledger);

  // Purchases and payments by month, last 12 months.
  const thisMonth = todayIST().slice(0, 7);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(thisMonth, i - 11));
  const monthly = months.map((month) => {
    const inMonth = ledger.filter((o) => o.orderDate.startsWith(month));
    const paidInMonth = ledger.flatMap((o) => o.paymentDays).filter((p) => p.day.startsWith(month));
    return {
      month,
      orders: inMonth.length,
      value: Math.round(inMonth.reduce((s, o) => s + o.total, 0)),
      paid: Math.round(paidInMonth.reduce((s, p) => s + p.amount, 0)),
    };
  });

  const recentOrders: OrderListItem[] = (await listOrders(db, { vendorId: id })).slice(0, 25);
  const followups = await loadFollowups(db, and(eq(vendorFollowups.vendorId, id)));

  const detail: VendorDetail = {
    ...listItem(v, stats, 0),
    legalName: v.legalName,
    address: v.address,
    city: v.city,
    pincode: v.pincode,
    gstStatus: v.gstStatus,
    gstCheckedAt: v.gstCheckedAt?.toISOString() ?? null,
    updatedAt: v.updatedAt.toISOString(),
    branches: v.branches,
    rates: v.rates,
    discountPercent: v.discountPercent,
    deliveryTerms: v.deliveryTerms,
    paymentDays: v.paymentDays,
    paymentNote: v.paymentNote,
    contact1Email: v.contact1Email,
    contact1Position: v.contact1Position,
    contact1Branches: v.contact1Branches,
    contact2Name: v.contact2Name,
    contact2Phone: v.contact2Phone,
    contact2Email: v.contact2Email,
    contact2Position: v.contact2Position,
    contact2Branches: v.contact2Branches,
    remarks: v.remarks,
    createdAt: v.createdAt.toISOString(),
    stats,
    monthly,
    recentOrders,
    followups,
  };
  return c.json(detail);
});

vendorRoutes.patch("/vendors/:id", edit, async (c) => {
  const me = c.get("user");
  const id = idParam(c);
  const input = await readBody(c, vendorSchema.partial());
  const db = await getDb();
  const [existing] = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
  if (!existing) fail(404, "Vendor not found");
  // The edit form sends the version it opened; if someone saved since, don't overwrite their change.
  const expected = Date.parse(c.req.query("expected") ?? "");
  if (!Number.isNaN(expected) && existing.updatedAt.getTime() !== expected) {
    fail(409, `This vendor was changed ${whenIST(existing.updatedAt)} after you opened it. Reload to see the changes, then make yours again.`, { code: "STALE" });
  }
  onlyAdminsSetPrices(me, input, existing);
  if (input.firmName && input.firmName.toLowerCase() !== existing.firmName.toLowerCase()) {
    const dupe = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(sql`lower(${vendors.firmName}) = ${input.firmName.toLowerCase()}`)
      .limit(1);
    if (dupe.length) fail(409, "A vendor with this name already exists", { field: "firmName" });
  }
  // Only when the GSTIN changes, so a vendor kept alongside another with the same GSTIN saves freely.
  if (input.gstin && input.gstin.toUpperCase() !== existing.gstin) await warnSameGstin(c, db, input.gstin, id);
  const [row] = await db
    .update(vendors)
    .set({ ...input, ...(input.gstin !== undefined ? { gstin: input.gstin?.toUpperCase() ?? null } : {}), updatedAt: new Date() })
    .where(eq(vendors.id, id))
    .returning();
  return c.json(row);
});

// ---------- Follow-ups (vendor communication) ----------

vendorRoutes.get("/followups", view, async (c) => {
  const status = c.req.query("status");
  const db = await getDb();
  return c.json(await loadFollowups(db, status === "open" || status === "done" ? and(eq(vendorFollowups.status, status)) : undefined));
});

vendorRoutes.post("/vendors/:id/followups", edit, async (c) => {
  const vendorId = idParam(c);
  const input = await readBody(c, followupSchema);
  const db = await getDb();
  const [v] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, vendorId)).limit(1);
  if (!v) fail(404, "Vendor not found");
  const [row] = await db
    .insert(vendorFollowups)
    .values({ vendorId, reason: input.reason, notes: input.notes ?? null, dueDate: input.dueDate ?? null, assignedTo: input.assignedTo ?? null, createdBy: c.get("user").id })
    .returning();
  return c.json(row, 201);
});

vendorRoutes.patch("/followups/:id", edit, async (c) => {
  const id = idParam(c);
  const input = await readBody(c, followupUpdateSchema);
  const db = await getDb();
  const me = c.get("user");
  const [row] = await db
    .update(vendorFollowups)
    .set({
      ...input,
      ...(input.status === "done" ? { doneAt: new Date(), doneBy: me.id } : input.status === "open" ? { doneAt: null, doneBy: null } : {}),
    })
    .where(eq(vendorFollowups.id, id))
    .returning();
  if (!row) fail(404, "Follow-up not found");
  return c.json(row);
});

/** People a follow-up can be assigned to. */
vendorRoutes.get("/assignees", view, async (c) => {
  const db = await getDb();
  const rows = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.isActive, true)).orderBy(asc(users.name));
  return c.json(rows);
});
