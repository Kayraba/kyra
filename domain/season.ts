// Season planning maths: successions, plants from spacing, seed needs, revenue by month,
// block occupancy by month and workload by week. Pure and deterministic.
import { addDays, daysBetween } from "./dates";

export interface SuccessionInput {
  firstSowing: string;
  count: number; // how many plantings
  everyDays: number; // gap between plantings (ignored when count = 1)
  nurseryDays: number | null;
  daysToHarvest: number | null;
  harvestWeeks: number | null;
}
export interface SuccessionRow {
  n: number;
  sownOn: string | null; // nursery sowing (null when sown directly)
  plantedOn: string; // transplant or direct sowing
  harvestStart: string | null;
  harvestEnd: string | null;
}

/** Plantings every N days: each has its own nursery, planting and harvest dates. */
export function succession(i: SuccessionInput): SuccessionRow[] {
  const count = Math.max(1, Math.min(52, Math.floor(i.count)));
  const out: SuccessionRow[] = [];
  for (let n = 0; n < count; n++) {
    const sow = addDays(i.firstSowing, n * (count > 1 ? i.everyDays : 0));
    const nursery = i.nurseryDays ?? 0;
    const hs = i.daysToHarvest ? addDays(sow, i.daysToHarvest) : null;
    out.push({
      n: n + 1,
      sownOn: nursery > 0 ? sow : null,
      plantedOn: addDays(sow, nursery),
      harvestStart: hs,
      harvestEnd: hs ? addDays(hs, (i.harvestWeeks ?? 4) * 7 - 1) : null,
    });
  }
  return out;
}

/** How many plants fit in an area at a given in-row and between-row spacing (cm). */
export function plantsForArea(areaM2: number, spacingCm: number, rowSpacingCm: number): number {
  if (!(areaM2 > 0) || !(spacingCm > 0) || !(rowSpacingCm > 0)) return 0;
  return Math.floor(areaM2 / ((spacingCm / 100) * (rowSpacingCm / 100)));
}

/** Seeds to buy: plants ÷ germination rate, plus a safety margin for losses, rounded up. */
export function seedsNeeded(plants: number, germinationPct: number | null, safetyPct = 15): number {
  if (!(plants > 0)) return 0;
  const g = germinationPct && germinationPct > 0 ? germinationPct / 100 : 0.8;
  return Math.ceil((plants / g) * (1 + safetyPct / 100));
}

const monthKey = (iso: string) => iso.slice(0, 7);

/** Spreads an amount evenly over the days of a window and totals it per month (YYYY-MM). */
export function spreadByMonth(amount: number, start: string, end: string): Record<string, number> {
  const days = daysBetween(start, end) + 1;
  if (days <= 0 || !amount) return {};
  const out: Record<string, number> = {};
  for (let d = 0; d < days; d++) {
    const k = monthKey(addDays(start, d));
    out[k] = (out[k] ?? 0) + amount / days;
  }
  return out;
}

export function monthsOf(year: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

/** Share of block-days in each month that have something growing (0–1). Overlaps count once. */
export function occupancyByMonth(blockIds: string[], spans: { blockId: string; start: string; end: string | null }[], year: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!blockIds.length) return out;
  for (const m of monthsOf(year)) {
    const first = `${m}-01`;
    const next = m.endsWith("12") ? `${year + 1}-01-01` : `${year}-${String(Number(m.slice(5)) + 1).padStart(2, "0")}-01`;
    const days = daysBetween(first, next);
    let used = 0;
    for (const b of blockIds) {
      const mine = spans.filter((s) => s.blockId === b);
      for (let d = 0; d < days; d++) {
        const day = addDays(first, d);
        if (mine.some((s) => s.start <= day && (s.end === null || s.end >= day))) used++;
      }
    }
    out[m] = used / (days * blockIds.length);
  }
  return out;
}

/** Monday of the ISO week containing the date. */
export function weekStart(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7));
}

export function countByWeek(dates: string[], from: string, weeks: number): { week: string; count: number }[] {
  const start = weekStart(from);
  const rows = Array.from({ length: weeks }, (_, i) => ({ week: addDays(start, i * 7), count: 0 }));
  for (const d of dates) {
    const i = Math.floor(daysBetween(start, d) / 7);
    if (i >= 0 && i < weeks) rows[i]!.count++;
  }
  return rows;
}
