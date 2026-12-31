// The OMS vocabulary: one list per concept, used by the database enums, the API and the UI alike.

// ---------- Catalogue (the workbook's Mapping sheet) ----------

export const CATALOG_KINDS = ["order_type", "frame_type", "frame_colour", "glass_type", "handle_position", "handle_type", "divider"] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export const CATALOG_KIND_LABELS: Record<CatalogKind, string> = {
  order_type: "Order types",
  frame_type: "Frame types",
  frame_colour: "Frame colours",
  glass_type: "Glass types",
  handle_position: "Handle positions",
  handle_type: "Handle types",
  divider: "Dividers",
};

/** How an order type is priced and drawn. */
export const ORDER_FAMILIES = ["profile_shutter", "sliding"] as const;
export type OrderFamily = (typeof ORDER_FAMILIES)[number];

/** Which rate a glass type is priced at. */
export const GLASS_GROUPS = ["regular", "fluted", "lacquered", "digital_print", "laminate_insertion", "cane", "laminate_glass", "none"] as const;
export type GlassGroup = (typeof GLASS_GROUPS)[number];

export const GLASS_GROUP_LABELS: Record<GlassGroup, string> = {
  regular: "Regular (tinted, clear, frosted)",
  fluted: "Fluted / mirror",
  lacquered: "Lacquered",
  digital_print: "Digital print",
  laminate_insertion: "Laminate insertion",
  cane: "Cane",
  laminate_glass: "Laminate glass",
  none: "No glass",
};

export const HINGE_HOLE_OPTIONS = [2, 3, 4, 5, 6] as const;

// ---------- Shutter rules (client's shutter order notes, Dec 2026) ----------

/** The side the hinges go on. By default the side across from the handle. */
export const HINGE_POSITIONS = ["Left", "Right", "Top", "Bottom"] as const;

export function defaultHingePosition(handlePosition: string): string {
  const p = handlePosition.trim().toLowerCase();
  if (p === "right" || p === "only bottom right") return "Left";
  if (p === "left" || p === "only bottom left") return "Right";
  if (p === "top") return "Bottom";
  if (p === "bottom") return "Top";
  return "Left";
}

/** The edges hinges and dividers are measured from: top or bottom along a side, left or right along the top or bottom. */
export function measureEdges(hingePosition: string): [string, string] {
  return /^(top|bottom)$/i.test(hingePosition.trim()) ? ["Left", "Right"] : ["Top", "Bottom"];
}

/** The length hinges are measured along: the height, or the width for hinges on the top or bottom. */
export const hingeSpan = (hingePosition: string, widthMm: number, heightMm: number) => (measureEdges(hingePosition)[0] === "Left" ? widthMm : heightMm);

/** What's wrong with where the hinges go (mm from the top or left edge, hinge 1 first; null is not entered yet), if anything. */
export function hingeIssue(points: (number | null)[], holes: number, hingePosition: string, span: number): string | null {
  const [first, last] = measureEdges(hingePosition).map((e) => e.toLowerCase());
  const wide = first === "left";
  for (let i = 0; i < holes; i++) {
    const p = points[i];
    if (p === null || p === undefined) return `enter how far hinge ${i + 1} is from the ${first} or ${last}`;
    if (!Number.isInteger(p)) return `enter hinge ${i + 1} in whole mm`;
    if (p <= 0 || p >= span) return `hinge ${i + 1} is outside the shutter, which is ${span} mm ${wide ? "wide" : "high"}`;
    if (i > 0 && p <= points[i - 1]!) return `hinge ${i + 1} must be ${wide ? "to the right of" : "below"} hinge ${i}`;
  }
  return points.length > holes ? "there are more hinge measurements than hinges" : null;
}

/**
 * The hinges' places (mm from the top or left edge) from what's measured: the edge to the first hinge, the
 * last hinge to the other edge, and hinge to hinge. Distances between hinges left empty share the rest evenly.
 */
