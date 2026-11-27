// Planning timeline, rotation/overlap warnings, block finder, map boundaries and yield estimates.
import type { Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { invalid, notFound } from "./errors";
import { cropLabel, expectedHarvest } from "@/domain/crops";
import { findBlocks, planWarnings, type PlanBatch } from "@/domain/planning";
import { convertArea, polygonArea, toSquareMetres, validatePolygon, type AreaUnit, type PolygonGeometry } from "@/domain/geo";
import { estimateYield, type PastBatch } from "@/domain/yield";
import { isIsoDate, todayIn } from "@/domain/dates";
import { sowingDate } from "@/domain/schedule";

export async function planBatches(db: Queryable, farmId: string): Promise<PlanBatch[]> {
  const r = await db.query<{ id: string; batch_code: string; block_id: string | null; name: string; variety: string; family: string | null; planted_on: string | null; sown_on: string | null; nursery_days: number | null; ends_on: string | null; expected_harvest_on: string | null; days_to_harvest: number | null; status: string }>(
    `SELECT p.id, p.batch_code, p.block_id, c.name, c.variety, c.family, p.planted_on::text AS planted_on, p.sown_on::text AS sown_on, c.nursery_days, p.ends_on::text AS ends_on,
            p.expected_harvest_on::text AS expected_harvest_on, c.days_to_harvest, p.status
       FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
      WHERE p.farm_id=$1 AND p.archived_at IS NULL ORDER BY p.planted_on NULLS LAST, lower(p.batch_code)`,
    [farmId],
  );
  return r.rows.map((b) => ({
    id: b.id,
    code: b.batch_code,
    blockId: b.block_id,
    cropLabel: cropLabel(b),
    family: b.family,
    plantedOn: b.planted_on,
    endsOn: b.ends_on,
    expectedHarvestOn: expectedHarvest({ plantedOn: sowingDate({ sownOn: b.sown_on, plantedOn: b.planted_on }, { nurseryDays: b.nursery_days })?.date ?? null, expectedHarvestOn: b.expected_harvest_on }, { daysToHarvest: b.days_to_harvest }).date,
    status: b.status,
  }));
}

export async function planningData(db: Queryable, userId: string, farmId: string) {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  const blocks = await db.query<{ id: string; name: string }>(`SELECT id, name FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]);
  const batches = await planBatches(db, farmId);
  const rotationYears = farm.settings?.rotationYears ?? 0;
  const families = await db.query<{ family: string }>(`SELECT DISTINCT family FROM crops WHERE farm_id=$1 AND archived_at IS NULL AND family IS NOT NULL AND family <> '' ORDER BY family`, [farmId]);
  return { today: todayIn(farm.timezone), blocks: blocks.rows, batches, warnings: planWarnings(batches, rotationYears), rotationYears, families: families.rows.map((f) => f.family) };
}

export async function suggestBlocks(db: Queryable, userId: string, farmId: string, q: { start: string; end?: string; family?: string }) {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  if (!isIsoDate(q.start)) throw invalid("Choose a planting date.");
  const end = q.end?.trim() || null;
  if (end && (!isIsoDate(end) || end < q.start)) throw invalid("The end date must be on or after the planting date.");
  const blocks = await db.query<{ id: string; name: string }>(`SELECT id, name FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]);
  const fits = findBlocks(blocks.rows, await planBatches(db, farmId), { start: q.start, end }, q.family?.trim() || null, farm.settings?.rotationYears ?? 0);
  const name = new Map(blocks.rows.map((b) => [b.id, b.name]));
  return fits.map((f) => ({ ...f, name: name.get(f.blockId) ?? "?" }));
}

// ---------- Map ----------

export interface MapBlock {
  id: string;
  name: string;
  kind: string | null;
  area: number | null;
  area_unit: AreaUnit;
  boundary: PolygonGeometry | null;
  revision: number;
  measured_m2: number | null;
  current: string[]; // active batch codes
  crop: string | null; // main crop growing now
  color: string; // map colour for that crop
}

