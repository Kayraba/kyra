// Excel-style workbook: load and save crops, planting batches and blocks.
// A save is one database transaction: either every changed row is stored or none is.
import { withReschedule, type RescheduleDecisions, type ReschedulePreview } from "./reschedule";
import { todayIn } from "@/domain/dates";
import type { Database, Queryable } from "./db-core";
import { assertCan, audit } from "./farms";
import { minorDigits, minorToDecimal } from "@/domain/money";
import { SHEETS, cropLabel, isBlankRow, validateRow, type CellValue, type GridRow, type Refs, type SheetKey } from "@/domain/workbook";

export interface SheetData {
  rows: GridRow[];
}
export interface WorkbookData {
  crops: GridRow[];
  plantings: GridRow[];
  blocks: GridRow[];
  refs: Refs;
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export async function loadRefs(q: Queryable, farmId: string): Promise<Refs> {
  const crops = await q.query<{ id: string; name: string; variety: string }>(
    `SELECT id, name, variety FROM crops WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name), lower(variety)`,
    [farmId],
  );
  const blocks = await q.query<{ id: string; name: string }>(`SELECT id, name FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]);
  return {
    crops: crops.rows.map((c) => ({ id: c.id, label: cropLabel(c) })),
    blocks: blocks.rows.map((b) => ({ id: b.id, label: b.name })),
  };
}

export async function loadWorkbook(db: Queryable, userId: string, farmId: string): Promise<WorkbookData> {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  const refs = await loadRefs(db, farmId);
  const cropById = new Map(refs.crops.map((c) => [c.id, c.label]));
  const blockById = new Map(refs.blocks.map((b) => [b.id, b.label]));

  const crops = await db.query<Record<string, unknown>>(
    `SELECT id, revision, name, variety, family, days_to_harvest, nursery_days, harvest_weeks, germination_pct, spacing_cm::float8 AS spacing_cm, row_spacing_cm::float8 AS row_spacing_cm,
            watering, yield_per_plant::float8 AS yield_per_plant, yield_unit, planned_price_minor, notes
       FROM crops WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name), lower(variety)`,
    [farmId],
  );
  for (const c of crops.rows) c.planned_price = c.planned_price_minor === null || c.planned_price_minor === undefined ? "" : minorToDecimal(Number(c.planned_price_minor), farm.currency);
  const plantings = await db.query<Record<string, unknown>>(
    `SELECT id, revision, batch_code, crop_id, block_id, sown_on::text AS sown_on, planted_on::text AS planted_on, quantity::float8 AS quantity, quantity_unit,
            spacing_cm::float8 AS spacing_cm, row_spacing_cm::float8 AS row_spacing_cm, watering,
            expected_harvest_on::text AS expected_harvest_on, ends_on::text AS ends_on, status, notes
       FROM plantings WHERE farm_id=$1 AND archived_at IS NULL ORDER BY planted_on NULLS LAST, lower(batch_code)`,
    [farmId],
  );
  const blocks = await db.query<Record<string, unknown>>(
    `SELECT id, revision, name, kind, area::float8 AS area, area_unit, notes FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`,
    [farmId],
  );

  const toRow = (sheet: SheetKey, r: Record<string, unknown>): GridRow => {
    const values: Record<string, string> = {};
    for (const c of SHEETS[sheet].columns) {
      if (c.type === "crop") values[c.key] = cropById.get(str(r.crop_id)) ?? "";
      else if (c.type === "block") values[c.key] = blockById.get(str(r.block_id)) ?? "";
      else values[c.key] = str(r[c.key]);
    }
    return { key: str(r.id), id: str(r.id), revision: Number(r.revision), values };
  };

  return {
    crops: crops.rows.map((r) => toRow("crops", r)),
    plantings: plantings.rows.map((r) => toRow("plantings", r)),
    blocks: blocks.rows.map((r) => toRow("blocks", r)),
    refs,
  };
}

export interface SaveRow {
  key: string;
  id?: string;
  revision?: number;
  values: Record<string, string>;
  archived?: boolean;
}
export type SaveInput = Partial<Record<SheetKey, SaveRow[]>>;
export type RowErrors = Record<string, Record<string, string>>; // `${sheet}:${rowKey}` -> column -> message
export type SaveResult =
  | { ok: true; counts: Record<SheetKey, { created: number; updated: number; removed: number }>; rescheduled?: ReschedulePreview }
  | { ok: false; message: string; errors: RowErrors; /** Crew tasks are affected: confirm this preview to save. */ preview?: ReschedulePreview };

class SaveFailed extends Error {
  constructor(
    public errors: RowErrors,
    message: string,
  ) {
    super(message);
  }
}

const MAX_ROWS = 5000;

export async function saveWorkbook(db: Database, userId: string, farmId: string, input: SaveInput, confirm?: RescheduleDecisions, mode: "save" | "preview" = "save"): Promise<SaveResult> {
  const { farm } = await assertCan(db, userId, farmId, "records.edit");
  const total = (input.crops?.length ?? 0) + (input.plantings?.length ?? 0) + (input.blocks?.length ?? 0);
  if (total > MAX_ROWS) return { ok: false, message: `Too many rows in one save (max ${MAX_ROWS}).`, errors: {} };

  const counts = { crops: { created: 0, updated: 0, removed: 0 }, plantings: { created: 0, updated: 0, removed: 0 }, blocks: { created: 0, updated: 0, removed: 0 } };
  try {
    // Batch, crop and task changes are one transaction: all saved together, or nothing.
    const res = await withReschedule(
      db,
      { farmId, userId, today: todayIn(farm.timezone), rotationYears: farm.settings?.rotationYears ?? 0 },
      confirm,
      async (q) => {
        const errors: RowErrors = {};
        // Order matters: batches can refer to blocks and crops created in the same save.
        for (const sheet of ["blocks", "crops", "plantings"] as const) {
          const rows = (input[sheet] ?? []).filter((r) => r.id || r.archived || !isBlankRow(r.values));
          if (!rows.length) continue;
          const refs = await loadRefs(q, farmId);
          await saveSheet(q, userId, farmId, sheet, rows, refs, errors, counts[sheet]);
        }
        if (Object.keys(errors).length) throw new SaveFailed(errors, "Some cells need fixing. Nothing was saved yet.");
        await audit(q, farmId, userId, "save", "workbook", null, counts);
      },
      mode,
    );
    if (!res.ok)
      return {
        ok: false,
        errors: {},
        preview: res.preview,
        message: res.preview.stale ? "Something changed since you looked at this preview. Check it again before saving." : "This change affects the crew's tasks. Check what will move, then confirm.",
      };
    return { ok: true, counts, rescheduled: res.preview };
  } catch (e) {
    if (e instanceof SaveFailed) return { ok: false, message: e.message, errors: e.errors };
    throw e;
  }
}

function naturalKey(sheet: SheetKey, d: Record<string, CellValue>): string {
  const n = (v: CellValue | undefined) => String(v ?? "").trim().toLowerCase();
  if (sheet === "crops") return `${n(d.name)}|${n(d.variety)}`;
  if (sheet === "blocks") return n(d.name);
  return n(d.batch_code);
}

const TABLE: Record<SheetKey, string> = { crops: "crops", plantings: "plantings", blocks: "blocks" };

async function saveSheet(
  q: Queryable,
  userId: string,
  farmId: string,
  sheet: SheetKey,
  rows: SaveRow[],
  refs: Refs,
  errors: RowErrors,
  count: { created: number; updated: number; removed: number },
) {
  const table = TABLE[sheet];
  let currency: string | undefined;
  const errKey = (r: SaveRow) => `${sheet}:${r.key}`;
  const addErr = (r: SaveRow, col: string, msg: string) => ((errors[errKey(r)] ??= {})[col] = msg);

  // Existing active rows, to detect duplicate names against rows not in this save.
  const existing = await q.query<Record<string, unknown>>(
    sheet === "crops"
      ? `SELECT id, name, variety FROM crops WHERE farm_id=$1 AND archived_at IS NULL`
      : sheet === "blocks"
        ? `SELECT id, name FROM blocks WHERE farm_id=$1 AND archived_at IS NULL`
        : `SELECT id, batch_code FROM plantings WHERE farm_id=$1 AND archived_at IS NULL`,
    [farmId],
  );
  const owner = new Map<string, string>(); // natural key -> id (or row key for new rows)
  const touched = new Set(rows.filter((r) => r.id).map((r) => r.id!));
  for (const e of existing.rows) if (!touched.has(String(e.id))) owner.set(naturalKey(sheet, e as Record<string, CellValue>), String(e.id));

  const nameCol = sheet === "plantings" ? "batch_code" : "name";
  const dupMsg = sheet === "crops" ? "This crop + variety already exists" : sheet === "blocks" ? "This name is already used" : "This batch name is already used";

  for (const r of rows) {
    if (r.archived) {
      if (!r.id) continue;
      if (sheet !== "plantings") {
        const used = await q.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM plantings WHERE farm_id=$1 AND archived_at IS NULL AND ${sheet === "crops" ? "crop_id" : "block_id"}=$2`,
          [farmId, r.id],
        );
        if (used.rows[0]!.n > 0) {
          addErr(r, nameCol, `Used by ${used.rows[0]!.n} planting batch(es) — remove or move those first`);
          continue;
        }
      }
      const res = await q.query(`UPDATE ${table} SET archived_at=now(), updated_at=now() WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL RETURNING id`, [r.id, farmId]);
      if (res.rows.length) count.removed++;
      continue;
    }

    const { data, errors: cellErrors } = validateRow(sheet, r.values, refs);
    for (const [col, msg] of Object.entries(cellErrors)) addErr(r, col, msg);
    if (Object.keys(cellErrors).length) continue;

    const nk = naturalKey(sheet, data);
    const holder = owner.get(nk);
    if (holder && holder !== (r.id ?? r.key)) {
      addErr(r, nameCol, dupMsg);
      continue;
    }
    owner.set(nk, r.id ?? r.key);

    if (sheet === "crops") {
      currency ??= (await q.query<{ currency: string }>(`SELECT currency FROM farms WHERE id=$1`, [farmId])).rows[0]!.currency;
      const price = typeof data.planned_price === "number" ? Math.round(data.planned_price * 10 ** minorDigits(currency)) : null;
      const vals = [data.name, data.variety ?? "", data.family, data.days_to_harvest, data.spacing_cm, data.row_spacing_cm, data.watering, data.notes, data.nursery_days, data.harvest_weeks, data.yield_per_plant, data.yield_unit, price, data.germination_pct];
      if (r.id) {
        const res = await q.query(
          `UPDATE crops SET name=$3, variety=$4, family=$5, days_to_harvest=$6, spacing_cm=$7, row_spacing_cm=$8, watering=$9, notes=$10,
                  nursery_days=$11, harvest_weeks=$12, yield_per_plant=$13, yield_unit=$14, planned_price_minor=$15, germination_pct=$16,
                  revision=revision+1, updated_at=now()
            WHERE id=$1 AND farm_id=$2 AND revision=$17 AND archived_at IS NULL RETURNING id`,
          [r.id, farmId, ...vals, r.revision ?? -1],
        );
        if (!res.rows.length) addErr(r, nameCol, "Someone else changed or removed this row. Reload to see the latest.");
        else count.updated++;
      } else {
        await q.query(
          `INSERT INTO crops (farm_id, name, variety, family, days_to_harvest, spacing_cm, row_spacing_cm, watering, notes, nursery_days, harvest_weeks, yield_per_plant, yield_unit, planned_price_minor, germination_pct)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [farmId, ...vals],
        );
        count.created++;
      }
    } else if (sheet === "blocks") {
      const vals = [data.name, data.kind, data.area, data.area_unit ?? "m2", data.notes];
      if (r.id) {
        const res = await q.query(
          `UPDATE blocks SET name=$3, kind=$4, area=$5, area_unit=$6, notes=$7, revision=revision+1, updated_at=now()
            WHERE id=$1 AND farm_id=$2 AND revision=$8 AND archived_at IS NULL RETURNING id`,
          [r.id, farmId, ...vals, r.revision ?? -1],
        );
        if (!res.rows.length) addErr(r, nameCol, "Someone else changed or removed this row. Reload to see the latest.");
        else count.updated++;
      } else {
        await q.query(`INSERT INTO blocks (farm_id, name, kind, area, area_unit, notes) VALUES ($1,$2,$3,$4,$5,$6)`, [farmId, ...vals]);
        count.created++;
      }
    } else {
      const vals = [
        data.batch_code,
        data.crop,
        data.block,
        data.planted_on,
        data.quantity,
        data.quantity_unit,
        data.spacing_cm,
        data.row_spacing_cm,
        data.watering,
        data.expected_harvest_on,
        data.status ?? "planned",
        data.notes,
        data.ends_on,
        data.sown_on,
      ];
      if (r.id) {
        const res = await q.query(
          `UPDATE plantings SET batch_code=$3, crop_id=$4, block_id=$5, planted_on=$6, quantity=$7, quantity_unit=$8, spacing_cm=$9,
                  row_spacing_cm=$10, watering=$11, expected_harvest_on=$12, status=$13, notes=$14, ends_on=$15, sown_on=$16, revision=revision+1, updated_at=now()
            WHERE id=$1 AND farm_id=$2 AND revision=$17 AND archived_at IS NULL RETURNING id`,
          [r.id, farmId, ...vals, r.revision ?? -1],
        );
        if (!res.rows.length) addErr(r, nameCol, "Someone else changed or removed this row. Reload to see the latest.");
        else count.updated++;
      } else {
        // New batch: blank spacing / watering are copied from the crop *now*, so later
        // edits to the crop never change batches that already exist.
        await q.query(
          `INSERT INTO plantings (farm_id, batch_code, crop_id, block_id, planted_on, quantity, quantity_unit, spacing_cm, row_spacing_cm, watering, expected_harvest_on, status, notes, ends_on, sown_on)
           SELECT $1,$2,$3,$4,$5,$6,$7, COALESCE($8, c.spacing_cm), COALESCE($9, c.row_spacing_cm), COALESCE($10, c.watering), $11,$12,$13,$14,$15
             FROM crops c WHERE c.id=$3 AND c.farm_id=$1`,
          [farmId, ...vals],
        );
        count.created++;
      }
    }
  }
  void userId;
}
