import type { OrderShareItem } from "./business-types";
import { hingeSpan, measureEdges } from "./domain";

const yes = (b: boolean) => (b ? "Yes" : "No");

/**
 * An item's details beyond size, profile, glass and handle, in words, for the WhatsApp message, the
 * order page and the DWG: hinges, divider position, lock, sections and toughened glass.
 */
export function itemExtras(i: OrderShareItem): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (i.family === "profile_shutter") {
    const side = i.hingePosition ? `, ${i.hingePosition.toLowerCase()} side` : "";
    const at = i.hingeMeasure ? ` (${i.hingeMeasure} from ${i.hingeFrom?.toLowerCase()})` : "";
    out.push({ label: "Hinges", value: `${i.hingeHoles}${side}${at}` });
    if (i.hingePoints) {
      const points = i.hingePoints;
      const position = i.hingePosition ?? "";
      const span = hingeSpan(position, i.widthMm, i.heightMm);
      const [first, last] = measureEdges(position).map((e) => e.toLowerCase());
      out.push({ label: `1st hinge from ${first}`, value: `${points[0]} mm` });
      out.push({ label: "Hinge to hinge", value: `${points.slice(1).map((p, n) => p - points[n]!).join(", ")} mm` });
      out.push({ label: `Last hinge from ${last}`, value: `${span - points[points.length - 1]!} mm` });
    }
    if (i.profileHinge !== null) out.push({ label: "Profile hinge", value: yes(i.profileHinge) });
    out.push({ label: "Divider", value: i.dividerMeasure ? `${i.divider} (${i.dividerMeasure} from ${i.dividerFrom?.toLowerCase()})` : i.divider });
  } else {
    out.push({ label: "Lock", value: yes(i.hasLock) });
    if (i.sections?.length) out.push({ label: "Sections", value: i.sections.map((s, n) => `${n + 1} ${s}`).join(", ") });
    else if (!/no divider/i.test(i.divider)) out.push({ label: "Divider", value: i.divider });
  }
  out.push({ label: "Toughened", value: yes(i.toughened) });
  return out;
}
