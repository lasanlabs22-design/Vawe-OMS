import { hingeSpan, type OrderFamily } from "@vawe/shared";

// The DWG drawing of one item, drawn the way the workbook's macros draw it (modShapes and
// modWorkSheet in "Vawe - DWG File.xlsm"). Units are Excel points; `scale` turns them into px.
// One change from the workbook, asked for by the user: the box takes the item's real W:H shape
// (the workbook's boxes are fixed sizes). Its longest side is the workbook's: 300 pt for a profile
// shutter, 200 pt for a sliding box. Everything else follows the macros:
//   profile shutter  a 5 pt handle bar on the handle side; hinge circles centred on the opposite
//                    edge (first 30 in, last 40 in, the rest evenly between); divider lines at the
//                    macros' offsets; "Qty n" inside only when there is no divider. Hinges with
//                    measurements sit at their real places, with the distances written beside them
//   other types      one box with a centre line for each shutter, three to a row; dividers only
// `dwgLayout` holds that geometry; the order form's live view (shutter-live.tsx) draws from it too.

export interface SketchItem {
  family: OrderFamily;
  widthMm: number;
  heightMm: number;
  handlePosition: string;
  handleType: string;
  divider: string;
  hingeHoles: number;
  quantity: number;
  /** Left, Right, Top or Bottom. Missing on older items: then across from the handle, as the workbook draws it. */
  hingePosition?: string | null;
  /** Each hinge's distance in mm from the top (or left), once all are entered. */
  hingePoints?: number[] | null;
}

