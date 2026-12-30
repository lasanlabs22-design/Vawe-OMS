import type {
  ExpenseCategory,
  FollowupStatus,
  GlassGroup,
  InventoryCategory,
  InventoryUnit,
  MeasurerType,
  MovementKind,
  OrderFamily,
  OrderSource,
  OrderStage,
  PaymentMethod,
  PaymentTerms,
  PricingModel,
  Rates,
} from "./domain";
import type { Estimate, MaterialUsage } from "./pricing";

// Shapes the API returns. Dates are ISO strings; calendar days are "YYYY-MM-DD".

// ---------- Catalogue ----------

export interface CatalogItem {
  id: string;
  name: string;
  isActive: boolean;
  sort: number;
}
export interface Catalog {
  orderTypes: (CatalogItem & { family: OrderFamily; handleTypes: CatalogItem[] })[];
  frameTypes: CatalogItem[];
  frameColours: CatalogItem[];
  glassTypes: (CatalogItem & { glassGroup: GlassGroup })[];
  handlePositions: CatalogItem[];
  dividers: CatalogItem[];
}

// ---------- Vendors ----------

export type VendorHealth = "good" | "watch" | "at_risk" | "new";

export interface VendorStats {
  orders: number;
  billed: number;
  paid: number;
  outstanding: number;
  overdue: number;
  maxDaysOverdue: number;
  onTimeRate: number | null;
  avgDaysLate: number | null;
  lastOrderDate: string | null;
  health: VendorHealth;
}

export interface VendorListItem {
  id: string;
  code: string;
  firmName: string;
  isWalkIn: boolean;
  isActive: boolean;
  gstin: string | null;
  state: string | null;
  contact1Name: string | null;
  contact1Phone: string | null;
  pricingModel: PricingModel;
  paymentTerms: PaymentTerms;
  stats: VendorStats;
  /** Billed this month so far, and over the same days of last month. */
  month: { billed: number; orders: number; lastToDate: number };
  createdAt: string;
  openFollowups: number;
}

export interface Followup {
  id: string;
  vendorId: string;
  vendorName: string;
  reason: string;
  notes: string | null;
  dueDate: string | null;
  assignedTo: string | null;
  assignedName: string | null;
  status: FollowupStatus;
  outcome: string | null;
  createdByName: string | null;
  createdAt: string;
  doneAt: string | null;
}

export interface VendorDetail extends Omit<VendorListItem, "stats" | "month" | "openFollowups"> {
  legalName: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  gstStatus: string | null;
  gstCheckedAt: string | null;
  /** The version the edit form started from; sent back on save to catch someone else's change. */
  updatedAt: string;
  branches: number;
  rates: Rates;
  discountPercent: number;
  deliveryTerms: string | null;
  paymentDays: number | null;
  paymentNote: string | null;
  contact1Email: string | null;
  contact1Position: string | null;
  contact1Branches: number | null;
  contact2Name: string | null;
  contact2Phone: string | null;
  contact2Email: string | null;
  contact2Position: string | null;
  contact2Branches: number | null;
  remarks: string | null;
  createdAt: string;
  stats: VendorStats;
  monthly: { month: string; orders: number; value: number; paid: number }[];
  recentOrders: OrderListItem[];
  followups: Followup[];
}

export interface GstLookup {
  valid: boolean;
  reason?: string;
  gstin?: string;
  state?: string | null;
  pan?: string;
  /** Filled only when a GST API is configured. `branches` counts the principal place plus any others. */
  details?: {
    legalName?: string;
    tradeName?: string;
    address?: string;
    city?: string;
    pincode?: string;
    state?: string;
    status?: string;
    branches?: number;
  } | null;
  source: "offline" | "api";
  message?: string;
}

// ---------- Orders ----------

export interface OrderListItem {
  id: string;
  code: string;
  vendorId: string;
  vendorName: string;
  customerName: string | null;
  projectName: string | null;
  location: string | null;
  stage: OrderStage;
  onHold: boolean;
  holdReason: string | null;
  urgent: boolean;
  orderDate: string;
  expectedDelivery: string | null;
  total: number;
  paid: number;
  shutters: number;
  stageChangedAt: string;
}

