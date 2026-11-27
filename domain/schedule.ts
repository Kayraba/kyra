// Sowing reference, feeding schedules, season segments and planned revenue. Pure and deterministic.
import { addDays, daysBetween } from "./dates";
import { lineTotal } from "./money";

/** Day 0 for a batch: its nursery sowing date, else planting date minus the crop's nursery days. */
export function sowingDate(b: { sownOn: string | null; plantedOn: string | null }, crop: { nurseryDays: number | null }): { date: string; estimated: boolean } | null {
  if (b.sownOn) return { date: b.sownOn, estimated: false };
  if (!b.plantedOn) return null;
  const n = crop.nurseryDays ?? 0;
  return { date: n ? addDays(b.plantedOn, -n) : b.plantedOn, estimated: n > 0 };
}

export interface FeedStep {
  id: string;
  day: number;
  repeatEveryDays?: number | null;
  repeatUntilDay?: number | null;
  stage?: string | null;
  feed: string;
  how?: string | null;
}
export interface FeedEvent {
  key: string; // stable: step id + occurrence day
  stepId: string;
  date: string;
  day: number;
  stage: string | null;
  feed: string;
  how: string | null;
}

/** Expands a crop's feeding plan into dated events for one batch (repeats included, max 60 events). */
export function feedSchedule(steps: FeedStep[], sowing: string, endDate?: string | null): FeedEvent[] {
  const out: FeedEvent[] = [];
  for (const s of steps) {
    const days: number[] = [s.day];
    if (s.repeatEveryDays && s.repeatEveryDays > 0) {
      const until = s.repeatUntilDay ?? s.day;
      for (let d = s.day + s.repeatEveryDays; d <= until && days.length < 30; d += s.repeatEveryDays) days.push(d);
    }
    for (const d of days) {
      const date = addDays(sowing, d);
      if (endDate && date > endDate) continue;
      out.push({ key: `${s.id}:${d}`, stepId: s.id, date, day: d, stage: s.stage ?? null, feed: s.feed, how: s.how ?? null });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.feed.localeCompare(b.feed)).slice(0, 60);
}

export interface Segment {
  label: string;
  kind: "nursery" | "stage" | "growing" | "harvest";
  start: string;
  end: string; // inclusive
  index: number;
}

/**
 * The batch's season as coloured segments: the crop's stages (or nursery / growing / harvest when
 * the crop has no stages), ending at "Block free from", else at the end of the harvest window.
 */
export function seasonSegments(
  b: { sownOn: string | null; plantedOn: string | null; endsOn: string | null; expectedHarvestOn: string | null },
  crop: { nurseryDays: number | null; daysToHarvest: number | null; harvestWeeks: number | null },
  stages: { name: string; startsDay: number }[],
): { segments: Segment[]; sowing: string | null; harvestStart: string | null; end: string | null } {
  const sow = sowingDate(b, crop);
  if (!sow) return { segments: [], sowing: null, harvestStart: null, end: null };
  const harvestStart = b.expectedHarvestOn ?? (crop.daysToHarvest ? addDays(sow.date, crop.daysToHarvest) : null);
  const harvestEnd = harvestStart ? addDays(harvestStart, (crop.harvestWeeks ?? 4) * 7 - 1) : null;
  const end = b.endsOn ?? harvestEnd;
  const last = end ?? addDays(sow.date, 365);
  const segs: Segment[] = [];
  const sorted = [...stages].sort((x, y) => x.startsDay - y.startsDay);
  if (sorted.length) {
    sorted.forEach((s, i) => {
      const start = addDays(sow.date, s.startsDay);
      const next = sorted[i + 1];
      const stop = next ? addDays(sow.date, next.startsDay - 1) : last;
      if (start <= last) segs.push({ label: s.name, kind: /harvest/i.test(s.name) ? "harvest" : "stage", start, end: stop < last ? stop : last, index: i });
    });
  } else {
    let i = 0;
    if (b.plantedOn && b.plantedOn > sow.date) segs.push({ label: "Nursery", kind: "nursery", start: sow.date, end: addDays(b.plantedOn, -1), index: i++ });
    const growStart = b.plantedOn && b.plantedOn > sow.date ? b.plantedOn : sow.date;
    if (harvestStart && harvestStart > growStart) segs.push({ label: "Growing", kind: "growing", start: growStart, end: addDays(harvestStart, -1) < last ? addDays(harvestStart, -1) : last, index: i++ });
    else if (!harvestStart) segs.push({ label: "Growing", kind: "growing", start: growStart, end: last, index: i++ });
    if (harvestStart && harvestStart <= last) segs.push({ label: "Harvest", kind: "harvest", start: harvestStart, end: last, index: i++ });
  }
  return { segments: segs.filter((s) => s.end >= s.start), sowing: sow.date, harvestStart, end };
}

/** Position of a date range on a year bar, in percent. */
export function barPosition(start: string, end: string, yearStart: string, yearEnd: string) {
  const s = start < yearStart ? yearStart : start;
  const e = end > yearEnd ? yearEnd : end;
  if (e < s) return null;
  const len = daysBetween(yearStart, yearEnd) + 1;
  return { left: (daysBetween(yearStart, s) / len) * 100, width: ((daysBetween(s, e) + 1) / len) * 100 };
}

/** Planned harvest and revenue from the owner's own expected yield and price. Null when not set. */
export function plannedRevenue(quantity: number | null, yieldPerPlant: number | null, priceMinor: number | null): { harvest: number; revenueMinor: number | null } | null {
  if (!quantity || !yieldPerPlant) return null;
  const harvest = Math.round(quantity * yieldPerPlant * 1000) / 1000;
  return { harvest, revenueMinor: priceMinor === null ? null : lineTotal(harvest.toFixed(3), priceMinor) };
}
