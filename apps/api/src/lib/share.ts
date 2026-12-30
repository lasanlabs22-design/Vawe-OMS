import { createHmac, timingSafeEqual } from "node:crypto";
import { itemExtras, measuredByLabel, SOURCE_LABELS, sourceDetailLabel, type OrderDetail, type OrderShare } from "@vawe/shared";
import { env } from "../env";

// An order's share token is "<order id>.<signature>": anyone holding it can see what was entered on
// the order (people, project, notes, items and drawings), never money, stage or history. No database row, so a link can't be revoked on its own; changing
// SHARE_SECRET revokes them all.

const sign = (orderId: string) => createHmac("sha256", env.shareSecret).update(`order-share:${orderId}`).digest("base64url").slice(0, 32);

export const shareToken = (orderId: string) => `${orderId}.${sign(orderId)}`;

/** The order id in a valid token, or null. */
export function readShareToken(token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig) return null;
  const want = Buffer.from(sign(id));
  const got = Buffer.from(sig);
  return got.length === want.length && timingSafeEqual(got, want) ? id : null;
}

/** The share page's copy of an order. Pick fields one by one so new order fields never leak into it. */
export function toShare(o: OrderDetail): OrderShare {
  return {
    code: o.code,
    vendorName: o.vendorName,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    projectName: o.projectName,
    location: o.location,
    pmName: o.pmName,
    pmPhone: o.pmPhone,
    measuredBy: measuredByLabel(o.measuredByType, o.measuredBy),
    siteVisitDate: o.siteVisitDate,
    source: o.source,
    sourceDetail: o.sourceDetail,
    orderDate: o.orderDate,
    expectedDelivery: o.expectedDelivery,
    notes: o.notes,
    shutters: o.shutters,
    items: o.items.map((i) => ({
      position: i.position,
      orderType: i.orderType,
      family: i.family,
      frameType: i.frameType,
      frameColour: i.frameColour,
      glassType: i.glassType,
      widthMm: i.widthMm,
      heightMm: i.heightMm,
      handlePosition: i.handlePosition,
      handleType: i.handleType,
      divider: i.divider,
      hingeHoles: i.hingeHoles,
      quantity: i.quantity,
      toughened: i.toughened,
      hasLock: i.hasLock,
      hingePosition: i.hingePosition,
      profileHinge: i.profileHinge,
      hingePoints: i.hingePoints,
      hingeFrom: i.hingeFrom,
      hingeMeasure: i.hingeMeasure,
      dividerFrom: i.dividerFrom,
      dividerMeasure: i.dividerMeasure,
      sections: i.sections,
    })),
  };
}


const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const phone = (p: string) => (p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p);
const person = (name: string | null, number: string | null) => [name, number && phone(number)].filter(Boolean).join(" · ");

/** The WhatsApp message: the order's details as text (only the fields filled in), then the link. */
export function shareMessage(s: OrderShare, url: string): string {
  const source = [SOURCE_LABELS[s.source], sourceDetailLabel(s.source, s.sourceDetail)].filter(Boolean).join(" · ");
  const head = [
    `*${s.code}* · DWG`,
    `Firm: ${s.vendorName}`,
    person(s.customerName, s.customerPhone) && `Customer: ${person(s.customerName, s.customerPhone)}`,
    s.projectName && `Project: ${s.projectName}`,
    s.location && `City: ${s.location}`,
    person(s.pmName, s.pmPhone) && `Project manager: ${person(s.pmName, s.pmPhone)}`,
    (s.measuredBy || s.siteVisitDate) && `Measured: ${[s.measuredBy, s.siteVisitDate && `site visit ${day(s.siteVisitDate)}`].filter(Boolean).join(" · ")}`,
    `Came from: ${source}`,
    `Ordered ${day(s.orderDate)}${s.expectedDelivery ? ` · Delivery ${day(s.expectedDelivery)}` : ""}`,
  ].filter(Boolean);
  const items = s.items.map((i) =>
    [
      `*Item ${i.position} · ${i.orderType}*`,
      `${i.widthMm} × ${i.heightMm} mm · Qty ${i.quantity}`,
      `Profile: ${[i.frameType, i.frameColour].filter(Boolean).join(" ")}`,
      `Glass: ${i.glassType}`,
      `Handle: ${i.handleType} (${i.handlePosition})`,
      ...itemExtras(i).map((e) => `${e.label}: ${e.value}`),
    ].join("\n"),
  );
  return [head.join("\n"), ...items, s.notes && `Notes: ${s.notes}`, `Drawings and live view:\n${url}`].filter(Boolean).join("\n\n");
}

const rupees = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);
const heading = (o: OrderDetail, what: string) =>
  [`*${o.code}* · ${what}`, `Firm: ${o.vendorName}`, o.customerName && `Customer: ${o.customerName}`, o.projectName && `Project: ${o.projectName}`].filter(Boolean).join("\n");

/** "Share estimation": the order's prices as text. The only message that carries money. */
export function estimateMessage(o: OrderDetail): string {
  const items = o.items.map((i) =>
    [`*Item ${i.position} · ${i.orderType}*`, `${i.widthMm} × ${i.heightMm} mm · Qty ${i.quantity}`, `Glass: ${i.glassType}`, `Amount: ${rupees(i.amount)}`].join("\n"),
  );
  const totals = [
    `Subtotal: ${rupees(o.subtotal)}`,
    o.discountAmount > 0 && `Discount (${o.discountPercent}%): -${rupees(o.discountAmount)}`,
    `GST (${o.gstPercent}%): ${rupees(o.gstAmount)}`,
    `*Total: ${rupees(o.total)}*`,
    o.pricing?.warnings.length && "Some rates are not set yet, so this total is not final.",
  ].filter(Boolean);
  return [heading(o, "Estimate"), ...items, totals.join("\n")].join("\n\n");
}

/** "Share diagram": the link to the order's drawings, no prices. */
export const diagramMessage = (o: OrderDetail, url: string) => `${heading(o, "Diagram")}\n\nDrawings and live view:\n${url}`;
