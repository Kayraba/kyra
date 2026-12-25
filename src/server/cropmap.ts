// Crop map: beds inside blocks, which planting sits where through the year, the layout score,
// and the placement helper. Kyra only ever suggests beds — nothing moves until it is applied.
import type { Database, Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { invalid, notFound } from "./errors";
import { seasonPlan } from "./cropbook";
import { can } from "@/domain/permissions";
import { isPlaced, optimiseMap, scoreMap, type BedBlock, type BedPlanting, type MapScore, type Placement } from "@/domain/beds";

export interface MapPlanting extends BedPlanting {
  status: string;
  art: string | null;
  harvestStart: string | null;
  blockName: string | null;
}

async function loadMap(db: Queryable, userId: string, farmId: string, year: number) {
  const plan = await seasonPlan(db, userId, farmId);
  const b = await db.query<{ id: string; name: string; bed_count: number | null }>(`SELECT id, name, bed_count FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]);
  const blocks: BedBlock[] = b.rows.map((x) => ({ id: x.id, name: x.name, beds: x.bed_count ?? 0 }));
  const ys = `${year}-01-01`;
  const ye = `${year}-12-31`;
  const all: MapPlanting[] = plan.rows
    .filter((r) => r.status !== "failed")
    .map((r) => ({
      id: r.id,
      code: r.code,
      cropLabel: r.label,
      family: r.family,
      demand: r.demand,
      blockId: r.blockId,
      bedFrom: r.bedFrom,
      bedSpan: Math.max(1, r.bedSpan ?? 1),
      // In the bed from the day it is planted out (or sown, when there is no nursery) until the plan's end.
      start: r.plantedOn ?? r.sowing,
      end: r.end,
      status: r.status,
      art: r.art,
      harvestStart: r.harvestStart,
      blockName: r.block,
    }));
  const blockMap = new Map(blocks.map((x) => [x.id, x]));
  const inYear = (p: MapPlanting) => !!p.start && p.start <= ye && (p.end ?? "9999-12-31") >= ys;
  // Judged: this year's plantings, plus earlier ones that have beds (they are the rotation history).
  const judged = all.filter((p) => inYear(p) || (p.start && p.start < ys && isPlaced(p, blockMap)));
  return { plan, blocks, blockMap, all, judged, inYear, rotationYears: plan.farm.settings?.rotationYears ?? 0 };
}

export async function cropMap(db: Queryable, userId: string, farmId: string, year: number) {
  const { role } = await assertCan(db, userId, farmId, "farm.view");
  const m = await loadMap(db, userId, farmId, year);
  const shown = m.all.filter(m.inYear);
  return {
    year,
    today: m.plan.today,
    blocks: m.blocks,
    plantings: shown,
    placed: shown.filter((p) => isPlaced(p, m.blockMap)),
    unplaced: shown.filter((p) => !isPlaced(p, m.blockMap)),
    score: scoreMap(m.judged, m.blocks, m.rotationYears),
    rotationYears: m.rotationYears,
    canEdit: can(role, "records.edit"),
  };
}

/** Divide a block into numbered beds (or 0 to remove them). Plantings on beds that no longer exist come off the map. */
export async function setBlockBeds(db: Database, userId: string, farmId: string, blockId: string, beds: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(blockId)) throw notFound("Block not found.");
  const n = beds.trim() === "" ? 0 : Number(beds);
  if (!Number.isInteger(n) || n < 0 || n > 500) throw invalid("Beds: a whole number from 0 to 500.");
  await db.tx(async (q) => {
    const r = await q.query(`UPDATE blocks SET bed_count=$3, updated_at=now() WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL RETURNING id`, [blockId, farmId, n || null]);
    if (!r.rows.length) throw notFound("Block not found.");
    await q.query(`UPDATE plantings SET bed_from=NULL, updated_at=now() WHERE farm_id=$1 AND block_id=$2 AND bed_from IS NOT NULL AND bed_from + COALESCE(bed_span,1) - 1 > $3`, [farmId, blockId, n]);
    await audit(q, farmId, userId, "set_beds", "block", blockId, { beds: n });
  });
}

async function writePlacement(q: Queryable, farmId: string, id: string, blockId: string, bedFrom: number | null, bedSpan: number) {
  const cur = await q.query<{ block_id: string | null }>(`SELECT block_id FROM plantings WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL FOR UPDATE`, [id, farmId]);
  if (!cur.rows.length) throw notFound("Batch not found.");
  if (cur.rows[0]!.block_id !== blockId) {
    await q.query(`UPDATE plantings SET block_id=$3, revision=revision+1, updated_at=now() WHERE id=$1 AND farm_id=$2`, [id, farmId, blockId]);
    // Open jobs for the batch follow it to its new block, as they do when the block is changed anywhere else.
    await q.query(`UPDATE tasks SET block_id=$3, updated_at=now() WHERE farm_id=$1 AND planting_id=$2 AND status='open' AND source_key IS NOT NULL`, [farmId, id, blockId]);
  }
  // Beds are written on their own: moving block clears the old beds first (see migration 0008).
  await q.query(`UPDATE plantings SET bed_from=$3, bed_span=$4, updated_at=now() WHERE id=$1 AND farm_id=$2`, [id, farmId, bedFrom, bedSpan]);
}

/** Put one planting on a run of beds, or (empty bedFrom) take it off its beds. */
export async function placePlanting(db: Database, userId: string, farmId: string, plantingId: string, input: { blockId: string; bedFrom: string; bedSpan: string; keepBlock?: boolean }) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(plantingId)) throw notFound("Batch not found.");
  if (input.keepBlock) {
    const r = await db.query(`UPDATE plantings SET bed_from=NULL, updated_at=now() WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL RETURNING id`, [plantingId, farmId]);
    if (!r.rows.length) throw notFound("Batch not found.");
    return;
  }
  if (!isUuid(input.blockId)) throw invalid("Choose a block.");
  const from = Number(input.bedFrom);
  const span = input.bedSpan.trim() === "" ? 1 : Number(input.bedSpan);
  if (!Number.isInteger(from) || from < 1) throw invalid("First bed: a whole number from 1.");
  if (!Number.isInteger(span) || span < 1 || span > 500) throw invalid("Beds needed: a whole number from 1.");
  await db.tx(async (q) => {
    const b = await q.query<{ bed_count: number | null; name: string }>(`SELECT bed_count, name FROM blocks WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [input.blockId, farmId]);
    if (!b.rows.length) throw invalid("That block is not on this farm.");
    const beds = b.rows[0]!.bed_count ?? 0;
    if (!beds) throw invalid(`${b.rows[0]!.name} is not divided into beds yet.`);
    if (from + span - 1 > beds) throw invalid(`${b.rows[0]!.name} has ${beds} bed${beds === 1 ? "" : "s"} — beds ${from}–${from + span - 1} don't fit.`);
    await writePlacement(q, farmId, plantingId, input.blockId, from, span);
    await audit(q, farmId, userId, "place", "planting", plantingId, { blockId: input.blockId, from, span });
  });
}