const CROP_COLORS = ["#2f6b4f", "#b4643c", "#6b4c9a", "#c9a227", "#2b7a8c", "#a83f5b", "#5f8f2e", "#8a5a2b"];
export function cropColor(name: string | null) {
  if (!name) return "#9aa59f";
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CROP_COLORS[h % CROP_COLORS.length]!;
}

export async function mapData(db: Queryable, userId: string, farmId: string) {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<Omit<MapBlock, "measured_m2" | "current">>(
    `SELECT id, name, kind, area::float8 AS area, area_unit, boundary, revision FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`,
    [farmId],
  );
  const active = await db.query<{ block_id: string; batch_code: string; name: string; variety: string }>(
    `SELECT p.block_id, p.batch_code, c.name, c.variety FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
      WHERE p.farm_id=$1 AND p.archived_at IS NULL AND p.block_id IS NOT NULL AND p.status IN ('planned','growing','harvesting')`,
    [farmId],
  );
  const blocks: MapBlock[] = r.rows.map((b) => {
    const here = active.rows.filter((a) => a.block_id === b.id);
    const crop = here[0] ? here[0].name : null;
    return {
      ...b,
      measured_m2: b.boundary ? Math.round(polygonArea(b.boundary) * 10) / 10 : null,
      current: here.map((a) => `${a.batch_code} · ${cropLabel(a)}`),
      crop,
      color: cropColor(crop),
    };
  });
  return { farm, blocks };
}

