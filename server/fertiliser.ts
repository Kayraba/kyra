// Fertiliser products, recorded applications and nutrient totals.
// Kyra records what was applied and adds it up. It never recommends a product or a rate.
import type { Database, Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { AppError, invalid, notFound } from "./errors";
import { areaOf, feedSteps, type FeedDue } from "./cropbook";
import { guideVersionForBatch } from "./guide-core";
import { cropLabel } from "@/domain/crops";
import { addDays, isIsoDate, todayIn } from "@/domain/dates";
import { can } from "@/domain/permissions";
import { toSquareMetres, type AreaUnit } from "@/domain/geo";
import {
  FERT_FORMS,
  METHODS,
  PRODUCT_UNITS,
  inProductUnit,
  nutrients,
  perHectare,
  toKg,
  unitsFor,
  type AppUnit,
  type FertForm,
  type Method,
  type ProductUnit,
} from "@/domain/fertiliser";

// ---------- Products ----------

export interface Fertiliser {
  id: string;
  name: string;
  form: FertForm;
  n_pct: number;
  p_pct: number;
  k_pct: number;
  other_nutrients: string | null;
  unit: ProductUnit;
  density_kg_l: number | null;
  notes: string | null;
  revision: number;
  archived: boolean;
  /** Recorded applications of this product. */
  uses: number;
  /** Feeding-plan steps that name this product. */
  planned: number;
}

const PRODUCT_SELECT = `SELECT f.id, f.name, f.form, f.n_pct::float8 AS n_pct, f.p_pct::float8 AS p_pct, f.k_pct::float8 AS k_pct, f.other_nutrients, f.unit,
         f.density_kg_l::float8 AS density_kg_l, f.notes, f.revision, (f.archived_at IS NOT NULL) AS archived,
         (SELECT count(*)::int FROM fertiliser_applications a WHERE a.farm_id=f.farm_id AND a.fertiliser_id=f.id) AS uses,
         (SELECT count(*)::int FROM crop_feed_plan fp WHERE fp.farm_id=f.farm_id AND fp.fertiliser_id=f.id) AS planned
    FROM fertilisers f`;

export async function listFertilisers(db: Queryable, userId: string, farmId: string, includeArchived = false): Promise<Fertiliser[]> {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<Fertiliser>(`${PRODUCT_SELECT} WHERE f.farm_id=$1 AND ($2 OR f.archived_at IS NULL) ORDER BY (f.archived_at IS NOT NULL), lower(f.name)`, [farmId, includeArchived]);
  return r.rows;
}

export interface FertiliserInput {
  id?: string;
  revision?: number | string;
  name: string;
  form?: string;
  n?: number | string;
  p?: number | string;
  k?: number | string;
  otherNutrients?: string;
  unit?: string;
  density?: number | string;
  notes?: string;
}

function decimal(v: unknown, label: string, min: number, max: number, fallback: number | null): number | null {
  const t = v === null || v === undefined ? "" : String(v).trim().replace(",", ".");
  if (!t) return fallback;
  const n = Number(t);
  if (!Number.isFinite(n) || n < min || n > max) throw invalid(`${label} must be a number from ${min} to ${max}.`);
  return n;
}

export async function saveFertiliser(db: Database, userId: string, farmId: string, input: FertiliserInput): Promise<string> {
  await assertCan(db, userId, farmId, "records.edit");
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) throw invalid("Give the product a name, as written on the bag or bottle.");
  if (name.length > 120) throw invalid("The name is too long (120 characters at most).");
  const form = (input.form || "granular") as FertForm;
  if (!FERT_FORMS.includes(form)) throw invalid("Choose what kind of product it is.");
  const unit = (input.unit || (form === "liquid" || form === "foliar" ? "L" : "kg")) as ProductUnit;
  if (!PRODUCT_UNITS.includes(unit)) throw invalid("Choose whether the product is measured by weight (kg) or by volume (L).");
  const n = decimal(input.n, "N %", 0, 100, 0)!;
  const p = decimal(input.p, "P₂O₅ %", 0, 100, 0)!;
  const k = decimal(input.k, "K₂O %", 0, 100, 0)!;
  if (n + p + k > 100) throw invalid("N, P₂O₅ and K₂O together can't be more than 100%. Check the label.");
  const density = decimal(input.density, "Density", 0.1, 5, null);
  const other = String(input.otherNutrients ?? "").trim().slice(0, 200) || null;
  const notes = String(input.notes ?? "").trim().slice(0, 2000) || null;
  if (input.id !== undefined && input.id !== "" && !isUuid(input.id)) throw notFound("Product not found.");
  const id = input.id || null;

  return db.tx(async (q) => {
    const clash = await q.query(`SELECT 1 FROM fertilisers WHERE farm_id=$1 AND archived_at IS NULL AND lower(name)=lower($2) AND ($3::uuid IS NULL OR id<>$3)`, [farmId, name, id]);
    if (clash.rows.length) throw new AppError("conflict", `"${name}" is already in your products.`);
    if (!id) {
      const r = await q.query<{ id: string }>(
        `INSERT INTO fertilisers (farm_id, name, form, n_pct, p_pct, k_pct, other_nutrients, unit, density_kg_l, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [farmId, name, form, n, p, k, other, unit, unit === "L" ? density : null, notes],
      );
      await audit(q, farmId, userId, "create", "fertiliser", r.rows[0]!.id, { name });
      return r.rows[0]!.id;
    }
    const cur = await q.query<{ unit: ProductUnit; revision: number; used: boolean }>(
      `SELECT f.unit, f.revision,
              (EXISTS (SELECT 1 FROM fertiliser_applications a WHERE a.farm_id=f.farm_id AND a.fertiliser_id=f.id)
               OR EXISTS (SELECT 1 FROM crop_feed_plan fp WHERE fp.farm_id=f.farm_id AND fp.fertiliser_id=f.id AND fp.rate IS NOT NULL)) AS used
         FROM fertilisers f WHERE f.id=$1 AND f.farm_id=$2 FOR UPDATE`,
      [id, farmId],
    );
    const c = cur.rows[0];
    if (!c) throw notFound("Product not found.");
    if (input.revision !== undefined && input.revision !== "" && Number(input.revision) !== c.revision) throw new AppError("conflict", "Someone else changed this product. Reload the page and try again.");
    if (c.unit !== unit && c.used) throw invalid(`This product already has applications or rates in ${c.unit === "L" ? "litres" : "kilograms"}. To measure it differently, add it as a new product.`);
    await q.query(
      `UPDATE fertilisers SET name=$3, form=$4, n_pct=$5, p_pct=$6, k_pct=$7, other_nutrients=$8, unit=$9, density_kg_l=$10, notes=$11, revision=revision+1, updated_at=now() WHERE id=$1 AND farm_id=$2`,
      [id, farmId, name, form, n, p, k, other, unit, unit === "L" ? density : null, notes],
    );
    await audit(q, farmId, userId, "update", "fertiliser", id, { name });
    return id;
  });
}

/** Removes a product: deleted when never used, otherwise archived so past records keep it. */
export async function removeFertiliser(db: Database, userId: string, farmId: string, id: string): Promise<"deleted" | "archived"> {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(id)) throw notFound("Product not found.");
  return db.tx(async (q) => {
    const f = await q.query<{ name: string }>(`SELECT name FROM fertilisers WHERE id=$1 AND farm_id=$2 FOR UPDATE`, [id, farmId]);
    if (!f.rows[0]) throw notFound("Product not found.");
    const plans = await q.query<{ name: string; variety: string }>(
      `SELECT DISTINCT c.name, c.variety FROM crop_feed_plan fp JOIN crops c ON c.id=fp.crop_id AND c.farm_id=fp.farm_id WHERE fp.farm_id=$1 AND fp.fertiliser_id=$2 ORDER BY 1, 2 LIMIT 6`,
      [farmId, id],
    );
    if (plans.rows.length) throw invalid(`This product is in the feeding plan of ${plans.rows.map((c) => cropLabel(c)).join(", ")}. Take it out of ${plans.rows.length === 1 ? "that plan" : "those plans"} first.`);
    const used = await q.query(`SELECT 1 FROM fertiliser_applications WHERE farm_id=$1 AND fertiliser_id=$2 LIMIT 1`, [farmId, id]);
    if (used.rows.length) {
      await q.query(`UPDATE fertilisers SET archived_at=now(), updated_at=now() WHERE id=$1 AND farm_id=$2`, [id, farmId]);
      await audit(q, farmId, userId, "archive", "fertiliser", id);
      return "archived";
    }
    await q.query(`DELETE FROM fertilisers WHERE id=$1 AND farm_id=$2`, [id, farmId]);
    await audit(q, farmId, userId, "delete", "fertiliser", id, { name: f.rows[0].name });
    return "deleted";
  });
}

export async function restoreFertiliser(db: Queryable, userId: string, farmId: string, id: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(id)) throw notFound("Product not found.");
  const clash = await db.query(
    `SELECT 1 FROM fertilisers a JOIN fertilisers b ON b.farm_id=a.farm_id AND lower(b.name)=lower(a.name) AND b.id<>a.id AND b.archived_at IS NULL WHERE a.id=$1 AND a.farm_id=$2`,
    [id, farmId],
  );
  if (clash.rows.length) throw new AppError("conflict", "Another product has the same name now. Rename that one first.");
  const r = await db.query(`UPDATE fertilisers SET archived_at=NULL, updated_at=now() WHERE id=$1 AND farm_id=$2 RETURNING id`, [id, farmId]);
  if (!r.rows.length) throw notFound("Product not found.");
  await audit(db, farmId, userId, "restore", "fertiliser", id);
}

// ---------- Applications ----------

export interface ApplicationInput {
  appliedOn: string;
  fertiliserId: string;
  plantingId?: string;
  blockId?: string;
  amount: number | string;
  unit: string;
  method?: string;
  /** Area covered, when it wasn't the whole batch or block. */
  area?: number | string;
  areaUnit?: string;
  /** The schedule step this application carries out (from the batch's schedule). */
  scheduleKey?: string;
  notes?: string;
  idempotencyKey?: string;
}

const SCHEDULE_KEY = /^sched:([0-9a-f-]{36}):feed:[0-9a-f-]{36}:-?\d{1,5}$/i;

export async function recordApplication(db: Database, userId: string, farmId: string, a: ApplicationInput) {
  const { farm, role } = await assertCan(db, userId, farmId, "applications.record");
  if (!isIsoDate(a.appliedOn)) throw invalid("The date is not valid.");
  if (a.appliedOn > addDays(todayIn(farm.timezone), 1)) throw invalid("That date is in the future. Record an application on the day it is done.");
  if (!isUuid(a.fertiliserId)) throw invalid("Choose the product that was applied.");
  const amountText = String(a.amount ?? "").trim().replace(",", ".");
  const amount = Math.round(Number(amountText) * 1000) / 1000;
  if (!amountText || !Number.isFinite(amount) || amount <= 0) throw invalid("The amount must be more than 0.");
  if (amount > 1_000_000) throw invalid("That amount is too large. Check the unit.");
  const method = (a.method || "side_dress") as Method;
  if (!METHODS.includes(method)) throw invalid("Choose how it was applied.");
  const plantingId = a.plantingId || null;
  let blockId = a.blockId || null;
  if (plantingId && !isUuid(plantingId)) throw invalid("That batch is not on this farm.");
  if (blockId && !isUuid(blockId)) throw invalid("That block is not on this farm.");
  if (!plantingId && !blockId) throw invalid("Choose the batch or the block it was applied to.");
  let enteredArea: number | null = null;
  const areaText = String(a.area ?? "").trim().replace(",", ".");
  if (areaText) {
    const v = Number(areaText);
    const u = (a.areaUnit || "m2") as AreaUnit;
    if (!Number.isFinite(v) || v <= 0) throw invalid("The area covered must be more than 0.");
    if (!["m2", "ha", "acre"].includes(u)) throw invalid("Choose m², ha or acre for the area.");
    enteredArea = Math.round(toSquareMetres(v, u) * 100) / 100;
    if (enteredArea <= 0 || enteredArea > 1e9) throw invalid("The area covered is not valid.");
  }
  const key = a.idempotencyKey?.slice(0, 80) || null;

  return db.tx(async (q) => {
    const f = await q.query<{ name: string; unit: ProductUnit; archived: boolean }>(`SELECT name, unit, (archived_at IS NOT NULL) AS archived FROM fertilisers WHERE id=$1 AND farm_id=$2`, [a.fertiliserId, farmId]);
    const product = f.rows[0];
    if (!product) throw invalid("That product is not on this farm.");
    if (product.archived) throw invalid(`${product.name} has been removed from your products. Choose another, or restore it first.`);
    const unit = a.unit as AppUnit;
    if (!unitsFor(product.unit).includes(unit)) throw invalid(product.unit === "L" ? `${product.name} is measured by volume — use L or mL.` : `${product.name} is measured by weight — use kg, g or t.`);

    let area: { m2: number; source: "entered" | "spacing" | "block" } | null = enteredArea ? { m2: enteredArea, source: "entered" } : null;
    let batchCode: string | null = null;
    if (plantingId) {
      const p = await q.query<{ batch_code: string; block_id: string | null; quantity: number | null; spacing_cm: number | null; row_spacing_cm: number | null; block_area: number | null; block_area_unit: AreaUnit | null }>(
        `SELECT p.batch_code, p.block_id, p.quantity::float8 AS quantity, p.spacing_cm::float8 AS spacing_cm, p.row_spacing_cm::float8 AS row_spacing_cm, b.area::float8 AS block_area, b.area_unit AS block_area_unit
           FROM plantings p LEFT JOIN blocks b ON b.id=p.block_id AND b.farm_id=p.farm_id WHERE p.id=$1 AND p.farm_id=$2 AND p.archived_at IS NULL`,
        [plantingId, farmId],
      );
      const batch = p.rows[0];
      if (!batch) throw invalid("That batch is not on this farm.");
      batchCode = batch.batch_code;
      // A batch's application belongs to the batch's own block.
      if (batch.block_id) blockId = batch.block_id;
      area ??= areaOf(batch);
    }
    if (blockId && (!plantingId || !area)) {
      const b = await q.query<{ area: number | null; area_unit: AreaUnit }>(`SELECT area::float8 AS area, area_unit FROM blocks WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [blockId, farmId]);
      if (!b.rows[0]) throw invalid("That block is not on this farm.");
      if (!area && b.rows[0].area && b.rows[0].area > 0) area = { m2: Math.round(toSquareMetres(b.rows[0].area, b.rows[0].area_unit) * 100) / 100, source: "block" };
    }
    // Only a step of this very batch can be linked; anything else is recorded without a link.
    const m = typeof a.scheduleKey === "string" ? SCHEDULE_KEY.exec(a.scheduleKey) : null;
    const scheduleKey = m && plantingId && m[1]!.toLowerCase() === plantingId.toLowerCase() ? a.scheduleKey! : null;

    const r = await q.query<{ id: string }>(
      `INSERT INTO fertiliser_applications (farm_id, applied_on, fertiliser_id, planting_id, block_id, amount, unit, area_m2, area_source, method, schedule_key, notes, idempotency_key, recorded_by, guide_version_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING id`,
      [farmId, a.appliedOn, a.fertiliserId, plantingId, blockId, amount, unit, area?.m2 ?? null, area?.source ?? null, method, scheduleKey, a.notes?.trim().slice(0, 2000) || null, key, userId, await guideVersionForBatch(q, farmId, plantingId)],
    );
    const id = r.rows[0]?.id ?? null;
    let taskDone = false;
    if (id && scheduleKey && can(role, "tasks.complete")) {
      // The step's task (if it was added to tasks) is ticked off too. Workers only tick their own or unassigned tasks.
      const t = await q.query(
        `UPDATE tasks SET status='done', done_at=now(), done_by=$3::uuid, completion_note=$4, updated_at=now()
          WHERE farm_id=$1 AND source_key=$2 AND status='open' AND (NOT $5 OR assigned_to IS NULL OR assigned_to=$3::uuid) RETURNING id`,
        [farmId, scheduleKey, userId, `Applied ${amount} ${unit} of ${product.name}`.slice(0, 2000), role === "worker"],
      );
      taskDone = t.rows.length > 0;
    }
    if (id) await audit(q, farmId, userId, "create", "fertiliser_application", id, { product: product.name, amount, unit, batch: batchCode });
    return { created: !!id, id, taskDone };
  });
}

