"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertTriangle, Copy, Eye, EyeOff, PackageSearch, Plus, Trash2, X } from "lucide-react";
import {
  defaultHingePosition,
  deliveryDays,
  HINGE_HOLE_OPTIONS,
  HINGE_POSITIONS,
  isDesignGlass,
  frameTypeFor,
  goesWith,
  isFtc,
  isFtcSliding,
  MAX_SECTIONS,
  MEASURER_LABELS,
  MEASURER_TYPES,
  hingeSpan,
  measureEdges,
  placeHinges,
  ORDER_CITIES,
  ORDER_SOURCES,
  profileHingeEligible,
  sizeIssues,
  SIZE_LIMITS,
  SOURCE_DETAILS,
  SOURCE_LABELS,
  STOCK_GLASS_MAX_MM,
  type Catalog,
  type Estimate,
  type MeasurerType,
  type OrderDetail,
  type OrderDraft,
  type OrderSource,
} from "@vawe/shared";
import { api, ApiFailure, newTicket } from "@/lib/client-api";
import { todayIST } from "@/lib/dates";
import { moneyExact, number } from "@/lib/format";
import { Alert, Button, Card, cx, Dialog, Field, Input, Select } from "../ui";
import { useUnsavedWarning } from "../unsaved-warning";
import { LeaveDialog, NotKept } from "../drafts";
import { DRAFTS, useKeptDraft, type KeptDraft } from "../kept-draft";
import { PictureField } from "./picture-field";
import { ShutterLive } from "./shutter-live";
import { HingeFields, type HingeDraft } from "./hinge-fields";
import { ShutterSketch } from "./shutter-sketch";

type VendorOption = { id: string; code: string; firmName: string; isWalkIn: boolean; pricingModel: string };

type ItemDraft = {
  key: number;
  orderType: string;
  frameType: string;
  frameColour: string;
  glassType: string;
  widthMm: string;
  heightMm: string;
  handlePosition: string;
  handleType: string;
  divider: string;
  hingeHoles: string;
  quantity: string;
  toughened: boolean;
  hasLock: boolean;
  hingePosition: string;
  profileHinge: boolean;
  hinge: HingeDraft;
  /** How an older order's hinges were measured; not asked any more. */
  hingeFrom: string;
  hingeMeasure: string;
  dividerFrom: string;
  dividerMeasure: string;
  sizeConfirmed: boolean;
  glassProcurement: boolean;
  sections: string[];
  measurementFileId: string | null;
  designFileId: string | null;
  glassFileId: string | null;
};

/** An order type picked in Order details, with the glass its items may use. Worked out from the items when an order is opened. */
type Category = { key: number; orderType: string; glass: string[] };

const NO_HINGES: HingeDraft = { start: "", end: "", between: [] };
const SLIDING_DIVIDERS = ["Top Only", "Bottom Only", "Top and Bottom", "Double Center Line", "No Divider"];
// A frame colour that means "no profile", so never a new item's first choice.
const NO_PROFILE = "No Profile Only Glass";
// Likewise, only used when someone picks it.
const NO_HANDLE = "No Handle";
/** The "Someone else" choice in the team member list. */
const OTHER = "__other";

const firstFrameType = (catalog: Catalog) => catalog.frameTypes.find((f) => f.isActive)?.name ?? "";

/** The item's handle and colour, or the first ones that go with its profile when they don't. */
function fitProfile(catalog: Catalog, it: Pick<ItemDraft, "orderType" | "frameType" | "frameColour" | "handleType">) {
  const ot = catalog.orderTypes.find((o) => o.name === it.orderType);
  if (!ot) return {};
  const profile = { orderType: ot.name, family: ot.family, frameType: it.frameType };
  const handles = ot.handleTypes.filter((h) => goesWith(profile, "handles", h.name));
  const colours = catalog.frameColours.filter((f) => goesWith(profile, "colours", f.name));
  return {
    handleType: handles.some((h) => h.name === it.handleType) ? it.handleType : ((handles.find((h) => h.isActive && h.name !== NO_HANDLE) ?? handles.find((h) => h.isActive))?.name ?? ""),
    frameColour: colours.some((f) => f.name === it.frameColour) ? it.frameColour : (colours.find((f) => f.isActive && f.name !== NO_PROFILE)?.name ?? ""),
  };
}

function blankItem(catalog: Catalog, key: number, from?: Partial<ItemDraft>): ItemDraft {
  const ot = catalog.orderTypes.find((o) => o.isActive)!;
  const colour = catalog.frameColours.find((f) => f.isActive && f.name !== NO_PROFILE)?.name ?? "";
  const item = {
    orderType: ot?.name ?? "",
    frameType: firstFrameType(catalog),
    frameColour: colour,
    glassType: "",
    widthMm: "",
    heightMm: "",
    handlePosition: "Right",
    handleType: ot?.handleTypes.find((h) => h.isActive)?.name ?? "",
    divider: "No Divider",
    hingeHoles: "4",
    quantity: "1",
    toughened: false,
    hasLock: false,
    hingePosition: defaultHingePosition("Right"),
    profileHinge: false,
    hinge: NO_HINGES,
    hingeFrom: "",
    hingeMeasure: "",
    dividerFrom: "",
    dividerMeasure: "",
    sizeConfirmed: false,
    glassProcurement: !!ot && isFtc(ot.name),
    sections: [],
    measurementFileId: null,
    designFileId: null,
    glassFileId: null,
    ...from,
    key,
  };
  const frameType = frameTypeFor(item.orderType, item.frameType);
  // A draft's or copied item's choices stay as they were; only a fresh item's are filled in.
  return { ...item, frameType, ...(from ? {} : fitProfile(catalog, { ...item, frameType })) };
}

/** What the size dialog or the glass dialog is asking about. */
type Ask = { kind: "size"; key: number; issues: string[] } | { kind: "glass"; key: number };

/** Edits `order`, or creates one: `kept` is then where the unsaved form is kept, with what it holds so far. */
const LIVE_KEY = "vawe-live-preview";

