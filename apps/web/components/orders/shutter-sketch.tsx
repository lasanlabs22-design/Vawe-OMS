import type { OrderFamily } from "@vawe/shared";

// The DWG drawing of one item, drawn the way the workbook's macros draw it (modShapes and
// modWorkSheet in "Vawe - DWG File.xlsm"). Units are Excel points; `scale` turns them into px.
// One change from the workbook, asked for by the user: the box takes the item's real W:H shape
// (the workbook's boxes are fixed sizes). Its longest side is the workbook's: 300 pt for a profile
// shutter, 200 pt for a sliding box. Everything else follows the macros:
//   profile shutter  a 5 pt handle bar on the handle side; hinge circles centred on the opposite
//                    edge (first 30 in, last 40 in, the rest evenly between); divider lines at the
//                    macros' offsets; "Qty n" inside only when there is no divider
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
  const holes: { cx: number; cy: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (hingeEdge === "left") holes.push({ cx: 0, cy: along(h, i) + 5 });
    else if (hingeEdge === "right") holes.push({ cx: w, cy: along(h, i) + 5 });
    else if (hingeEdge === "bottom") holes.push({ cx: along(w, i) + 5, cy: h });
    else if (hingeEdge === "top") holes.push({ cx: along(w, i) + 5, cy: 0 });
  }

  return { width: w, height: h, boxes: [{ x: 0, y: 0, w, h, lines: dividerLines(item.divider, 0, 0, w, h), centreLine: false }], handle, holes, hingeEdge };
}

const labelText = { fill: INK, fontFamily: FONT, fontWeight: 700, textAnchor: "middle", dominantBaseline: "central" } as const;

// W, H and Qty are 24 pt, not the workbook's 10 pt: the client could not read them. CHAR is a bold
// digit's width in em, to size the white box behind each label.
const LABEL_FONT = 24;
const CHAR = 0.56;

// The W and H text boxes (white, sized to the text): W at the top, centred unless `wLeft` is given;
// H turned on the left side, below W, or halfway down when the divider has a top line.
function Labels({ item, w, h, wLeft }: { item: SketchItem; w: number; h: number; wLeft?: number }) {
  const wText = `W-${item.widthMm}`;
  const hText = `H-${item.heightMm}`;
  const lh = LABEL_FONT + 6;
  const wW = wText.length * CHAR * LABEL_FONT + 8;
  const hW = hText.length * CHAR * LABEL_FONT + 8;
  const wX = wLeft ?? (w - wW) / 2;
  const hCx = 8 + lh / 2; // clear of the hinge circles on the left edge
  const hCy = /top/i.test(item.divider) ? h / 2 : lh + 10 + hW / 2;
  return (
    <>
      <rect x={wX} y={5} width={wW} height={lh} fill={PAPER} />
      <text x={wX + wW / 2} y={5 + lh / 2} fontSize={LABEL_FONT} {...labelText}>
        {wText}
      </text>
      <g transform={`rotate(-90 ${hCx} ${hCy})`}>
        <rect x={hCx - hW / 2} y={hCy - lh / 2} width={hW} height={lh} fill={PAPER} />
        <text x={hCx} y={hCy} fontSize={LABEL_FONT} {...labelText}>
          {hText}
        </text>
      </g>
    </>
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

/** One item's drawing. `scale` is px per Excel point; `fill` instead grows it to fill its container, keeping its shape. */
export function ShutterSketch({ item, scale = 0.6, fill = false, className = "" }: { item: SketchItem; scale?: number; fill?: boolean; className?: string }) {
  const layout = dwgLayout(item);
  const VW = layout.width + PAD * 2;
  const VH = layout.height + PAD * 2;
  const sized = fill ? { width: "100%", height: "100%", className: `h-full w-full ${className}` } : { width: VW * scale, height: VH * scale, className: `h-auto max-w-full ${className}` };

  if (item.family === "sliding") {
    const count = layout.boxes.length;
    return (
      <svg viewBox={`0 0 ${VW} ${VH}`} {...sized} role="img" aria-label={`${count} shutter${count === 1 ? "" : "s"}, W ${item.widthMm} by H ${item.heightMm} mm, ${item.divider}`}>
        <rect width={VW} height={VH} fill={PAPER} />
        {layout.boxes.map((b, i) => (
          <g key={i} transform={`translate(${PAD + b.x} ${PAD + b.y})`}>
            <rect width={b.w} height={b.h} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
            <line x1={b.w / 2} y1={0} x2={b.w / 2} y2={b.h} stroke={INK} strokeWidth={STROKE} />
            <Labels item={item} w={b.w} h={b.h} wLeft={25} />
            <Lines lines={b.lines} />
          </g>
        ))}
      </svg>
    );
  }

  const b = layout.boxes[0]!;
  const n = layout.holes.length;
  const showQty = item.divider.trim().toLowerCase() === "no divider";
  const qty = `Qty ${item.quantity}`;
  const qtyW = qty.length * CHAR * LABEL_FONT + 8;
  const qtyH = LABEL_FONT + 6;
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} {...sized} role="img" aria-label={`Shutter W ${item.widthMm} by H ${item.heightMm} mm, handle ${item.handlePosition}, ${n} hinge holes, ${item.divider}`}>
      <rect width={VW} height={VH} fill={PAPER} />
      <g transform={`translate(${PAD} ${PAD})`}>
        <rect width={b.w} height={b.h} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
        {showQty && (
          <>
            <rect x={b.w / 2 - qtyW / 2} y={b.h / 2 - qtyH / 2} width={qtyW} height={qtyH} fill="#FFCC99" />
            <text x={b.w / 2} y={b.h / 2} fontSize={LABEL_FONT} {...labelText}>
              {qty}
            </text>
          </>
        )}
        <Labels item={item} w={b.w} h={b.h} />
        {layout.handle && <rect {...layout.handle} fill={PAPER} stroke={INK} strokeWidth={STROKE} />}
        {layout.holes.map((c, i) => (
          <circle key={i} cx={c.cx} cy={c.cy} r={5} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
        ))}
        <Lines lines={b.lines} />
      </g>
    </svg>
  );
}
