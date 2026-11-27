// Yield estimates from the farm's own finished batches. Deterministic, explainable,
// and it says "not enough data" instead of guessing.

export interface PastBatch {
  id: string;
  code: string;
  quantity: number | null; // plants/trees planted
  quantityUnit: string | null;
  harvested: number; // total harvested in `unit`
}

export const MIN_BATCHES = 3;

export type YieldEstimate =
  | { ok: false; reason: string; used: number }
  | {
      ok: true;
      unit: string;
      perPlant: { median: number; low: number; high: number };
      used: { code: string; perPlant: number }[];
      backtestError: number | null; // mean absolute % error, leave-one-out; null if < 4 batches
      projected: { median: number; low: number; high: number } | null;
    };

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Baseline: harvest per planted unit (e.g. kg per tree) over past finished batches of the same crop,
 * with the same planting unit and harvest unit. Range = lowest–highest past batch.
 */
export function estimateYield(past: PastBatch[], unit: string, target?: { quantity: number | null; quantityUnit: string | null }): YieldEstimate {
  const plantUnit = target?.quantityUnit?.trim().toLowerCase() ?? null;
  const usable = past.filter((p) => p.quantity && p.quantity > 0 && p.harvested > 0 && (plantUnit === null || (p.quantityUnit ?? "").trim().toLowerCase() === plantUnit));
  if (usable.length < MIN_BATCHES)
    return {
      ok: false,
      used: usable.length,
      reason: `Not enough data: ${usable.length} finished batch${usable.length === 1 ? "" : "es"} of this crop with a planted quantity${plantUnit ? ` in "${plantUnit}"` : ""} and harvests in ${unit}. At least ${MIN_BATCHES} are needed.`,
    };
  const rates = usable.map((p) => ({ code: p.code, perPlant: p.harvested / p.quantity! }));
  const vals = rates.map((r) => r.perPlant);
  const perPlant = { median: round(median(vals)), low: round(Math.min(...vals)), high: round(Math.max(...vals)) };
  let backtestError: number | null = null;
  if (usable.length >= 4) {
    const errs = usable.map((p, i) => {
      const others = vals.filter((_, j) => j !== i);
      const predicted = median(others) * p.quantity!;
      return Math.abs(predicted - p.harvested) / p.harvested;
    });
    backtestError = round((errs.reduce((a, b) => a + b, 0) / errs.length) * 100, 1);
  }
  const q = target?.quantity && target.quantity > 0 ? target.quantity : null;
  return {
    ok: true,
    unit,
    perPlant,
    used: rates.map((r) => ({ code: r.code, perPlant: round(r.perPlant) })),
    backtestError,
    projected: q ? { median: round(perPlant.median * q, 1), low: round(perPlant.low * q, 1), high: round(perPlant.high * q, 1) } : null,
  };
}