export async function deleteApplication(db: Queryable, userId: string, farmId: string, id: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(id)) throw notFound();
  const r = await db.query(`DELETE FROM fertiliser_applications WHERE id=$1 AND farm_id=$2 RETURNING id`, [id, farmId]);
  if (!r.rows.length) throw notFound("That application was already removed.");
  await audit(db, farmId, userId, "delete", "fertiliser_application", id);
}

export interface ApplicationRow {
  id: string;
  applied_on: string;
  fertiliser_id: string;
  product: string;
  analysis: { n: number; p: number; k: number };
  amount: number;
  unit: AppUnit;
  /** Weight applied; null for a liquid without a density. */
  kg: number | null;
  /** N, P₂O₅ and K₂O applied (kg); null when the weight is unknown. */
  nutrients: { n: number; p: number; k: number } | null;
  area_m2: number | null;
  area_source: "entered" | "spacing" | "block" | null;
  /** Product per hectare, in the product's own unit (kg or L). */
  productPerHa: number | null;
  productUnit: ProductUnit;
  method: Method;
  planting_id: string | null;
  batch_code: string | null;
  crop: string | null;
  block_id: string | null;
  block_name: string | null;
  scheduled: boolean;
  notes: string | null;
  recorded_by_name: string | null;
}

interface AppDbRow {
  id: string;
  applied_on: string;
  fertiliser_id: string;
  product: string;
  n_pct: number;
  p_pct: number;
  k_pct: number;
  product_unit: ProductUnit;
  density_kg_l: number | null;
  amount: number;
  unit: AppUnit;
  area_m2: number | null;
  area_source: "entered" | "spacing" | "block" | null;
  method: Method;
  planting_id: string | null;
  batch_code: string | null;
  crop_name: string | null;
  crop_variety: string | null;
  quantity: number | null;
  spacing_cm: number | null;
  row_spacing_cm: number | null;
  block_id: string | null;
  block_name: string | null;
  block_area: number | null;
  block_area_unit: AreaUnit | null;
  schedule_key: string | null;
  notes: string | null;
  recorded_by_name: string | null;
}

