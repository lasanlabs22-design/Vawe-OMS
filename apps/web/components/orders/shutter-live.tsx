"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Play } from "lucide-react";
import type { OrderFamily } from "@vawe/shared";
import { Button } from "../ui";

// A coloured front view of one item, drawn to its real width and height in mm, for the order form.
// Each part animates in when its field changes; Play swings the shutter open on its hinges (sliding
// panels glide along the track). Colours and glass looks follow the Vawe website's studios
// (Desktop\Lasan Labs\Lasan Closed Projects\Vawe): frame finishes from the client's profile board,
// glass panes as the Bella kitchen and partition studios draw them. Divider and hinge positions use
// the same proportions as the DWG drawing (shutter-sketch.tsx), so the two views agree.

export interface LiveItem {
  family: OrderFamily;
  frameType: string;
  frameColour: string;
  glassType: string;
  widthMm: number;
  heightMm: number;
  handlePosition: string;
  handleType: string;
  handleColour: string;
  divider: string;
  hingeHoles: number;
  quantity: number;
}

// ---------- Finishes ----------

type Ramp = readonly [deep: string, base: string, light: string, shine: string];

// Frame and handle colours. "Champion" is the workbook's spelling of Champagne.
const METALS: Record<string, Ramp> = {
  black: ["#0d0d0f", "#232326", "#3a3b3f", "#5c5d62"],
  "brush gold": ["#5a4826", "#8a7444", "#b49c68", "#ddc99a"],
  "rose gold": ["#6e4a40", "#a8786a", "#c99c8e", "#ecc9bd"],
  gold: ["#7a5a0c", "#b8901f", "#d9b44a", "#f6df98"],
  champion: ["#6e5e40", "#c4b088", "#ecdcbc", "#fbf4e6"],
  "cp brush": ["#7d868d", "#aab3ba", "#cdd4d9", "#eef2f4"],
  "electro champagne": ["#2e1f08", "#6a4b1a", "#9a7432", "#d9b878"],
  aluminum: ["#9aa2a8", "#c9d0d5", "#e4e9ed", "#f7f9fa"],
};
const metal = (name: string): Ramp => METALS[name.trim().toLowerCase()] ?? METALS.aluminum!;
const noProfile = (colour: string) => /no profile/i.test(colour);

