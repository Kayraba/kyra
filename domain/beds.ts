// Beds: where each planting sits inside a block, how good the layout is, and a placement helper.
// Pure and deterministic. The score only counts things that can be read from the plan itself:
// plantings that have a bed, beds used by two plantings at once, a plant family following itself,
// and a heavy feeder following a heavy feeder. Nothing here changes a plan by itself.
import { daysBetween } from "./dates";

export type Demand = "light" | "medium" | "heavy";

export interface BedBlock {
  id: string;
  name: string;
  beds: number; // 0 = not divided into beds
}

export interface BedPlanting {
  id: string;
  code: string;
  cropLabel: string;
  family: string | null;
  demand: Demand | null;
  blockId: string | null;
  bedFrom: number | null;
  bedSpan: number; // beds needed (at least 1)
  start: string | null; // date it goes into the ground
  end: string | null; // date the bed is free again; null = stays in the ground
}

const FAR = "9999-12-31";
const sameFamily = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** A planting has a usable place when its block has beds and its run of beds fits inside the block. */
export function isPlaced(p: BedPlanting, blocks: Map<string, BedBlock>): boolean {
  if (!p.blockId || !p.bedFrom || !p.start) return false;
  const b = blocks.get(p.blockId);
  return !!b && b.beds > 0 && p.bedFrom >= 1 && p.bedFrom + p.bedSpan - 1 <= b.beds;
}

const timeOverlap = (a: BedPlanting, b: BedPlanting) => a.start! <= (b.end ?? FAR) && b.start! <= (a.end ?? FAR);