const APP_SELECT = `SELECT a.id, a.applied_on::text AS applied_on, a.fertiliser_id, f.name AS product, f.n_pct::float8 AS n_pct, f.p_pct::float8 AS p_pct, f.k_pct::float8 AS k_pct,
         f.unit AS product_unit, f.density_kg_l::float8 AS density_kg_l, a.amount::float8 AS amount, a.unit, a.area_m2::float8 AS area_m2, a.area_source, a.method,
         a.planting_id, p.batch_code, c.name AS crop_name, c.variety AS crop_variety,
         p.quantity::float8 AS quantity, p.spacing_cm::float8 AS spacing_cm, p.row_spacing_cm::float8 AS row_spacing_cm,
         a.block_id, b.name AS block_name, b.area::float8 AS block_area, b.area_unit AS block_area_unit, a.schedule_key, a.notes, u.name AS recorded_by_name
    FROM fertiliser_applications a
    JOIN fertilisers f ON f.id=a.fertiliser_id AND f.farm_id=a.farm_id
    LEFT JOIN plantings p ON p.id=a.planting_id AND p.farm_id=a.farm_id
    LEFT JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
    LEFT JOIN blocks b ON b.id=a.block_id AND b.farm_id=a.farm_id
    LEFT JOIN users u ON u.id=a.recorded_by`;

