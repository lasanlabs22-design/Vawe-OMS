"use client";

import { useEffect, useId, useRef, useState } from "react";
import { EyeOff, Play } from "lucide-react";
import { Button } from "../ui";
import { dwgLayout, type DwgBox, type Edge, type Rect, type SketchItem } from "./shutter-sketch";

// A coloured view of one item for the order form. Its layout is the DWG drawing's (dwgLayout in
// shutter-sketch.tsx): the same box, handle bar, hinge circles, divider lines and sliding boxes, so
// the two always match. On top it shows the chosen finishes: frame colours from the
// client's profile board and glass as the Vawe website's studios draw it (Desktop\Lasan Labs\Lasan
// Closed Projects\Vawe). Each part animates in when its field changes; Play swings the shutter open
// on its hinge edge (sliding panels glide aside).

export interface LiveItem extends SketchItem {
  frameType: string;
  frameColour: string;
  glassType: string;
}

// ---------- Finishes ----------

type Ramp = readonly [deep: string, base: string, light: string, shine: string];

// Frame colours. "Champion" is the workbook's spelling of Champagne.
const METALS: Record<string, Ramp> = {
  black: ["#0d0d0f", "#232326", "#3a3b3f", "#5c5d62"],
  "brush gold": ["#5a4826", "#8a7444", "#b49c68", "#ddc99a"],
  "rose gold": ["#6e4a40", "#a8786a", "#c99c8e", "#ecc9bd"],
  gold: ["#7a5a0c", "#b8901f", "#d9b44a", "#f6df98"],
  champion: ["#6e5e40", "#c4b088", "#ecdcbc", "#fbf4e6"],
  "cp brush": ["#7d868d", "#aab3ba", "#cdd4d9", "#eef2f4"],
  "electro champagne": ["#2e1f08", "#6a4b1a", "#9a7432", "#d9b878"],
  aluminum: ["#9aa2a8", "#c9d0d5", "#e4e9ed", "#f7f9fa"],
  grey: ["#3f4246", "#6d7176", "#8f949a", "#c2c6ca"],
  brown: ["#2e1c12", "#5b3a29", "#7d5540", "#b08a70"],
  "teal green": ["#0d2f2e", "#1f5451", "#35736f", "#78aba6"],
};
const metal = (name: string): Ramp => METALS[name.trim().toLowerCase()] ?? METALS.aluminum!;
const noProfile = (colour: string) => /no profile/i.test(colour);

// Frame width in drawing points: the box edge is 3 pt in the DWG, and wider profiles draw wider
// (20 MM 3 pt, 45 MM 5.4 pt, 55 MM 6.6 pt). FTC sliding frames (no frame type) count as 40 mm.
function framePt(frameType: string) {
  const mm = !frameType || /ftc/i.test(frameType) ? 40 : parseInt(frameType, 10) || 30;
  return Math.max(3, mm * 0.12);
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

// ---------- Drawing (units: DWG points) ----------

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

/** The inside of the cabinet: back panel and side shading, lit from above. No shelves, so the only
 *  lines seen through the glass are the item's own dividers. */
function Interior({ id, W, H }: { id: string; W: number; H: number }) {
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
      <rect width={W} height={H} fill={`url(#${id}-side)`} />
    </g>
  );
}

