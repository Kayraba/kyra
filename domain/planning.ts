// Block occupancy and rotation checks. Deterministic and explainable; never changes plans.
import { daysBetween, addDays } from "./dates";

export interface PlanBatch {
  id: string;
  code: string;
  blockId: string | null;
  cropLabel: string;
  family: string | null;
  plantedOn: string | null;
  endsOn: string | null;
  expectedHarvestOn: string | null;
  status: string;
}

/** The days a batch occupies its block. null end = open-ended (still in the ground / perennial). */
export function occupancy(b: PlanBatch): { start: string; end: string | null } | null {
  if (!b.plantedOn) return null;
  if (b.endsOn) return { start: b.plantedOn, end: b.endsOn };
  if (b.status === "finished" || b.status === "failed") {
    // Finished without a clearing date: assume it occupied the block until expected harvest (or planting day).
    return { start: b.plantedOn, end: b.expectedHarvestOn && b.expectedHarvestOn >= b.plantedOn ? b.expectedHarvestOn : b.plantedOn };
  }
  return { start: b.plantedOn, end: null };
}

export function overlaps(a: { start: string; end: string | null }, b: { start: string; end: string | null }): boolean {
  const aEnd = a.end ?? "9999-12-31";
  const bEnd = b.end ?? "9999-12-31";
  return a.start <= bEnd && b.start <= aEnd;
}

export type PlanWarning =
  | { kind: "overlap"; blockId: string; a: string; b: string; message: string }
  | { kind: "rotation"; blockId: string; a: string; b: string; message: string };

/**
 * Overlap: two batches share a block at the same time. That can be intended (rows inside a field,
 * intercropping), so it is a warning to review, not an error.
 * Rotation: the same plant family follows itself in a block within `rotationYears` (0 = check off).
 */
export function planWarnings(batches: PlanBatch[], rotationYears: number): PlanWarning[] {
  const out: PlanWarning[] = [];
  const byBlock = new Map<string, PlanBatch[]>();
  for (const b of batches) if (b.blockId) byBlock.set(b.blockId, [...(byBlock.get(b.blockId) ?? []), b]);
  for (const [blockId, list] of byBlock) {
    const sorted = [...list].filter((b) => occupancy(b)).sort((x, y) => x.plantedOn!.localeCompare(y.plantedOn!) || x.code.localeCompare(y.code));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i]!;
        const b = sorted[j]!;
        const oa = occupancy(a)!;
        const ob = occupancy(b)!;
        if (overlaps(oa, ob)) {
          out.push({ kind: "overlap", blockId, a: a.id, b: b.id, message: `${a.code} and ${b.code} are in the block at the same time${oa.end ? ` (${a.code} until ${oa.end})` : ` (${a.code} has no clearing date)`}.` });
        } else if (rotationYears > 0 && a.family && b.family && a.family.trim().toLowerCase() === b.family.trim().toLowerCase()) {
          const gapDays = daysBetween(oa.end ?? oa.start, ob.start);
          if (gapDays < rotationYears * 365) {
            out.push({
              kind: "rotation",
              blockId,
              a: a.id,
              b: b.id,
              message: `${b.code} (${b.family}) follows ${a.code} (same family) ${gapDays < 30 ? "within a month" : `after ${Math.round(gapDays / 30.4)} months`} — your rotation setting asks for ${rotationYears} year${rotationYears === 1 ? "" : "s"}.`,
            });
          }
        }
      }
    }
  }
  return out;
}

export interface BlockFit {
  blockId: string;
  free: boolean;
  rotationOk: boolean;
  reasons: string[];
}

/** For a proposed planting window and crop family, which blocks are free and fit the rotation rule. */
export function findBlocks(
  blocks: { id: string; name: string }[],
  batches: PlanBatch[],
  window: { start: string; end: string | null },
  family: string | null,
  rotationYears: number,
): BlockFit[] {
  return blocks
    .map((blk) => {
      const reasons: string[] = [];
      const here = batches.filter((b) => b.blockId === blk.id);
      const clashes = here.filter((b) => {
        const o = occupancy(b);
        return o && overlaps(o, window);
      });
      for (const c of clashes) reasons.push(`Occupied by ${c.code} (${c.cropLabel})`);
      let rotationOk = true;
      if (rotationYears > 0 && family) {
        const limit = addDays(window.start, -rotationYears * 365);
        const same = here.filter((b) => {
          const o = occupancy(b);
          return o && b.family?.trim().toLowerCase() === family.trim().toLowerCase() && (o.end ?? o.start) >= limit && (o.end ?? o.start) <= window.start;
        });
        if (same.length) {
          rotationOk = false;
          reasons.push(`Same family (${family}) grown here recently: ${same.map((s) => s.code).join(", ")}`);
        }
      }
      return { blockId: blk.id, free: clashes.length === 0, rotationOk, reasons };
    })
    .sort((a, b) => Number(b.free && b.rotationOk) - Number(a.free && a.rotationOk) || Number(b.free) - Number(a.free));
}