export interface OrderItemView {
  id: string;
  position: number;
  orderType: string;
  family: OrderFamily;
  frameType: string;
  frameColour: string;
  glassType: string;
  glassGroup: GlassGroup;
  widthMm: number;
  heightMm: number;
  handlePosition: string;
  handleType: string;
  divider: string;
  hingeHoles: number;
  quantity: number;
  sqft: number;
  amount: number;
  toughened: boolean;
  hasLock: boolean;
  /** Null on items made before hinge position was asked: the drawing then puts hinges across from the handle. */
  hingePosition: string | null;
  profileHinge: boolean | null;
  /** Each hinge's distance in mm from the top (or left), hinge 1 first. Older items have hingeFrom and hingeMeasure instead. */
  hingePoints: number[] | null;
  hingeFrom: string | null;
  hingeMeasure: string | null;
  dividerFrom: string | null;
  dividerMeasure: string | null;
  sizeConfirmed: boolean;
  glassProcurement: boolean;
  sections: string[] | null;
  /** Uploaded pictures, served at /v1/order-files/<id>. */
  measurementFileId: string | null;
  designFileId: string | null;
  glassFileId: string | null;
}

/** An item as the public share page shows it: the drawing's fields, no prices. */
export type OrderShareItem = Pick<
  OrderItemView,
  | "position"
  | "orderType"
  | "family"
  | "frameType"
  | "frameColour"
  | "glassType"
  | "widthMm"
  | "heightMm"
  | "handlePosition"
  | "handleType"
  | "divider"
  | "hingeHoles"
  | "quantity"
  | "toughened"
  | "hasLock"
  | "hingePosition"
  | "profileHinge"
  | "hingePoints"
  | "hingeFrom"
  | "hingeMeasure"
  | "dividerFrom"
  | "dividerMeasure"
  | "sections"
>;

/** What a share link (/s/<token>) shows: the details entered on the order and its items. No money, stage or history. */
export interface OrderShare {
  code: string;
  vendorName: string;
  customerName: string | null;
  customerPhone: string | null;
  projectName: string | null;
  location: string | null;
  pmName: string | null;
  pmPhone: string | null;
  measuredBy: string | null;
  siteVisitDate: string | null;
  source: OrderSource;
  sourceDetail: string | null;
  orderDate: string;
  expectedDelivery: string | null;
  notes: string | null;
  shutters: number;
  items: OrderShareItem[];
}

/** An order whose glass has to be bought in and isn't marked procured yet. */
export interface GlassToProcure {
  id: string;
  code: string;
  vendorName: string;
  /** In the client's words: "For <project> FTC Sliding 3 glass to be procured". */
  note: string;
  days: number;
}

/** The order page's share link and the WhatsApp links that send its details. */
export interface OrderShareLink {
  url: string;
  whatsappUrl: string;
  /** The estimate as text (null: the order has no estimate). The person picks the chat. */
  estimateUrl: string | null;
  /** The drawings link. The person picks the chat. */
  diagramUrl: string;
}

export interface OrderEventView {
  id: string;
  kind: string;
  fromStage: OrderStage | null;
  toStage: OrderStage | null;
  note: string | null;
  userName: string | null;
  createdAt: string;
}

export interface PaymentView {
  id: string;
  orderId: string;
  orderCode: string;
  vendorId: string;
  vendorName: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  note: string | null;
  recordedByName: string | null;
}

export interface ExpenseView {
  id: string;
  category: ExpenseCategory;
  orderId: string | null;
  orderCode: string | null;
  amount: number;
  spentOn: string;
  description: string | null;
  recordedByName: string | null;
}

export interface ReturnView {
  id: string;
  orderId: string;
  orderCode: string;
  vendorName: string;
  amount: number;
  items: string | null;
  reason: string;
  returnedOn: string;
  recordedByName: string | null;
}

