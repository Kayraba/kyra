// Crop library → farm, feeding plans, batch schedules (feeding + stage steps), and the season plan.
import type { Database, Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { AppError, invalid, notFound } from "./errors";
import { libraryByKey, type CropProfile } from "@/domain/library";
import { cropLabel } from "@/domain/crops";
import { addDays, todayIn } from "@/domain/dates";
import { can } from "@/domain/permissions";
import { feedSchedule, plannedRevenue, seasonSegments, sowingDate, type FeedStep } from "@/domain/schedule";
import { batchArea, fmt, plannedAmount, RATE_BASES, rateUnit, type AppUnit, type ProductUnit, type RateBasis } from "@/domain/fertiliser";
import { toSquareMetres, type AreaUnit } from "@/domain/geo";
import { guideFor, loadGuideIndex, publishStagesDirect, type GuideIndex } from "./guide-core";

// ---------- Library ----------

export async function addFromLibrary(db: Database, userId: string, farmId: string, key: string, variety = ""): Promise<string> {
  await assertCan(db, userId, farmId, "records.edit");
  const lib = libraryByKey(key);
  if (!lib) throw notFound("That crop is not in the library.");
  const v = variety.trim().slice(0, 120);
  return db.tx(async (q) => {
    const dup = await q.query<{ id: string }>(`SELECT id FROM crops WHERE farm_id=$1 AND archived_at IS NULL AND lower(name)=lower($2) AND lower(variety)=lower($3)`, [farmId, lib.name, v]);
    if (dup.rows[0]) throw new AppError("conflict", `${lib.name}${v ? ` — ${v}` : ""} is already on your farm. Open it from Crop guides, or add it again with a variety name.`);
    const c = await q.query<{ id: string }>(
      `INSERT INTO crops (farm_id, name, variety, family, days_to_harvest, nursery_days, harvest_weeks, spacing_cm, row_spacing_cm, watering, notes, profile, library_key, germination_pct)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [farmId, lib.name, v, lib.family, lib.daysToHarvest, lib.nurseryDays, lib.harvestWeeks, lib.spacingCm, lib.rowSpacingCm, lib.watering, `From the Kyra crop library (${lib.profile.scientific}). General guidance — edit to fit your land.`, JSON.stringify(lib.profile), lib.key, lib.germinationPct],
    );
    const cropId = c.rows[0]!.id;
    // The library guide is a starting point: marked "not reviewed" until the owner publishes a version.
    await publishStagesDirect(q, farmId, userId, cropId, lib.stages, "From the Kyra crop library — a starting point for the owner to review.", false);
    for (const [i, f] of lib.feeding.entries())
      await q.query(`INSERT INTO crop_feed_plan (farm_id, crop_id, position, day, repeat_every_days, repeat_until_day, stage, feed, how) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [farmId, cropId, i, f.day, f.repeatEveryDays ?? null, f.repeatUntilDay ?? null, f.stage, f.feed, f.how]);
    await audit(q, farmId, userId, "add_from_library", "crop", cropId, { key });
    return cropId;
  });
}

export async function farmLibraryKeys(db: Queryable, farmId: string): Promise<Set<string>> {
  const r = await db.query<{ library_key: string }>(`SELECT DISTINCT library_key FROM crops WHERE farm_id=$1 AND archived_at IS NULL AND library_key IS NOT NULL`, [farmId]);
  return new Set(r.rows.map((x) => x.library_key));
}

// ---------- Feeding plan ----------

export interface FeedRow extends FeedStep {
  id: string;
  /** The owner's own product and rate for this step (optional). */
  fertiliserId: string | null;
  rate: number | null;
  rateBasis: RateBasis | null;
  product: { name: string; unit: ProductUnit } | null;
}

interface FeedDbRow {
  id: string;
  crop_id: string;
  day: number;
  repeat_every_days: number | null;
  repeat_until_day: number | null;
  stage: string | null;
  feed: string;
  how: string | null;
  fertiliser_id: string | null;
  rate: number | null;
  rate_basis: RateBasis | null;
  product_name: string | null;
  product_unit: ProductUnit | null;
}
const FEED_SELECT = `SELECT fp.id, fp.crop_id, fp.day, fp.repeat_every_days, fp.repeat_until_day, fp.stage, fp.feed, fp.how,
         fp.fertiliser_id, fp.rate::float8 AS rate, fp.rate_basis, f.name AS product_name, f.unit AS product_unit
    FROM crop_feed_plan fp LEFT JOIN fertilisers f ON f.id=fp.fertiliser_id AND f.farm_id=fp.farm_id`;
const feedRow = (x: FeedDbRow): FeedRow => ({
  id: x.id,
  day: x.day,
  repeatEveryDays: x.repeat_every_days,
  repeatUntilDay: x.repeat_until_day,
  stage: x.stage,
  feed: x.feed,
  how: x.how,
  fertiliserId: x.fertiliser_id,
  rate: x.rate,
  rateBasis: x.rate_basis,
  product: x.product_name && x.product_unit ? { name: x.product_name, unit: x.product_unit } : null,
});

export async function getFeedPlan(db: Queryable, farmId: string, cropId: string): Promise<FeedRow[]> {
  const r = await db.query<FeedDbRow>(`${FEED_SELECT} WHERE fp.farm_id=$1 AND fp.crop_id=$2 ORDER BY fp.day, fp.position`, [farmId, cropId]);
  return r.rows.map(feedRow);
}

export interface FeedInput {
  /** Present for a step that already exists, so its tasks and recorded applications stay linked. */
  id?: string;
  day: number | string;
  repeatEveryDays?: number | string | null;
  repeatUntilDay?: number | string | null;
  stage?: string;
  feed: string;
  how?: string;
  fertiliserId?: string | null;
  rate?: number | string | null;
  rateBasis?: string | null;
}

export async function saveFeedPlan(db: Database, userId: string, farmId: string, cropId: string, steps: FeedInput[]) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(cropId)) throw notFound("Crop not found.");
  if (steps.length > 40) throw invalid("Up to 40 feeding steps per crop.");
  const int = (v: unknown, label: string, min: number, max: number, optional: boolean) => {
    if (optional && (v === null || v === undefined || String(v).trim() === "")) return null;
    const n = Number(String(v).trim());
    if (!Number.isInteger(n) || n < min || n > max) throw invalid(`${label} must be a whole number from ${min} to ${max}.`);
    return n;
  };
  const clean = steps.map((s, i) => {
    const feed = String(s.feed ?? "").trim();
    if (!feed) throw invalid(`Step ${i + 1}: say what to feed.`);
    if (feed.length > 200) throw invalid(`Step ${i + 1}: too long.`);
    const day = int(s.day, `Step ${i + 1} day`, -60, 3650, false)!;
    const every = int(s.repeatEveryDays, `Step ${i + 1} repeat`, 3, 365, true);
    const until = int(s.repeatUntilDay, `Step ${i + 1} repeat until`, 0, 3650, true);
    if (every && (until === null || until < day)) throw invalid(`Step ${i + 1}: give the day the repeats stop (after day ${day}).`);
    const fertiliserId = s.fertiliserId ? String(s.fertiliserId) : null;
    if (fertiliserId && !isUuid(fertiliserId)) throw invalid(`Step ${i + 1}: that product is not on this farm.`);
    const rateText = s.rate === null || s.rate === undefined ? "" : String(s.rate).trim().replace(",", ".");
    let rate: number | null = null;
    let basis: RateBasis | null = null;
    if (rateText) {
      rate = Number(rateText);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 1_000_000) throw invalid(`Step ${i + 1}: the rate must be a number above 0.`);
      rate = Math.round(rate * 1000) / 1000;
      if (!fertiliserId) throw invalid(`Step ${i + 1}: choose the product the rate is for.`);
      if (!RATE_BASES.includes(s.rateBasis as RateBasis)) throw invalid(`Step ${i + 1}: say what the rate is per (plant, m² or hectare).`);
      basis = s.rateBasis as RateBasis;
    }
    return { id: s.id && isUuid(s.id) ? s.id : null, day, every, until: every ? until : null, stage: String(s.stage ?? "").trim().slice(0, 120) || null, feed, how: String(s.how ?? "").trim().slice(0, 1000) || null, fertiliserId, rate, basis };
  });
  await db.tx(async (q) => {
    const c = await q.query(`SELECT 1 FROM crops WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [cropId, farmId]);
    if (!c.rows.length) throw notFound("Crop not found.");
    const products = new Set((await q.query<{ id: string }>(`SELECT id FROM fertilisers WHERE farm_id=$1`, [farmId])).rows.map((x) => x.id));
    for (const [i, s] of clean.entries()) if (s.fertiliserId && !products.has(s.fertiliserId)) throw invalid(`Step ${i + 1}: that product is not on this farm.`);
    // Steps keep their id when they already exist, so tasks and recorded applications stay linked.
    const existing = new Set((await q.query<{ id: string }>(`SELECT id FROM crop_feed_plan WHERE farm_id=$1 AND crop_id=$2`, [farmId, cropId])).rows.map((x) => x.id));
    const kept = new Set<string>();
    for (const s of clean) if (s.id && existing.has(s.id) && !kept.has(s.id)) kept.add(s.id);
    const gone = [...existing].filter((id) => !kept.has(id));
    if (gone.length) await q.query(`DELETE FROM crop_feed_plan WHERE farm_id=$1 AND crop_id=$2 AND id = ANY($3::uuid[])`, [farmId, cropId, gone]);
    const seen = new Set<string>();
    for (const [i, s] of clean.entries()) {
      const vals = [farmId, cropId, i, s.day, s.every, s.until, s.stage, s.feed, s.how, s.fertiliserId, s.rate, s.basis];
      if (s.id && kept.has(s.id) && !seen.has(s.id)) {
        seen.add(s.id);
        await q.query(
          `UPDATE crop_feed_plan SET position=$3, day=$4, repeat_every_days=$5, repeat_until_day=$6, stage=$7, feed=$8, how=$9, fertiliser_id=$10, rate=$11, rate_basis=$12 WHERE farm_id=$1 AND crop_id=$2 AND id=$13`,
          [...vals, s.id],
        );
      } else
        await q.query(
          `INSERT INTO crop_feed_plan (farm_id, crop_id, position, day, repeat_every_days, repeat_until_day, stage, feed, how, fertiliser_id, rate, rate_basis) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          vals,
        );
    }
    await audit(q, farmId, userId, "save_feed_plan", "crop", cropId, { steps: clean.length });
  });
}