export function placeHinges(start: number | null, end: number | null, between: (number | null)[], hingePosition: string, span: number): { points: number[]; between: number[] } | { issue: string } {
  const [first, last] = measureEdges(hingePosition).map((e) => e.toLowerCase());
  if (start === null) return { issue: `enter how far the 1st hinge is from the ${first}` };
  if (end === null) return { issue: `enter how far the last hinge is from the ${last}` };
  const typed = [start, end, ...between.filter((b) => b !== null)];
  if (typed.some((v) => !Number.isInteger(v) || v <= 0)) return { issue: "hinge measurements must be whole mm, more than 0" };
  const sum = typed.reduce((s, v) => s + v, 0);
  const empty = between.filter((b) => b === null).length;
  const rest = span - sum;
  const size = `the shutter is ${span} mm ${first === "left" ? "wide" : "high"}`;
  if (empty ? rest < empty : rest !== 0) return { issue: `the hinge measurements add up to ${sum} mm, but ${size}` };
  let n = 0;
  const gaps = between.map((b) => b ?? Math.round((++n * rest) / empty) - Math.round(((n - 1) * rest) / empty));
  const points = [start];
  for (const g of gaps) points.push(points[points.length - 1]! + g);
  return { points, between: gaps };
}

// What goes with each profile (client's "Product categories" pages, 31 Dec 2026), matched by the names in the
// catalogue. "Champion" is the workbook's spelling of Champagne.
const PROFILE_RULES: { profile: RegExp; handles: RegExp; colours: RegExp; quick?: true }[] = [
  { profile: /^45\s*mm/i, handles: /^[ig] handle$/i, colours: /^(black|rose gold|brush gold|gold|grey|cp brush|alumini?um|electro champagne|champagne|champion)$/i, quick: true },
  { profile: /^20\s*mm(?!.*cnc)/i, handles: /^i handle$/i, colours: /^(black|rose gold|brush gold|gold|champagne|champion)$/i, quick: true },
  { profile: /cnc/i, handles: /cnc/i, colours: /^(black|rose gold|brush gold)$/i },
  { profile: /bella/i, handles: /bella/i, colours: /^(black|rose gold|brush gold)$/i },
  { profile: /air hinge/i, handles: /air hinge/i, colours: /^(black|rose gold|brush gold)$/i },
  { profile: /^55\s*mm leather/i, handles: /leather/i, colours: /^(grey|brown|teal green)$/i },
  // Wardrobe sliding. It has no profile, so it goes by its order type.
  { profile: /\bftc sliding\b/i, handles: /^[cht] handle$/i, colours: /^(black|rose gold|brush gold|electro champagne|champagne|champion)$/i },
];

type Profiled = { orderType: string; family: OrderFamily; frameType: string };
const profileRule = (i: Profiled) => {
  const name = isFtcSliding(i.orderType) ? i.orderType : i.family === "profile_shutter" ? i.frameType.trim() : "";
  return PROFILE_RULES.find((r) => r.profile.test(name));
};

/** Whether a handle type or colour is offered for an item's profile. One that no rule names (No Handle, or one an admin added) goes with every profile. */
export function goesWith(item: Profiled, kind: "handles" | "colours", name: string): boolean {
  const rule = profileRule(item);
  return !rule || rule[kind].test(name.trim()) || !PROFILE_RULES.some((r) => r[kind].test(name.trim()));
}

/** Hinges are supplied only with 20 mm (and 20 mm CNC) profiles, and with air and pin hinge profiles. */
export const profileHingeEligible = (frameType: string) => /^20\s*mm|air|pin/i.test(frameType.trim());

/** Most FTC sliding glass is bought in, so its glass starts marked "to be procured". */
export const isFtc = (orderType: string) => /\bftc\b/i.test(orderType);
/** Frame types have nothing to do with FTC Sliding, so its frame type is always empty. */
export const isFtcSliding = (orderType: string) => /\bftc sliding\b/i.test(orderType);
export const frameTypeFor = (orderType: string, frameType: string) => (isFtcSliding(orderType) ? "" : frameType);

