// The menu calculator's sums. A sum is kept as text, such as "1200+18%", with the signs + - × ÷ %.

const MAX_LENGTH = 60;
const isSign = (c: string | undefined) => !!c && "+-×÷".includes(c);

/** The sum after a key: a digit, "00", ".", a sign, "%", "C" (clear) or "back". */
export function pressKey(sum: string, key: string): string {
  const last = sum.at(-1);
  if (key === "C") return "";
  if (key === "back") return sum.slice(0, -1);
  if (sum.length >= MAX_LENGTH) return sum;
  if (isSign(key)) {
    if (!sum || sum === "-") return key === "-" ? "-" : "";
    return (isSign(last) ? sum.slice(0, -1) : sum) + key;
  }
  if (key === "%") return last && /[\d.]/.test(last) ? sum + key : sum;
  // A number typed straight after a percentage multiplies nothing, so it's ignored.
  if (last === "%") return sum;
  const number = /[\d.]*$/.exec(sum)![0];
  if (key === ".") return number.includes(".") ? sum : sum + (number ? "." : "0.");
  if (number === "0" || (!number && key === "00")) return sum.slice(0, sum.length - number.length) + (key === "00" ? "0" : key);
  return sum + key;
}

/**
 * What a sum comes to, or null when it can't be worked out (nothing typed, or divided by 0). A sign at the
 * end is left out. × and ÷ go before + and -; "1200+18%" adds 18% of the 1200.
 */
export function workOut(sum: string): number | null {
  const parts = sum.replace(/[-+×÷]+$/, "").match(/\d+\.?\d*|\.\d+|[-+×÷%]/g);
  if (!parts) return null;
  let i = 0;
  const factor = () => {
    const value = Number(parts[i++]);
    const percent = parts[i] === "%";
    if (percent) i++;
    return { value: percent ? value / 100 : value, percent };
  };
  const term = () => {
    const out = factor();
    while (parts[i] === "×" || parts[i] === "÷") {
      const times = parts[i++] === "×";
      const next = factor().value;
      out.value = times ? out.value * next : out.value / next;
      out.percent = false;
    }
    return out;
  };
  let sign = parts[0] === "-" ? -1 : 1;
  if (sign < 0) i++;
  let total = sign * term().value;
  while (i < parts.length) {
    sign = parts[i++] === "-" ? -1 : 1;
    const t = term();
    total += sign * (t.percent ? total * t.value : t.value);
  }
  // Drops the tail of binary fractions: 0.1 + 0.2 is 0.3.
  return Number.isFinite(total) ? Number(total.toPrecision(12)) : null;
}

/** An answer as plain digits, to carry on with or copy: never "1e+21". */
export const plainNumber = (n: number) => n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 8 });

/** A sum for reading: Indian commas, spaces around the signs. */
export function prettySum(sum: string): string {
  return sum
    .replace(/\d+(\.\d*)?/g, (n) => {
      const [whole, part] = n.split(".") as [string, string?];
      return BigInt(whole).toLocaleString("en-IN") + (part === undefined ? "" : `.${part}`);
    })
    .replace(/([\d.%])([-+×÷])/g, "$1 $2 ")
    .replaceAll("-", "−")
    .trimEnd();
}