// ---------- Batch schedule ----------

interface BatchInfo {
  id: string;
  batch_code: string;
  crop_id: string;
  block_id: string | null;
  sown_on: string | null;
  planted_on: string | null;
  ends_on: string | null;
  expected_harvest_on: string | null;
  nursery_days: number | null;
  days_to_harvest: number | null;
  harvest_weeks: number | null;
  status: string;
}
/** A batch with what feeding rates need: plants, spacing and the block's area. */
export interface ScheduleBatch extends BatchInfo {
  quantity: number | null;
  spacing_cm: number | null;
  row_spacing_cm: number | null;
  block_area: number | null;
  block_area_unit: AreaUnit | null;
}

export const BATCH_INFO = `SELECT p.id, p.batch_code, p.crop_id, p.block_id, p.sown_on::text AS sown_on, p.planted_on::text AS planted_on, p.ends_on::text AS ends_on,
         p.expected_harvest_on::text AS expected_harvest_on, c.nursery_days, c.days_to_harvest, c.harvest_weeks, p.status,
         p.quantity::float8 AS quantity, p.spacing_cm::float8 AS spacing_cm, p.row_spacing_cm::float8 AS row_spacing_cm,
         bl.area::float8 AS block_area, bl.area_unit AS block_area_unit
    FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
    LEFT JOIN blocks bl ON bl.id=p.block_id AND bl.farm_id=p.farm_id`;