// Frame bar width in mm, from the frame type ("45 MM" → 45). FTC sliding frames are about 40 mm.
function frameMm(frameType: string) {
  if (/ftc/i.test(frameType)) return 40;
  const n = parseInt(frameType, 10);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

type Glass =
  | { kind: "none" }
  | { kind: "see"; tint: string; alpha: number; blur: boolean; ribs?: "fine" | "line"; milky?: number }
  | { kind: "mirror"; from: string; to: string }
  | { kind: "lacquer" | "print" | "wood" | "cane" };

function glassOf(name: string): Glass {
  const g = name.toLowerCase();
  if (g.includes("no glass")) return { kind: "none" };
  if (g.includes("mirror")) return g.includes("brown") ? { kind: "mirror", from: "#d6bfa6", to: "#86684f" } : g.includes("grey") ? { kind: "mirror", from: "#cfd3d6", to: "#6c7377" } : { kind: "mirror", from: "#eef2f4", to: "#aeb9bf" };
  if (g.includes("lacquer")) return { kind: "lacquer" };
  if (g.includes("print")) return { kind: "print" };
  if (g.includes("laminate insertion")) return { kind: "wood" };
  if (g.includes("cane")) return { kind: "cane" };
  const tint = g.includes("black") ? { tint: "#141414", alpha: 0.72 } : g.includes("brown") ? { tint: "#5a4532", alpha: 0.55 } : { tint: "#f4f1ea", alpha: 0.12 };
  if (g.includes("line fluted")) return { kind: "see", ...tint, blur: true, ribs: "line" };
  if (g.includes("fluted")) return { kind: "see", ...tint, blur: true, ribs: "fine" };
  if (g.includes("frosted")) return { kind: "see", tint: "#ece8e1", alpha: 0.62, blur: true };
  if (g.includes("laminate glass")) return { kind: "see", tint: "#f4f1ea", alpha: 0.1, blur: false, milky: 0.28 };
  return { kind: "see", ...tint, blur: false };
}

// A flat colour for each glass, for the swatch in the summary line.
function glassSwatch(name: string) {
  const g = glassOf(name);
  if (g.kind === "none") return "transparent";
  if (g.kind === "mirror") return g.to;
  if (g.kind === "lacquer") return "#ece5d8";
  if (g.kind === "print") return "#c98f6b";
  if (g.kind === "wood") return "#a67c52";
  if (g.kind === "see") return g.alpha > 0.5 ? g.tint : "#cfdde0";
  return "#d9bf8c"; // cane
}

// ---------- Geometry ----------

type Side = "right" | "left" | "top" | "bottom";
type Rect = { x: number; y: number; width: number; height: number };

function sideOf(position: string): { side: Side; anchor: "center" | "start" | "end" } {
  const p = position.toLowerCase();
  if (p === "only bottom right") return { side: "bottom", anchor: "end" };
  if (p === "only bottom left") return { side: "bottom", anchor: "start" };
  if (p === "left" || p === "top" || p === "bottom") return { side: p, anchor: "center" };
  return { side: "right", anchor: "center" };
}

/** A rect `e` mm in from an edge, `we` deep, starting `a` mm along the edge, `wa` long. */
function onEdge(side: Side, W: number, H: number, e: number, we: number, a: number, wa: number): Rect {
  if (side === "right") return { x: W - e - we, y: a, width: we, height: wa };
  if (side === "left") return { x: e, y: a, width: we, height: wa };
  if (side === "top") return { x: a, y: e, width: wa, height: we };
  return { x: a, y: H - e - we, width: wa, height: we };
}

type HandleShape = { kind: "edge"; depth: number } | { kind: "bar" | "groove" | "d"; len: number };

function handleShape(type: string): HandleShape | null {
  const t = type.toLowerCase();
  if (t.includes("no handle")) return null;
  const len = t.includes("1200") ? 1200 : 200;
  if (t.includes("cnc d")) return { kind: "d", len: 200 };
  if (t.includes("cnc")) return { kind: "groove", len };
  if (t.includes("bella")) return { kind: "bar", len };
  if (t.startsWith("g ")) return { kind: "edge", depth: 30 };
  if (/^[cht] handle/.test(t)) return { kind: "edge", depth: 34 };
  return { kind: "edge", depth: 20 }; // I handle, and the slim profile of "1 Handle" / "2 Handle"
}

// Box sizes and offsets of the workbook drawing (see shutter-sketch.tsx), used here as proportions.
const hingeSide = (n: number) => (n === 2 ? 200 : n === 3 ? 250 : 300);

/** Divider lines as fractions of the height, and check-grid columns. */
function dividerPlan(divider: string, boxH: number): { rows: number[]; band: [number, number] | null; cols: number } {
  const d = divider.toLowerCase();
  const rows: number[] = [];
  if (d.includes("no divider")) return { rows, band: null, cols: 0 };
  const f = (pt: number) => pt / boxH;
  const mid = boxH / 2;
  if (d.includes("top")) rows.push(f(45));
  if (d.includes("bottom")) rows.push(f(boxH - 45));
  if (d.includes("single center") || d.includes("double center")) {
    rows.push(f(mid - 20));
    if (d.includes("double center")) rows.push(f(mid + 20));
  }
  const check = /(single|double|triple) check/.exec(d);
  if (!check) return { rows, band: null, cols: 0 };
  const offs = check[1] === "single" ? [-20, 20] : check[1] === "double" ? [-20, -5, 20] : [-20, -5, 10, 20];
  offs.forEach((o) => rows.push(f(mid + o)));
  const cols = d.includes("2 row") ? 2 : d.includes("3 row") ? 3 : d.includes("4 row") ? 4 : 0;
  return { rows, band: [f(mid - 20), f(mid + 20)], cols };
}

/** Hinge centres as fractions along the hinge edge, as the workbook spaces its circles. */
function hingePlan(n: number) {
  const len = hingeSide(n);
  const step = n > 2 ? Math.round((len - 60) / (n - 1)) : 0;
  return Array.from({ length: n }, (_, i) => ((i === 0 ? 30 : i === n - 1 ? len - 40 : 30 + i * step) + 5) / len);
}

// ---------- Drawing ----------

function MetalGradients({ id, ramp }: { id: string; ramp: Ramp }) {
  const stops = [ramp[0], ramp[1], ramp[3], ramp[2], ramp[0]];
  const s = (c: string, i: number) => <stop key={i} offset={i / 4} style={{ stopColor: c, transition: "stop-color 450ms ease" }} />;
  return (
    <>
      <linearGradient id={`${id}-x`} x1="0" y1="0" x2="1" y2="0">
        {stops.map(s)}
      </linearGradient>
      <linearGradient id={`${id}-y`} x1="0" y1="0" x2="0" y2="1">
        {stops.map(s)}
      </linearGradient>
    </>
  );
}

/** The inside of the cabinet: back panel, side shading and two shelves, lit from above. */
function Interior({ id, W, H }: { id: string; W: number; H: number }) {
  const shelf = Math.max(18, H * 0.012);
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-back`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efe4d4" />
          <stop offset="1" stopColor="#b9a88f" />
        </linearGradient>
        <linearGradient id={`${id}-side`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.22" />
          <stop offset="0.12" stopColor="#000" stopOpacity="0" />
          <stop offset="0.88" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}-back)`} />
      {[0.34, 0.67].map((f) => (
        <g key={f}>
          <rect y={H * f} width={W} height={shelf} fill="#f7efe3" />
          <rect y={H * f + shelf} width={W} height={shelf * 2.5} fill="#000" opacity={0.12} />
        </g>
      ))}
      <rect width={W} height={H} fill={`url(#${id}-side)`} />
    </g>
  );
}