/** A raw material supplier. `spent` is only sent to people who can view Finance. */
export interface SupplierView {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  gstin: string | null;
  supplies: string | null;
  notes: string | null;
  isActive: boolean;
  purchases: number;
  spent: number | null;
  lastPurchase: string | null;
}

export interface PurchaseView {
  id: string;
  supplierName: string;
  invoiceNo: string | null;
  purchasedOn: string;
  dueOn: string | null;
  amount: number;
  /** Still to be paid to the supplier. */
  outstanding: number;
  description: string | null;
  recordedByName: string | null;
  payments: { id: string; amount: number; method: PaymentMethod; reference: string | null; paidOn: string }[];
}

export interface OrderDetail extends OrderListItem {
  vendorCode: string;
  vendorIsWalkIn: boolean;
  vendorPaymentTerms: PaymentTerms;
  vendorPricingModel: PricingModel;
  customerPhone: string | null;
  pmName: string | null;
  pmPhone: string | null;
  measuredByType: MeasurerType | null;
  measuredBy: string | null;
  siteVisitDate: string | null;
  /** When the glass to be bought in was marked procured (null: still to buy, or nothing to buy). */
  glassProcuredAt: string | null;
  source: OrderSource;
  sourceDetail: string | null;
  notes: string | null;
  cancelReason: string | null;
  heldAt: string | null;
  deliveredAt: string | null;
  dueDate: string | null;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  gstPercent: number;
  gstAmount: number;
  pricing: Estimate | null;
  items: OrderItemView[];
  events: OrderEventView[];
  payments: PaymentView[];
  returns: ReturnView[];
  expenses: ExpenseView[];
  credited: number;
  balance: number;
  materials: MaterialUsage;
  createdByName: string | null;
  createdAt: string;
  /** The version the edit form started from; sent back on save to catch someone else's change. */
  updatedAt: string;
}

export interface OrderBoard {
  counts: Record<OrderStage, number>;
  onHold: number;
  overdueDelivery: number;
}

/** One order as the Orders overview cards list it. */
export interface OrderCardRow {
  id: string;
  code: string;
  /** The vendor, or the customer for a walk-in order. */
  name: string;
  stage: OrderStage;
  onHold: boolean;
  urgent: boolean;
  orderDate: string;
  expectedDelivery: string | null;
  /** Before GST. */
  value: number;
  paid: number;
  shutters: number;
  /** Days at the current stage. */
  waitingDays: number;
  /** Days past the expected delivery date, 0 when on time or already dispatched. */
  daysLate: number;
}

export interface OrderProductRow {
  orderType: string;
  orders: number;
  shutters: number;
  pre: number;
  production: number;
  dispatched: number;
  /** The open orders with this product; `shutters` counts only this product's. */
  list: { id: string; code: string; name: string; stage: OrderStage; shutters: number }[];
}

/** Everything the Orders overview draws. */
export interface OrderInsights {
  /** Placed in the last 7 days, newest first. */
  newOrders: { today: number; weekBefore: number; list: OrderCardRow[] };
  awaitingDwg: OrderCardRow[];
  awaitingEstimate: OrderCardRow[];
  productionQueue: OrderCardRow[];
  delayed: OrderCardRow[];
  urgent: OrderCardRow[];
  readyToDispatch: OrderCardRow[];
  /** Orders received (not cancelled) and how many of them aren't delivered yet. */
  received: { overall: { received: number; pending: number }; month: { received: number; pending: number } };
  /** Orders not delivered yet, per order type. */
  products: OrderProductRow[];
  phases: { pre: number; production: number; dispatched: number };
  stages: { stage: OrderStage; count: number }[];
  delivery: { onTrack: number; late: number; noDate: number };
  onHold: { id: string; code: string; vendorName: string; reason: string | null; daysHeld: number }[];
  waiting: { id: string; code: string; vendorName: string; stage: OrderStage; days: number; onHold: boolean }[];
  /** Active shutters by order type. */
  mix: { orderType: string; shutters: number }[];
  /** New orders per day, last 12 weeks (84 days, oldest first). */
  intake: { date: string; count: number }[];
}

// ---------- Finance ----------