/** The ground a batch covers (m²): plants × spacing when known, else the block's area. */
export function areaOf(b: { quantity: number | null; spacing_cm: number | null; row_spacing_cm: number | null; block_area: number | null; block_area_unit: AreaUnit | null }) {
  return batchArea({
    plants: b.quantity,
    spacingCm: b.spacing_cm,
    rowSpacingCm: b.row_spacing_cm,
    blockAreaM2: b.block_area && b.block_area > 0 && b.block_area_unit ? toSquareMetres(b.block_area, b.block_area_unit) : null,
  });
}

/** What the owner planned for a feeding step, worked out for one batch. */
export interface FeedPlanFor {
  fertiliserId: string;
  product: string;
  productUnit: ProductUnit;
  /** e.g. "10 g per plant" — null when only the product was chosen. */
  rate: string | null;
  amount: number | null;
  unit: AppUnit | null;
  /** How the amount was worked out, or what is missing to work it out. */
  basis: string | null;
}

export interface ScheduleItem {
  key: string;
  kind: "feed" | "stage" | "milestone";
  date: string;
  title: string;
  details: string | null;
  stage: string | null;
  taskExists: boolean;
  past: boolean;
  /** Feeding steps only. */
  plan: FeedPlanFor | null;
  /** Date an application was recorded against this step, if any. */
  appliedOn: string | null;
}