export type Line = { x1: number; y1: number; x2: number; y2: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Edge = "left" | "right" | "top" | "bottom";

/** One box of the drawing, at (x, y) in the layout. Its divider lines are relative to the box. */
export interface DwgBox {
  x: number;
  y: number;
  w: number;
  h: number;
  lines: Line[];
  centreLine: boolean;
}

/** The whole drawing in points. Handle and holes belong to the single profile-shutter box. */
export interface DwgLayout {
  width: number;
  height: number;
  boxes: DwgBox[];
  handle: Rect | null;
  holes: { cx: number; cy: number }[];
  hingeEdge: Edge | null;
}

const INK = "#000";
const PAPER = "#fff";
const STROKE = 3;
const FONT = "'Aptos Narrow', Calibri, 'Arial Narrow', Arial, sans-serif";
const PAD = 9; // room for the hinge circles and handle bar outside the box
export const DWG_GAP = 30; // between shutters of a sliding item

// The box in points: the real W:H, longest side `long`. Very thin items keep each side at least
// 60 pt, room for the W/H labels and two hinge circles.
const MIN_SIDE = 60;
function boxSize(item: SketchItem, long: number) {
  const W = Math.max(1, item.widthMm || 1);
  const H = Math.max(1, item.heightMm || 1);
  const s = long / Math.max(W, H);
  return { w: Math.max(MIN_SIDE, Math.round(W * s)), h: Math.max(MIN_SIDE, Math.round(H * s)) };
}

// DrawLines: the divider lines of a box at (x, y), w by h.
function dividerLines(divider: string, x: number, y: number, w: number, h: number): Line[] {
  const d = divider.toLowerCase();
  const out: Line[] = [];
  if (d.includes("no divider")) return out;
  const across = (yy: number) => out.push({ x1: x, y1: yy, x2: x + w, y2: yy });
  const mid = y + h / 2;
  if (d.includes("top")) across(y + 45);
  if (d.includes("bottom")) across(y + h - 45);
  if (d.includes("single center") || d.includes("double center")) {
    across(mid - 20);
    if (d.includes("double center")) across(mid + 20);
  }
  const check = /(single|double|triple) check/.exec(d);
  if (check) {
    const rows = check[1] === "single" ? [-20, 20] : check[1] === "double" ? [-20, -5, 20] : [-20, -5, 10, 20];
    rows.forEach((o) => across(mid + o));
    const cols = d.includes("2 row") ? 2 : d.includes("3 row") ? 3 : d.includes("4 row") ? 4 : 0;
    for (let i = 1; i < cols; i++) {
      const xx = x + Math.round((w / cols) * i);
      out.push({ x1: xx, y1: mid - 20, x2: xx, y2: mid + 20 });
    }
  }
  return out;
}

/** The drawing's geometry, box origin at (0, 0). */
export function dwgLayout(item: SketchItem): DwgLayout {
  if (item.family === "sliding") {
    // NPSDrawRectangle, once per shutter.
    const count = Math.max(1, item.quantity || 1);
    const perRow = Math.min(count, 3);
    const rows = Math.ceil(count / 3);
    const { w, h } = boxSize(item, 200);
    const lines = dividerLines(item.divider, 0, 0, w, h);
    return {
      width: perRow * w + (perRow - 1) * DWG_GAP,
      height: rows * h + (rows - 1) * DWG_GAP,
      boxes: Array.from({ length: count }, (_, i) => ({ x: (i % 3) * (w + DWG_GAP), y: Math.floor(i / 3) * (h + DWG_GAP), w, h, lines, centreLine: true })),
      handle: null,
      holes: [],
      hingeEdge: null,
    };
  }

  // Profile shutter: DrawRectangle, DrawSecondRectangle, DrawCircles, DrawLines.
  const pos = item.handlePosition.toLowerCase();
  const n = Math.max(2, Math.min(Math.round(item.hingeHoles) || 2, 6));
  const { w, h } = boxSize(item, 300);

  let handle: Rect | null = null;
  if (!/no handle/i.test(item.handleType)) {
    if (pos === "right") handle = { x: w, y: 0, width: 5, height: h };
    else if (pos === "left") handle = { x: -6, y: 0, width: 5, height: h };
    else if (pos === "top") handle = { x: 0, y: -5, width: w, height: 5 };
    else if (pos === "bottom") handle = { x: 0, y: h, width: w, height: 5 };
    else if (pos.startsWith("only bottom")) handle = { x: 0, y: h, width: w, height: 5 };
  }

  // Circles 10 across: the first 30 in from the start, the last 40 (30 plus its size) in from the
  // end, the middle ones (len - 60) / (n - 1) apart counted from the first.
  const along = (len: number, i: number) => (i === 0 ? 30 : i === n - 1 ? len - 40 : 30 + i * Math.round((len - 60) / (n - 1)));
  const chosen = item.hingePosition?.toLowerCase();
  const hingeEdge: Edge | null =
    chosen === "left" || chosen === "right" || chosen === "top" || chosen === "bottom"
      ? chosen
      : pos === "right" || pos === "only bottom right"
        ? "left"
        : pos === "left" || pos === "only bottom left"
          ? "right"
          : pos === "top"
            ? "bottom"
            : pos === "bottom"
              ? "top"
              : null;
  const points = item.hingePoints?.length === n ? item.hingePoints : null;
  const place = (len: number, i: number) => (points ? (points[i]! / hingeSpan(hingeEdge ?? "", item.widthMm, item.heightMm)) * len : along(len, i) + 5);
  const holes: { cx: number; cy: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (hingeEdge === "left") holes.push({ cx: 0, cy: place(h, i) });
    else if (hingeEdge === "right") holes.push({ cx: w, cy: place(h, i) });
    else if (hingeEdge === "bottom") holes.push({ cx: place(w, i), cy: h });
    else if (hingeEdge === "top") holes.push({ cx: place(w, i), cy: 0 });
  }

  return { width: w, height: h, boxes: [{ x: 0, y: 0, w, h, lines: dividerLines(item.divider, 0, 0, w, h), centreLine: false }], handle, holes, hingeEdge };
}

const labelText = { fill: INK, fontFamily: FONT, fontWeight: 700, textAnchor: "middle", dominantBaseline: "central" } as const;

// W, H and Qty are 24 pt, not the workbook's 10 pt: the client could not read them. A box too narrow
// or too low for that gets smaller labels, so they never cover its outline. CHAR is a bold digit's
// width in em, to size the box behind each label.
const LABEL_FONT = 24;
const CHAR = 0.56;
const EDGE = 4; // between a label and the outline

type Label = { text: string; cx: number; cy: number; font: number; width: number; height: number };

/** A label as big as fits in `room` along the text and `high` across it. */
function fitLabel(text: string, room: number, high = LABEL_FONT + 6): Omit<Label, "cx" | "cy"> {
  const font = Math.min(LABEL_FONT, high - 6, (room - 6) / (text.length * CHAR));
  return { text, font, width: Math.min(room, text.length * CHAR * font + 8), height: font + 6 };
}

/**
 * Where the labels of a w by h box go: W at the top, centred or from `wLeft`; H turned on the left
 * side, below W, or halfway down when the divider has a top line or the box is too low; Qty in the middle.
 */
function placeLabels(item: SketchItem, w: number, h: number, qtyText: string | null, wLeft?: number, holes: DwgLayout["holes"] = []): { w: Label; h: Label; qty: Label | null } {
  const sliding = item.family === "sliding";
  // W and Qty share the height of a low box.
  const high = qtyText ? Math.min(LABEL_FONT + 6, (h - 12) / 2) : LABEL_FONT + 6;
  // A hinge circle beside W takes some of its room.
  const inset = (x: number) => (holes.some((c) => c.cx === x && c.cy < high + 2) ? 10 : EDGE);
  const W = fitLabel(`W-${item.widthMm}`, w - inset(0) - inset(w), high);
  const wBottom = 5 + W.height;

  const Q = qtyText ? fitLabel(qtyText, w - EDGE * 2, high) : null;
  const qty = Q && { ...Q, cx: w / 2, cy: h / 2 - Q.height / 2 > wBottom + 2 ? h / 2 : h - 5 - Q.height / 2 };

  // In a sliding box H stays left of the centre line; otherwise it's clear of the hinge circles on the left edge.
  const hHigh = sliding ? Math.min(LABEL_FONT + 6, w / 2 - 6) : LABEL_FONT + 6;
  const hCx = sliding ? Math.min(23, w / 4) : 23;
  const hText = `H-${item.heightMm}`;
  const narrow = w < h;
  const below = (narrow && qty ? qty.cy - qty.height / 2 : h) - 5 - (wBottom + 5);
  const halfway = /top/i.test(item.divider) || (!narrow && fitLabel(hText, h, hHigh).width > below);
  const H = fitLabel(hText, halfway ? h - 10 : below, hHigh);
  const hCy = halfway ? h / 2 : wBottom + 5 + H.width / 2;

  // W moves right of H when they're side by side, and left when it would cross the outline.
  const beside = hCy - H.width / 2 < wBottom ? hCx + H.height / 2 + 2 : inset(0);
  const wX = Math.min(Math.max(wLeft ?? (w - W.width) / 2, beside), w - inset(w) - W.width);
  return { w: { ...W, cx: wX + W.width / 2, cy: 5 + W.height / 2 }, h: { ...H, cx: hCx, cy: hCy }, qty };
}

function LabelBox({ label: l, fill, turned = false }: { label: Label; fill: string; turned?: boolean }) {
  return (
    <g transform={turned ? `rotate(-90 ${l.cx} ${l.cy})` : undefined}>
      <rect x={l.cx - l.width / 2} y={l.cy - l.height / 2} width={l.width} height={l.height} fill={fill} />
      <text x={l.cx} y={l.cy} fontSize={l.font} {...labelText}>
        {l.text}
      </text>
    </g>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  return (
    <>
      {lines.map((l, i) => (
        <line key={i} {...l} stroke={INK} strokeWidth={STROKE} />
      ))}
    </>
  );
}

const DIM_FONT = 20;
const DIM_ROOM = 76; // outside the hinge edge, for the line and four digits

/** The distances along the hinge edge, edge to hinge 1, hinge to hinge, and last hinge to edge, on a line outside the box. */
function HingeDims({ item, layout, edge, points }: { item: SketchItem; layout: DwgLayout; edge: Edge; points: number[] }) {
  const upright = edge === "left" || edge === "right";
  const len = upright ? layout.height : layout.width;
  const mm = [0, ...points, hingeSpan(edge, item.widthMm, item.heightMm)];
  const marks = [0, ...layout.holes.map((c) => (upright ? c.cy : c.cx)), len];
  // Each distance is written halfway between its marks, moved just enough not to touch the next.
  const step = Math.min(DIM_FONT + 2, (len + PAD * 2) / (points.length + 1));
  const at = marks.slice(1).map((m, i) => (m + marks[i]!) / 2);
  for (let i = 0; i < at.length; i++) at[i] = Math.max(at[i]!, i ? at[i - 1]! + step : step / 2 - PAD);
  for (let i = at.length - 1; i >= 0; i--) at[i] = Math.min(at[i]!, i < at.length - 1 ? at[i + 1]! - step : len + PAD - step / 2);
  const x = (out: number) => (edge === "left" ? -out : layout.width + out);
  const y = (out: number) => (edge === "top" ? -out : layout.height + out);
  const line = (a: number, outA: number, b: number, outB: number) => (upright ? { x1: x(outA), y1: a, x2: x(outB), y2: b } : { x1: a, y1: y(outA), x2: b, y2: y(outB) });
  return (
    <g>
      <g stroke={INK} strokeWidth={1.2}>
        <line {...line(0, 16, len, 16)} />
        {marks.map((m, i) => (
          <line key={i} {...line(m, 11, m, 21)} />
        ))}
      </g>
      {at.map((a, i) => {
        const p = upright ? { x: x(26), y: a } : { x: a, y: y(26) };
        return (
          <text key={i} {...p} transform={upright ? undefined : `rotate(-90 ${p.x} ${p.y})`} fontSize={step - 2} {...labelText} textAnchor={edge === "left" || edge === "bottom" ? "end" : "start"}>
            {mm[i + 1]! - mm[i]!}
          </text>
        );
      })}
    </g>
  );
}

/** One item's drawing. `scale` is px per Excel point; `fill` instead grows it to fill its container, keeping its shape. */
export function ShutterSketch({ item, scale = 0.6, fill = false, className = "" }: { item: SketchItem; scale?: number; fill?: boolean; className?: string }) {
  const layout = dwgLayout(item);
  const edge = layout.hingeEdge;
  const points = edge && item.hingePoints?.length === layout.holes.length ? item.hingePoints : null;
  const room = (e: Edge) => (points && edge === e ? DIM_ROOM : PAD);
  const VW = layout.width + room("left") + room("right");
  const VH = layout.height + room("top") + room("bottom");
  const sized = fill ? { width: "100%", height: "100%", className: `h-full w-full ${className}` } : { width: VW * scale, height: VH * scale, className: `h-auto max-w-full ${className}` };

  if (item.family === "sliding") {
    const count = layout.boxes.length;
    const slidingLabels = placeLabels(item, layout.boxes[0]!.w, layout.boxes[0]!.h, null, 25);
    return (
      <svg viewBox={`0 0 ${VW} ${VH}`} {...sized} role="img" aria-label={`${count} shutter${count === 1 ? "" : "s"}, W ${item.widthMm} by H ${item.heightMm} mm, ${item.divider}`}>
        <rect width={VW} height={VH} fill={PAPER} />
        {layout.boxes.map((b, i) => (
          <g key={i} transform={`translate(${PAD + b.x} ${PAD + b.y})`}>
            <rect width={b.w} height={b.h} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
            <line x1={b.w / 2} y1={0} x2={b.w / 2} y2={b.h} stroke={INK} strokeWidth={STROKE} />
            <LabelBox label={slidingLabels.w} fill={PAPER} />
            <LabelBox label={slidingLabels.h} fill={PAPER} turned />
            <Lines lines={b.lines} />
          </g>
        ))}
      </svg>
    );
  }

  const b = layout.boxes[0]!;
  const n = layout.holes.length;
  const showQty = item.divider.trim().toLowerCase() === "no divider";
  const labels = placeLabels(item, b.w, b.h, showQty ? `Qty ${item.quantity}` : null, undefined, layout.holes);
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} {...sized} role="img" aria-label={`Shutter W ${item.widthMm} by H ${item.heightMm} mm, handle ${item.handlePosition}, ${n} hinge holes, ${item.divider}`}>
      <rect width={VW} height={VH} fill={PAPER} />
      <g transform={`translate(${room("left")} ${room("top")})`}>
        <rect width={b.w} height={b.h} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
        {labels.qty && <LabelBox label={labels.qty} fill="#FFCC99" />}
        <LabelBox label={labels.w} fill={PAPER} />
        <LabelBox label={labels.h} fill={PAPER} turned />
        {layout.handle && <rect {...layout.handle} fill={PAPER} stroke={INK} strokeWidth={STROKE} />}
        {layout.holes.map((c, i) => (
          <circle key={i} cx={c.cx} cy={c.cy} r={5} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
        ))}
        <Lines lines={b.lines} />
        {points && <HingeDims item={item} layout={layout} edge={edge!} points={points} />}
      </g>
    </svg>
  );
}