/** Decorative glass that needs a reference picture (etched design, digital print, pattern). */
export const isDesignGlass = (glassType: string) => /etched|digital print|pattern/i.test(glassType);

/**
 * Working days to deliver an order with no date set. 45 mm and 20 mm profile shutters with everyday glass
 * take 3. Other profiles, sliding shutters and special glass (laminate, lacquered, printed, cane, etched,
 * pattern) take 10. The slowest item decides.
 */
export function deliveryDays(items: (Profiled & { glassGroup: GlassGroup; glassType: string })[]): 3 | 10 {
  const quick = items.every((i) => i.family === "profile_shutter" && profileRule(i)?.quick && ["regular", "fluted", "none"].includes(i.glassGroup) && !isDesignGlass(i.glassType));
  return quick ? 3 : 10;
}

/** Glass in stock is 8 ft × 4 ft or 8 ft × 6 ft: anything taller has to be bought in. */
export const STOCK_GLASS_MAX_MM = 2438;

/** Usual size limits per family, in mm. Beyond them the size needs a confirmation. */
export const SIZE_LIMITS: Record<OrderFamily, { minW?: number; maxW: number; maxH: number }> = {
  sliding: { minW: 600, maxW: 1200, maxH: 2950 },
  profile_shutter: { maxW: 600, maxH: 2950 },
};

/** What is outside the usual size, in words; empty when the size is fine. */
export function sizeIssues(family: OrderFamily, widthMm: number, heightMm: number): string[] {
  const l = SIZE_LIMITS[family];
  const out: string[] = [];
  if (l.minW && widthMm > 0 && widthMm < l.minW) out.push(`width under ${l.minW} mm`);
  if (widthMm > l.maxW) out.push(`width over ${l.maxW} mm`);
  if (heightMm > l.maxH) out.push(`height over ${l.maxH} mm`);
  return out;
}

/** The note Procurement gets, in the client's words: "For <project> FTC xx glass to be procured". */
export function glassProcurementNote(project: string, items: { orderType: string; quantity: number; glassType: string; widthMm: number; heightMm: number }[]): string {
  const what = items.map((i) => `${i.orderType} ${i.quantity} glass (${i.glassType}, ${i.widthMm} × ${i.heightMm} mm)`).join(", ");
  return `For ${project} project, ${what} to be procured`;
}

/** At most this many sections can be marked on a sliding shutter's design. */
export const MAX_SECTIONS = 12;

// ---------- Vendors ----------

export const PRICING_MODELS = ["sqft", "rft"] as const;
export type PricingModel = (typeof PRICING_MODELS)[number];

export const PAYMENT_TERMS = ["advance", "before_delivery", "net_15", "net_30", "monthly", "custom"] as const;
export type PaymentTerms = (typeof PAYMENT_TERMS)[number];

export const PAYMENT_TERM_LABELS: Record<PaymentTerms, string> = {
  advance: "Advance",
  before_delivery: "Before delivery",
  net_15: "Every 15 days",
  net_30: "30 days",
  monthly: "Monthly (1st/2nd)",
  custom: "Custom",
};

/** When payment is expected, in words, for orders not yet delivered. */
export function paymentTermsText(terms: PaymentTerms, customDays?: number | null): string {
  switch (terms) {
    case "advance":
      return "Advance, before production";
    case "before_delivery":
      return "Before delivery";
    case "net_15":
      return "15 days after delivery";
    case "net_30":
      return "30 days after delivery";
    case "monthly":
      return "Monthly, after delivery";
    case "custom":
      return customDays != null ? `${customDays} days after delivery` : "Custom terms";
  }
}

/** Days after delivery that payment falls due, per term. `custom` uses the vendor's own number. */
export const PAYMENT_TERM_DAYS: Record<Exclude<PaymentTerms, "custom">, number> = {
  advance: 0,
  before_delivery: 0,
  net_15: 15,
  net_30: 30,
  monthly: 30,
};