function GlassPane({ id, glass, r, pxMm, W, H }: { id: string; glass: Glass; r: Rect; pxMm: number; W: number; H: number }) {
  const mm = (px: number) => px / pxMm;
  if (glass.kind === "none") return <Interior id={`${id}-in`} W={W} H={H} />;
  if (glass.kind === "see") {
    const rib = Math.max(14, mm(3));
    const ribW = glass.ribs === "line" ? rib * 3 : rib;
    return (
      <g>
        <defs>
          <filter id={`${id}-blur`} x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation={Math.max(18, mm(2.5))} />
          </filter>
          {glass.ribs && (
            <pattern id={`${id}-ribs`} patternUnits="userSpaceOnUse" width={ribW} height={10}>
              {glass.ribs === "line" ? (
                <rect width={Math.max(3, mm(0.8))} height={10} fill="#fff" opacity={0.45} />
              ) : (
                <>
                  <rect width={ribW * 0.28} height={10} fill="#fff" opacity={0.3} />
                  <rect x={ribW * 0.58} width={ribW * 0.3} height={10} fill="#000" opacity={0.16} />
                </>
              )}
            </pattern>
          )}
        </defs>
        <g filter={glass.blur ? `url(#${id}-blur)` : undefined}>
          <Interior id={`${id}-in`} W={W} H={H} />
        </g>
        <rect {...r} fill={glass.tint} opacity={glass.alpha} />
        {glass.milky && <rect {...r} fill="#fff" opacity={glass.milky} />}
        {glass.ribs && <rect {...r} fill={`url(#${id}-ribs)`} />}
      </g>
    );
  }
  if (glass.kind === "mirror")
    return (
      <g>
        <defs>
          <linearGradient id={`${id}-mir`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={glass.from} />
            <stop offset="0.45" stopColor={glass.to} />
            <stop offset="0.7" stopColor={glass.from} />
            <stop offset="1" stopColor={glass.to} />
          </linearGradient>
        </defs>
        <rect {...r} fill={`url(#${id}-mir)`} />
      </g>
    );
  if (glass.kind === "lacquer")
    return (
      <g>
        <defs>
          <linearGradient id={`${id}-lac`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor="#f6f1e8" />
            <stop offset="1" stopColor="#ddd3c2" />
          </linearGradient>
        </defs>
        <rect {...r} fill={`url(#${id}-lac)`} />
      </g>
    );
  if (glass.kind === "wood") {
    const g = Math.max(40, mm(6));
    return (
      <g>
        <defs>
          <pattern id={`${id}-wood`} patternUnits="userSpaceOnUse" width={g * 3} height={50}>
            <rect width={g * 3} height={50} fill="#a67c52" />
            {[0.2, 0.9, 1.35, 2.1, 2.6].map((x, i) => (
              <rect key={i} x={g * x} width={Math.max(3, mm(0.7)) * (i % 2 ? 1 : 2)} height={50} fill="#6f4c2e" opacity={0.35} />
            ))}
          </pattern>
        </defs>
        <rect {...r} fill={`url(#${id}-wood)`} />
      </g>
    );
  }
  if (glass.kind === "cane") {
    const s = Math.max(36, mm(7));
    return (
      <g>
        <defs>
          <pattern id={`${id}-cane`} patternUnits="userSpaceOnUse" width={s} height={s}>
            <rect width={s} height={s} fill="#e3c995" />
            <path d={`M0 ${s / 2}H${s}M${s / 2} 0V${s}`} stroke="#b88d4e" strokeWidth={s * 0.13} />
            <path d={`M0 0L${s} ${s}M${s} 0L0 ${s}`} stroke="#caa065" strokeWidth={s * 0.08} />
            {[
              [0, 0],
              [s, 0],
              [0, s],
              [s, s],
            ].map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r={s * 0.15} fill="#5a4630" opacity={0.75} />
            ))}
          </pattern>
        </defs>
        <rect {...r} fill={`url(#${id}-cane)`} />
      </g>
    );
  }
  // Digital print: soft arches across the pane.
  const arch = (x: number, w: number, top: number, fill: string) => {
    const rr = w / 2;
    return <path d={`M${x} ${r.y + r.height}V${top + rr}A${rr} ${rr} 0 0 1 ${x + w} ${top + rr}V${r.y + r.height}Z`} fill={fill} opacity={0.9} />;
  };
  return (
    <g>
      <rect {...r} fill="#eadfce" />
      {arch(r.x + r.width * 0.08, r.width * 0.5, r.y + r.height * 0.18, "#c98f6b")}
      {arch(r.x + r.width * 0.42, r.width * 0.46, r.y + r.height * 0.36, "#8e9c88")}
      {arch(r.x + r.width * 0.22, r.width * 0.34, r.y + r.height * 0.6, "#23314a")}
    </g>
  );
}

