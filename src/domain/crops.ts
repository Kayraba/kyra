import { addDays, daysBetween } from "./dates";

export interface StageDef {
  id?: string;
  name: string;
  startsDay: number;
  instructions?: string | null;
  workerChecks?: string | null;
  askOwnerWhen?: string | null;
}

export type HarvestEstimate =
  | { date: string; source: "override" }
  | { date: string; source: "crop"; daysToHarvest: number }
  | { date: null; source: "unknown"; reason: string };

/** Expected harvest: explicit batch override wins; otherwise planting date + crop's days to harvest. */
export function expectedHarvest(p: { plantedOn: string | null; expectedHarvestOn: string | null }, crop: { daysToHarvest: number | null }): HarvestEstimate {
  if (p.expectedHarvestOn) return { date: p.expectedHarvestOn, source: "override" };
  if (!p.plantedOn) return { date: null, source: "unknown", reason: "No planting date yet" };
  if (!crop.daysToHarvest) return { date: null, source: "unknown", reason: "Crop has no 'days to harvest' set" };
  return { date: addDays(p.plantedOn, crop.daysToHarvest), source: "crop", daysToHarvest: crop.daysToHarvest };
}

export interface StageStatus<S extends StageDef = StageDef> {
  day: number | null; // days since planting (0 = planting day); null if not planted / future
  current: S | null;
  next: S | null;
  daysUntilNext: number | null;
  startedToday: boolean;
}

/** Which of the owner's stages a batch is in today. Pure and deterministic. */
export function stageOn<S extends StageDef>(stages: S[], plantedOn: string | null, today: string): StageStatus<S> {
  const sorted = [...stages].sort((a, b) => a.startsDay - b.startsDay);
  if (!plantedOn) return { day: null, current: null, next: sorted[0] ?? null, daysUntilNext: null, startedToday: false };
  const day = daysBetween(plantedOn, today);
  if (day < 0) return { day, current: null, next: sorted[0] ?? null, daysUntilNext: sorted[0] ? sorted[0].startsDay - day : null, startedToday: false };
  let current: S | null = null;
  let next: S | null = null;
  for (const s of sorted) {
    if (s.startsDay <= day) current = s;
    else {
      next = s;
      break;
    }
  }
  return { day, current, next, daysUntilNext: next ? next.startsDay - day : null, startedToday: current?.startsDay === day };
}

export function cropLabel(c: { name: string; variety?: string | null }): string {
  return c.variety ? `${c.name} — ${c.variety}` : c.name;
}

export const PLANTING_STATUSES = ["planned", "growing", "harvesting", "finished", "failed"] as const;
export type PlantingStatus = (typeof PLANTING_STATUSES)[number];