/** A vendor's rates in rupees. Missing = not agreed for this vendor (the default price list applies). */
export interface Rates {
  sqftRegular?: number;
  sqftFluted?: number;
  rftProfile?: number;
  rftGlassRegular?: number;
  rftGlassFluted?: number;
  ftcLacquered?: number;
  ftcDigitalPrint?: number;
  ftcLaminateInsertion?: number;
  ftcCane?: number;
  ftcLaminateGlass?: number;
  makingCharge?: number;
}

export const RATE_FIELDS: { key: keyof Rates; label: string; unit: string; group: "SQFT" | "RFT" | "FTC / glass" | "Other" }[] = [
  { key: "sqftRegular", label: "Regular glass", unit: "₹/sq ft", group: "SQFT" },
  { key: "sqftFluted", label: "Fluted glass", unit: "₹/sq ft", group: "SQFT" },
  { key: "rftProfile", label: "Profile", unit: "₹/r ft", group: "RFT" },
  { key: "rftGlassRegular", label: "Regular glass", unit: "₹/sq ft", group: "RFT" },
  { key: "rftGlassFluted", label: "Fluted glass", unit: "₹/sq ft", group: "RFT" },
  { key: "ftcLacquered", label: "Lacquered", unit: "₹/sq ft", group: "FTC / glass" },
  { key: "ftcDigitalPrint", label: "Digital print", unit: "₹/sq ft", group: "FTC / glass" },
  { key: "ftcLaminateInsertion", label: "Laminate insertion", unit: "₹/sq ft", group: "FTC / glass" },
  { key: "ftcCane", label: "Cane glass", unit: "₹/sq ft", group: "FTC / glass" },
  { key: "ftcLaminateGlass", label: "Laminate glass", unit: "₹/sq ft", group: "FTC / glass" },
  { key: "makingCharge", label: "Making charge", unit: "₹/shutter", group: "Other" },
];

export const FOLLOWUP_STATUSES = ["open", "done"] as const;
export type FollowupStatus = (typeof FOLLOWUP_STATUSES)[number];

// ---------- Orders ----------

// The client's order tracking, in their order (requirements PDF). Stored keys never change once used:
// only labels and order do, so existing orders stay valid. "On hold for procurement" is a hold on the
// order, not a stage; dispatched and delivered follow route planning.
export const ORDER_STAGES = [
  "design",
  "qa",
  "dwg_confirmation",
  "estimate_confirmation",
  "awaiting_payment",
  "in_production",
  "cutting",
  "glass_cutting",
  "drilling",
  "hinge_holes",
  "assembly",
  "packaging",
  "route_planning",
  "dispatched",
  "delivered",
  "cancelled",
] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];