/** bed key → the plantings in that bed, earliest first. */
function byBed(plantings: BedPlanting[], blocks: Map<string, BedBlock>): Map<string, BedPlanting[]> {
  const out = new Map<string, BedPlanting[]>();
  for (const p of plantings) {
    if (!isPlaced(p, blocks)) continue;
    for (let i = 0; i < p.bedSpan; i++) {
      const k = `${p.blockId}:${p.bedFrom! + i}`;
      out.set(k, [...(out.get(k) ?? []), p]);
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.start!.localeCompare(b.start!) || a.code.localeCompare(b.code));
  return out;
}

export interface MapIssue {
  kind: "overlap" | "rotation" | "fertility";
  blockId: string;
  bed: number;
  a: string;
  b: string;
  message: string;
}

export interface MapScore {
  /** 0–1, or null when there is nothing to judge. */
  overall: number | null;
  placement: { value: number | null; placed: number; total: number };
  rotation: { value: number | null; ok: number; checked: number };
  fertility: { value: number | null; ok: number; checked: number };
  overlap: { value: number | null; clean: number; placed: number };
  issues: MapIssue[];
}

/**
 * rotationYears = the farm's own rotation gap. 0 means only "the same family straight after itself
 * in the same bed" is counted.
 */
export function scoreMap(plantings: BedPlanting[], blockList: BedBlock[], rotationYears: number): MapScore {
  const blocks = new Map(blockList.map((b) => [b.id, b]));
  const dated = plantings.filter((p) => p.start);
  const placed = dated.filter((p) => isPlaced(p, blocks));
  const issues: MapIssue[] = [];
  const clashing = new Set<string>();
  const rot = new Map<string, boolean>(); // planting id → follows the rule in every bed it uses
  const fert = new Map<string, boolean>();
  const seen = new Set<string>();
  const once = (key: string) => (seen.has(key) ? false : (seen.add(key), true));

  for (const [key, list] of byBed(plantings, blocks)) {
    const [blockId, bedText] = key.split(":") as [string, string];
    const bed = Number(bedText);
    for (let j = 1; j < list.length; j++) {
      const cur = list[j]!;
      let rotChecked = false;
      let rotOk = true;
      for (let i = 0; i < j; i++) {
        const prev = list[i]!;
        if (timeOverlap(prev, cur)) {
          clashing.add(prev.id).add(cur.id);
          if (once(`o:${prev.id}:${cur.id}`)) issues.push({ kind: "overlap", blockId, bed, a: prev.id, b: cur.id, message: `${prev.code} and ${cur.code} are in the same bed at the same time.` });
          continue;
        }
        const isPrevious = i === j - 1;
        const gap = daysBetween(prev.end ?? prev.start!, cur.start!);
        const inWindow = rotationYears > 0 ? gap < rotationYears * 365 : isPrevious;
        if (inWindow && prev.family && cur.family) {
          rotChecked = true;
          if (sameFamily(prev.family, cur.family)) {
            rotOk = false;
            if (once(`r:${prev.id}:${cur.id}`))
              issues.push({ kind: "rotation", blockId, bed, a: prev.id, b: cur.id, message: `${cur.code} follows ${prev.code} in the same bed — both ${cur.family}${rotationYears > 0 ? ` (your rotation gap is ${rotationYears} year${rotationYears === 1 ? "" : "s"})` : ""}.` });
          }
        }
        if (isPrevious && prev.demand && cur.demand) {
          const ok = !(prev.demand === "heavy" && cur.demand === "heavy");
          fert.set(cur.id, (fert.get(cur.id) ?? true) && ok);
          if (!ok && once(`f:${prev.id}:${cur.id}`)) issues.push({ kind: "fertility", blockId, bed, a: prev.id, b: cur.id, message: `${cur.code} is a heavy feeder straight after ${prev.code}, another heavy feeder.` });
        }
      }
      if (rotChecked) rot.set(cur.id, (rot.get(cur.id) ?? true) && rotOk);
    }
  }

  const ratio = (ok: number, n: number) => (n > 0 ? ok / n : null);
  const rotOkCount = [...rot.values()].filter(Boolean).length;
  const fertOkCount = [...fert.values()].filter(Boolean).length;
  const clean = placed.filter((p) => !clashing.has(p.id)).length;
  const parts = [ratio(placed.length, dated.length), ratio(rotOkCount, rot.size), ratio(fertOkCount, fert.size), ratio(clean, placed.length)].filter((v): v is number => v !== null);
  return {
    overall: parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null,
    placement: { value: ratio(placed.length, dated.length), placed: placed.length, total: dated.length },
    rotation: { value: ratio(rotOkCount, rot.size), ok: rotOkCount, checked: rot.size },
    fertility: { value: ratio(fertOkCount, fert.size), ok: fertOkCount, checked: fert.size },
    overlap: { value: ratio(clean, placed.length), clean, placed: placed.length },
    issues,
  };
}

// ---------- Placement helper ----------

/** Small seeded generator so the same plan always gives the same suggestion. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Placement {
  id: string;
  blockId: string;
  bedFrom: number;
}
export interface OptimiseResult {
  placements: Placement[];
  unplaced: { id: string; reason: string }[];
  before: MapScore;
  after: MapScore;
  scenarios: number;
}

/**
 * Finds beds for plantings that have none. Plantings that already have beds are never moved, and a
 * planting that already has a block stays in that block. Tries `rounds` different orders and keeps
 * the layout with the best score.
 */
export function optimiseMap(plantings: BedPlanting[], blockList: BedBlock[], rotationYears: number, opts: { rounds?: number; seed?: number } = {}): OptimiseResult {
  const blocks = new Map(blockList.map((b) => [b.id, b]));
  const withBeds = blockList.filter((b) => b.beds > 0);
  const before = scoreMap(plantings, blockList, rotationYears);
  const movable = plantings.filter((p) => p.start && !isPlaced(p, blocks));
  const fixed = plantings.filter((p) => isPlaced(p, blocks));
  const rounds = Math.max(1, Math.min(400, opts.rounds ?? 120));
  const rand = rng(opts.seed ?? 20260101);

  const candidatesFor = (p: BedPlanting) => (p.blockId ? withBeds.filter((b) => b.id === p.blockId) : withBeds);

  let best: { placements: Placement[]; score: MapScore; value: number } | null = null;
  let scenarios = 0;
  for (let r = 0; r < rounds && movable.length; r++) {
    // Widest plantings first (hardest to fit), then earliest; later rounds shuffle the ties.
    const order = movable
      .map((p) => ({ p, jitter: r === 0 ? 0 : rand() }))
      .sort((x, y) => y.p.bedSpan - x.p.bedSpan || (r === 0 ? x.p.start!.localeCompare(y.p.start!) : x.jitter - y.jitter) || x.p.code.localeCompare(y.p.code))
      .map((x) => x.p);
    const current: BedPlanting[] = fixed.map((p) => ({ ...p }));
    const beds = byBed(current, blocks);
    const placements: Placement[] = [];
    for (const p of order) {
      let pick: { blockId: string; from: number; cost: number } | null = null;
      for (const b of candidatesFor(p)) {
        for (let from = 1; from + p.bedSpan - 1 <= b.beds; from++) {
          let cost = 0;
          let free = true;
          for (let i = 0; i < p.bedSpan && free; i++) {
            const here = beds.get(`${b.id}:${from + i}`) ?? [];
            for (const q of here) {
              if (timeOverlap(q, p)) {
                free = false;
                break;
              }
            }
            if (!free) break;
            const earlier = here.filter((q) => q.start! < p.start!);
            const later = here.filter((q) => q.start! > p.start!);
            const prev = earlier[earlier.length - 1];
            const next = later[0];
            for (const q of here) {
              const gap = q.start! < p.start! ? daysBetween(q.end ?? q.start!, p.start!) : daysBetween(p.end ?? p.start!, q.start!);
              const near = rotationYears > 0 ? gap < rotationYears * 365 : q === prev || q === next;
              if (near && sameFamily(q.family, p.family)) cost += 10;
            }
            if (prev?.demand === "heavy" && p.demand === "heavy") cost += 3;
            if (next?.demand === "heavy" && p.demand === "heavy") cost += 3;
          }
          if (!free) continue;
          // Ties: fill beds from the first one, with a little variety between rounds.
          const tie = from / 1000 + (r === 0 ? 0 : rand() / 100);
          if (!pick || cost + tie < pick.cost) pick = { blockId: b.id, from, cost: cost + tie };
        }
      }
      if (!pick) continue;
      const placed: BedPlanting = { ...p, blockId: pick.blockId, bedFrom: pick.from };
      current.push(placed);
      for (let i = 0; i < p.bedSpan; i++) {
        const k = `${pick.blockId}:${pick.from + i}`;
        beds.set(k, [...(beds.get(k) ?? []), placed].sort((a, b2) => a.start!.localeCompare(b2.start!)));
      }
      placements.push({ id: p.id, blockId: pick.blockId, bedFrom: pick.from });
    }
    scenarios++;
    const rest = plantings.filter((p) => !current.some((c) => c.id === p.id));
    const score = scoreMap([...current, ...rest], blockList, rotationYears);
    const value = (score.overall ?? 0) + placements.length / 1e6;
    if (!best || value > best.value) best = { placements, score, value };
  }

  const placements = best?.placements ?? [];
  const done = new Set(placements.map((p) => p.id));
  const unplaced = movable
    .filter((p) => !done.has(p.id))
    .map((p) => {
      const cands = candidatesFor(p);
      const reason = !withBeds.length
        ? "No block has beds yet."
        : !cands.length
          ? "Its block is not divided into beds."
          : cands.every((b) => b.beds < p.bedSpan)
            ? `Needs ${p.bedSpan} beds side by side — more than ${p.blockId ? "its block" : "any block"} has.`
            : "No run of free beds for its dates.";
      return { id: p.id, reason };
    });
  return { placements, unplaced, before, after: best?.score ?? before, scenarios };
}