function GlassPane({ id, glass, r, px, W, H }: { id: string; glass: Glass; r: Rect; px: (n: number) => number; W: number; H: number }) {
  if (glass.kind === "none") return <Interior id={`${id}-in`} W={W} H={H} />;
  if (glass.kind === "see") {
    const rib = Math.max(2, px(3));
    const ribW = glass.ribs === "line" ? rib * 3 : rib;
    return (
      <g>
        <defs>
          <filter id={`${id}-blur`} x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation={Math.max(1.5, px(2.5))} />
          </filter>
          {glass.ribs && (
            <pattern id={`${id}-ribs`} patternUnits="userSpaceOnUse" width={ribW} height={10}>
              {glass.ribs === "line" ? (
                <rect width={Math.max(0.4, px(0.8))} height={10} fill="#fff" opacity={0.45} />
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
    const g = Math.max(4, px(6));
    return (
      <g>
        <defs>
          <pattern id={`${id}-wood`} patternUnits="userSpaceOnUse" width={g * 3} height={50}>
            <rect width={g * 3} height={50} fill="#a67c52" />
            {[0.2, 0.9, 1.35, 2.1, 2.6].map((x, i) => (
              <rect key={i} x={g * x} width={Math.max(0.3, px(0.7)) * (i % 2 ? 1 : 2)} height={50} fill="#6f4c2e" opacity={0.35} />
            ))}
          </pattern>
        </defs>
        <rect {...r} fill={`url(#${id}-wood)`} />
      </g>
    );
  }
  if (glass.kind === "cane") {
    const s = Math.max(5, px(7));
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

/** One DWG box in colour, with the handle bar and hinge circles when it has them. */
function Door({ item, box, handle, holes, pxPt }: { item: LiveItem; box: DwgBox; handle: Rect | null; holes: { cx: number; cy: number }[]; pxPt: number }) {
  const id = useId().replace(/[:«»]/g, "");
  const px = (n: number) => n / pxPt;
  const { w: W, h: H } = box;
  const bare = noProfile(item.frameColour);
  const t = bare ? 0 : framePt(item.frameType);
  const glass = glassOf(item.glassType);
  const inner: Rect = { x: t, y: t, width: Math.max(1, W - 2 * t), height: Math.max(1, H - 2 * t) };
  const leather = /leather/i.test(item.frameType) && !bare;
  // Leather comes in grey, brown and teal green; older orders have it in metal colours, shown brown.
  const hide = metal(/^(grey|brown|teal green)$/i.test(item.frameColour.trim()) ? item.frameColour : "brown")[1];
  const fx = `url(#${id}-f-x)`;
  const fy = `url(#${id}-f-y)`;
  const bar = 3; // the DWG's line width

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-full w-full overflow-visible" aria-hidden>
      <defs>
        <MetalGradients id={`${id}-f`} ramp={metal(bare ? "aluminum" : item.frameColour)} />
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
          <GlassPane id={`${id}-g`} glass={glass} r={inner} px={px} W={W} H={H} />
        </g>
        {glass.kind !== "none" && <rect {...inner} fill={`url(#${id}-gloss)`} />}
        <rect key={`${item.glassType}|${item.frameColour}|${item.frameType}`} x={-W * 0.45} y={0} width={W * 0.45} height={H} fill={`url(#${id}-sweep)`} className="animate-sweep [transform-box:fill-box]" />
      </g>

      {/* Divider lines and the sliding box's centre line, as bars in the frame colour */}
      <g key={item.divider}>
        {box.lines.map((l, i) =>
          l.y1 === l.y2 ? (
            <rect key={i} x={l.x1} y={l.y1 - bar / 2} width={l.x2 - l.x1} height={bar} fill={fy} className="origin-center animate-grow-x [transform-box:fill-box]" />
          ) : (
            <rect key={i} x={l.x1 - bar / 2} y={l.y1} width={bar} height={l.y2 - l.y1} fill={fx} className="animate-fade" />
          ),
        )}
      </g>
      {box.centreLine && <rect x={W / 2 - Math.max(bar, t) / 2} y={0} width={Math.max(bar, t)} height={H} fill={fx} />}

      {!bare ? (
        <g>
          <polygon points={`0,0 ${W},0 ${W - t},${t} ${t},${t}`} fill={fy} />
          <polygon points={`0,${H} ${W},${H} ${W - t},${H - t} ${t},${H - t}`} fill={fy} />
          <polygon points={`0,0 ${t},${t} ${t},${H - t} 0,${H}`} fill={fx} />
          <polygon points={`${W},0 ${W - t},${t} ${W - t},${H - t} ${W},${H}`} fill={fx} />
          {leather && (
            <g>
              <path d={`M${t * 0.2} ${t * 0.2}H${W - t * 0.2}V${H - t * 0.2}H${t * 0.2}Z M${t * 0.8} ${t * 0.8}V${H - t * 0.8}H${W - t * 0.8}V${t * 0.8}Z`} fill={hide} fillRule="evenodd" />
              <rect x={t / 2} y={t / 2} width={W - t} height={H - t} fill="none" stroke="#e8d2b0" strokeWidth={Math.max(0.3, px(0.6))} strokeDasharray={`${Math.max(1.2, px(1.5))} ${Math.max(0.8, px(1))}`} opacity={0.8} />
            </g>
          )}
        </g>
      ) : (
        <rect x={0} y={0} width={W} height={H} fill="none" stroke="#9fb7bb" strokeWidth={Math.max(0.6, px(0.8))} />
      )}

      {/* The handle bar where the DWG draws it, the width of its outlined bar, in the frame colour */}
      {handle && (
        <rect
          key={`${item.handlePosition}|${item.handleType}`}
          x={handle.x - 1.5}
          y={handle.y - 1.5}
          width={handle.width + 3}
          height={handle.height + 3}
          rx={1}
          fill={handle.height > handle.width ? fx : fy}
          stroke="#000"
          strokeOpacity={0.3}
          strokeWidth={Math.max(0.3, px(0.6))}
          className="origin-center animate-pop [transform-box:fill-box]"
        />
      )}

      {/* Hinge holes where the DWG draws its circles */}
      <g key={`${item.hingeHoles}|${item.handlePosition}|${item.hingePosition ?? ""}`}>
        {holes.map((c, i) => (
          <circle key={i} cx={c.cx} cy={c.cy} r={5} fill="#d4d8dc" stroke="#6f757b" strokeWidth={2} className="origin-center animate-pop [transform-box:fill-box]" style={{ animationDelay: `${i * 70}ms` }} />
        ))}
      </g>
    </svg>
  );
}

// ---------- The live view ----------

const SWING: Record<Edge, { origin: string; turn: string }> = {
  left: { origin: "left center", turn: "rotateY(-68deg)" },
  right: { origin: "right center", turn: "rotateY(68deg)" },
  bottom: { origin: "center bottom", turn: "rotateX(-62deg)" },
  top: { origin: "center top", turn: "rotateX(62deg)" },
};
const OVERHANG = 7; // pt the handle bar and hinge circles reach outside the box

/** `autoPlay` plays the open-and-close once, shortly after it appears (the share page). `onHide` adds a hide button (the order form). */
export function ShutterLive({ item, autoPlay = false, onHide }: { item: LiveItem; autoPlay?: boolean; onHide?: () => void }) {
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
  useEffect(() => {
    if (!autoPlay) return;
    const t = setTimeout(play, 800);
    return () => clearTimeout(t);
  }, []); // once, on first show

  const layout = dwgLayout(item);
  const sliding = item.family === "sliding";
  const pxPt = Math.max(0.1, Math.min((size.h - 64) / (layout.height + OVERHANG * 2), (size.w - 88) / (layout.width + OVERHANG * 2)));
  const swing = SWING[layout.hingeEdge ?? "left"];
  const ease = "cubic-bezier(.45,0,.2,1)";
  const qty = Math.max(1, Math.round(item.quantity) || 1);
  const noHandle = /no handle/i.test(item.handleType);
  const frame = [item.frameType, item.frameColour].filter(Boolean).join(" · ");
  const summary = `${frame} · ${item.glassType} · ${item.handleType} (${item.handlePosition})`;

  return (
    <section className="mt-4 scroll-my-20 overflow-hidden rounded-xl border border-line" aria-label="Live view">
      <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
        <p className="min-w-0 text-[13px] font-semibold">
          Live view
          <span className="ml-2 font-normal text-ink-3">
            {item.widthMm} × {item.heightMm} mm{qty > 1 ? ` · ${qty} shutters` : ""}
          </span>
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {onHide && (
            <Button type="button" size="sm" variant="secondary" className="w-8 px-0!" onClick={onHide} aria-label="Hide live view" data-tip="Hide live view">
              <EyeOff size={15} />
            </Button>
          )}
          <Button type="button" size="sm" variant="secondary" onClick={play} disabled={open} aria-label={sliding ? "Play: slide the shutters open and closed" : "Play: open and close the shutter"}>
            <Play size={14} /> Play
          </Button>
        </div>
      </div>

      <div ref={stage} role="img" aria-label={summary} className="relative h-64 bg-[linear-gradient(#f4f0ea,#e6dfd5_82%,#d9d0c4_82%,#e2dace)] sm:h-72">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: layout.width * pxPt, height: layout.height * pxPt, transition: `width 450ms ${ease}, height 450ms ${ease}` }}>
          {/* Size marks */}
          {/* Size marks, clear of the handle bar and hinge circles */}
          <p className="absolute right-0 left-0 text-center text-[11px] font-medium text-[#6b645b] tabular-nums" style={{ top: -(OVERHANG * pxPt + 18) }}>
            W {item.widthMm}
          </p>
          <p className="absolute top-1/2 -translate-y-1/2 -rotate-90 text-[11px] font-medium whitespace-nowrap text-[#6b645b] tabular-nums" style={{ right: `calc(100% + ${OVERHANG * pxPt - 12}px)` }}>
            H {item.heightMm}
          </p>
          <span className="absolute -bottom-3 left-[6%] h-3 w-[88%] rounded-[50%] bg-black/15 blur-md" />

          {layout.boxes.map((b, i) => (
            <div key={i} className={`absolute ${sliding ? "overflow-hidden" : ""}`} style={{ left: b.x * pxPt, top: b.y * pxPt, width: b.w * pxPt, height: b.h * pxPt }}>
              {/* The cabinet behind, seen when the shutter opens */}
              <svg viewBox={`0 0 ${b.w} ${b.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
                <Interior id={`${id}-cab${i}`} W={b.w} H={b.h} />
              </svg>
              {sliding ? (
                <div className="absolute inset-0" style={{ transform: open ? `translateX(${-0.55 * b.w * pxPt}px)` : "none", transition: `transform 900ms ${ease}` }}>
                  <Door item={item} box={b} handle={null} holes={[]} pxPt={pxPt} />
                </div>
              ) : (
                <div className="absolute inset-0 [perspective:1400px]">
                  <div className="h-full w-full drop-shadow-[0_3px_6px_rgba(0,0,0,0.22)]" style={{ transformOrigin: swing.origin, transform: open ? swing.turn : "none", transition: `transform 900ms ${ease}` }}>
                    <Door item={item} box={b} handle={layout.handle} holes={layout.holes} pxPt={pxPt} />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <dl className="flex flex-wrap gap-x-5 gap-y-1.5 px-3 py-2.5 text-[12px]">
        <Spec label="Frame" swatch={noProfile(item.frameColour) ? undefined : metal(item.frameColour)[1]} value={noProfile(item.frameColour) ? "No profile, glass only" : frame} />
        <Spec label="Glass" swatch={glassSwatch(item.glassType)} value={item.glassType} />
        <Spec label="Handle" value={noHandle ? "No handle" : `${item.handleType} · ${item.handlePosition}`} />
        {(!sliding || !/no divider/i.test(item.divider)) && <Spec label="Divider" value={item.divider} />}
        {!sliding && <Spec label="Hinges" value={`${item.hingeHoles}${layout.hingeEdge ? ` · ${layout.hingeEdge}` : ""}`} />}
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