interface StageRow {
  id: string;
  crop_id: string;
  name: string;
  starts_day: number;
  instructions: string | null;
  worker_checks: string | null;
}
/** Everything schedules need for a farm, loaded in four queries (not per batch). */
export interface ScheduleContext {
  feed: Map<string, FeedRow[]>;
  stages: Map<string, StageRow[]>;
  taskKeys: Set<string>;
  applied: Map<string, string>;
  guides: GuideIndex;
}

export const scheduleKey = (batchId: string, itemKey: string) => `sched:${batchId}:${itemKey}`;

export async function loadScheduleContext(q: Queryable, farmId: string): Promise<ScheduleContext> {
  const [feed, stages, tasks, applied, guides] = await Promise.all([
    q.query<FeedDbRow>(`${FEED_SELECT} WHERE fp.farm_id=$1 ORDER BY fp.day, fp.position`, [farmId]),
    q.query<StageRow>(`SELECT id, crop_id, name, starts_day, instructions, worker_checks FROM crop_stages WHERE farm_id=$1 ORDER BY starts_day, position`, [farmId]),
    q.query<{ source_key: string }>(`SELECT source_key FROM tasks WHERE farm_id=$1 AND source_key LIKE 'sched:%'`, [farmId]),
    q.query<{ schedule_key: string; applied_on: string }>(`SELECT schedule_key, max(applied_on)::text AS applied_on FROM fertiliser_applications WHERE farm_id=$1 AND schedule_key IS NOT NULL GROUP BY schedule_key`, [farmId]),
    loadGuideIndex(q, farmId),
  ]);
  const ctx: ScheduleContext = { feed: new Map(), stages: new Map(), taskKeys: new Set(tasks.rows.map((t) => t.source_key)), applied: new Map(applied.rows.map((a) => [a.schedule_key, a.applied_on])), guides };
  for (const f of feed.rows) ctx.feed.set(f.crop_id, [...(ctx.feed.get(f.crop_id) ?? []), feedRow(f)]);
  for (const st of stages.rows) ctx.stages.set(st.crop_id, [...(ctx.stages.get(st.crop_id) ?? []), st]);
  return ctx;
}