/** Saves (or clears) a block's boundary. Optionally sets the block's area from the measured shape. */
export async function saveBoundary(db: Queryable, userId: string, farmId: string, blockId: string, geometry: unknown | null, useMeasuredArea: boolean) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(blockId)) throw notFound("Block not found.");
  let boundary: PolygonGeometry | null = null;
  if (geometry !== null) {
    const v = validatePolygon(geometry);
    if ("error" in v) throw invalid(v.error);
    boundary = v.geometry;
  }
  const b = await db.query<{ area_unit: AreaUnit }>(`SELECT area_unit FROM blocks WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [blockId, farmId]);
  if (!b.rows[0]) throw notFound("Block not found.");
  const area = boundary && useMeasuredArea ? Math.round(convertArea(polygonArea(boundary), b.rows[0].area_unit) * 10_000) / 10_000 : undefined;
  await db.query(
    `UPDATE blocks SET boundary=$3, area=CASE WHEN $4::boolean THEN $5::numeric ELSE area END, revision=revision+1, updated_at=now() WHERE id=$1 AND farm_id=$2`,
    [blockId, farmId, boundary ? JSON.stringify(boundary) : null, area !== undefined, area ?? null],
  );
  await audit(db, farmId, userId, boundary ? "save_boundary" : "clear_boundary", "block", blockId);
  return { measuredM2: boundary ? polygonArea(boundary) : null, area };
}

export async function exportGeoJson(db: Queryable, userId: string, farmId: string) {
  const { blocks, farm } = await mapData(db, userId, farmId);
  return {
    type: "FeatureCollection",
    name: farm.name,
    features: blocks
      .filter((b) => b.boundary)
      .map((b) => ({ type: "Feature", geometry: b.boundary, properties: { name: b.name, kind: b.kind, area: b.area, area_unit: b.area_unit, measured_m2: b.measured_m2, kyra_id: b.id } })),
  };
}

/** Imports polygons from a GeoJSON FeatureCollection, matched to existing blocks by kyra_id or name. */
export async function importGeoJson(db: Queryable, userId: string, farmId: string, json: unknown) {
  await assertCan(db, userId, farmId, "records.edit");
  const fc = json as { type?: string; features?: { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }[] };
  if (fc?.type !== "FeatureCollection" || !Array.isArray(fc.features)) throw invalid("Expected a GeoJSON FeatureCollection.");
  if (fc.features.length > 500) throw invalid("Too many shapes (max 500).");
  const blocks = await db.query<{ id: string; name: string }>(`SELECT id, name FROM blocks WHERE farm_id=$1 AND archived_at IS NULL`, [farmId]);
  const matched: string[] = [];
  const skipped: string[] = [];
  for (const [i, f] of fc.features.entries()) {
    const props = f.properties ?? {};
    const label = String(props.name ?? props.Name ?? props.kyra_id ?? `shape ${i + 1}`);
    let geom: unknown = f.geometry;
    if (f.geometry?.type === "MultiPolygon" && Array.isArray(f.geometry.coordinates) && f.geometry.coordinates.length === 1) geom = { type: "Polygon", coordinates: f.geometry.coordinates[0] };
    const target = blocks.rows.find((b) => b.id === props.kyra_id) ?? blocks.rows.find((b) => b.name.trim().toLowerCase() === String(props.name ?? props.Name ?? "").trim().toLowerCase());
    if (!target) {
      skipped.push(`${label}: no block with this name — add it on the Blocks sheet first`);
      continue;
    }
    const v = validatePolygon(geom);
    if ("error" in v) {
      skipped.push(`${label}: ${v.error}`);
      continue;
    }
    await saveBoundary(db, userId, farmId, target.id, v.geometry, false);
    matched.push(target.name);
  }
  return { matched, skipped };
}

// ---------- Yield estimate ----------

export async function yieldEstimateForBatch(db: Queryable, userId: string, farmId: string, batchId: string) {
  await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(batchId)) throw notFound();
  const b = await db.query<{ crop_id: string; quantity: number | null; quantity_unit: string | null }>(
    `SELECT crop_id, quantity::float8 AS quantity, quantity_unit FROM plantings WHERE id=$1 AND farm_id=$2`,
    [batchId, farmId],
  );
  if (!b.rows[0]) throw notFound();
  return yieldEstimates(db, farmId, b.rows[0].crop_id, { quantity: b.rows[0].quantity, quantityUnit: b.rows[0].quantity_unit }, batchId);
}

export async function yieldEstimateForCrop(db: Queryable, userId: string, farmId: string, cropId: string) {
  await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(cropId)) throw notFound();
  return yieldEstimates(db, farmId, cropId, undefined, null);
}

/** One estimate per harvest unit used for this crop (kg and crates are never mixed). */
async function yieldEstimates(db: Queryable, farmId: string, cropId: string, target: { quantity: number | null; quantityUnit: string | null } | undefined, excludeId: string | null) {
  const r = await db.query<{ id: string; batch_code: string; quantity: number | null; quantity_unit: string | null; unit: string; harvested: number }>(
    `SELECT p.id, p.batch_code, p.quantity::float8 AS quantity, p.quantity_unit, h.unit, sum(h.quantity)::float8 AS harvested
       FROM plantings p JOIN harvests h ON h.planting_id=p.id AND h.farm_id=p.farm_id
      WHERE p.farm_id=$1 AND p.crop_id=$2 AND p.status='finished' AND p.archived_at IS NULL AND ($3::uuid IS NULL OR p.id <> $3)
      GROUP BY p.id, p.batch_code, p.quantity, p.quantity_unit, h.unit ORDER BY p.batch_code`,
    [farmId, cropId, excludeId],
  );
  const units = [...new Set(r.rows.map((x) => x.unit))];
  if (!units.length) return [{ unit: null, estimate: estimateYield([], "your harvest unit", target) }];
  return units.map((unit) => ({
    unit,
    estimate: estimateYield(
      r.rows.filter((x) => x.unit === unit).map((x): PastBatch => ({ id: x.id, code: x.batch_code, quantity: x.quantity, quantityUnit: x.quantity_unit, harvested: x.harvested })),
      unit,
      target,
    ),
  }));
}

export { toSquareMetres };
