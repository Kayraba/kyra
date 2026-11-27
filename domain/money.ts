// Money as integer minor units (cents, kuruş…). No floating point anywhere money is stored or added.

export function minorDigits(currency: string): number {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** "1.234,50" / "1,234.50" / "1234.5" → minor units (bigint-safe number). Returns null if not a valid amount. */
export function parseMoney(input: string, currency: string): number | null {
  let s = String(input ?? "").trim().replace(/[\s'’]/g, "").replace(/^[^\d-]+|[^\d]+$/g, "");
  if (!s || s.startsWith("-")) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  const decSep = lastDot > lastComma ? "." : lastComma > lastDot ? "," : null;
  if (decSep) {
    const other = decSep === "." ? "," : ".";
    const [int, frac = ""] = [s.slice(0, s.lastIndexOf(decSep)), s.slice(s.lastIndexOf(decSep) + 1)];
    // "1.234" with a dot and exactly 3 digits and no other separator is ambiguous; treat 3-digit groups as thousands.
    if (frac.length === 3 && !s.includes(other) && int.length <= 3 && !/^0/.test(int)) s = int + frac;
    else s = int.split(other).join("").split(decSep).join("") + "." + frac;
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const digits = minorDigits(currency);
  const [i, f = ""] = s.split(".");
  if (f.length > digits) return null; // more precision than the currency allows
  const minor = BigInt(i!) * 10n ** BigInt(digits) + BigInt((f + "0".repeat(digits)).slice(0, digits) || "0");
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(minor);
}

/** quantity (up to 3 decimals) × unit price (minor) → line total in minor units, rounded half up. */
export function lineTotal(quantity: string | number, unitPriceMinor: number): number {
  const q = typeof quantity === "number" ? quantity.toFixed(3) : String(quantity).trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(q)) throw new Error("Invalid quantity");
  const [i, f = ""] = q.split(".");
  const milli = BigInt(i!) * 1000n + BigInt((f + "000").slice(0, 3));
  const raw = milli * BigInt(unitPriceMinor);
  const total = (raw + 500n) / 1000n; // half up (values are non-negative)
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount too large");
  return Number(total);
}

export function formatMoney(minor: number, currency: string, locale = "en-GB"): string {
  const d = minorDigits(currency);
  const neg = minor < 0;
  const abs = BigInt(Math.abs(minor));
  const base = 10n ** BigInt(d);
  const whole = abs / base;
  const frac = abs % base;
  const amount = d ? `${whole}.${frac.toString().padStart(d, "0")}` : `${whole}`;
  try {
    // Intl handles grouping/symbol; the value passed is already exact to the currency's digits.
    const s = new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(amount));
    return neg ? `-${s}` : s;
  } catch {
    return `${neg ? "-" : ""}${amount} ${currency}`;
  }
}

/** Minor units → plain decimal string for inputs and CSV, e.g. 123450 → "1234.50". */
export function minorToDecimal(minor: number, currency: string): string {
  const d = minorDigits(currency);
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const s = abs.toString().padStart(d + 1, "0");
  return `${neg ? "-" : ""}${d ? `${s.slice(0, -d)}.${s.slice(-d)}` : s}`;
}

export const COMMON_CURRENCIES = ["TRY", "EUR", "USD", "GBP", "CHF", "AZN", "GEL", "BGN", "RON", "PLN", "AED", "SAR", "INR", "KES", "NGN", "ZAR", "BRL", "AUD", "CAD", "JPY"];