/** One shutter or panel, in mm. */
function Door({ item, W, H, pxMm, handleHere, hinges, handleSide }: { item: LiveItem; W: number; H: number; pxMm: number; handleHere: boolean; hinges: boolean; handleSide?: Side }) {
  const id = useId().replace(/[:«»]/g, "");
  const mm = (px: number) => px / pxMm;
  const bare = noProfile(item.frameColour);
  const t = bare ? 0 : Math.max(frameMm(item.frameType), mm(2.5));
  const glass = glassOf(item.glassType);
  const inner: Rect = { x: t, y: t, width: Math.max(1, W - 2 * t), height: Math.max(1, H - 2 * t) };
  const placed = sideOf(item.handlePosition);
  const side = handleSide ?? placed.side;
  const anchor = handleSide ? "center" : placed.anchor;
  const vertical = side === "left" || side === "right";
  const edgeLen = vertical ? H : W;
  const shape = handleHere ? handleShape(item.handleType) : null;
  const leather = /leather/i.test(item.frameType) && !bare;

  // The handle, in the handle colour.
  let handle: ReactNode = null;
  if (shape) {
    const hg = `url(#${id}-h-${vertical ? "x" : "y"})`;
    if (shape.kind === "edge") {
      // The profile stands a little proud of the door edge, as the real G, I, C, H and T profiles do.
      const depth = Math.max(shape.depth, mm(3));
      const out = -depth * 0.4;
      handle = (
        <g>
          <rect {...onEdge(side, W, H, out, depth, 0, edgeLen)} fill={hg} />
          {/* the finger pull */}
          <rect {...onEdge(side, W, H, out + depth * 0.55, Math.max(4, mm(0.8)), 0, edgeLen)} fill="#000" opacity={0.35} />
        </g>
      );
    } else {
      const len = Math.min(shape.len, edgeLen - 2 * t - 40);
      const a = anchor === "center" ? (edgeLen - len) / 2 : anchor === "end" ? edgeLen - t - 60 - len : t + 60;
      if (shape.kind === "groove") {
        const r = onEdge(side, W, H, Math.max(t * 0.25, mm(1)), Math.max(t * 0.5, 10, mm(2.5)), a, len);
        handle = <rect {...r} rx={Math.min(r.width, r.height) / 2} fill="#000" opacity={0.55} />;
      } else if (shape.kind === "bar") {
        const r = onEdge(side, W, H, t + 45, Math.max(24, mm(3)), a, len);
        const sh = { ...r, x: r.x + (vertical ? -Math.max(8, mm(1.5)) : 0), y: r.y + Math.max(10, mm(1.5)) };
        handle = (
          <g>
            <rect {...sh} rx={Math.min(r.width, r.height) / 2} fill="#000" opacity={0.22} />
            <rect {...r} rx={Math.min(r.width, r.height) / 2} fill={hg} />
          </g>
        );
      } else {
        const stroke = Math.max(12, mm(2));
        const r = onEdge(side, W, H, t + 30, Math.max(40, mm(5)), a, len);
        handle = <rect x={r.x + stroke / 2} y={r.y + stroke / 2} width={r.width - stroke} height={r.height - stroke} rx={Math.min(r.width, r.height) / 2} fill="none" stroke={hg} strokeWidth={stroke} />;
      }
    }
  }

  // Dividers: 20 mm bars in the frame colour.
  const plan = dividerPlan(item.divider, item.family === "sliding" ? 200 : hingeSide(item.hingeHoles));
  const dv = Math.max(20, mm(2.5));
  const fx = `url(#${id}-f-x)`;
  const fy = `url(#${id}-f-y)`;

  // Hinge cups on the edge opposite the handle (profile shutters).
  const hingeSideOf: Record<Side, Side> = { right: "left", left: "right", top: "bottom", bottom: "top" };
  const hs = side === "bottom" && anchor !== "center" ? (anchor === "end" ? "left" : "right") : hingeSideOf[side];
  const hLen = hs === "left" || hs === "right" ? H : W;
  const cup = Math.max(17.5, mm(3.5));
  const cups = hinges
    ? hingePlan(Math.max(2, Math.min(item.hingeHoles || 2, 5))).map((f) => {
        const r = onEdge(hs, W, H, Math.max(t / 2, cup + mm(1)) - cup, cup * 2, f * hLen - cup, cup * 2);
        return { cx: r.x + cup, cy: r.y + cup };
      })
    : [];

  const stitch = Math.max(8, mm(1.5));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-full w-full overflow-visible" aria-hidden>
      <defs>
        <MetalGradients id={`${id}-f`} ramp={metal(bare ? "aluminum" : item.frameColour)} />
        <MetalGradients id={`${id}-h`} ramp={metal(item.handleColour)} />
        <linearGradient id={`${id}-gloss`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.25" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-sweep`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <rect {...inner} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${id}-clip)`}>
        <g key={item.glassType} className="animate-fade">
          <GlassPane id={`${id}-g`} glass={glass} r={inner} pxMm={pxMm} W={W} H={H} />
        </g>
        {glass.kind !== "none" && <rect {...inner} fill={`url(#${id}-gloss)`} />}
        <rect key={`${item.glassType}|${item.frameColour}|${item.frameType}`} x={-W * 0.45} y={0} width={W * 0.45} height={H} fill={`url(#${id}-sweep)`} className="animate-sweep [transform-box:fill-box]" />
      </g>

      <g key={item.divider}>
        {plan.rows.map((f, i) => (
          <rect key={i} x={t} y={f * H - dv / 2} width={inner.width} height={dv} fill={fy} className="origin-center animate-grow-x [transform-box:fill-box]" />
        ))}
        {plan.band &&
          Array.from({ length: Math.max(0, plan.cols - 1) }, (_, i) => (
            <rect key={i} x={t + (inner.width * (i + 1)) / plan.cols - dv / 2} y={plan.band![0] * H} width={dv} height={(plan.band![1] - plan.band![0]) * H} fill={fx} className="animate-fade" />
          ))}
      </g>

      {!bare ? (
        <g>
          <polygon points={`0,0 ${W},0 ${W - t},${t} ${t},${t}`} fill={fy} />
          <polygon points={`0,${H} ${W},${H} ${W - t},${H - t} ${t},${H - t}`} fill={fy} />
          <polygon points={`0,0 ${t},${t} ${t},${H - t} 0,${H}`} fill={fx} />
          <polygon points={`${W},0 ${W - t},${t} ${W - t},${H - t} ${W},${H}`} fill={fx} />
          {leather && (
            <g>
              <path d={`M${t * 0.2} ${t * 0.2}H${W - t * 0.2}V${H - t * 0.2}H${t * 0.2}Z M${t * 0.8} ${t * 0.8}V${H - t * 0.8}H${W - t * 0.8}V${t * 0.8}Z`} fill="#5b3a29" fillRule="evenodd" />
              <rect x={t / 2} y={t / 2} width={W - t} height={H - t} fill="none" stroke="#e8d2b0" strokeWidth={Math.max(2, mm(0.6))} strokeDasharray={`${stitch} ${stitch * 0.7}`} opacity={0.8} />
            </g>
          )}
        </g>
      ) : (
        <rect x={0} y={0} width={W} height={H} fill="none" stroke="#9fb7bb" strokeWidth={Math.max(3, mm(0.8))} />
      )}

      {handle && (
        <g key={`${item.handleType}|${item.handlePosition}`} className="origin-center animate-pop [transform-box:fill-box]">
          {handle}
        </g>
      )}

      <g key={`${item.hingeHoles}|${hs}`}>
        {cups.map((c, i) => (
          <circle key={i} cx={c.cx} cy={c.cy} r={cup} fill="#d4d8dc" stroke="#7f858b" strokeWidth={Math.max(3, mm(0.7))} className="origin-center animate-pop [transform-box:fill-box]" style={{ animationDelay: `${i * 70}ms` }} />
        ))}
      </g>
    </svg>
  );
}