function planFor(step: FeedRow | undefined, b: ScheduleBatch): FeedPlanFor | null {
  if (!step?.fertiliserId || !step.product) return null;
  const base = { fertiliserId: step.fertiliserId, product: step.product.name, productUnit: step.product.unit };
  if (!step.rate || !step.rateBasis) return { ...base, rate: null, amount: null, unit: null, basis: null };
  const rate = `${fmt(step.rate)} ${rateUnit(step.product.unit, step.rateBasis)}`;
  const amt = plannedAmount(step.rate, step.rateBasis, step.product.unit, { plants: b.quantity, areaM2: areaOf(b)?.m2 ?? null });
  if (!amt) return { ...base, rate, amount: null, unit: null, basis: step.rateBasis === "plant" ? "Add the number of plants to this batch to get the amount." : "Add spacing and plants, or a block with an area, to this batch to get the amount." };
  return { ...base, rate, amount: amt.amount, unit: amt.unit, basis: amt.basis };
}

/** "3 kg of NPK 15-15-15 (10 g per plant × 300 plants)" */
export function planText(p: FeedPlanFor | null): string | null {
  if (!p) return null;
  if (p.amount !== null && p.unit) return `${fmt(p.amount)} ${p.unit} of ${p.product} (${p.basis})`;
  if (p.rate) return `${p.product} at ${p.rate}. ${p.basis ?? ""}`.trim();
  return p.product;
}

export function scheduleFor(ctx: ScheduleContext, b: ScheduleBatch, today: string): { sowing: { date: string; estimated: boolean } | null; items: ScheduleItem[] } {
  const sow = sowingDate({ sownOn: b.sown_on, plantedOn: b.planted_on }, { nurseryDays: b.nursery_days });
  if (!sow) return { sowing: null, items: [] };
  const plan = ctx.feed.get(b.crop_id) ?? [];
  // A published override for this batch (or its block) replaces the crop's stages in its schedule.
  const override = guideFor(ctx.guides, b);
  const stages: StageRow[] = override && override.scope !== "crop" ? override.stages.map((x) => ({ id: x.id, crop_id: b.crop_id, name: x.name, starts_day: x.startsDay, instructions: x.instructions, worker_checks: x.workerChecks })) : (ctx.stages.get(b.crop_id) ?? []);
  const seg = seasonSegments(
    { sownOn: b.sown_on, plantedOn: b.planted_on, endsOn: b.ends_on, expectedHarvestOn: b.expected_harvest_on },
    { nurseryDays: b.nursery_days, daysToHarvest: b.days_to_harvest, harvestWeeks: b.harvest_weeks },
    stages.map((s) => ({ name: s.name, startsDay: s.starts_day })),
  );
  const items: ScheduleItem[] = [
    ...feedSchedule(plan, sow.date, seg.end).map((e) => ({
      key: `feed:${e.key}`,
      kind: "feed" as const,
      date: e.date,
      title: `Feed: ${e.feed}`,
      details: [e.stage, e.how].filter(Boolean).join(" — ") || null,
      stage: e.stage,
      taskExists: false,
      past: e.date < today,
      plan: planFor(plan.find((s) => s.id === e.stepId), b),
      appliedOn: null,
    })),
    ...stages.map((s) => ({
      key: `stage:${s.id}`,
      kind: "stage" as const,
      date: addDays(sow.date, s.starts_day),
      title: `New stage: ${s.name}`,
      details: [s.instructions && `Do: ${s.instructions}`, s.worker_checks && `Check: ${s.worker_checks}`].filter(Boolean).join("\n") || null,
      stage: s.name,
      taskExists: false,
      past: addDays(sow.date, s.starts_day) < today,
      plan: null,
      appliedOn: null,
    })),
    ...milestones(b, sow, seg.harvestStart, today),
  ].sort((x, y) => x.date.localeCompare(y.date));
  // A milestone (sow / transplant / harvest) on the same day as a new stage absorbs that stage, so it isn't listed twice.
  for (const m of items.filter((i) => i.kind === "milestone")) {
    const twin = items.find((i) => i.kind === "stage" && i.date === m.date);
    if (twin) {
      m.details = [m.details, `Stage: ${twin.stage}`, twin.details].filter(Boolean).join("\n");
      m.stage = twin.stage;
      items.splice(items.indexOf(twin), 1);
    }
  }
  for (const it of items) {
    const k = scheduleKey(b.id, it.key);
    it.taskExists = ctx.taskKeys.has(k);
    it.appliedOn = ctx.applied.get(k) ?? null;
  }
  return { sowing: sow, items };
}

