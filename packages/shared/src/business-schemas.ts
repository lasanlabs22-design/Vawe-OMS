import { z } from "zod";
import {
  CATALOG_KINDS,
  EXPENSE_CATEGORIES,
  GLASS_GROUPS,
  INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  MEASURER_TYPES,
  MAX_SECTIONS,
  ORDER_FAMILIES,
  ORDER_SOURCES,
  ORDER_STAGES,
  PAYMENT_METHODS,
  PAYMENT_TERMS,
  PRICING_MODELS,
  type Rates,
} from "./domain";

// Input validation shared by the API (which enforces it) and the forms (which pre-check it).

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();
const required = (label: string, max = 160) => z.string().trim().min(1, `Enter ${label}`).max(max);
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const optionalDay = z.union([isoDay, z.literal("").transform(() => null), z.null()]).optional();
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, ""))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number"));
const optionalPhone = z.union([phone, z.literal("").transform(() => null), z.null()]).optional();
const optionalEmail = z.union([z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")), z.literal("").transform(() => null), z.null()]).optional();
const branchCount = "Enter a whole number of branches, 1 to 500";
const optionalBranches = z.union([z.literal("").transform(() => null), z.null(), z.coerce.number({ message: branchCount }).int(branchCount).min(1, branchCount).max(500, branchCount)], { error: branchCount }).optional();
const optionalUuid = z.union([z.uuid(), z.literal("").transform(() => null), z.null()]).optional();
const money = (label: string) => z.coerce.number({ message: `Enter ${label}` }).finite().min(0, `${label} can't be negative`).max(1e10);
const positiveMoney = (label: string) => z.coerce.number({ message: `Enter ${label}` }).finite().positive(`Enter ${label}`).max(1e10);

const rateValue = z.union([z.coerce.number().finite().min(0).max(1e6), z.literal("").transform(() => undefined), z.null().transform(() => undefined)]).optional();
export const ratesSchema = z
  .object({
    sqftRegular: rateValue,
    sqftFluted: rateValue,
    rftProfile: rateValue,
    rftGlassRegular: rateValue,
    rftGlassFluted: rateValue,
    ftcLacquered: rateValue,
    ftcDigitalPrint: rateValue,
    ftcLaminateInsertion: rateValue,
    ftcCane: rateValue,
    ftcLaminateGlass: rateValue,
    makingCharge: rateValue,
  })
  .transform((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) as Rates);

// ---------- Catalogue & settings ----------

export const catalogCreateSchema = z.object({
  kind: z.enum(CATALOG_KINDS),
  name: required("a name", 80),
  family: z.enum(ORDER_FAMILIES).optional(),
  glassGroup: z.enum(GLASS_GROUPS).optional(),
  orderTypeId: z.uuid().optional(),
});

export const catalogUpdateSchema = z.object({
  name: required("a name", 80).optional(),
  isActive: z.boolean().optional(),
  family: z.enum(ORDER_FAMILIES).optional(),
  glassGroup: z.enum(GLASS_GROUPS).optional(),
  sort: z.number().int().min(0).max(10000).optional(),
});

export const companySchema = z.object({
  name: required("the company name", 120),
  gstin: text(15),
  address: text(300),
  phone: text(40),
  email: text(120),
});
export type Company = z.infer<typeof companySchema>;

// ---------- Vendors ----------

export const vendorSchema = z.object({
  firmName: required("the firm name"),
  gstin: text(15),
  legalName: text(200),
  address: text(400),
  city: text(80),
  pincode: z.union([z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit pincode"), z.literal("").transform(() => null), z.null()]).optional(),
  state: text(60),
  gstStatus: text(40),
  branches: z.coerce.number().int().min(1).max(500).default(1),
  pricingModel: z.enum(PRICING_MODELS),
  rates: ratesSchema.optional(),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  deliveryTerms: text(120),
  paymentTerms: z.enum(PAYMENT_TERMS),
  paymentDays: z.union([z.coerce.number().int().min(0).max(365), z.literal("").transform(() => null), z.null()]).optional(),
  paymentNote: text(300),
  contact1Name: text(120),
  contact1Phone: optionalPhone,
  contact1Email: optionalEmail,
  contact1Position: text(120),
  contact1Branches: optionalBranches,
  contact2Name: text(120),
  contact2Phone: optionalPhone,
  contact2Email: optionalEmail,
  contact2Position: text(120),
  contact2Branches: optionalBranches,
  remarks: text(1000),
  isActive: z.boolean().optional(),
});
export type VendorInput = z.input<typeof vendorSchema>;

/** The add-vendor form as it was left, half-filled: only sizes are checked here, the vendor itself is checked on save. */
export const vendorDraftSchema = z.object({
  details: z.record(z.string().max(40), z.string().max(5000)),
  rates: z.record(z.string().max(40), z.string().max(40)),
});
export type VendorDraft = { id: string; draft: z.output<typeof vendorDraftSchema>; updatedAt: string };

export const followupSchema = z.object({
  reason: required("what to talk about", 300),
  notes: text(1000),
  dueDate: optionalDay,
  assignedTo: z.union([z.uuid(), z.literal("").transform(() => null), z.null()]).optional(),
});

export const followupUpdateSchema = z.object({
  status: z.enum(["open", "done"]).optional(),
  outcome: text(1000),
  dueDate: optionalDay,
  assignedTo: z.union([z.uuid(), z.literal("").transform(() => null), z.null()]).optional(),
});

// ---------- Orders ----------

export const orderItemSchema = z.object({
  orderType: required("the order type", 80),
  /** Empty for FTC Sliding; the API asks for it on the others. */
  frameType: z.string().trim().max(80),
  frameColour: required("the frame colour", 80),
  glassType: required("the glass type", 80),
  widthMm: z.coerce.number({ message: "Enter the width" }).int("Width in whole mm").min(50, "Width looks too small").max(10000, "Width looks too big"),
  heightMm: z.coerce.number({ message: "Enter the height" }).int("Height in whole mm").min(50, "Height looks too small").max(10000, "Height looks too big"),
  handlePosition: required("the handle position", 80),
  handleType: required("the handle type", 80),
  divider: required("the divider", 80),
  hingeHoles: z.coerce.number().int().min(2, "2 to 6 hinge holes").max(6, "2 to 6 hinge holes"),
  quantity: z.coerce.number({ message: "Enter the number of shutters" }).int().min(1, "At least 1 shutter").max(500),
  toughened: z.boolean().default(false),
  /** Sliding only. */
  hasLock: z.boolean().default(false),
  /** Profile shutters: hinge side, whether Vawe fits profile hinges, and where extra hinges and dividers go. */
  hingePosition: text(20),
  profileHinge: z.boolean().nullable().optional(),
  /** Each hinge's distance in mm from the top (or left), hinge 1 first. */
  hingePoints: z.array(z.number().int("Hinge measurements in whole mm")).max(6).nullable().optional(),
  hingeFrom: text(10),
  hingeMeasure: text(120),
  dividerFrom: text(10),
  dividerMeasure: text(120),
  /** Set when someone confirmed a size outside the usual limits. */
  sizeConfirmed: z.boolean().default(false),
  /** The glass has to be bought in (FTC, or taller than stock glass). */
  glassProcurement: z.boolean().default(false),
  /** Sliding with a design: the insert material of each numbered section. */
  sections: z.array(required("the insert material", 80)).min(1).max(MAX_SECTIONS).nullable().optional(),
  measurementFileId: optionalUuid,
  designFileId: optionalUuid,
  glassFileId: optionalUuid,
});
export type OrderItemInput = z.input<typeof orderItemSchema>;
export type OrderItemData = z.output<typeof orderItemSchema>;

export const orderSchema = z.object({
  vendorId: z.uuid("Choose a vendor"),
  customerName: required("the customer name"),
  customerPhone: optionalPhone,
  projectName: text(160),
  location: text(200),
  pmName: required("the project manager's name", 120),
  pmPhone: optionalPhone,
  measuredByType: z.union([z.enum(MEASURER_TYPES), z.literal("").transform(() => null), z.null()]).optional(),
  /** The Vawe team member's name. */
  measuredBy: text(120),
  siteVisitDate: optionalDay,
  source: z.enum(ORDER_SOURCES, { message: "Choose where the order came from" }),
  sourceDetail: text(60),
  orderDate: isoDay,
  expectedDelivery: optionalDay,
  urgent: z.boolean().optional(),
  notes: text(2000),
  items: z.array(orderItemSchema).min(1, "Add at least one item").max(100, "At most 100 items per order"),
});
/** The new-order form as it was left, half-filled: only sizes are checked here, the order itself is checked on save. */
export const orderDraftSchema = z.object({
  vendorId: z.string().max(40),
  details: z.record(z.string().max(40), z.string().max(5000)),
  urgent: z.boolean(),
  categories: z.array(z.object({ key: z.number(), orderType: z.string().max(80), glass: z.array(z.string().max(80)).max(200) })).min(1).max(100),
  items: z.array(z.record(z.string().max(40), z.unknown())).min(1).max(100),
});
export type OrderDraft = z.output<typeof orderDraftSchema>;
export type OrderDraftRow = { id: string; draft: OrderDraft; updatedAt: string };

export type OrderInput = z.input<typeof orderSchema>;

export const estimatePreviewSchema = z.object({
  vendorId: z.uuid(),
  items: z.array(orderItemSchema.partial()).max(100),
});

export const stageChangeSchema = z.object({ stage: z.enum(ORDER_STAGES), note: text(500) });
export const holdSchema = z.object({ reason: required("what's missing", 500) });
export const urgentSchema = z.object({ urgent: z.boolean() });
export const noteSchema = z.object({ note: text(500) });
export const cancelSchema = z.object({ reason: required("why it's cancelled", 500) });

// ---------- Finance ----------

export const paymentSchema = z.object({
  orderId: z.uuid("Choose the order"),
  amount: positiveMoney("the amount"),
  method: z.enum(PAYMENT_METHODS),
  reference: text(120),
  paidOn: isoDay,
  note: text(500),
});

export const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  orderId: z.union([z.uuid(), z.literal("").transform(() => null), z.null()]).optional(),
  amount: positiveMoney("the amount"),
  spentOn: isoDay,
  description: text(500),
});

export const returnSchema = z.object({
  orderId: z.uuid("Choose the order"),
  amount: money("the credit amount"),
  items: text(500),
  reason: required("the reason", 500),
  returnedOn: isoDay,
});

export const supplierSchema = z.object({
  name: required("the supplier name"),
  contactName: text(120),
  phone: optionalPhone,
  gstin: text(15),
  supplies: text(300),
  notes: text(500),
  isActive: z.boolean().optional(),
});

export const purchaseSchema = z
  .object({
    supplierName: required("the supplier", 160),
    invoiceNo: text(60),
    purchasedOn: isoDay,
    amount: positiveMoney("the amount"),
    description: text(1000),
    dueOn: optionalDay,
    /** Set when it was paid in full on the spot: how. Otherwise the amount is still to be paid. */
    paidMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
  })
  .refine((p) => !p.dueOn || p.dueOn >= p.purchasedOn, { message: "The due date is before the purchase date", path: ["dueOn"] });

export const supplierPaymentSchema = z.object({
  amount: positiveMoney("the amount"),
  method: z.enum(PAYMENT_METHODS),
  reference: text(120),
  paidOn: isoDay,
});

// ---------- Inventory ----------

export const inventoryItemSchema = z.object({
  name: required("the item name", 120),
  category: z.enum(INVENTORY_CATEGORIES),
  unit: z.enum(INVENTORY_UNITS),
  colourCount: z.union([z.coerce.number().int().min(1).max(50), z.literal("").transform(() => null), z.null()]).optional(),
  notes: text(500),
  isActive: z.boolean().optional(),
});

export const variantSchema = z.object({
  colour: required("the colour", 60),
  reorderLevel: money("the reorder level").default(0),
  unitCost: z.union([money("the unit cost"), z.literal("").transform(() => null), z.null()]).optional(),
  openingStock: money("the opening stock").default(0),
});

export const variantUpdateSchema = z.object({
  reorderLevel: money("the reorder level").optional(),
  unitCost: z.union([money("the unit cost"), z.literal("").transform(() => null), z.null()]).optional(),
  isActive: z.boolean().optional(),
});

export const movementSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("in"), variantId: z.uuid(), quantity: positiveMoney("the quantity"), reason: text(300), purchaseId: z.uuid().nullable().optional(), movedOn: isoDay }),
  z.object({ kind: z.literal("out"), variantId: z.uuid(), quantity: positiveMoney("the quantity"), reason: text(300), orderId: z.uuid().nullable().optional(), movedOn: isoDay }),
  z.object({ kind: z.literal("adjust"), variantId: z.uuid(), countedStock: money("the counted stock"), reason: required("the reason for the adjustment", 300), movedOn: isoDay }),
]);
