import { measureEdges } from "@vawe/shared";
import { Field, Input } from "../ui";

/** The hinges as typed, in mm: top (or left) to the first, last to the bottom (or right), and hinge to hinge. */
export type HingeDraft = { start: string; end: string; between: string[] };

const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th"];

/** `even` has the distances between hinges as worked out: the ones not typed show in grey. */
export function HingeFields({ id, value, holes, hingePosition, even, onChange }: { id: (k: string) => string; value: HingeDraft; holes: number; hingePosition: string; even: number[] | null; onChange: (value: HingeDraft) => void }) {
  const [first, last] = measureEdges(hingePosition);
  const field = (name: string, label: string, typed: string, onType: (v: string) => void, placeholder?: string) => (
    <Field key={name} label={label} htmlFor={id(name)}>
      <Input id={id(name)} type="number" inputMode="numeric" min={1} value={typed} onChange={(e) => onType(e.target.value)} placeholder={placeholder} className="placeholder:text-ink-2" />
    </Field>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {field("hs", `${first} to 1st hinge`, value.start, (start) => onChange({ ...value, start }))}
        {field("he", `${last} to last hinge`, value.end, (end) => onChange({ ...value, end }))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Array.from({ length: holes - 1 }, (_, i) =>
          field(`hn${i + 1}`, `${ORDINAL[i]} to ${ORDINAL[i + 1]} hinge`, value.between[i] ?? "", (v) => onChange({ ...value, between: Array.from({ length: Math.max(holes - 1, value.between.length) }, (_, k) => (k === i ? v : (value.between[k] ?? ""))) }), even?.[i]?.toString()),
        )}
      </div>
    </div>
  );
}