export interface OptimisePreview {
  placements: (Placement & { code: string; cropLabel: string; blockName: string; bedSpan: number; movesBlock: boolean })[];
  unplaced: { code: string; cropLabel: string; reason: string }[];
  before: MapScore;
  after: MapScore;
  scenarios: number;
}

/** What the placement helper would do — nothing is saved. */
export async function previewOptimise(db: Queryable, userId: string, farmId: string, year: number): Promise<OptimisePreview> {
  await assertCan(db, userId, farmId, "records.edit");
  const m = await loadMap(db, userId, farmId, year);
  if (!m.blocks.some((b) => b.beds > 0)) throw invalid("Divide at least one block into beds first.");
  const r = optimiseMap(m.judged, m.blocks, m.rotationYears, { rounds: 150 });
  const byId = new Map(m.all.map((p) => [p.id, p]));
  return {
    placements: r.placements.map((p) => {
      const pl = byId.get(p.id)!;
      return { ...p, code: pl.code, cropLabel: pl.cropLabel, blockName: m.blockMap.get(p.blockId)!.name, bedSpan: pl.bedSpan, movesBlock: pl.blockId !== p.blockId };
    }),
    unplaced: r.unplaced.map((u) => ({ code: byId.get(u.id)!.code, cropLabel: byId.get(u.id)!.cropLabel, reason: u.reason })),
    before: r.before,
    after: r.after,
    scenarios: r.scenarios,
  };
}

/** Saves the placements from a preview. Each is checked again: the bed must still exist and still be free. */
export async function applyPlacements(db: Database, userId: string, farmId: string, year: number, placements: Placement[]): Promise<number> {
  await assertCan(db, userId, farmId, "records.edit");
  if (!Array.isArray(placements) || placements.length > 500) throw invalid("Nothing to place.");
  for (const p of placements) if (!isUuid(p.id) || !isUuid(p.blockId) || !Number.isInteger(p.bedFrom) || p.bedFrom < 1) throw invalid("That suggestion is no longer valid. Run it again.");
  const m = await loadMap(db, userId, farmId, year);
  const current = m.all.map((p) => ({ ...p }));
  const byId = new Map(current.map((p) => [p.id, p]));
  for (const p of placements) {
    const pl = byId.get(p.id);
    const block = m.blockMap.get(p.blockId);
    if (!pl || !block || isPlaced(pl, m.blockMap) || p.bedFrom + pl.bedSpan - 1 > block.beds) throw invalid("The plan changed since this suggestion was made. Run it again.");
    if (pl.blockId && pl.blockId !== p.blockId) throw invalid("The plan changed since this suggestion was made. Run it again.");
    pl.blockId = p.blockId;
    pl.bedFrom = p.bedFrom;
  }
  const clash = scoreMap(current, m.blocks, 0).issues.find((i) => i.kind === "overlap" && placements.some((p) => p.id === i.a || p.id === i.b));
  if (clash) throw invalid("A bed in this suggestion has been taken since. Run it again.");
  await db.tx(async (q) => {
    for (const p of placements) await writePlacement(q, farmId, p.id, p.blockId, p.bedFrom, byId.get(p.id)!.bedSpan);
    await audit(q, farmId, userId, "optimise", "crop_map", farmId, { placed: placements.length, year });
  });
  return placements.length;
}
