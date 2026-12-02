import type { OrderFamily } from "@vawe/shared";

// The DWG drawing of one item, drawn the way the workbook's macros draw it (modShapes and
// modWorkSheet in "Vawe - DWG File.xlsm"). Units are Excel points; `scale` turns them into px.
// As in the workbook, the box size does not follow the mm values: the handle side and the number
// of hinge holes fix it, and the real W and H are written on the drawing.
//   profile shutter  box 100 wide, 200/250/300 tall for 2/3/4-5 hinge holes (turned for a top or
//                    bottom handle); a 5 pt handle bar on the handle side; hinge circles centred on
//                    the opposite edge; divider lines; "Qty n" inside only when there is no divider
//   other types      a 200 x 200 box with a centre line for each shutter, three to a row; dividers only

export interface SketchItem {
  family: OrderFamily;
  widthMm: number;
  heightMm: number;
  handlePosition: string;
  handleType: string;
  divider: string;
  hingeHoles: number;
  quantity: number;
}

const INK = "#000";
const PAPER = "#fff";
const STROKE = 3;
const FONT = "'Aptos Narrow', Calibri, 'Arial Narrow', Arial, sans-serif";
const PAD = 9; // room for the hinge circles and handle bar outside the box
const GAP = 30; // between shutters of a sliding item

type Line = { x1: number; y1: number; x2: number; y2: number };

// The box side that carries the hinges: 2 holes 200, 3 holes 250, 4 or 5 holes 300.
const hingeSide = (n: number) => (n === 2 ? 200 : n === 3 ? 250 : 300);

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

const labelText = { fill: INK, fontFamily: FONT, fontWeight: 700, textAnchor: "middle", dominantBaseline: "central" } as const;

// The W and H text boxes (50 x 20, white): W at the top, centred unless `wLeft` is given; H turned
// on the left side, near the top, or halfway down when the divider has a top line.
function Labels({ item, x, y, h, wLeft }: { item: SketchItem; x: number; y: number; h: number; wLeft: number }) {
  const hTop = /top/i.test(item.divider) ? y + (h - 20) / 2 : y + 30;
  return (
    <>
      <rect x={wLeft} y={y + 5} width={50} height={20} fill={PAPER} />
      <text x={wLeft + 25} y={y + 15} fontSize={10} {...labelText}>
        W-{item.widthMm}
      </text>
      <g transform={`rotate(-90 ${x + 15} ${hTop + 10})`}>
        <rect x={x - 10} y={hTop} width={50} height={20} fill={PAPER} />
        <text x={x + 15} y={hTop + 10} fontSize={10} {...labelText}>
          H-{item.heightMm}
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
  const sized = (VW: number, VH: number) =>
    fill ? { width: "100%", height: "100%", className: `h-full w-full ${className}` } : { width: VW * scale, height: VH * scale, className: `h-auto max-w-full ${className}` };
  if (item.family === "sliding") {
    // NPSDrawRectangle, once per shutter.
    const count = Math.max(1, item.quantity || 1);
    const perRow = Math.min(count, 3);
    const rows = Math.ceil(count / 3);
    const VW = PAD * 2 + perRow * 200 + (perRow - 1) * GAP;
    const VH = PAD * 2 + rows * 200 + (rows - 1) * GAP;
    return (
      <svg viewBox={`0 0 ${VW} ${VH}`} {...sized(VW, VH)} role="img" aria-label={`${count} shutter${count === 1 ? "" : "s"}, W ${item.widthMm} by H ${item.heightMm} mm, ${item.divider}`}>
        <rect width={VW} height={VH} fill={PAPER} />
        {Array.from({ length: count }, (_, i) => {
          const x = PAD + (i % 3) * (200 + GAP);
          const y = PAD + Math.floor(i / 3) * (200 + GAP);
          return (
            <g key={i}>
              <rect x={x} y={y} width={200} height={200} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
              <line x1={x + 100} y1={y} x2={x + 100} y2={y + 200} stroke={INK} strokeWidth={STROKE} />
              <Labels item={item} x={x} y={y} h={200} wLeft={x + 25} />
              <Lines lines={dividerLines(item.divider, x, y, 200, 200)} />
            </g>
          );
        })}
      </svg>
    );
  }

  // Profile shutter: DrawRectangle, AlignShapes, DrawSecondRectangle, DrawCircles, DrawLines.
  const pos = item.handlePosition.toLowerCase();
  const n = Math.max(2, Math.min(Math.round(item.hingeHoles) || 2, 5));
  const turned = pos === "top" || pos === "bottom";
  const w = turned ? hingeSide(n) : 100;
  const h = turned ? 100 : hingeSide(n);
  const x = PAD;
  const y = PAD;

  let handle: { x: number; y: number; width: number; height: number } | null = null;
  if (!/no handle/i.test(item.handleType)) {
    if (pos === "right") handle = { x: x + w, y, width: 5, height: h };
    else if (pos === "left") handle = { x: x - 6, y, width: 5, height: h };
    else if (pos === "top") handle = { x, y: y - 5, width: w, height: 5 };
    else if (pos === "bottom") handle = { x, y: y + h, width: w, height: 5 };
    else if (pos.startsWith("only bottom")) handle = { x, y: y + h, width: 100, height: 5 };
  }

  // Circles 10 across: the first 30 in from the start, the last 40 (30 plus its size) in from the
  // end, the middle ones (len - 60) / (n - 1) apart counted from the first.
  const along = (len: number, i: number) => (i === 0 ? 30 : i === n - 1 ? len - 40 : 30 + i * Math.round((len - 60) / (n - 1)));
  const holes: { cx: number; cy: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (pos === "right" || pos === "only bottom right") holes.push({ cx: x, cy: y + along(h, i) + 5 });
    else if (pos === "left" || pos === "only bottom left") holes.push({ cx: x + w, cy: y + along(h, i) + 5 });
    else if (pos === "top") holes.push({ cx: x + along(w, i) + 5, cy: y + h });
    else if (pos === "bottom") holes.push({ cx: x + along(w, i) + 5, cy: y });
  }

  const showQty = item.divider.trim().toLowerCase() === "no divider";
  const qty = `Qty ${item.quantity}`;
  const qtyW = qty.length * 5.6 + 2;

  const VW = w + PAD * 2;
  const VH = h + PAD * 2;
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} {...sized(VW, VH)} role="img" aria-label={`Shutter W ${item.widthMm} by H ${item.heightMm} mm, handle ${item.handlePosition}, ${n} hinge holes, ${item.divider}`}>
      <rect width={VW} height={VH} fill={PAPER} />
      <rect x={x} y={y} width={w} height={h} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
      {showQty && (
        <>
          <rect x={x + w / 2 - qtyW / 2} y={y + h / 2 - 7} width={qtyW} height={14} fill="#FFCC99" />
          <text x={x + w / 2} y={y + h / 2} fontSize={11} {...labelText}>
            {qty}
          </text>
        </>
      )}
      <Labels item={item} x={x} y={y} h={h} wLeft={x + (w - 50) / 2} />
      {handle && <rect {...handle} fill={PAPER} stroke={INK} strokeWidth={STROKE} />}
      {holes.map((c, i) => (
        <circle key={i} cx={c.cx} cy={c.cy} r={5} fill={PAPER} stroke={INK} strokeWidth={STROKE} />
      ))}
      <Lines lines={dividerLines(item.divider, x, y, w, h)} />
    </svg>
  );
}
