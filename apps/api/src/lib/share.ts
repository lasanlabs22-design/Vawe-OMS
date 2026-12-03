import { createHmac, timingSafeEqual } from "node:crypto";
import type { OrderDetail, OrderShare } from "@vawe/shared";
import { env } from "../env";

// An order's share token is "<order id>.<signature>": anyone holding it can see the order's DWG
// details, nothing else. No database row, so a link can't be revoked on its own; changing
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
    projectName: o.projectName,
    location: o.location,
    orderDate: o.orderDate,
    expectedDelivery: o.expectedDelivery,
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
      handleColour: i.handleColour,
      divider: i.divider,
      hingeHoles: i.hingeHoles,
      quantity: i.quantity,
    })),
  };
}

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The WhatsApp message: the DWG details as text, then the link to the drawings and live view. */
export function shareMessage(s: OrderShare, url: string): string {
  const head = [`*${s.code}* · DWG`, [s.vendorName, s.projectName, s.location].filter(Boolean).join(" · "), `Ordered ${day(s.orderDate)}${s.expectedDelivery ? ` · Delivery ${day(s.expectedDelivery)}` : ""}`];
  const items = s.items.map((i) =>
    [
      `*Item ${i.position} · ${i.orderType}*`,
      `${i.widthMm} × ${i.heightMm} mm · Qty ${i.quantity}`,
      `Profile: ${i.frameType} ${i.frameColour}`,
      `Glass: ${i.glassType}`,
      `Handle: ${i.handleType} ${i.handleColour} (${i.handlePosition})`,
      `Divider: ${i.divider}${i.family === "profile_shutter" ? ` · Hinges: ${i.hingeHoles}` : ""}`,
    ].join("\n"),
  );
  return [head.join("\n"), ...items, `Drawings and live view:\n${url}`].join("\n\n");
}
