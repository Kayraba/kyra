// Fertiliser maths: amounts to kilograms, nutrients applied, rates per hectare, and amounts from
// the owner's own rate. Deterministic. Kyra records and multiplies — it never suggests a rate.

export const APP_UNITS = ["kg", "g", "t", "L", "mL"] as const;
export type AppUnit = (typeof APP_UNITS)[number];
/** A product is measured by weight (kg) or by volume (L). */
export const PRODUCT_UNITS = ["kg", "L"] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];
export const FERT_FORMS = ["granular", "liquid", "organic", "foliar", "other"] as const;
export type FertForm = (typeof FERT_FORMS)[number];
export const FORM_LABEL: Record<FertForm, string> = {
  granular: "Granular / powder",
  liquid: "Liquid",
  organic: "Organic (compost, manure…)",
  foliar: "Foliar feed",
  other: "Other",
};
export const METHODS = ["base", "side_dress", "broadcast", "fertigation", "foliar", "other"] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_LABEL: Record<Method, string> = {
  base: "Base dressing (before planting)",
  side_dress: "Side-dress / top-dress",
  broadcast: "Broadcast",
  fertigation: "Fertigation (in irrigation water)",
  foliar: "Foliar spray",
  other: "Other",
};
export const RATE_BASES = ["plant", "m2", "ha"] as const;
export type RateBasis = (typeof RATE_BASES)[number];

export const isVolume = (u: AppUnit) => u === "L" || u === "mL";
/** The units an application of this product can be recorded in. */
export const unitsFor = (product: ProductUnit): AppUnit[] => (product === "L" ? ["L", "mL"] : ["kg", "g", "t"]);

/** "g per plant", "mL per m²", "kg per hectare"… for a product measured by weight or volume. */
export function rateUnit(product: ProductUnit, basis: RateBasis): string {
  const small = product === "L" ? "mL" : "g";
  return basis === "plant" ? `${small} per plant` : basis === "m2" ? `${small} per m²` : `${product} per hectare`;
}

/** Amount in kilograms, or null when a volume can't be converted (no density given). */
export function toKg(amount: number, unit: AppUnit, densityKgPerL: number | null): number | null {
  if (!(amount > 0)) return 0;
  switch (unit) {
    case "kg":
      return amount;
    case "g":
      return amount / 1000;
    case "t":
      return amount * 1000;
    case "L":
      return densityKgPerL ? amount * densityKgPerL : null;
    case "mL":
      return densityKgPerL ? (amount / 1000) * densityKgPerL : null;
  }
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export interface Npk {
  n: number;
  p: number;
  k: number;
}

/** Kilograms of N, P2O5 and K2O in a given weight of product with the labelled analysis. */
export function nutrients(kg: number, pct: Npk): Npk {
  return { n: r3((kg * pct.n) / 100), p: r3((kg * pct.p) / 100), k: r3((kg * pct.k) / 100) };
}

/** kg per hectare for an amount spread over an area in m². */
export function perHectare(kg: number, areaM2: number | null): number | null {
  if (!areaM2 || areaM2 <= 0) return null;
  return Math.round((kg / (areaM2 / 10_000)) * 10) / 10;
}

/** Parse an analysis like "15-15-15", "20/10/10" or "12 0 46". */
export function parseAnalysis(text: string): Npk | null {
  const m = text.trim().match(/^(\d+(?:[.,]\d+)?)\s*[-–/:\s]\s*(\d+(?:[.,]\d+)?)\s*[-–/:\s]\s*(\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  const [n, p, k] = [m[1], m[2], m[3]].map((x) => Number(x!.replace(",", ".")));
  if ([n, p, k].some((x) => !(x! >= 0 && x! <= 100)) || n! + p! + k! > 100) return null;
  return { n: n!, p: p!, k: k! };
}

export const analysisText = (f: { n_pct: number; p_pct: number; k_pct: number }) => `${+f.n_pct}-${+f.p_pct}-${+f.k_pct}`;

/** Trims a number for display: up to 3 decimals, no trailing zeros. */
export const fmt = (n: number, decimals = 3) => String(Math.round(n * 10 ** decimals) / 10 ** decimals);

/**
 * The ground a batch covers, for rates per m² or hectare: plants × spacing × row spacing when
 * known, else the whole block's area. Null when neither is known.
 */
export function batchArea(b: { plants: number | null; spacingCm: number | null; rowSpacingCm: number | null; blockAreaM2: number | null }): { m2: number; source: "spacing" | "block" } | null {
  if (b.plants && b.plants > 0 && b.spacingCm && b.spacingCm > 0 && b.rowSpacingCm && b.rowSpacingCm > 0) {
    const m2 = Math.round(((b.plants * b.spacingCm * b.rowSpacingCm) / 10_000) * 100) / 100;
    if (m2 > 0) return { m2, source: "spacing" };
  }
  if (b.blockAreaM2 && b.blockAreaM2 > 0) return { m2: Math.round(b.blockAreaM2 * 100) / 100, source: "block" };
  return null;
}

export interface PlannedAmount {
  amount: number;
  unit: AppUnit;
  /** How the amount was worked out, e.g. "10 g per plant × 300 plants". */
  basis: string;
}

/**
 * One application's amount from the owner's own rate. Null when the batch lacks what the rate
 * needs (number of plants, or an area).
 */
export function plannedAmount(rate: number, basis: RateBasis, product: ProductUnit, batch: { plants: number | null; areaM2: number | null }): PlannedAmount | null {
  if (!(rate > 0)) return null;
  const small: AppUnit = product === "L" ? "mL" : "g";
  let smallUnits: number; // g or mL
  let how: string;
  if (basis === "plant") {
    if (!batch.plants || batch.plants <= 0) return null;
    smallUnits = rate * batch.plants;
    how = `${fmt(rate)} ${small} per plant × ${fmt(batch.plants, 0)} plants`;
  } else {
    if (!batch.areaM2 || batch.areaM2 <= 0) return null;
    if (basis === "m2") {
      smallUnits = rate * batch.areaM2;
      how = `${fmt(rate)} ${small} per m² × ${fmt(batch.areaM2, 1)} m²`;
    } else {
      smallUnits = rate * 1000 * (batch.areaM2 / 10_000);
      how = `${fmt(rate)} ${product} per hectare × ${fmt(batch.areaM2 / 10_000, 4)} ha`;
    }
  }
  if (smallUnits >= 1000) return { amount: Math.round(smallUnits) / 1000, unit: product, basis: how };
  return { amount: Math.round(smallUnits * 10) / 10, unit: small, basis: how };
}

/** Adds amounts given in mixed units into the product's own unit (kg or L). */
export function inProductUnit(amount: number, unit: AppUnit): number {
  return unit === "g" || unit === "mL" ? amount / 1000 : unit === "t" ? amount * 1000 : amount;
}