export const STAGE_LABELS: Record<OrderStage, string> = {
  design: "In design",
  qa: "In QA",
  dwg_confirmation: "Waiting for DWG confirmation",
  estimate_confirmation: "Waiting for estimate confirmation",
  awaiting_payment: "Waiting for advance confirmation",
  in_production: "In production",
  cutting: "Profile cutting",
  glass_cutting: "Glass cutting",
  drilling: "Profile drill",
  hinge_holes: "Hinge hole",
  assembly: "Assembly",
  packaging: "Packing",
  route_planning: "Route planning",
  dispatched: "Dispatched",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/** The order a job normally moves through (cancelled sits outside it). */
export const STAGE_FLOW: OrderStage[] = ORDER_STAGES.filter((s) => s !== "cancelled");
export const PRODUCTION_STAGES: OrderStage[] = ["in_production", "cutting", "glass_cutting", "drilling", "hinge_holes", "assembly", "packaging", "route_planning"];
export const PRE_PRODUCTION_STAGES: OrderStage[] = ["design", "qa", "dwg_confirmation", "estimate_confirmation", "awaiting_payment"];

export function stagePhase(stage: OrderStage): "pre" | "production" | "done" | "cancelled" {
  if (stage === "cancelled") return "cancelled";
  if (PRODUCTION_STAGES.includes(stage)) return "production";
  if (PRE_PRODUCTION_STAGES.includes(stage)) return "pre";
  return "done";
}

export const ORDER_SOURCES = ["direct_walkin", "social_media", "b2b_vendor", "offline_marketing", "reference"] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const SOURCE_LABELS: Record<OrderSource, string> = {
  direct_walkin: "Direct / walk-in",
  social_media: "Social media",
  b2b_vendor: "B2B vendor",
  offline_marketing: "Offline marketing",
  reference: "Reference",
};

/** The second level of the source, where there is one. */
export const SOURCE_DETAILS: Partial<Record<OrderSource, { value: string; label: string }[]>> = {
  social_media: [
    { value: "instagram_reel", label: "Instagram reel" },
    { value: "instagram_ad", label: "Instagram ad" },
    { value: "facebook_reel", label: "Facebook reel" },
    { value: "facebook_ad", label: "Facebook ad" },
    { value: "google_ad", label: "Google ad" },
    { value: "google_search", label: "Google search / maps" },
  ],
  reference: [
    { value: "existing_vendor", label: "Existing vendor" },
    { value: "previous_customer", label: "Previous customer" },
  ],
};

export function sourceDetailLabel(source: OrderSource, detail: string | null | undefined): string | null {
  if (!detail) return null;
  return SOURCE_DETAILS[source]?.find((d) => d.value === detail)?.label ?? detail;
}

/** Where the order is for. Saved in the order's `location`, which held free text before the list existed. */
export const ORDER_CITIES = ["Bangalore", "Chennai", "Tirupati", "Hyderabad", "Mumbai", "Delhi"] as const;

/** Who took the measurements. For the Vawe team the order also has the person's name. */
export const MEASURER_TYPES = ["vendor", "vawe"] as const;
export type MeasurerType = (typeof MEASURER_TYPES)[number];

export const MEASURER_LABELS: Record<MeasurerType, string> = { vendor: "Vendor", vawe: "Vawe team member" };

/** "Vendor", "Ravi (Vawe team)", or just the name on orders saved before the choice existed. */
export function measuredByLabel(type: MeasurerType | null, name: string | null): string | null {
  if (type === "vendor") return MEASURER_LABELS.vendor;
  return type === "vawe" && name ? `${name} (Vawe team)` : name;
}

// ---------- Finance ----------

export const PAYMENT_METHODS = ["cash", "upi", "bank_transfer", "cheque"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { cash: "Cash", upi: "UPI", bank_transfer: "Bank transfer", cheque: "Cheque" };

export const EXPENSE_CATEGORIES = ["porter", "delivery", "factory", "production", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  porter: "Porter (order transport)",
  delivery: "Delivery",
  factory: "Factory",
  production: "Daily production",
  other: "Other",
};

// ---------- Inventory ----------

export const INVENTORY_CATEGORIES = ["profile", "handle", "sliding", "kit", "hardware", "glass", "consumable"] as const;
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];
export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  profile: "Profiles & frames",
  handle: "Handles",
  sliding: "Sliding door parts",
  kit: "Kits",
  hardware: "Hardware",
  glass: "Glass",
  consumable: "Consumables",
};

export const INVENTORY_UNITS = ["piece", "bar", "set", "sqft", "rft", "tube", "box", "roll", "kg"] as const;
export type InventoryUnit = (typeof INVENTORY_UNITS)[number];
export const UNIT_LABELS: Record<InventoryUnit, string> = {
  piece: "pcs",
  bar: "bars",
  set: "sets",
  sqft: "sq ft",
  rft: "r ft",
  tube: "tubes",
  box: "boxes",
  roll: "rolls",
  kg: "kg",
};

export const MOVEMENT_KINDS = ["in", "out", "adjust"] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];