/** Sow in nursery, transplant / direct sow, and start of harvest — the backbone of every batch. */
function milestones(b: BatchInfo, sow: { date: string; estimated: boolean }, harvestStart: string | null, today: string): ScheduleItem[] {
  const m: ScheduleItem[] = [];
  const nursery = !!(b.planted_on && sow.date < b.planted_on);
  const add = (key: string, date: string, title: string, details: string | null) => m.push({ key: `ms:${key}`, kind: "milestone", date, title, details, stage: null, taskExists: false, past: date < today, plan: null, appliedOn: null });
  if (nursery) {
    add("sow", sow.date, "Sow in the nursery", sow.estimated ? "Date estimated from the planting date minus the crop's nursery days." : null);
    add("transplant", b.planted_on!, "Transplant into the field", null);
  } else if (b.planted_on) add("sow", b.planted_on, "Sow directly in the field", null);
  if (harvestStart) add("harvest", harvestStart, "Harvest starts", "Check fruit/leaves are ready before picking.");
  return m;
}

export async function batchSchedule(db: Queryable, userId: string, farmId: string, batchId: string) {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(batchId)) throw notFound("Batch not found.");
  const r = await db.query<ScheduleBatch>(`${BATCH_INFO} WHERE p.id=$1 AND p.farm_id=$2 AND p.archived_at IS NULL`, [batchId, farmId]);
  if (!r.rows[0]) throw notFound("Batch not found.");
  return scheduleFor(await loadScheduleContext(db, farmId), r.rows[0], todayIn(farm.timezone));
}

/** Turns the batch's upcoming schedule steps into tasks. Steps already turned into tasks are skipped. */
export async function createScheduleTasks(db: Database, userId: string, farmId: string, batchId: string, kinds: ("feed" | "stage" | "milestone")[] = ["milestone", "feed", "stage"]) {
  const { farm } = await assertCan(db, userId, farmId, "tasks.manage");
  if (!isUuid(batchId)) throw notFound("Batch not found.");
  const today = todayIn(farm.timezone);
  return db.tx(async (q) => {
    const r = await q.query<ScheduleBatch>(`${BATCH_INFO} WHERE p.id=$1 AND p.farm_id=$2 AND p.archived_at IS NULL`, [batchId, farmId]);
    const b = r.rows[0];
    if (!b) throw notFound("Batch not found.");
    const { items } = scheduleFor(await loadScheduleContext(q, farmId), b, today);
    let created = 0;
    for (const it of items) {
      if (it.past || it.taskExists || it.appliedOn || !kinds.includes(it.kind)) continue;
      const apply = planText(it.plan);
      const res = await q.query(
        `INSERT INTO tasks (farm_id, title, details, due_on, planting_id, block_id, created_by, source_key, scheduled_on) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$4)
         ON CONFLICT (farm_id, source_key) WHERE source_key IS NOT NULL DO NOTHING RETURNING id`,
        [farmId, `${b.batch_code}: ${it.title}`.slice(0, 200), [it.details, apply && `Apply: ${apply}`].filter(Boolean).join("\n") || null, it.date, b.id, b.block_id, userId, scheduleKey(b.id, it.key)],
      );
      created += res.rows.length;
    }
    await audit(q, farmId, userId, "create_schedule_tasks", "planting", batchId, { created });
    return { created };
  });
}