export function OrderForm({ catalog, vendors, staff, order, kept }: { catalog: Catalog; vendors: VendorOption[]; staff: string[]; order?: OrderDetail; kept?: KeptDraft<OrderDraft> }) {
  const draft = kept?.draft;
  const router = useRouter();
  const walkIn = vendors.find((v) => v.isWalkIn);
  const [vendorId, setVendorId] = useState(order?.vendorId ?? vendors.find((v) => v.id === draft?.vendorId)?.id ?? "");
  const [details, setDetails] = useState({
    customerName: order?.customerName ?? "",
    customerPhone: order?.customerPhone ?? "",
    projectName: order?.projectName ?? "",
    location: order?.location ?? "",
    pmName: order?.pmName ?? "",
    pmPhone: order?.pmPhone ?? "",
    measuredByType: (order?.measuredByType ?? "") as MeasurerType | "",
    measuredBy: order?.measuredBy ?? "",
    siteVisitDate: order?.siteVisitDate ?? "",
    source: (order?.source ?? "") as OrderSource | "",
    sourceDetail: order?.sourceDetail ?? "",
    orderDate: order?.orderDate ?? todayIST(),
    expectedDelivery: order?.expectedDelivery ?? "",
    notes: order?.notes ?? "",
    ...draft?.details,
    // A draft left on its first day is dated the day it's picked up again.
    ...(draft && !draft.details.orderDate ? { orderDate: todayIST() } : {}),
  });
  // The team member's name is typed when they aren't in the OMS.
  const [typeMeasurer, setTypeMeasurer] = useState(details.measuredByType === "vawe" && !!details.measuredBy && !staff.includes(details.measuredBy));
  // The name and site visit on an order saved before vendor / Vawe team was asked.
  const oldMeasurer = order && !order.measuredByType ? order.measuredBy : null;
  const oldSiteVisit = order && !order.measuredByType ? order.siteVisitDate : null;
  const [urgent, setUrgent] = useState(order?.urgent ?? draft?.urgent ?? false);
  // The items' live views, shown or hidden together. Remembered on this device.
  const [live, setLive] = useState(true);
  useEffect(() => {
    try {
      setLive(localStorage.getItem(LIVE_KEY) !== "0");
    } catch {
      /* storage blocked: start with them shown */
    }
  }, []);
  // Item keys (and the field ids built from them) must match between the server render and the
  // browser, so the first ones are their positions; later ones come from a per-form counter.
  const nextKey = useRef(Math.max(1000, ...[...(draft?.items ?? []), ...(draft?.categories ?? [])].map((x) => Number(x.key) + 1)));
  const newKey = () => nextKey.current++;
  const [items, setItems] = useState<ItemDraft[]>(() =>
    order
      ? order.items.map((i, n) => ({
          key: n + 1,
          orderType: i.orderType,
          frameType: frameTypeFor(i.orderType, i.frameType),
          frameColour: i.frameColour,
          glassType: i.glassType,
          widthMm: String(i.widthMm),
          heightMm: String(i.heightMm),
          handlePosition: i.handlePosition,
          handleType: i.handleType,
          divider: i.divider,
          hingeHoles: String(i.hingeHoles),
          quantity: String(i.quantity),
          toughened: i.toughened,
          hasLock: i.hasLock,
          hingePosition: i.hingePosition ?? defaultHingePosition(i.handlePosition),
          profileHinge: i.profileHinge ?? false,
          hinge: i.hingePoints
            ? {
                start: String(i.hingePoints[0]),
                end: String(hingeSpan(i.hingePosition ?? "", i.widthMm, i.heightMm) - i.hingePoints.at(-1)!),
                between: i.hingePoints.slice(1).map((p, n) => String(p - i.hingePoints![n]!)),
              }
            : NO_HINGES,
          hingeFrom: i.hingeFrom ?? "",
          hingeMeasure: i.hingeMeasure ?? "",
          dividerFrom: i.dividerFrom ?? "",
          dividerMeasure: i.dividerMeasure ?? "",
          sizeConfirmed: i.sizeConfirmed,
          glassProcurement: i.glassProcurement,
          sections: i.sections ?? [],
          measurementFileId: i.measurementFileId,
          designFileId: i.designFileId,
          glassFileId: i.glassFileId,
        }))
      : draft
        ? draft.items.map((i) => blankItem(catalog, Number(i.key), i as Partial<ItemDraft>))
        : [blankItem(catalog, 1)],
  );
  const [categories, setCategories] = useState<Category[]>(() =>
    draft?.categories ?? [...new Set(items.map((i) => i.orderType))].map((orderType, n) => ({
      key: n + 1,
      orderType,
      glass: [...new Set(items.filter((i) => i.orderType === orderType).flatMap((i) => [i.glassType, ...i.sections]))].filter(Boolean),
    })),
  );
  const [estimate, setEstimate] = useState<Estimate | null>(order?.pricing ?? null);
  const [estimating, setEstimating] = useState(false);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // A new order is created once, however many times Save is pressed after a dropped connection.
  const ticket = useRef(newTicket());
  const [ask, setAsk] = useState<Ask | null>(null);
  const unsaved = { vendorId, details: { ...details, orderDate: details.orderDate === todayIST() ? "" : details.orderDate }, urgent, categories, items };
  const isBlank =
    !vendorId && !urgent && Object.values(unsaved.details).every((v) => !v) && categories.length === 1 && !categories[0]!.glass.length && items.length === 1 && JSON.stringify(items[0]) === JSON.stringify(blankItem(catalog, items[0]!.key));
  const { failed: notKept, settled, go, leave } = useKeptDraft("order", { kept, value: unsaved, isBlank, busy });
  // A new order has its drafts instead.
  useUnsavedWarning({ vendorId, details, urgent, categories, items }, busy || !order);
  // Heights already asked about for glass, per item, so "Not now" isn't asked again for the same size.
  const glassAsked = useRef(new Set<string>());
  const lockedItems = !!order && !["design", "qa", "dwg_confirmation", "estimate_confirmation", "awaiting_payment"].includes(order.stage);

  const setD = (k: keyof typeof details, v: string) => setDetails((d) => ({ ...d, [k]: v }));
  const typeOf = (name: string) => catalog.orderTypes.find((o) => o.name === name);
  const glassOf = (name: string) => catalog.glassTypes.find((g) => g.name === name);

  // Walk-in and social-media orders are usually direct customers.
  useEffect(() => {
    if (!order && !vendorId && walkIn && (details.source === "direct_walkin" || details.source === "social_media")) setVendorId(walkIn.id);
  }, [details.source]); // eslint-disable-line react-hooks/exhaustive-deps

  function updateItem(key: number, patch: Partial<ItemDraft>) {
    setItems((list) =>
      list.map((it) => {
        if (it.key !== key) return it;
        const next = { ...it, ...patch };
        const ot = typeOf(next.orderType);
        // FTC Sliding has no frame type; the others need one again.
        if (patch.orderType) next.frameType = frameTypeFor(next.orderType, next.frameType || firstFrameType(catalog));
        // Handle types belong to the order type, and handles and colours to the profile.
        if (patch.orderType || patch.frameType) Object.assign(next, fitProfile(catalog, next));
        // The workbook's rules, applied as you type.
        if (["top", "bottom"].includes(next.handlePosition.toLowerCase())) next.divider = "No Divider";
        if (ot?.family === "sliding" && !SLIDING_DIVIDERS.includes(next.divider)) next.divider = "No Divider";
        // The client's shutter notes.
        if (patch.handlePosition) next.hingePosition = defaultHingePosition(next.handlePosition);
        // Hinges moved between a side and the top or bottom are measured along the other length.
        if (measureEdges(next.hingePosition)[0] !== measureEdges(it.hingePosition)[0]) Object.assign(next, { hinge: NO_HINGES, hingeFrom: "", hingeMeasure: "" });
        if (patch.orderType || patch.widthMm !== undefined || patch.heightMm !== undefined) next.sizeConfirmed = false;
        if (patch.orderType && ot) next.glassProcurement = isFtc(ot.name);
        // Sliding divisions come from the uploaded design, so the divider field is hidden: start it clear.
        if (patch.orderType && ot?.family === "sliding") next.divider = "No Divider";
        if (glassOf(next.glassType)?.glassGroup === "none") next.glassProcurement = false;
        if (patch.designFileId !== undefined) next.sections = patch.designFileId ? (it.sections.length ? it.sections : [next.glassType]) : [];
        return next;
      }),
    );
  }

  /** Keeps an item's glass (and its sections' inserts) to its category's: the only one there is filled in, otherwise it's left to choose. */
  function fitGlass(it: ItemDraft, glass: string[]) {
    const fit = (name: string) => (glass.includes(name) ? name : glass.length === 1 ? glass[0]! : "");
    return { glassType: fit(it.glassType), sections: it.sections.map(fit) };
  }

  function toggleGlass(c: Category, name: string) {
    const glass = c.glass.includes(name) ? c.glass.filter((g) => g !== name) : [...c.glass, name];
    setCategories((l) => l.map((x) => (x.key === c.key ? { ...x, glass } : x)));
    for (const it of items) if (it.orderType === c.orderType) updateItem(it.key, fitGlass(it, glass));
  }

  function changeCategory(c: Category, orderType: string) {
    setCategories((l) => l.map((x) => (x.key === c.key ? { ...x, orderType } : x)));
    for (const it of items) if (it.orderType === c.orderType) updateItem(it.key, { orderType });
  }

  /** Deletes a category with its items, asking first if anything was entered on them. */
  function deleteCategory(c: Category) {
    const own = items.filter((i) => i.orderType === c.orderType);
    const filled = own.some((i) => i.widthMm || i.heightMm || i.measurementFileId || i.designFileId || i.glassFileId);
    if (filled && !window.confirm(`Delete ${c.orderType} and its ${own.length === 1 ? "item" : `${own.length} items`}?`)) return;
    const rest = categories.filter((x) => x.key !== c.key);
    setCategories(rest);
    setItems((l) => l.filter((i) => i.orderType !== c.orderType));
    if (own.length === items.length) {
      const item = blankItem(catalog, newKey());
      setItems([item]);
      updateItem(item.key, { orderType: rest[0]!.orderType, ...fitGlass(item, rest[0]!.glass) });
    }
    setError(null);
  }

  async function startOver() {
    if (!window.confirm("Clear everything entered on this order?")) return;
    setBusy(true);
    try {
      await settled();
      await api("DELETE", `${DRAFTS.order.path}/${kept!.id}`);
      window.location.replace(DRAFTS.order.page);
    } catch (err) {
      setError({ message: err instanceof ApiFailure ? err.message : "Couldn't clear the order" });
      setBusy(false);
    }
  }

  /** A new item like the last one, or of the category that has none yet. */
  function showLive(on: boolean) {
    // Live views above the screen come and go too: keep the item being worked on where it is.
    const cards = [...document.querySelectorAll<HTMLElement>(".order-item")];
    const near = cards.find((c) => c.getBoundingClientRect().bottom > 120) ?? cards.at(-1);
    const top = near?.getBoundingClientRect().top ?? 0;
    flushSync(() => setLive(on));
    if (near) window.scrollBy({ top: near.getBoundingClientRect().top - top, behavior: "instant" });
    if (on) (near?.querySelector("[aria-label='Live view']") ?? document.querySelector("[aria-label='Live view']"))?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    try {
      localStorage.setItem(LIVE_KEY, on ? "1" : "0");
    } catch {
      /* not remembered, still works */
    }
  }

  function addItem() {
    const key = newKey();
    const last = items[items.length - 1];
    const item = blankItem(catalog, key, last ? { ...last, key: undefined, widthMm: "", heightMm: "", quantity: "1", sizeConfirmed: false, sections: [], measurementFileId: null, designFileId: null, glassFileId: null, hinge: NO_HINGES, hingeFrom: "", hingeMeasure: "", dividerMeasure: "" } : {});
    setItems((l) => [...l, item]);
    const empty = categories.find((c) => !items.some((i) => i.orderType === c.orderType));
    if (empty) updateItem(key, { orderType: empty.orderType, ...fitGlass(item, empty.glass) });
  }

  /** What's wrong between the categories, their glass and the items, if anything. */
  function categoryIssue(): { message: string; field: string } | null {
    for (const c of categories) {
      const field = `category.${c.key}`;
      const own = items.filter((i) => i.orderType === c.orderType);
      if (!c.glass.length) return { field, message: `Select at least one glass type for ${c.orderType}` };
      if (!own.length) return { field, message: `Add an item for ${c.orderType}, or remove the category` };
      const open = items.findIndex((i) => i.orderType === c.orderType && (!i.glassType || i.sections.includes("")));
      if (open >= 0) return { field: `items.${open}`, message: `Item ${open + 1}: choose the glass type${items[open]!.glassType ? " of every section" : ""}` };
      const unused = c.glass.find((g) => !own.some((i) => i.glassType === g || i.sections.includes(g)));
      if (unused) return { field, message: `No ${c.orderType} item uses ${unused}. Choose it on an item, or remove it` };
    }
    return null;
  }

  /** An item's hinge places once they're measured, and what's wrong with them, if anything. Nothing is wrong until the size is in. */
  function hingesOf(it: ItemDraft) {
    const holes = Number(it.hingeHoles);
    const span = hingeSpan(it.hingePosition, Number(it.widthMm), Number(it.heightMm));
    const mm = (v?: string) => (v ? Number(v) : null);
    const between = Array.from({ length: holes - 1 }, (_, i) => mm(it.hinge.between[i]));
    const placed = placeHinges(mm(it.hinge.start), mm(it.hinge.end), between, it.hingePosition, span);
    const typed = !!it.hinge.start || !!it.hinge.end || between.some((b) => b !== null);
    const profile = typeOf(it.orderType)?.family === "profile_shutter";
    // Optional with 2 hinges. An older order keeps its measurement as text until the hinges are entered.
    const asked = profile && span > 0 && (typed || (holes > 2 && !it.hingeMeasure));
    const good = profile && "points" in placed ? placed : null;
    return { holes, typed, points: good?.points ?? null, even: good?.between ?? null, issue: asked && "issue" in placed ? placed.issue : null };
  }

  /** After a size is entered: confirm sizes outside the limits, then offer to send glass taller than stock to procurement. */
  function checkItem(key: number, from: "size" | "glass" = "size") {
    const it = items.find((x) => x.key === key);
    const ot = it && typeOf(it.orderType);
    if (!it || !ot) return setAsk(null);
    const w = Number(it.widthMm);
    const h = Number(it.heightMm);
    if (!(w > 0 && h > 0)) return setAsk(null);
    const issues = sizeIssues(ot.family, w, h);
    if (from === "size" && issues.length && !it.sizeConfirmed) return setAsk({ kind: "size", key, issues });
    const asked = `${key}:${h}`;
    if (h > STOCK_GLASS_MAX_MM && !it.glassProcurement && glassOf(it.glassType)?.glassGroup !== "none" && !glassAsked.current.has(asked)) {
      glassAsked.current.add(asked);
      return setAsk({ kind: "glass", key });
    }
    setAsk(null);
  }

  // Live estimate, a moment after typing stops. Only the fields that change the price.
  const priced = useMemo(
    () => ({ vendorId, items: items.map((i) => ({ orderType: i.orderType, frameType: i.frameType, glassType: i.glassType, handleType: i.handleType, widthMm: i.widthMm, heightMm: i.heightMm, quantity: i.quantity })) }),
    [vendorId, items],
  );
  const pricedKey = JSON.stringify(priced);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current && order) {
      firstRun.current = false;
      return;
    }
    if (!vendorId || items.some((i) => !i.glassType)) return setEstimate(null);
    const t = setTimeout(async () => {
      setEstimating(true);
      try {
        setEstimate(await api<Estimate>("POST", "/v1/orders/estimate", priced));
      } catch {
        /* the form shows errors on save */
      } finally {
        setEstimating(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [pricedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault();
    const issue = categoryIssue();
    if (issue) {
      setError(issue);
      if (issue.field.startsWith("category.")) document.getElementById("category")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    const badHinges = lockedItems ? -1 : items.findIndex((it) => hingesOf(it).issue);
    if (badHinges >= 0) return setError({ field: `items.${badHinges}`, message: `Item ${badHinges + 1}: ${hingesOf(items[badHinges]!).issue}` });
    // A size outside the limits must be confirmed first (the API refuses it otherwise).
    for (const it of items) {
      const ot = typeOf(it.orderType);
      const issues = ot ? sizeIssues(ot.family, Number(it.widthMm), Number(it.heightMm)) : [];
      if (issues.length && !it.sizeConfirmed) return setAsk({ kind: "size", key: it.key, issues });
    }
    setBusy(true);
    setError(null);
    try {
      await settled();
      const body = { vendorId, ...details, urgent, items: items.map((it) => {
        const { key: _k, sections, hinge: _h, ...i } = it;
        return { ...i, sections: sections.length ? sections : null, hingePoints: hingesOf(it).points };
      }) };
      const saved = order ? await api<OrderDetail>("PATCH", `/v1/orders/${order.id}?expected=${encodeURIComponent(order.updatedAt)}`, body) : await api<OrderDetail>("POST", `/v1/orders?ticket=${ticket.current}&draft=${kept!.id}`, body);
      go(`/orders/${saved.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiFailure ? { message: err.message, field: err.body.field } : { message: "Couldn't save the order" });
      setBusy(false);
      // Errors not tied to an item show at the top of the form, out of sight from the Save button.
      if (!(err instanceof ApiFailure && err.body.field?.startsWith("items."))) window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const days = deliveryDays(items.map((i) => ({ orderType: i.orderType, family: typeOf(i.orderType)?.family ?? "profile_shutter", frameType: i.frameType, glassGroup: glassOf(i.glassType)?.glassGroup ?? "regular", glassType: i.glassType })));
  const deliveryHint = days === 3 ? "Blank: 3 working days after the order date" : "Blank: 10 working days after the order date (only 45 MM and 20 MM profile shutters with everyday glass take 3)";
  const shutters = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
  const sourceDetails = details.source ? SOURCE_DETAILS[details.source] : undefined;
  const itemError = (i: number) => (error?.field === `items.${i}` || error?.field?.startsWith(`items.${i}.`) ? error.message : null);
  const fieldError = (name: string) => (error?.field === name ? error.message : undefined);
  const vendor = vendors.find((v) => v.id === vendorId);
  const freeTypes = catalog.orderTypes.filter((o) => o.isActive && !categories.some((c) => c.orderType === o.name));
  const askItem = ask && items.find((i) => i.key === ask.key);
  const askIndex = ask ? items.findIndex((i) => i.key === ask.key) : -1;

  return (
    <form onSubmit={submit} noValidate className="grid gap-5 lg:grid-cols-[1fr_340px] lg:items-start">
      <div className="min-w-0 space-y-5">
        {notKept && <NotKept />}
        <LeaveDialog kind="order" leave={leave} />
        {error && !/^(items|category)\./.test(error.field ?? "") && <Alert>{error.message}</Alert>}

        {draft && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm">
            <p className="min-w-0 text-ink-2">This is your draft from earlier. It stays in Drafts until you save the order.</p>
            <Button type="button" variant="secondary" onClick={startOver} disabled={busy}>
              Start over
            </Button>
          </div>
        )}

        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold">Order details</h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Field label="Where did this order come from?" htmlFor="source" error={fieldError("source")}>
              <Select id="source" value={details.source} onChange={(e) => setDetails((d) => ({ ...d, source: e.target.value as OrderSource, sourceDetail: "" }))}>
                <option value="">Choose…</option>
                {ORDER_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            {sourceDetails ? (
              <Field label="Which one?" htmlFor="sourceDetail">
                <Select id="sourceDetail" value={details.sourceDetail} onChange={(e) => setD("sourceDetail", e.target.value)}>
                  <option value="">Choose…</option>
                  {sourceDetails.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div className="hidden sm:block" />
            )}
            <Field
              label="Vendor"
              htmlFor="vendorId"
              error={fieldError("vendorId")}
              hint={lockedItems ? "Can't change once production has started" : vendor && !vendor.isWalkIn ? `Vendor ID ${vendor.code} · their prices are used for the estimate` : "Their prices are used for the estimate"}
            >
              <Select id="vendorId" value={vendorId} onChange={(e) => setVendorId(e.target.value)} disabled={lockedItems}>
                <option value="">Choose a vendor…</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.isWalkIn ? v.firmName : `${v.firmName} (${v.code})`}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Order ID" htmlFor="orderCode">
              <Input id="orderCode" value={order?.code ?? ""} placeholder="Given when the order is saved" disabled />
            </Field>
            <Field label="Customer name" htmlFor="customerName" error={fieldError("customerName")}>
              <Input id="customerName" value={details.customerName} onChange={(e) => setD("customerName", e.target.value)} />
            </Field>
            <Field label="Project name" htmlFor="projectName" optional>
              <Input id="projectName" value={details.projectName} onChange={(e) => setD("projectName", e.target.value)} />
            </Field>
            <Field label="City" htmlFor="location" optional error={fieldError("location")}>
              <Select id="location" value={details.location} onChange={(e) => setD("location", e.target.value)}>
                <option value="">Choose…</option>
                {/* An older order keeps the location typed on it until another is picked. */}
                {order?.location && !ORDER_CITIES.some((c) => c === order.location) && <option>{order.location}</option>}
                {ORDER_CITIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Project manager" htmlFor="pmName" error={fieldError("pmName")}>
              <Input id="pmName" value={details.pmName} onChange={(e) => setD("pmName", e.target.value)} />
            </Field>
            <Field label="Project manager's number" htmlFor="pmPhone" optional error={fieldError("pmPhone")}>
              <Input id="pmPhone" type="tel" inputMode="tel" value={details.pmPhone} onChange={(e) => setD("pmPhone", e.target.value)} />
            </Field>
            <Field label="Measurement taken by" htmlFor="measuredByType" optional error={fieldError("measuredByType")}>
              <Select
                id="measuredByType"
                value={details.measuredByType}
                onChange={(e) => {
                  const type = e.target.value as MeasurerType | "";
                  setDetails((d) => ({ ...d, measuredByType: type, measuredBy: type ? "" : (oldMeasurer ?? "") }));
                  setTypeMeasurer(false);
                }}
              >
                <option value="">{oldMeasurer ?? "Choose…"}</option>
                {MEASURER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MEASURER_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            {details.measuredByType === "vawe" && (
              <Field label="Which team member?" htmlFor="measuredBy" error={fieldError("measuredBy")}>
                <Select
                  id="measuredBy"
                  value={typeMeasurer ? OTHER : details.measuredBy}
                  onChange={(e) => {
                    setTypeMeasurer(e.target.value === OTHER);
                    setD("measuredBy", e.target.value === OTHER ? "" : e.target.value);
                  }}
                >
                  <option value="">Choose…</option>
                  {[...new Set(staff)].map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                  <option value={OTHER}>Someone else (enter name)</option>
                </Select>
                {typeMeasurer && <Input className="mt-2" aria-label="Team member's name" placeholder="Enter their name" maxLength={120} value={details.measuredBy} onChange={(e) => setD("measuredBy", e.target.value)} />}
              </Field>
            )}
            {(details.measuredByType === "vawe" || (!details.measuredByType && oldSiteVisit)) && (
              <Field label="Site visit date" htmlFor="siteVisitDate" optional error={fieldError("siteVisitDate")}>
                <Input id="siteVisitDate" type="date" value={details.siteVisitDate} onChange={(e) => setD("siteVisitDate", e.target.value)} />
              </Field>
            )}
            <Field label="Order date" htmlFor="orderDate">
              <Input id="orderDate" type="date" value={details.orderDate} onChange={(e) => setD("orderDate", e.target.value)} />
            </Field>
            <Field label="Expected delivery" htmlFor="expectedDelivery" optional hint={deliveryHint}>
              <Input id="expectedDelivery" type="date" value={details.expectedDelivery} min={details.orderDate} onChange={(e) => setD("expectedDelivery", e.target.value)} />
            </Field>
            <label className="flex cursor-pointer items-start gap-3 sm:col-span-2">
              <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="mt-0.5 size-4.5 shrink-0 accent-brand" />
              <span className="text-sm">
                <span className="font-medium">Urgent order</span>
                <span className="block text-[13px] text-ink-3">Listed under Urgent orders on the Orders page until it's dispatched</span>
              </span>
            </label>
          </div>

          <fieldset id="category" disabled={lockedItems} className="mt-6 scroll-mt-20 border-t border-line pt-5">
            <h3 className="text-sm font-semibold">Category</h3>
            <p className="mt-0.5 text-[13px] text-ink-3">The order type and the glass it uses. The items below choose from these.</p>
            <div className="mt-4 space-y-4">
              {categories.map((c, n) => {
                const err = fieldError(`category.${c.key}`);
                return (
                  <div key={c.key} className={cx("rounded-xl border p-4", err ? "border-bad" : "border-line")}>
                    {categories.length > 1 && (
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <p className="text-[13px] font-medium text-ink-3">Category {n + 1}</p>
                        {!lockedItems && (
                          <button type="button" className="-my-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] font-medium text-ink-2 hover:bg-bad-soft hover:text-bad" aria-label={`Delete category ${n + 1}, ${c.orderType}`} onClick={() => deleteCategory(c)}>
                            <Trash2 size={15} /> Delete
                          </button>
                        )}
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Order type" htmlFor={`cat-${c.key}`}>
                        <Select id={`cat-${c.key}`} value={c.orderType} onChange={(e) => changeCategory(c, e.target.value)}>
                          {catalog.orderTypes
                            .filter((o) => o.name === c.orderType || freeTypes.includes(o))
                            .map((o) => (
                              <option key={o.id}>{o.name}</option>
                            ))}
                        </Select>
                      </Field>
                      <Field label="Glass used" htmlFor={`cat-glass-${c.key}`}>
                        {/* Each choice becomes a tag below, so the list goes back to its prompt. */}
                        <Select id={`cat-glass-${c.key}`} value="" onChange={(e) => toggleGlass(c, e.target.value)}>
                          <option value="">{c.glass.length ? "Add another glass…" : "Choose…"}</option>
                          {catalog.glassTypes
                            .filter((g) => g.isActive && !c.glass.includes(g.name))
                            .map((g) => (
                              <option key={g.id}>{g.name}</option>
                            ))}
                        </Select>
                      </Field>
                    </div>
                    {c.glass.length > 0 && (
                      <ul aria-label={`Glass used in ${c.orderType}`} className="mt-3 flex flex-wrap gap-2">
                        {c.glass.map((g) => (
                          <li key={g} className="flex items-center rounded-lg bg-surface-2 pl-3 text-sm">
                            {g}
                            <button type="button" className="rounded-lg p-2 text-ink-3 hover:text-bad disabled:hidden" aria-label={`Remove ${g}`} disabled={lockedItems} onClick={() => toggleGlass(c, g)}>
                              <X size={15} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {err && <p className="mt-2 text-[13px] text-bad">{err}</p>}
                  </div>
                );
              })}
            </div>
            {!lockedItems && freeTypes.length > 0 && (
              <Button type="button" variant="secondary" className="mt-4" onClick={() => setCategories((l) => [...l, { key: newKey(), orderType: freeTypes[0]!.name, glass: [] }])}>
                <Plus size={17} /> Add another category
              </Button>
            )}
          </fieldset>
        </Card>

        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            Items <span className="font-normal text-ink-3">· {items.length} item{items.length === 1 ? "" : "s"}, {shutters} shutter{shutters === 1 ? "" : "s"}</span>
          </h2>
        </div>
        {lockedItems && <Alert tone="warn">Production has started, so items are locked. Move the order back before production to change them.</Alert>}

        {items.map((it, index) => {
          const ot = typeOf(it.orderType);
          const sliding = ot?.family === "sliding";
          const handleLocksDivider = ["top", "bottom"].includes(it.handlePosition.toLowerCase());
          const dividers = catalog.dividers.filter((d) => (d.isActive || d.name === it.divider) && (!sliding || SLIDING_DIVIDERS.includes(d.name)));
          const opts = <T extends { name: string; isActive: boolean }>(list: T[], current: string) => list.filter((o) => o.isActive || o.name === current);
          const fits = <T extends { name: string }>(kind: "handles" | "colours", list: T[], current: string) =>
            ot ? list.filter((o) => o.name === current || goesWith({ orderType: ot.name, family: ot.family, frameType: it.frameType }, kind, o.name)) : list;
          const err = itemError(index);
          const usable = categories.find((c) => c.orderType === it.orderType)?.glass ?? [];
          const id = (k: string) => `${k}-${it.key}`;
          const yesNo = (k: "toughened" | "hasLock" | "profileHinge", label: string) => (
            <Field label={label} htmlFor={id(k)}>
              <Select id={id(k)} value={it[k] ? "yes" : "no"} onChange={(e) => updateItem(it.key, { [k]: e.target.value === "yes" } as Partial<ItemDraft>)}>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </Select>
            </Field>
          );
          const hasGlass = glassOf(it.glassType)?.glassGroup !== "none";
          const w = Number(it.widthMm);
          const h = Number(it.heightMm);
          const issues = ot && w > 0 && h > 0 ? sizeIssues(ot.family, w, h) : [];
          const limits = ot ? SIZE_LIMITS[ot.family] : null;
          const hinges = hingesOf(it);
          const hingeSide = it.handlePosition.toLowerCase();
          return (
            <Card key={it.key} className={cx("order-item animate-rise p-4 sm:p-5", err && "border-bad")}>
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="text-sm font-semibold">
                  Item {index + 1}
                  {ot && <span className="ml-2 font-normal text-ink-3">{sliding ? "Sliding shutter" : "Profile shutter"}</span>}
                </p>
                {!lockedItems && (
                  <div className="flex gap-1">
                    <button type="button" className="rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={`Duplicate item ${index + 1}`} onClick={() => setItems((l) => [...l.slice(0, index + 1), { ...it, key: newKey() }, ...l.slice(index + 1)])}>
                      <Copy size={16} />
                    </button>
                    {items.length > 1 && (
                      <button type="button" className="rounded-md p-2 text-ink-3 hover:bg-bad-soft hover:text-bad" aria-label={`Remove item ${index + 1}`} onClick={() => setItems((l) => l.filter((x) => x.key !== it.key))}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              {err && (
                <div className="mb-4">
                  <Alert>{err}</Alert>
                </div>
              )}
              <fieldset disabled={lockedItems} className="grid gap-4 2xl:grid-cols-[1fr_auto]">
                <div className="min-w-0 space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <Field label="Order type" htmlFor={id("ot")}>
                      <Select id={id("ot")} value={it.orderType} onChange={(e) => updateItem(it.key, { orderType: e.target.value, ...fitGlass(it, categories.find((c) => c.orderType === e.target.value)?.glass ?? []) })}>
                        {categories.map((c) => (
                          <option key={c.key}>{c.orderType}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={sliding ? "Frame type" : "Profile type"} htmlFor={id("ft")}>
                      <Select id={id("ft")} value={it.frameType} disabled={isFtcSliding(it.orderType)} onChange={(e) => updateItem(it.key, { frameType: e.target.value })}>
                        {!it.frameType && <option value="" />}
                        {opts(catalog.frameTypes, it.frameType).map((o) => (
                          <option key={o.id}>{o.name}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={sliding ? "Frame colour" : "Profile colour"} htmlFor={id("fc")}>
                      <Select id={id("fc")} value={it.frameColour} onChange={(e) => updateItem(it.key, { frameColour: e.target.value })}>
                        {opts(fits("colours", catalog.frameColours, it.frameColour), it.frameColour).map((o) => (
                          <option key={o.id}>{o.name}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={sliding ? "Glass / insert" : "Glass type"} htmlFor={id("gt")} hint={usable.length ? undefined : "Choose the glass under Category first"}>
                      <Select id={id("gt")} value={it.glassType} onChange={(e) => updateItem(it.key, { glassType: e.target.value })}>
                        {!it.glassType && <option value="">Choose…</option>}
                        {usable.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Height (mm)" htmlFor={id("h")}>
                      <Input id={id("h")} type="number" inputMode="numeric" min={50} value={it.heightMm} onChange={(e) => updateItem(it.key, { heightMm: e.target.value })} onBlur={() => checkItem(it.key)} placeholder="e.g. 2100" />
                    </Field>
                    <Field label="Width (mm)" htmlFor={id("w")}>
                      <Input id={id("w")} type="number" inputMode="numeric" min={50} value={it.widthMm} onChange={(e) => updateItem(it.key, { widthMm: e.target.value })} onBlur={() => checkItem(it.key)} placeholder={sliding ? "600 to 1200" : "Up to 600"} />
                    </Field>
                    <Field label="Handle" htmlFor={id("hp")}>
                      <Select id={id("hp")} value={it.handlePosition} onChange={(e) => updateItem(it.key, { handlePosition: e.target.value })}>
                        {opts(catalog.handlePositions, it.handlePosition).map((o) => (
                          <option key={o.id}>{o.name}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Handle type" htmlFor={id("ht")}>
                      <Select id={id("ht")} value={it.handleType} onChange={(e) => updateItem(it.key, { handleType: e.target.value })}>
                        {opts(fits("handles", ot?.handleTypes ?? [], it.handleType), it.handleType).map((o) => (
                          <option key={o.id}>{o.name}</option>
                        ))}
                      </Select>
                    </Field>
                    {sliding ? (
                      yesNo("hasLock", "Lock")
                    ) : (
                      <>
                        <Field label="Divider" htmlFor={id("dv")} hint={handleLocksDivider ? "No divider with a top/bottom handle" : undefined}>
                          <Select id={id("dv")} value={it.divider} onChange={(e) => updateItem(it.key, { divider: e.target.value })} disabled={handleLocksDivider}>
                            {dividers.map((o) => (
                              <option key={o.id}>{o.name}</option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Hinge holes" htmlFor={id("hh")}>
                          <Select id={id("hh")} value={it.hingeHoles} onChange={(e) => updateItem(it.key, { hingeHoles: e.target.value })}>
                            {HINGE_HOLE_OPTIONS.map((n) => (
                              <option key={n}>{n}</option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Hinge position" htmlFor={id("hgp")}>
                          <Select id={id("hgp")} value={it.hingePosition} onChange={(e) => updateItem(it.key, { hingePosition: e.target.value })}>
                            {HINGE_POSITIONS.filter((p) => p.toLowerCase() !== hingeSide || p === it.hingePosition).map((p) => (
                              <option key={p}>{p}</option>
                            ))}
                          </Select>
                        </Field>
                        {profileHingeEligible(it.frameType) && yesNo("profileHinge", "Profile hinge required")}
                      </>
                    )}
                    {hasGlass && yesNo("toughened", "Toughened")}
                    <Field label={sliding ? "No. of sliders" : "No. of shutters"} htmlFor={id("q")}>
                      <Input id={id("q")} type="number" inputMode="numeric" min={1} value={it.quantity} onChange={(e) => updateItem(it.key, { quantity: e.target.value })} />
                    </Field>
                    {estimate?.itemAmounts[index] !== undefined && (
                      <div className="flex flex-col justify-end pb-2 text-right">
                        <p className="text-[12px] text-ink-3">{number(estimate.itemSqft[index] ?? 0, 2)} sq ft</p>
                        <p className="font-semibold tabular-nums">{moneyExact(estimate.itemAmounts[index])}</p>
                      </div>
                    )}
                  </div>

                  {issues.length > 0 && it.sizeConfirmed && (
                    <p className="flex gap-1.5 text-[13px] text-warn">
                      <AlertTriangle size={15} className="mt-0.5 shrink-0" /> Outside the usual size ({issues.join(", ")}), confirmed.
                    </p>
                  )}

                  {!sliding && (
                    <div className="space-y-3 rounded-xl bg-surface-2/60 p-3">
                      <div>
                        <p className="text-sm font-medium">
                          Hinge measurements (mm){hinges.holes === 2 && <span className="font-normal text-ink-3"> (optional)</span>}
                        </p>
                        {hinges.even && it.hinge.between.filter(Boolean).length < hinges.holes - 1 && <p className="text-[13px] text-ink-3">Numbers in grey are spaced evenly. Type over any that are different.</p>}
                        {it.hingeMeasure && !hinges.typed && (
                          <p className="text-[13px] text-warn">
                            Entered before: {it.hingeMeasure}
                            {it.hingeFrom && ` from ${it.hingeFrom.toLowerCase()}`}
                          </p>
                        )}
                      </div>
                      <HingeFields id={id} value={it.hinge} holes={hinges.holes} hingePosition={it.hingePosition} even={hinges.even} onChange={(hinge) => updateItem(it.key, { hinge })} />
                      {it.hinge.start && it.hinge.end && hinges.issue && <p className="text-[13px] text-bad first-letter:uppercase">{hinges.issue}</p>}
                    </div>
                  )}
                  {!sliding && it.divider !== "No Divider" && (
                    <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-2/60 p-3 sm:grid-cols-4">
                      <Field label="Divider measured from" htmlFor={id("df")}>
                        <Select id={id("df")} value={it.dividerFrom} onChange={(e) => updateItem(it.key, { dividerFrom: e.target.value })}>
                          <option value="">Choose…</option>
                          <option>Top</option>
                          <option>Bottom</option>
                        </Select>
                      </Field>
                      <Field label="Divider measurement (mm)" htmlFor={id("dm")}>
                        <Input id={id("dm")} value={it.dividerMeasure} onChange={(e) => updateItem(it.key, { dividerMeasure: e.target.value })} placeholder="e.g. 450" />
                      </Field>
                    </div>
                  )}

                  {(sliding || isDesignGlass(it.glassType)) && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      {sliding && <PictureField id={id("mi")} label="Measurement picture" fileId={it.measurementFileId} disabled={lockedItems} onChange={(f) => updateItem(it.key, { measurementFileId: f })} />}
                      {sliding && <PictureField id={id("di")} label="Design" fileId={it.designFileId} disabled={lockedItems} onChange={(f) => updateItem(it.key, { designFileId: f })} />}
                      {isDesignGlass(it.glassType) && <PictureField id={id("gi")} label="Glass design picture" fileId={it.glassFileId} disabled={lockedItems} onChange={(f) => updateItem(it.key, { glassFileId: f })} />}
                    </div>
                  )}

                  {/* Sliding: the divisions come from the design; each numbered section gets its insert material. */}
                  {sliding && it.designFileId && (
                    <div className="rounded-xl bg-surface-2/60 p-3">
                      <div className="flex flex-wrap items-end gap-3">
                        <Field label="Sections in the design" htmlFor={id("sc")}>
                          <Select
                            id={id("sc")}
                            value={String(it.sections.length || 1)}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              updateItem(it.key, { sections: Array.from({ length: n }, (_, i) => it.sections[i] ?? it.glassType) });
                            }}
                          >
                            {Array.from({ length: MAX_SECTIONS }, (_, i) => (
                              <option key={i + 1}>{i + 1}</option>
                            ))}
                          </Select>
                        </Field>
                        <p className="pb-2.5 text-[13px] text-ink-3">Number the sections on the design left to right, top to bottom.</p>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {it.sections.map((s, n) => (
                          <Field key={n} label={`Section ${n + 1} insert`} htmlFor={id(`s${n}`)}>
                            <Select id={id(`s${n}`)} value={s} onChange={(e) => updateItem(it.key, { sections: it.sections.map((x, k) => (k === n ? e.target.value : x)) })}>
                              {!s && <option value="">Choose…</option>}
                              {usable.map((g) => (
                                <option key={g}>{g}</option>
                              ))}
                            </Select>
                          </Field>
                        ))}
                      </div>
                    </div>
                  )}

                  {hasGlass && (
                    <label className="flex cursor-pointer items-start gap-3">
                      <input type="checkbox" checked={it.glassProcurement} onChange={(e) => updateItem(it.key, { glassProcurement: e.target.checked })} className="mt-0.5 size-4.5 shrink-0 accent-brand" />
                      <span className="text-sm">
                        <span className="font-medium">Glass to be procured</span>
                        <span className="block text-[13px] text-ink-3">
                          {sliding && isFtc(it.orderType) ? "Most FTC glass is bought in. " : ""}Procurement is told when the order is saved.
                        </span>
                      </span>
                    </label>
                  )}
                  {limits && !it.widthMm && !it.heightMm && (
                    <p className="text-[12.5px] text-ink-3">
                      Usual size: {limits.minW ? `${limits.minW} to ` : "up to "}
                      {limits.maxW} mm wide, up to {limits.maxH} mm high.
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-center rounded-xl bg-surface-2/60 p-2 2xl:w-56">
                  {w > 0 && h > 0 && ot ? (
                    // White paper fills the panel; the drawing grows to fit it (the grid row sets the height on wide screens).
                    <div className="relative h-80 w-full self-stretch rounded-lg bg-white 2xl:h-auto">
                      <div className="absolute inset-2">
                        <ShutterSketch item={{ family: ot.family, widthMm: w, heightMm: h, handlePosition: it.handlePosition, handleType: it.handleType, divider: it.divider, hingeHoles: Number(it.hingeHoles), quantity: Number(it.quantity) || 1, hingePosition: it.hingePosition, hingePoints: hinges.points }} fill />
                      </div>
                    </div>
                  ) : (
                    <p className="p-6 text-center text-[13px] text-ink-3">Enter the width and height to see the drawing</p>
                  )}
                </div>
              </fieldset>
              {live && w > 0 && h > 0 && ot && it.glassType && (
                <ShutterLive onHide={() => showLive(false)} item={{ family: ot.family, frameType: it.frameType, frameColour: it.frameColour, glassType: it.glassType, widthMm: w, heightMm: h, handlePosition: it.handlePosition, handleType: it.handleType, divider: it.divider, hingeHoles: Number(it.hingeHoles), quantity: Number(it.quantity) || 1, hingePosition: sliding ? null : it.hingePosition, hingePoints: hinges.points }} />
              )}
            </Card>
          );
        })}

        {!lockedItems && (
          <Button
            type="button"
            variant="secondary"
            className="w-full border-dashed"
            onClick={addItem}
          >
            <Plus size={17} /> Add item
          </Button>
        )}

        <Card className="p-5 sm:p-6">
          <Field label="Notes" htmlFor="notes" optional>
            <textarea id="notes" rows={3} value={details.notes} onChange={(e) => setD("notes", e.target.value)} className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-[15px] focus:border-brand focus:ring-3 focus:ring-brand/15 focus:outline-none" />
          </Field>
        </Card>

        {/* One column: the switch floats at the bottom of the screen. Wide screens have it under the estimate. */}
        <div className="pointer-events-none sticky bottom-4 z-20 flex justify-end lg:hidden">
          <LiveSwitch on={live} onChange={showLive} className="pointer-events-auto flex rounded-full pr-2.5 pl-3.5 shadow-lg" />
        </div>
      </div>

      {/* Never taller than the screen: a long breakdown scrolls, the total, Save and the switch stay in view. */}
      <aside className="lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col">
        <Card className="flex min-h-0 flex-col p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Estimate</h2>
            {estimating && <span className="text-[12px] text-ink-3">Updating…</span>}
          </div>
          {!vendorId ? (
            <p className="mt-3 text-sm text-ink-3">Choose a vendor to see the price.</p>
          ) : !estimate || estimate.groups.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">Choose the glass and fill in an item's size to see the price.</p>
          ) : (
            <div className={cx("mt-3 flex min-h-0 flex-col gap-3 transition-opacity", estimating && "opacity-60")}>
              <ul aria-label="Price breakdown" tabIndex={0} className="min-h-24 space-y-3 tabular-nums lg:-mr-3 lg:overflow-y-auto lg:pr-3">
                {estimate.groups.map((g) => (
                  <li key={g.key} className="text-[12.5px]">
                    <p className="flex flex-wrap justify-between gap-x-3 text-[13px] font-semibold">
                      <span>{[g.frameType, g.glassType].filter(Boolean).join(" · ")}</span>
                      <span className="ml-auto">{moneyExact(g.amount)}</span>
                    </p>
                    <p className="text-[12px] text-ink-3">
                      {[`${g.shutters} ${g.shutters === 1 ? "shutter" : "shutters"}`, `${number(g.sqft, 2)} sq ft`, g.handleType].filter(Boolean).join(" · ")}
                    </p>
                    {/* The sum wraps when it's long: nothing is ever cut off. */}
                    {g.lines.map((l) => (
                      <p key={l.label} className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-ink-2">
                        <span>
                          {lineName(l)}: <span className="whitespace-nowrap">{number(l.quantity, 2)} {l.unit} × ₹{number(l.rate, 2)}</span>
                        </span>
                        <span className="ml-auto text-ink">{moneyExact(l.amount)}</span>
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
              <dl className="shrink-0 space-y-1 border-t border-line pt-3 text-sm tabular-nums">
                <Row label="Subtotal" value={moneyExact(estimate.subtotal)} />
                {estimate.discountAmount > 0 && <Row label={`Discount ${estimate.discountPercent}%`} value={`− ${moneyExact(estimate.discountAmount)}`} />}
                <Row label={`GST ${estimate.gstPercent}%`} value={moneyExact(estimate.gstAmount)} />
                <div className="flex justify-between pt-1 text-base font-semibold">
                  <dt>Total</dt>
                  <dd>{moneyExact(estimate.total)}</dd>
                </div>
              </dl>
              {estimate.warnings.map((w) => (
                <p key={w} className="flex gap-1.5 text-[12.5px] text-warn">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {w}
                </p>
              ))}
            </div>
          )}
          <Button type="submit" className="mt-4 w-full shrink-0" size="lg" loading={busy} disabled={!vendorId || !details.source}>
            {order ? "Save changes" : "Create order"}
          </Button>
          <p className="mt-2 text-center text-[12px] text-ink-3">
            1 sq ft is added per group of matching items.{estimate?.groups.some((g) => g.family === "sliding") && " Sliding sections are priced at the main glass / insert."}
          </p>
        </Card>
        <LiveSwitch on={live} onChange={showLive} className="mt-3 hidden w-full shrink-0 justify-between rounded-xl px-4 lg:flex" />
      </aside>

      <Dialog
        open={ask?.kind === "size"}
        // The dialog's close event comes after the next question may already be open: only clear its own.
        onClose={() => setAsk((a) => (a?.kind === "size" ? null : a))}
        title={`Item ${askIndex + 1}: outside the usual size`}
        description={ask?.kind === "size" && askItem ? `${askItem.widthMm} × ${askItem.heightMm} mm is ${ask.issues.join(" and ")}. Is the size right?` : undefined}
      >
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setAsk(null);
              document.getElementById(`w-${ask?.key}`)?.focus();
            }}
          >
            Change the size
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (!ask) return;
              const key = ask.key;
              updateItem(key, { sizeConfirmed: true });
              setAsk(null);
              // Then the glass question, if the glass is taller than stock.
              setTimeout(() => checkItem(key, "glass"), 0);
            }}
          >
            Yes, the size is right
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={ask?.kind === "glass"}
        onClose={() => setAsk((a) => (a?.kind === "glass" ? null : a))}
        title="Glass taller than 8 ft"
        description={`Stock glass is only 8 × 4 ft or 8 × 6 ft, so ${askItem?.heightMm ?? ""} mm glass has to be bought in.`}
      >
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setAsk(null)}>
            Not now
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (ask) updateItem(ask.key, { glassProcurement: true });
              setAsk(null);
            }}
          >
            <PackageSearch size={16} /> Push to procurement
          </Button>
        </div>
      </Dialog>
    </form>
  );
}

/** A price line's short name: the group's heading already says which frame and glass. */
const lineName = (l: Estimate["groups"][number]["lines"][number]) => (l.unit === "r ft" ? "Profile" : l.unit === "shutters" ? "Making charge" : l.label.startsWith("Glass") ? "Glass" : "Shutter");

function LiveSwitch({ on, onChange, className }: { on: boolean; onChange: (on: boolean) => void; className: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cx("h-10 items-center gap-2 border border-line bg-surface text-[13px] font-medium hover:bg-surface-2", className)}
    >
      <span className="flex items-center gap-2">
        {on ? <Eye size={16} /> : <EyeOff size={16} className="text-ink-3" />} Live preview
      </span>
      <span aria-hidden className={cx("inline-flex h-5 w-9 items-center rounded-full transition-colors", on ? "bg-solid" : "bg-ink-3/40")}>
        <span className={cx("size-4 rounded-full bg-surface shadow transition-transform", on ? "translate-x-4.5" : "translate-x-0.5")} />
      </span>
    </button>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-ink-2">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