function toRow(x: AppDbRow): ApplicationRow {
  const kg = toKg(x.amount, x.unit, x.density_kg_l);
  return {
    id: x.id,
    applied_on: x.applied_on,
    fertiliser_id: x.fertiliser_id,
    product: x.product,
    analysis: { n: x.n_pct, p: x.p_pct, k: x.k_pct },
    amount: x.amount,
    unit: x.unit,
    kg,
    nutrients: kg === null ? null : nutrients(kg, { n: x.n_pct, p: x.p_pct, k: x.k_pct }),
    area_m2: x.area_m2,
    area_source: x.area_source,
    productPerHa: perHectare(inProductUnit(x.amount, x.unit), x.area_m2),
    productUnit: x.product_unit,
    method: x.method,
    planting_id: x.planting_id,
    batch_code: x.batch_code,
    crop: x.crop_name ? cropLabel({ name: x.crop_name, variety: x.crop_variety ?? "" }) : null,
    block_id: x.block_id,
    block_name: x.block_name,
    scheduled: !!x.schedule_key,
    notes: x.notes,
    recorded_by_name: x.recorded_by_name,
  };
}

export interface NutrientTotal {
  id: string;
  label: string;
  sub: string | null;
  applications: number;
  n: number;
  p: number;
  k: number;
  /** The ground the totals are spread over, for the per-hectare figures. */
  areaM2: number | null;
  perHa: { n: number; p: number; k: number } | null;
  /** Applications whose weight is unknown (liquid without a density) — not in the totals. */
  unknown: number;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

export interface ApplicationFilter {
  from?: string | null;
  to?: string | null;
  plantingId?: string | null;
  blockId?: string | null;
}

/** Applications in a period with totals per product, per batch and per block. */
export async function applicationReport(db: Queryable, userId: string, farmId: string, filter: ApplicationFilter = {}) {
  await assertCan(db, userId, farmId, "farm.view");
  const from = filter.from && isIsoDate(filter.from) ? filter.from : null;
  const to = filter.to && isIsoDate(filter.to) ? filter.to : null;
  const planting = filter.plantingId && isUuid(filter.plantingId) ? filter.plantingId : null;
  const block = filter.blockId && isUuid(filter.blockId) ? filter.blockId : null;
  const r = await db.query<AppDbRow>(
    `${APP_SELECT}
      WHERE a.farm_id=$1 AND ($2::date IS NULL OR a.applied_on >= $2) AND ($3::date IS NULL OR a.applied_on <= $3)
        AND ($4::uuid IS NULL OR a.planting_id=$4) AND ($5::uuid IS NULL OR a.block_id=$5)
      ORDER BY a.applied_on DESC, a.created_at DESC LIMIT 5000`,
    [farmId, from, to, planting, block],
  );
  const rows = r.rows.map(toRow);

  const products = new Map<string, { id: string; product: string; unit: ProductUnit; analysis: { n: number; p: number; k: number }; total: number; applications: number }>();
  const batches = new Map<string, NutrientTotal>();
  const blocks = new Map<string, NutrientTotal>();
  const all = { applications: rows.length, n: 0, p: 0, k: 0, unknown: 0 };
  const bump = (m: Map<string, NutrientTotal>, id: string, make: () => NutrientTotal, row: ApplicationRow) => {
    const t = m.get(id) ?? make();
    t.applications++;
    if (row.nutrients) {
      t.n += row.nutrients.n;
      t.p += row.nutrients.p;
      t.k += row.nutrients.k;
    } else t.unknown++;
    m.set(id, t);
  };
  r.rows.forEach((x, i) => {
    const row = rows[i]!;
    const pr = products.get(x.fertiliser_id) ?? { id: x.fertiliser_id, product: x.product, unit: x.product_unit, analysis: row.analysis, total: 0, applications: 0 };
    pr.total += inProductUnit(x.amount, x.unit);
    pr.applications++;
    products.set(x.fertiliser_id, pr);
    if (row.nutrients) {
      all.n += row.nutrients.n;
      all.p += row.nutrients.p;
      all.k += row.nutrients.k;
    } else all.unknown++;
    if (x.planting_id)
      bump(batches, x.planting_id, () => ({ id: x.planting_id!, label: x.batch_code ?? "—", sub: row.crop, applications: 0, n: 0, p: 0, k: 0, areaM2: areaOf(x)?.m2 ?? null, perHa: null, unknown: 0 }), row);
    if (x.block_id)
      bump(blocks, x.block_id, () => ({ id: x.block_id!, label: x.block_name ?? "—", sub: null, applications: 0, n: 0, p: 0, k: 0, areaM2: x.block_area && x.block_area > 0 && x.block_area_unit ? toSquareMetres(x.block_area, x.block_area_unit) : null, perHa: null, unknown: 0 }), row);
  });
  const finish = (m: Map<string, NutrientTotal>) =>
    [...m.values()]
      .map((t) => ({ ...t, n: round3(t.n), p: round3(t.p), k: round3(t.k), perHa: t.areaM2 ? { n: round1(t.n / (t.areaM2 / 10_000)), p: round1(t.p / (t.areaM2 / 10_000)), k: round1(t.k / (t.areaM2 / 10_000)) } : null }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return {
    rows,
    total: { ...all, n: round3(all.n), p: round3(all.p), k: round3(all.k) },
    byProduct: [...products.values()].map((p) => ({ ...p, total: round3(p.total) })).sort((a, b) => a.product.localeCompare(b.product)),
    byBatch: finish(batches),
    byBlock: finish(blocks),
  };
}

// ---------- Form options, what is due, what to buy ----------

export interface ApplicationOptions {
  today: string;
  products: { id: string; name: string; unit: ProductUnit; n: number; p: number; k: number; density: number | null }[];
  batches: { id: string; label: string; blockId: string | null; plants: number | null; areaM2: number | null; areaSource: "spacing" | "block" | null; active: boolean }[];
  blocks: { id: string; label: string; areaM2: number | null }[];
  /** Feeding steps from the schedules, two weeks back to two weeks ahead, not yet recorded. */
  steps: FeedDue[];
  /** Feeding-plan steps that name one of the farm's products. */
  plannedSteps: number;
}

export async function applicationOptions(db: Queryable, userId: string, farmId: string): Promise<ApplicationOptions> {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  const today = todayIn(farm.timezone);
  const [products, batches, blocks, steps, planned] = await Promise.all([
    db.query<{ id: string; name: string; unit: ProductUnit; n: number; p: number; k: number; density: number | null }>(
      `SELECT id, name, unit, n_pct::float8 AS n, p_pct::float8 AS p, k_pct::float8 AS k, density_kg_l::float8 AS density FROM fertilisers WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`,
      [farmId],
    ),
    db.query<{ id: string; batch_code: string; name: string; variety: string; status: string; block_id: string | null; quantity: number | null; spacing_cm: number | null; row_spacing_cm: number | null; block_area: number | null; block_area_unit: AreaUnit | null }>(
      `SELECT p.id, p.batch_code, c.name, c.variety, p.status, p.block_id, p.quantity::float8 AS quantity, p.spacing_cm::float8 AS spacing_cm, p.row_spacing_cm::float8 AS row_spacing_cm,
              b.area::float8 AS block_area, b.area_unit AS block_area_unit
         FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id LEFT JOIN blocks b ON b.id=p.block_id AND b.farm_id=p.farm_id
        WHERE p.farm_id=$1 AND p.archived_at IS NULL ORDER BY (p.status IN ('finished','failed')), lower(p.batch_code) LIMIT 1000`,
      [farmId],
    ),
    db.query<{ id: string; name: string; area: number | null; area_unit: AreaUnit }>(`SELECT id, name, area::float8 AS area, area_unit FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]),
    feedSteps(db, farmId, today, addDays(today, -14), addDays(today, 14)),
    db.query<{ n: number }>(`SELECT count(*)::int AS n FROM crop_feed_plan WHERE farm_id=$1 AND fertiliser_id IS NOT NULL`, [farmId]),
  ]);
  return {
    today,
    products: products.rows,
    batches: batches.rows.map((b) => {
      const area = areaOf(b);
      const done = b.status === "finished" || b.status === "failed";
      return { id: b.id, label: `${b.batch_code} · ${cropLabel(b)}${done ? ` (${b.status})` : ""}`, blockId: b.block_id, plants: b.quantity, areaM2: area?.m2 ?? null, areaSource: area?.source ?? null, active: !done };
    }),
    blocks: blocks.rows.map((b) => ({ id: b.id, label: b.name, areaM2: b.area && b.area > 0 ? Math.round(toSquareMetres(b.area, b.area_unit) * 100) / 100 : null })),
    steps: steps.filter((s) => !s.appliedOn),
    plannedSteps: planned.rows[0]?.n ?? 0,
  };
}

/** How much of each product the feeding plans call for in the coming days — the owner's own rates, added up. */
export async function fertiliserNeeds(db: Queryable, userId: string, farmId: string, days = 90) {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  const today = todayIn(farm.timezone);
  const steps = (await feedSteps(db, farmId, today, today, addDays(today, days))).filter((s) => !s.appliedOn && s.plan);
  const m = new Map<string, { id: string; product: string; unit: ProductUnit; total: number; applications: number; first: string; missing: number }>();
  for (const s of steps) {
    const p = s.plan!;
    const t = m.get(p.fertiliserId) ?? { id: p.fertiliserId, product: p.product, unit: p.productUnit, total: 0, applications: 0, first: s.date, missing: 0 };
    if (p.amount !== null && p.unit) {
      t.total += inProductUnit(p.amount, p.unit);
      t.applications++;
    } else t.missing++;
    if (s.date < t.first) t.first = s.date;
    m.set(p.fertiliserId, t);
  }
  return { days, until: addDays(today, days), rows: [...m.values()].map((t) => ({ ...t, total: round3(t.total) })).sort((a, b) => a.product.localeCompare(b.product)) };
}