const ACTIVE = `p.farm_id=$1 AND p.archived_at IS NULL AND p.status IN ('planned','growing','harvesting')`;

/** Upcoming schedule steps (not yet tasks) for all planned/active batches — for the workload graph. */
export async function upcomingSteps(db: Queryable, farmId: string, today: string) {
  const r = await db.query<ScheduleBatch>(`${BATCH_INFO} WHERE ${ACTIVE} LIMIT 300`, [farmId]);
  const out: { date: string; kind: ScheduleItem["kind"]; title: string }[] = [];
  const ctx = await loadScheduleContext(db, farmId);
  for (const b of r.rows) for (const it of scheduleFor(ctx, b, today).items) if (!it.past && !it.taskExists && !it.appliedOn) out.push({ date: it.date, kind: it.kind, title: it.title });
  return out;
}

export interface FeedDue {
  /** The step's schedule key — recorded with an application so the step shows as done. */
  key: string;
  batchId: string;
  batchCode: string;
  date: string;
  title: string;
  details: string | null;
  taskExists: boolean;
  plan: FeedPlanFor | null;
  appliedOn: string | null;
}

/** Feeding steps of all active batches between two dates. The caller has already checked access. */
export async function feedSteps(db: Queryable, farmId: string, today: string, from: string, to: string): Promise<FeedDue[]> {
  const r = await db.query<ScheduleBatch>(`${BATCH_INFO} WHERE ${ACTIVE} ORDER BY p.batch_code LIMIT 300`, [farmId]);
  const out: FeedDue[] = [];
  const ctx = await loadScheduleContext(db, farmId);
  for (const b of r.rows)
    for (const it of scheduleFor(ctx, b, today).items)
      if (it.kind === "feed" && it.date >= from && it.date <= to)
        out.push({ key: scheduleKey(b.id, it.key), batchId: b.id, batchCode: b.batch_code, date: it.date, title: it.title, details: it.details, taskExists: it.taskExists, plan: it.plan, appliedOn: it.appliedOn });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.batchCode.localeCompare(b.batchCode));
}

/** Feeding steps due in the next `days` days for all active batches (for the Today page). */
export async function feedingDue(db: Queryable, userId: string, farmId: string, days = 7, backDays = 0) {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  const today = todayIn(farm.timezone);
  return feedSteps(db, farmId, today, addDays(today, -backDays), addDays(today, days));
}

// ---------- Season plan ----------