export interface Receivable {
  orderId: string;
  orderCode: string;
  vendorId: string;
  vendorName: string;
  stage: OrderStage;
  total: number;
  paid: number;
  outstanding: number;
  deliveredAt: string | null;
  dueDate: string | null;
  daysOverdue: number;
}

export interface FinanceSummary {
  from: string;
  to: string;
  received: number;
  receivable: number;
  overdue: number;
  deliveredUnpaid: { count: number; amount: number };
  aging: { label: string; amount: number; count: number }[];
  expenses: { category: ExpenseCategory; amount: number }[];
  expenseTotal: number;
  returns: number;
  purchases: number;
  daily: { date: string; received: number; expenses: number }[];
  receivedByMethod: { method: PaymentMethod; amount: number }[];
}

/** What was spent this month so far and in the 3 months before, each up to the same day (oldest first). */
export interface FinanceSpending {
  months: { month: string; expenses: number; purchases: number }[];
}

export interface OrderOption {
  id: string;
  code: string;
  vendorName: string;
  customerName: string | null;
  total: number;
  outstanding: number;
}

// ---------- Inventory ----------

export interface InventoryVariantView {
  id: string;
  colour: string;
  stock: number;
  reorderLevel: number;
  unitCost: number | null;
  isActive: boolean;
  usedLast30: number;
  daysLeft: number | null;
  low: boolean;
}

export interface InventoryItemView {
  id: string;
  name: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  colourCount: number | null;
  notes: string | null;
  isActive: boolean;
  variants: InventoryVariantView[];
}

export interface InventoryUsage {
  months: string[];
  byCategory: { category: InventoryCategory; values: number[] }[];
  topItems: { itemId: string; name: string; unit: InventoryUnit; values: number[] }[];
}

export interface MovementView {
  id: string;
  variantId: string;
  itemName: string;
  colour: string;
  unit: InventoryUnit;
  kind: MovementKind;
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  orderCode: string | null;
  userName: string | null;
  movedOn: string;
  createdAt: string;
}

// ---------- Sales ----------

export interface SalesPoint {
  date: string;
  orders: number;
  value: number;
}

export interface SalesOverview {
  month: string;
  thisMonth: { orders: number; value: number };
  lastMonthToDate: { orders: number; value: number };
  daily: SalesPoint[];
  monthly: { month: string; orders: number; value: number }[];
  /** Each of the 3 months before, up to the same day of the month as `thisMonth`. */
  prevToDate: { month: string; orders: number; value: number }[];
}

/** Where open orders stand right now, and the selected month's orders as a funnel. */
export interface SalesPipeline {
  /** Orders waiting for the customer to confirm the estimate, longest waiting first. */
  estimates: { id: string; code: string; name: string; value: number; waitingDays: number }[];
  /** The month's orders by how far they have got. Each step counts the orders at or past it. */
  funnel: { newLeads: number; dwgConfirmed: number; estimateConfirmed: number; advanceReceived: number; delivered: number; cancelled: number };
  /** Vendors with 3+ orders in the last 90 days who are now well past their usual gap. */
  quietRegulars: { id: string; name: string; orders90: number; usualGap: number; daysSince: number; lastOrderDate: string }[];
}

export interface SalesRange {
  from: string;
  to: string;
  current: SalesPoint[];
  previous: SalesPoint[];
  totals: { orders: number; value: number };
  previousTotals: { orders: number; value: number };
}

/** One chosen day in the "compare days" view: totals and the orders placed that day. */
export interface SalesDay {
  date: string;
  orders: number;
  value: number;
  shutters: number;
  list: { id: string; code: string; vendorName: string; customerName: string | null; value: number }[];
}

export interface ProductStat {
  name: string;
  orders: number;
  shutters: number;
  sqft: number;
  value: number;
  lastSold: string | null;
}

export interface SalesProducts {
  orderTypes: ProductStat[];
  frameTypes: ProductStat[];
  glassTypes: ProductStat[];
  handleTypes: ProductStat[];
}

export interface SalesSources {
  sources: { source: OrderSource; orders: number; value: number; details: { detail: string; orders: number; value: number }[] }[];
}