// ---------- The live view ----------

const OVERLAP = 40; // mm two sliding panels overlap

export function ShutterLive({ item }: { item: LiveItem }) {
  const id = useId().replace(/[:«»]/g, "");
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 260 });
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const play = () => {
    setOpen(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 1900);
  };

  const W = Math.max(50, item.widthMm);
  const H = Math.max(50, item.heightMm);
  const sliding = item.family === "sliding";
  const qty = Math.max(1, Math.round(item.quantity) || 1);
  const panels = sliding ? Math.min(qty, 6) : 1;
  const runW = panels * W - (panels - 1) * OVERLAP;
  const pxMm = Math.min((size.h - 56) / H, (size.w - 72) / runW);
  const doorW = W * pxMm;
  const doorH = H * pxMm;
  const { side, anchor } = sideOf(item.handlePosition);

  // Profile: the door swings out on its hinge edge (keyed by the handle side). "Only Bottom Right/Left"
  // hinge on the opposite upright, like a right/left handle. Sliding: front-track panels glide along.
  const swingFor: Record<Side, { origin: string; turn: string }> = {
    right: { origin: "left center", turn: "rotateY(-68deg)" },
    left: { origin: "right center", turn: "rotateY(68deg)" },
    top: { origin: "center bottom", turn: "rotateX(-62deg)" },
    bottom: { origin: "center top", turn: "rotateX(62deg)" },
  };
  const swing = swingFor[anchor === "end" ? "right" : anchor === "start" ? "left" : side];
  const ease = "cubic-bezier(.45,0,.2,1)";
  const twoHandles = /2 handle/i.test(item.handleType);
  const oneHandle = /1 handle/i.test(item.handleType);
  // Sliding handles: "1 Handle" on the end panel at the handle side, "2 Handle" on both end panels,
  // the rest on every panel. End panels carry theirs on the outer edge.
  const handleOn = (i: number) => {
    const near = side === "left" ? 0 : panels - 1;
    if (oneHandle) return i === near;
    if (twoHandles) return i === 0 || i === panels - 1;
    return true;
  };
  const panelSide = (i: number): Side | undefined => (panels > 1 && (side === "left" || side === "right") ? (i === 0 ? "left" : i === panels - 1 ? "right" : undefined) : undefined);

  const summary = `${item.frameType} · ${item.frameColour} · ${item.glassType} · ${item.handleType} (${item.handleColour}, ${item.handlePosition})`;
  return (
    <section className="mt-4 overflow-hidden rounded-xl border border-line" aria-label="Live view">
      <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
        <p className="min-w-0 text-[13px] font-semibold">
          Live view
          <span className="ml-2 font-normal text-ink-3">
            {item.widthMm} × {item.heightMm} mm{qty > 1 ? ` · ${qty} shutters` : ""}
          </span>
        </p>
        <Button type="button" size="sm" variant="secondary" onClick={play} disabled={open} aria-label={sliding ? "Play: slide the panels open and closed" : "Play: open and close the shutter"}>
          <Play size={14} /> Play
        </Button>
      </div>

      <div ref={stage} role="img" aria-label={summary} className="relative h-64 bg-[linear-gradient(#f4f0ea,#e6dfd5_82%,#d9d0c4_82%,#e2dace)] sm:h-72">
        {pxMm > 0 && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: runW * pxMm, height: doorH, transition: `width 450ms ${ease}, height 450ms ${ease}` }}>
            {/* Size marks */}
            <p className="absolute -top-6 right-0 left-0 text-center text-[11px] font-medium text-[#6b645b] tabular-nums">W {item.widthMm}</p>
            <p className="absolute top-1/2 -left-7 -translate-y-1/2 -rotate-90 text-[11px] font-medium whitespace-nowrap text-[#6b645b] tabular-nums">H {item.heightMm}</p>
            <span className="absolute -bottom-3 left-[6%] h-3 w-[88%] rounded-[50%] bg-black/15 blur-md" />

            {/* The cabinet behind, seen when the door opens */}
            <svg viewBox={`0 0 ${runW} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
              <Interior id={`${id}-cab`} W={runW} H={H} />
            </svg>

            {sliding ? (
              <>
                {Array.from({ length: panels }, (_, i) => {
                  const front = i % 2 === 1 || panels === 1;
                  const shift = open && front ? (panels === 1 ? 0.85 : -0.82) * (W - OVERLAP) * pxMm : 0;
                  return (
                    <div
                      key={i}
                      className="absolute top-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.25)]"
                      style={{ left: i * (W - OVERLAP) * pxMm, width: doorW, height: doorH, zIndex: front ? 2 : 1, transform: `translateX(${shift}px)`, transition: `transform 900ms ${ease}` }}
                    >
                      <Door item={item} W={W} H={H} pxMm={pxMm} handleHere={handleOn(i)} hinges={false} handleSide={panelSide(i)} />
                    </div>
                  );
                })}
                <span className="absolute -top-1 right-0 left-0 z-10 h-1.5 rounded-sm" style={{ background: metal(item.frameColour)[1] }} />
                <span className="absolute right-0 -bottom-1 left-0 z-10 h-1.5 rounded-sm" style={{ background: metal(item.frameColour)[1] }} />
              </>
            ) : (
              <div className="absolute inset-0 [perspective:1400px]">
                <div
                  className="h-full w-full drop-shadow-[0_3px_6px_rgba(0,0,0,0.22)]"
                  style={{ transformOrigin: swing.origin, transform: open ? swing.turn : "none", transition: `transform 900ms ${ease}` }}
                >
                  <Door item={item} W={W} H={H} pxMm={pxMm} handleHere hinges />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <dl className="flex flex-wrap gap-x-5 gap-y-1.5 px-3 py-2.5 text-[12px]">
        <Spec label="Frame" swatch={noProfile(item.frameColour) ? undefined : metal(item.frameColour)[1]} value={noProfile(item.frameColour) ? "No profile, glass only" : `${item.frameType} · ${item.frameColour}`} />
        <Spec label="Glass" swatch={glassSwatch(item.glassType)} value={item.glassType} />
        <Spec label="Handle" swatch={/no handle/i.test(item.handleType) ? undefined : metal(item.handleColour)[1]} value={/no handle/i.test(item.handleType) ? "No handle" : `${item.handleType} · ${item.handleColour} · ${item.handlePosition}`} />
        <Spec label="Divider" value={item.divider} />
        {!sliding && <Spec label="Hinges" value={String(item.hingeHoles)} />}
      </dl>
    </section>
  );
}

function Spec({ label, value, swatch }: { label: string; value: string; swatch?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt className="text-ink-3">{label}</dt>
      <dd className="flex items-center gap-1.5 font-medium">
        {swatch && <span className="size-3 rounded-full border border-ink-3/50 transition-colors duration-500" style={{ background: swatch }} />}
        {value}
      </dd>
    </div>
  );
}