export async function seasonPlan(db: Queryable, userId: string, farmId: string) {
  const { farm, role } = await assertCan(db, userId, farmId, "farm.view");
  const showMoney = can(role, "finance.view");
  const r = await db.query<
    BatchInfo & {
      name: string;
      variety: string;
      family: string | null;
      profile: CropProfile | null;
      quantity: number | null;
      quantity_unit: string | null;
      spacing_cm: number | null;
      row_spacing_cm: number | null;
      yield_per_plant: number | null;
      yield_unit: string | null;
      planned_price_minor: string | null;
      block_name: string | null;
      open_tasks: number;
      revenue_minor: string | null;
      harvested: string | null;
      bed_from: number | null;
      bed_span: number | null;
      library_key: string | null;
    }
  >(
    `SELECT p.id, p.batch_code, p.crop_id, p.block_id, p.sown_on::text AS sown_on, p.planted_on::text AS planted_on, p.ends_on::text AS ends_on,
            p.expected_harvest_on::text AS expected_harvest_on, c.nursery_days, c.days_to_harvest, c.harvest_weeks, p.status,
            c.name, c.variety, c.family, c.profile, p.quantity::float8 AS quantity, p.quantity_unit, p.spacing_cm::float8 AS spacing_cm, p.row_spacing_cm::float8 AS row_spacing_cm,
            c.yield_per_plant::float8 AS yield_per_plant, c.yield_unit, c.planned_price_minor, b.name AS block_name, p.bed_from, p.bed_span, c.library_key,
            (SELECT count(*)::int FROM tasks t WHERE t.farm_id=p.farm_id AND t.planting_id=p.id AND t.status='open') AS open_tasks,
            (SELECT sum(l.line_total_minor) FROM sale_lines l JOIN sales s ON s.id=l.sale_id AND s.farm_id=l.farm_id WHERE l.farm_id=p.farm_id AND l.planting_id=p.id AND s.status='open' AND s.currency=$2) AS revenue_minor,
            (SELECT string_agg(x.total || ' ' || x.unit, ', ') FROM (SELECT trim(trailing '.' from trim(trailing '0' from sum(h.quantity)::text)) AS total, h.unit FROM harvests h WHERE h.farm_id=p.farm_id AND h.planting_id=p.id GROUP BY h.unit) x) AS harvested
       FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id LEFT JOIN blocks b ON b.id=p.block_id AND b.farm_id=p.farm_id
      WHERE p.farm_id=$1 AND p.archived_at IS NULL ORDER BY COALESCE(p.sown_on, p.planted_on) NULLS LAST, lower(p.batch_code) LIMIT 500`,
    [farmId, farm.currency],
  );
  const stageRows = await db.query<{ crop_id: string; name: string; starts_day: number }>(`SELECT crop_id, name, starts_day FROM crop_stages WHERE farm_id=$1 ORDER BY starts_day, position`, [farmId]);
  const stagesByCrop = new Map<string, { name: string; startsDay: number }[]>();
  for (const s of stageRows.rows) stagesByCrop.set(s.crop_id, [...(stagesByCrop.get(s.crop_id) ?? []), { name: s.name, startsDay: s.starts_day }]);
  const rows = r.rows.map((b) => {
    const seg = seasonSegments(
      { sownOn: b.sown_on, plantedOn: b.planted_on, endsOn: b.ends_on, expectedHarvestOn: b.expected_harvest_on },
      { nurseryDays: b.nursery_days, daysToHarvest: b.days_to_harvest, harvestWeeks: b.harvest_weeks },
      stagesByCrop.get(b.crop_id) ?? [],
    );
    const plan = plannedRevenue(b.quantity, b.yield_per_plant, b.planned_price_minor === null ? null : Number(b.planned_price_minor));
    // Feeder class and season type are general knowledge from the crop library; unknown for the farm's own crops.
    const lib = b.library_key ? libraryByKey(b.library_key)?.profile : null;
    return {
      blockId: b.block_id,
      bedFrom: b.bed_from,
      bedSpan: b.bed_span,
      demand: b.profile?.demand ?? lib?.demand ?? null,
      seasonType: b.profile?.season ?? lib?.season ?? null,
      daysToHarvest: b.days_to_harvest,
      plannedHarvestQty: plan ? plan.harvest : null,
      yieldUnit: b.yield_unit,
      id: b.id,
      code: b.batch_code,
      cropId: b.crop_id,
      label: cropLabel(b),
      family: b.family,
      art: b.profile?.art ?? null,
      block: b.block_name,
      status: b.status,
      sowing: seg.sowing,
      plantedOn: b.planted_on,
      harvestStart: seg.harvestStart,
      end: seg.end,
      segments: seg.segments,
      quantity: b.quantity,
      quantityUnit: b.quantity_unit,
      spacing: b.spacing_cm,
      rowSpacing: b.row_spacing_cm,
      nurseryDays: b.nursery_days,
      openTasks: b.open_tasks,
      harvested: b.harvested,
      plannedHarvest: plan ? `${plan.harvest} ${b.yield_unit ?? ""}`.trim() : null,
      plannedRevenue: showMoney && plan?.revenueMinor != null ? plan.revenueMinor : null,
      actualRevenue: showMoney ? Number(b.revenue_minor ?? 0) : null,
    };
  });
  return { farm, today: todayIn(farm.timezone), showMoney, rows };
}
