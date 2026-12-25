// Crop stage guides, tasks, harvests, field log and the "Today" summary.
import type { Database, Queryable } from "./db-core";
import { guideFor, guideVersionForBatch, loadConfirmations, loadGuideIndex, publishStagesDirect, type Confirmation } from "./guide-core";
import { assertCan, audit, isUuid } from "./farms";
import { invalid, notFound } from "./errors";
import { addDays, isIsoDate, todayIn } from "@/domain/dates";
import { cropLabel, expectedHarvest, stageOn, type StageDef } from "@/domain/crops";
import { sowingDate } from "@/domain/schedule";
import { seedsForTask } from "./seeds";

/** Day 0 for stages and harvest estimates: nursery sowing date, else planting minus nursery days. */
export function dayZero(b: { sown_on: string | null; planted_on: string | null; nursery_days: number | null }) {
  return sowingDate({ sownOn: b.sown_on, plantedOn: b.planted_on }, { nurseryDays: b.nursery_days });
}

// ---------- Crops & stage guides ----------

export interface CropDetail {
  id: string;
  name: string;
  variety: string;
  family: string | null;
  days_to_harvest: number | null;
  spacing_cm: number | null;
  row_spacing_cm: number | null;
  watering: string | null;
  notes: string | null;
  nursery_days: number | null;
  harvest_weeks: number | null;
  germination_pct: number | null;
  yield_per_plant: number | null;
  yield_unit: string | null;
  planned_price_minor: number | null;
  profile: import("@/domain/library").CropProfile | null;
  library_key: string | null;
}
export interface Stage extends StageDef {
  id: string;
}

export async function getCrop(db: Queryable, userId: string, farmId: string, cropId: string) {
  await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(cropId)) throw notFound("Crop not found.");
  const r = await db.query<CropDetail>(
    `SELECT id, name, variety, family, days_to_harvest, spacing_cm::float8 AS spacing_cm, row_spacing_cm::float8 AS row_spacing_cm, watering, notes,
            nursery_days, harvest_weeks, germination_pct, yield_per_plant::float8 AS yield_per_plant, yield_unit, planned_price_minor::float8 AS planned_price_minor, profile, library_key
       FROM crops WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`,
    [cropId, farmId],
  );
  if (!r.rows[0]) throw notFound("Crop not found.");
  return { crop: r.rows[0], stages: await listStages(db, farmId, cropId) };
}

async function listStages(q: Queryable, farmId: string, cropId: string): Promise<Stage[]> {
  const r = await q.query<{ id: string; name: string; starts_day: number; instructions: string | null; worker_checks: string | null; ask_owner_when: string | null }>(
    `SELECT id, name, starts_day, instructions, worker_checks, ask_owner_when FROM crop_stages WHERE farm_id=$1 AND crop_id=$2 ORDER BY starts_day, position`,
    [farmId, cropId],
  );
  return r.rows.map((s) => ({ id: s.id, name: s.name, startsDay: s.starts_day, instructions: s.instructions, workerChecks: s.worker_checks, askOwnerWhen: s.ask_owner_when }));
}

export interface StageInput {
  name: string;
  startsDay: number;
  instructions?: string;
  workerChecks?: string;
  askOwnerWhen?: string;
}

/** Publishes a new version of the crop's guide in one go (set-up scripts and imports; the app drafts and publishes). */
export async function saveStages(db: Database, userId: string, farmId: string, cropId: string, stages: StageInput[]) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(cropId)) throw notFound("Crop not found.");
  if (stages.length > 40) throw invalid("Up to 40 stages per crop.");
  const clean = stages.map((s, i) => {
    const name = String(s.name ?? "").trim();
    const day = Number(s.startsDay);
    if (!name) throw invalid(`Stage ${i + 1} needs a name.`);
    if (name.length > 120) throw invalid(`Stage ${i + 1}: name is too long.`);
    if (!Number.isInteger(day) || day < 0 || day > 3650) throw invalid(`Stage "${name}": "starts on day" must be a whole number from 0 to 3650.`);
    const t = (v?: string) => (v ?? "").trim().slice(0, 4000) || null;
    return { name, day, instructions: t(s.instructions), checks: t(s.workerChecks), ask: t(s.askOwnerWhen) };
  });
  await db.tx(async (q) => {
    const c = await q.query(`SELECT 1 FROM crops WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [cropId, farmId]);
    if (!c.rows.length) throw notFound("Crop not found.");
    // Stages that keep their name keep their identity, so tasks made from them stay linked.
    const old = await q.query<{ id: string; name: string }>(`SELECT id, name FROM crop_stages WHERE farm_id=$1 AND crop_id=$2`, [farmId, cropId]);
    const idOf = new Map(old.rows.map((x) => [x.name, x.id]));
    await publishStagesDirect(q, farmId, userId, cropId, clean.map((x) => ({ id: idOf.get(x.name), name: x.name, startsDay: x.day, instructions: x.instructions, workerChecks: x.checks, askOwnerWhen: x.ask })), null);
    await audit(q, farmId, userId, "save_stages", "crop", cropId, { stages: clean.length });
  });
}

// ---------- Planting batches ----------

export interface BatchRow {
  id: string;
  revision: number;
  batch_code: string;
  crop_id: string;
  crop_name: string;
  crop_variety: string;
  days_to_harvest: number | null;
  block_id: string | null;
  block_name: string | null;
  planted_on: string | null;
  quantity: number | null;
  quantity_unit: string | null;
  spacing_cm: number | null;
  row_spacing_cm: number | null;
  watering: string | null;
  expected_harvest_on: string | null;
  ends_on: string | null;
  sown_on: string | null;
  nursery_days: number | null;
  harvest_weeks: number | null;
  status: string;
  notes: string | null;
  /** Which illustration the crop uses (library crops), if any. */
  art: string | null;
}

const BATCH_SELECT = `
  SELECT p.id, p.revision, p.batch_code, p.crop_id, c.name AS crop_name, c.variety AS crop_variety, c.days_to_harvest,
         p.block_id, b.name AS block_name, p.planted_on::text AS planted_on, p.quantity::float8 AS quantity, p.quantity_unit,
         p.spacing_cm::float8 AS spacing_cm, p.row_spacing_cm::float8 AS row_spacing_cm, p.watering,
         p.expected_harvest_on::text AS expected_harvest_on, p.ends_on::text AS ends_on, p.sown_on::text AS sown_on,
         c.nursery_days, c.harvest_weeks, p.status, p.notes, c.profile->>'art' AS art
    FROM plantings p JOIN crops c ON c.id = p.crop_id AND c.farm_id = p.farm_id
    LEFT JOIN blocks b ON b.id = p.block_id AND b.farm_id = p.farm_id`;

/**
 * The stage a batch is in: the calendar's estimate, unless the owner or a manager confirmed another
 * stage from what they saw. Both are returned so an estimate is never shown as an observation.
 */
export function effectiveStage<S extends Stage>(stages: S[], dayZeroDate: string | null, today: string, c: Confirmation | null) {
  const est = stageOn(stages, dayZeroDate, today);
  const sorted = [...stages].sort((a, b) => a.startsDay - b.startsDay);
  const i = c ? sorted.findIndex((s) => s.id === c.stage_id) : -1;
  if (!c || i < 0) return { ...est, estimated: est.current, confirmed: null as Confirmation | null };
  return { ...est, current: sorted[i]!, next: sorted[i + 1] ?? null, daysUntilNext: null, startedToday: false, estimated: est.current, confirmed: c };
}

export async function getBatch(db: Queryable, userId: string, farmId: string, batchId: string) {
  const access = await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(batchId)) throw notFound("Batch not found.");
  const r = await db.query<BatchRow>(`${BATCH_SELECT} WHERE p.id=$1 AND p.farm_id=$2 AND p.archived_at IS NULL`, [batchId, farmId]);
  const batch = r.rows[0];
  if (!batch) throw notFound("Batch not found.");
  const today = todayIn(access.farm.timezone);
  const guide = guideFor(await loadGuideIndex(db, farmId), batch);
  const stages: Stage[] = guide ? guide.stages : await listStages(db, farmId, batch.crop_id);
  const confirmation = (await loadConfirmations(db, farmId, batchId)).get(batchId) ?? null;
  const harvests = await db.query<{ id: string; harvested_on: string; quantity: number; unit: string; grade: string | null; notes: string | null; recorded_by_name: string | null }>(
    `SELECT h.id, h.harvested_on::text AS harvested_on, h.quantity::float8 AS quantity, h.unit, h.grade, h.notes, u.name AS recorded_by_name
       FROM harvests h LEFT JOIN users u ON u.id = h.recorded_by WHERE h.farm_id=$1 AND h.planting_id=$2 ORDER BY h.harvested_on DESC, h.created_at DESC`,
    [farmId, batchId],
  );
  const logs = await listLogs(db, userId, farmId, { plantingId: batchId });
  return {
    batch,
    today,
    stages,
    sowing: dayZero(batch),
    stage: effectiveStage(stages, dayZero(batch)?.date ?? null, today, confirmation),
    guide,
    harvest: expectedHarvest({ plantedOn: dayZero(batch)?.date ?? null, expectedHarvestOn: batch.expected_harvest_on }, { daysToHarvest: batch.days_to_harvest }),
    harvests: harvests.rows,
    logs,
  };
}

export async function listBatches(db: Queryable, userId: string, farmId: string) {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<BatchRow>(`${BATCH_SELECT} WHERE p.farm_id=$1 AND p.archived_at IS NULL ORDER BY p.planted_on NULLS LAST, lower(p.batch_code)`, [farmId]);
  return r.rows;
}

// ---------- Tasks ----------

export interface TaskRow {
  id: string;
  title: string;
  details: string | null;
  due_on: string | null;
  status: "open" | "done";
  assigned_to: string | null;
  assignee_name: string | null;
  planting_id: string | null;
  batch_code: string | null;
  block_id: string | null;
  block_name: string | null;
  done_at: string | null;
  done_by_name: string | null;
  completion_note: string | null;
  /** Set for tasks made from a batch's schedule, e.g. "sched:<batch>:feed:<step>:<day>". */
  source_key: string | null;
  /** "obsolete": the batch changed and this step is no longer in its schedule. */
  schedule_state: string | null;
  revision: number;
  /** Expected time in minutes; null = not estimated. */
  estimate_minutes?: number | null;
  /** The batch's crop, for the week board. */
  crop_name?: string | null;
  art?: string | null;
}

export async function listTasks(db: Queryable, userId: string, farmId: string, opts: { status?: "open" | "done"; mine?: boolean; from?: string; to?: string } = {}) {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<TaskRow>(
    `SELECT t.id, t.title, t.details, t.due_on::text AS due_on, t.status, t.assigned_to, au.name AS assignee_name,
            t.planting_id, p.batch_code, t.block_id, b.name AS block_name, t.done_at::text AS done_at, du.name AS done_by_name, t.completion_note, t.source_key, t.schedule_state, t.revision,
            t.estimate_minutes, c.name AS crop_name, c.profile->>'art' AS art
       FROM tasks t
       LEFT JOIN users au ON au.id = t.assigned_to
       LEFT JOIN users du ON du.id = t.done_by
       LEFT JOIN plantings p ON p.id = t.planting_id AND p.farm_id = t.farm_id
       LEFT JOIN crops c ON c.id = p.crop_id AND c.farm_id = p.farm_id
       LEFT JOIN blocks b ON b.id = t.block_id AND b.farm_id = t.farm_id
      WHERE t.farm_id=$1 AND ($2::text IS NULL OR t.status=$2) AND ($3::uuid IS NULL OR t.assigned_to=$3)
        AND ($4::date IS NULL OR t.due_on >= $4) AND ($5::date IS NULL OR t.due_on <= $5)
      ORDER BY t.status, t.due_on NULLS LAST, t.created_at
      LIMIT 500`,
    [farmId, opts.status ?? null, opts.mine ? userId : null, opts.from ?? null, opts.to ?? null],
  );
  return r.rows;
}

export interface TaskInput {
  title: string;
  details?: string;
  dueOn?: string;
  assignedTo?: string;
  plantingId?: string;
  blockId?: string;
  repeatEveryDays?: number;
  repeatCount?: number;
  /** Expected time, in minutes. */
  estimateMinutes?: number | string;
}

function cleanEstimate(v: number | string | undefined | null): number | null {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Math.round(Number(String(v).trim().replace(",", ".")));
  if (!Number.isFinite(n) || n < 1 || n > 6000) throw invalid("Time needed: 1 minute to 100 hours.");
  return n;
}

export async function createTasks(db: Database, userId: string, farmId: string, input: TaskInput) {
  await assertCan(db, userId, farmId, "tasks.manage");
  const title = input.title.trim();
  if (!title || title.length > 200) throw invalid("Give the task a short title (up to 200 characters).");
  const due = input.dueOn?.trim() || null;
  if (due && !isIsoDate(due)) throw invalid("Due date is not valid.");
  const every = input.repeatEveryDays ? Math.floor(Number(input.repeatEveryDays)) : 0;
  const times = every ? Math.min(Math.max(Math.floor(Number(input.repeatCount) || 1), 1), 52) : 1;
  if (every && (every < 1 || every > 365)) throw invalid("Repeat every 1–365 days.");
  if (every && !due) throw invalid("Repeating tasks need a first due date.");
  const opt = (v?: string) => (v && v.trim() ? v.trim() : null);
  const assignee = opt(input.assignedTo);
  const planting = opt(input.plantingId);
  const block = opt(input.blockId);
  for (const id of [assignee, planting, block]) if (id && !isUuid(id)) throw invalid("Invalid selection.");
  const estimate = cleanEstimate(input.estimateMinutes);

  return db.tx(async (q) => {
    if (assignee) {
      const m = await q.query(`SELECT 1 FROM memberships WHERE farm_id=$1 AND user_id=$2`, [farmId, assignee]);
      if (!m.rows.length) throw invalid("That person is not on this farm.");
    }
    if (planting) {
      const p = await q.query(`SELECT 1 FROM plantings WHERE farm_id=$1 AND id=$2 AND archived_at IS NULL`, [farmId, planting]);
      if (!p.rows.length) throw invalid("That batch is not on this farm.");
    }
    if (block) {
      const b = await q.query(`SELECT 1 FROM blocks WHERE farm_id=$1 AND id=$2 AND archived_at IS NULL`, [farmId, block]);
      if (!b.rows.length) throw invalid("That block is not on this farm.");
    }
    const ids: string[] = [];
    for (let i = 0; i < times; i++) {
      const r = await q.query<{ id: string }>(
        `INSERT INTO tasks (farm_id, title, details, due_on, assigned_to, planting_id, block_id, created_by, estimate_minutes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [farmId, title, opt(input.details)?.slice(0, 4000) ?? null, due ? addDays(due, i * every) : null, assignee, planting, block, userId, estimate],
      );
      ids.push(r.rows[0]!.id);
    }
    await audit(q, farmId, userId, "create", "task", ids[0], { count: ids.length });
    return ids;
  });
}

export async function setTaskDone(db: Queryable, userId: string, farmId: string, taskId: string, done: boolean, note?: string): Promise<{ seeds: { used: number; short: number } | null }> {
  const { role, farm } = await assertCan(db, userId, farmId, "tasks.complete");
  if (!isUuid(taskId)) throw notFound("Task not found.");
  // Workers may only complete tasks assigned to them or to nobody.
  const restrict = role === "worker";
  const r = await db.query(
    `UPDATE tasks SET status=$3, done_at=CASE WHEN $3='done' THEN now() END, done_by=CASE WHEN $3='done' THEN $4::uuid END,
            completion_note=CASE WHEN $3='done' THEN $5 END, revision=revision+1, updated_at=now()
      WHERE id=$1 AND farm_id=$2 AND (NOT $6 OR assigned_to IS NULL OR assigned_to=$4::uuid) RETURNING id`,
    [taskId, farmId, done ? "done" : "open", userId, note?.trim().slice(0, 2000) || null, restrict],
  );
  if (!r.rows.length) throw notFound("Task not found, or it is assigned to someone else.");
  // Which published guide the batch was following when the work was ticked off.
  if (done) await db.query(`UPDATE tasks SET done_guide_version_id=$3 WHERE id=$1 AND farm_id=$2`, [taskId, farmId, await guideVersionForBatch(db, farmId, (await db.query<{ planting_id: string | null }>(`SELECT planting_id FROM tasks WHERE id=$1 AND farm_id=$2`, [taskId, farmId])).rows[0]?.planting_id)]);
  // A ticked sowing task takes its seeds out of the seed inventory; reopening puts them back.
  const seeds = await seedsForTask(db, farmId, userId, taskId, done, todayIn(farm.timezone));
  await audit(db, farmId, userId, done ? "complete" : "reopen", "task", taskId);
  return { seeds };
}

/** How long a job is expected to take (minutes), or empty to clear it. */
export async function setTaskEstimate(db: Queryable, userId: string, farmId: string, taskId: string, minutes: number | string | null) {
  await assertCan(db, userId, farmId, "tasks.manage");
  if (!isUuid(taskId)) throw notFound("Task not found.");
  const r = await db.query(`UPDATE tasks SET estimate_minutes=$3, revision=revision+1, updated_at=now() WHERE id=$1 AND farm_id=$2 RETURNING id`, [taskId, farmId, cleanEstimate(minutes)]);
  if (!r.rows.length) throw notFound("Task not found.");
}

/** A task whose schedule step no longer exists becomes an ordinary task of its own. */
export async function keepTaskStandalone(db: Queryable, userId: string, farmId: string, taskId: string) {
  await assertCan(db, userId, farmId, "tasks.manage");
  if (!isUuid(taskId)) throw notFound("Task not found.");
  const r = await db.query(`UPDATE tasks SET source_key=NULL, scheduled_on=NULL, schedule_state=NULL, revision=revision+1, updated_at=now() WHERE id=$1 AND farm_id=$2 RETURNING id`, [taskId, farmId]);
  if (!r.rows.length) throw notFound("Task not found.");
  await audit(db, farmId, userId, "keep_standalone", "task", taskId);
}

export async function deleteTask(db: Queryable, userId: string, farmId: string, taskId: string) {
  await assertCan(db, userId, farmId, "tasks.manage");
  if (!isUuid(taskId)) throw notFound("Task not found.");
  await db.query(`DELETE FROM tasks WHERE id=$1 AND farm_id=$2`, [taskId, farmId]);
  await audit(db, farmId, userId, "delete", "task", taskId);
}

// ---------- Harvests ----------

export interface HarvestInput {
  plantingId: string;
  harvestedOn: string;
  quantity: number | string;
  unit: string;
  grade?: string;
  notes?: string;
  idempotencyKey?: string;
}

export async function recordHarvest(db: Queryable, userId: string, farmId: string, h: HarvestInput) {
  await assertCan(db, userId, farmId, "harvests.record");
  if (!isUuid(h.plantingId)) throw invalid("Choose a batch.");
  if (!isIsoDate(h.harvestedOn)) throw invalid("Harvest date is not valid.");
  const qty = Number(String(h.quantity).replace(",", "."));
  if (!Number.isFinite(qty) || qty <= 0) throw invalid("Quantity must be more than 0.");
  const unit = h.unit.trim();
  if (!unit || unit.length > 30) throw invalid("Give a unit, e.g. kg, crates, bunches.");
  const p = await db.query(`SELECT 1 FROM plantings WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [h.plantingId, farmId]);
  if (!p.rows.length) throw invalid("That batch is not on this farm.");
  const key = h.idempotencyKey?.slice(0, 80) || null;
  const r = await db.query<{ id: string }>(
    `INSERT INTO harvests (farm_id, planting_id, harvested_on, quantity, unit, grade, notes, idempotency_key, recorded_by, guide_version_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING id`,
    [farmId, h.plantingId, h.harvestedOn, qty, unit, h.grade?.trim().slice(0, 60) || null, h.notes?.trim().slice(0, 2000) || null, key, userId, await guideVersionForBatch(db, farmId, h.plantingId)],
  );
  if (r.rows[0]) await audit(db, farmId, userId, "create", "harvest", r.rows[0].id, { qty, unit });
  return { created: !!r.rows[0] };
}

export async function deleteHarvest(db: Queryable, userId: string, farmId: string, harvestId: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(harvestId)) throw notFound();
  await db.query(`DELETE FROM harvests WHERE id=$1 AND farm_id=$2`, [harvestId, farmId]);
  await audit(db, farmId, userId, "delete", "harvest", harvestId);
}

export async function harvestReport(db: Queryable, userId: string, farmId: string, from?: string, to?: string) {
  await assertCan(db, userId, farmId, "farm.view");
  const f = from && isIsoDate(from) ? from : null;
  const t = to && isIsoDate(to) ? to : null;
  const recent = await db.query<{ id: string; harvested_on: string; quantity: number; unit: string; grade: string | null; notes: string | null; batch_code: string; planting_id: string; crop_name: string; crop_variety: string; recorded_by_name: string | null }>(
    `SELECT h.id, h.harvested_on::text AS harvested_on, h.quantity::float8 AS quantity, h.unit, h.grade, h.notes, p.batch_code, p.id AS planting_id,
            c.name AS crop_name, c.variety AS crop_variety, u.name AS recorded_by_name
       FROM harvests h JOIN plantings p ON p.id=h.planting_id AND p.farm_id=h.farm_id JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
       LEFT JOIN users u ON u.id=h.recorded_by
      WHERE h.farm_id=$1 AND ($2::date IS NULL OR h.harvested_on >= $2) AND ($3::date IS NULL OR h.harvested_on <= $3)
      ORDER BY h.harvested_on DESC, h.created_at DESC LIMIT 1000`,
    [farmId, f, t],
  );
  // Totals are only summed within the same unit — kg and crates are never added together.
  const totals = await db.query<{ crop_name: string; crop_variety: string; unit: string; total: number; entries: number }>(
    `SELECT c.name AS crop_name, c.variety AS crop_variety, h.unit, sum(h.quantity)::float8 AS total, count(*)::int AS entries
       FROM harvests h JOIN plantings p ON p.id=h.planting_id AND p.farm_id=h.farm_id JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
      WHERE h.farm_id=$1 AND ($2::date IS NULL OR h.harvested_on >= $2) AND ($3::date IS NULL OR h.harvested_on <= $3)
      GROUP BY c.name, c.variety, h.unit ORDER BY lower(c.name), lower(c.variety), h.unit`,
    [farmId, f, t],
  );
  return { recent: recent.rows, totals: totals.rows };
}

// ---------- Field log ----------

export const LOG_KINDS = ["observation", "watering", "feeding", "spraying", "problem", "question", "other"] as const;

export interface LogRow {
  id: string;
  logged_on: string;
  kind: string;
  note: string;
  needs_owner: boolean;
  resolved_at: string | null;
  planting_id: string | null;
  batch_code: string | null;
  block_name: string | null;
  recorded_by_name: string | null;
  title: string | null;
  has_photo: boolean;
  block_id: string | null;
  crop_name: string | null;
  art: string | null;
}

export async function listLogs(db: Queryable, userId: string, farmId: string, opts: { plantingId?: string; needsOwner?: boolean; limit?: number; search?: string; kind?: string; blockId?: string } = {}) {
  await assertCan(db, userId, farmId, "farm.view");
  const search = opts.search?.trim().slice(0, 80) || null;
  const kind = opts.kind && (LOG_KINDS as readonly string[]).includes(opts.kind) ? opts.kind : null;
  const block = opts.blockId && isUuid(opts.blockId) ? opts.blockId : null;
  const r = await db.query<LogRow>(
    `SELECT l.id, l.logged_on::text AS logged_on, l.kind, l.note, l.needs_owner, l.resolved_at::text AS resolved_at, l.planting_id,
            p.batch_code, b.name AS block_name, u.name AS recorded_by_name, l.title, (l.photo IS NOT NULL) AS has_photo, l.block_id,
            c.name AS crop_name, c.profile->>'art' AS art
       FROM field_logs l
       LEFT JOIN plantings p ON p.id=l.planting_id AND p.farm_id=l.farm_id
       LEFT JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
       LEFT JOIN blocks b ON b.id=l.block_id AND b.farm_id=l.farm_id
       LEFT JOIN users u ON u.id=l.recorded_by
      WHERE l.farm_id=$1 AND ($2::uuid IS NULL OR l.planting_id=$2) AND ($3::boolean IS NULL OR (l.needs_owner AND l.resolved_at IS NULL))
        AND ($5::text IS NULL OR l.kind=$5) AND ($6::uuid IS NULL OR l.block_id=$6)
        AND ($7::text IS NULL OR position(lower($7) in lower(coalesce(l.title,'') || ' ' || l.note || ' ' || coalesce(p.batch_code,'') || ' ' || coalesce(c.name,'') || ' ' || coalesce(b.name,''))) > 0)
      ORDER BY l.logged_on DESC, l.created_at DESC LIMIT $4`,
    [farmId, opts.plantingId ?? null, opts.needsOwner ? true : null, opts.limit ?? 200, kind, block, search],
  );
  return r.rows;
}

export const LOG_PHOTO_MAX_BYTES = 1_400_000;
const LOG_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** The photo attached to a note. Only members of the farm can load it. */
export async function getLogPhoto(db: Queryable, userId: string, farmId: string, logId: string): Promise<{ bytes: Uint8Array; mime: string }> {
  await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(logId)) throw notFound();
  const r = await db.query<{ photo: Uint8Array | null; photo_mime: string | null }>(`SELECT photo, photo_mime FROM field_logs WHERE id=$1 AND farm_id=$2`, [logId, farmId]);
  const row = r.rows[0];
  if (!row?.photo || !row.photo_mime) throw notFound();
  return { bytes: row.photo, mime: row.photo_mime };
}

export async function addLog(
  db: Queryable,
  userId: string,
  farmId: string,
  input: { loggedOn: string; kind: string; note: string; plantingId?: string; blockId?: string; needsOwner?: boolean; idempotencyKey?: string; title?: string; photo?: { bytes: Uint8Array; mime: string } | null },
): Promise<{ created: boolean }> {
  await assertCan(db, userId, farmId, "logs.write");
  if (!isIsoDate(input.loggedOn)) throw invalid("Date is not valid.");
  if (!(LOG_KINDS as readonly string[]).includes(input.kind)) throw invalid("Unknown entry type.");
  const note = input.note.trim();
  if (!note) throw invalid("Write what you saw or did.");
  const planting = input.plantingId?.trim() || null;
  let block = input.blockId?.trim() || null;
  if ((planting && !isUuid(planting)) || (block && !isUuid(block))) throw invalid("Invalid selection.");
  const title = input.title?.trim().slice(0, 160) || null;
  const photo = input.photo && input.photo.bytes.byteLength > 0 ? input.photo : null;
  if (photo) {
    if (!LOG_PHOTO_TYPES.has(photo.mime)) throw invalid("Please use a JPEG, PNG or WebP photo.");
    if (photo.bytes.byteLength > LOG_PHOTO_MAX_BYTES) throw invalid("The photo is too large. Kyra shrinks photos automatically — try again, or use a smaller photo.");
  }
  if (planting) {
    const p = await db.query<{ block_id: string | null }>(`SELECT block_id FROM plantings WHERE id=$1 AND farm_id=$2`, [planting, farmId]);
    if (!p.rows.length) throw invalid("That batch is not on this farm.");
    // A note about a batch is also a note about the block it grows in, unless another block was chosen.
    if (!block) block = p.rows[0]!.block_id;
  }
  if (block) {
    const b = await db.query(`SELECT 1 FROM blocks WHERE id=$1 AND farm_id=$2`, [block, farmId]);
    if (!b.rows.length) throw invalid("That block is not on this farm.");
  }
  const r = await db.query(
    `INSERT INTO field_logs (farm_id, planting_id, block_id, logged_on, kind, note, needs_owner, recorded_by, idempotency_key, guide_version_id, title, photo, photo_mime) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING id`,
    [farmId, planting, block, input.loggedOn, input.kind, note.slice(0, 4000), !!input.needsOwner || input.kind === "question", userId, input.idempotencyKey?.slice(0, 80) || null, await guideVersionForBatch(db, farmId, planting), title, photo ? Buffer.from(photo.bytes) : null, photo?.mime ?? null],
  );
  return { created: r.rows.length > 0 };
}

export async function resolveLog(db: Queryable, userId: string, farmId: string, logId: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(logId)) throw notFound();
  await db.query(`UPDATE field_logs SET resolved_at=now() WHERE id=$1 AND farm_id=$2`, [logId, farmId]);
}

// ---------- Today ----------

export async function todaySummary(db: Queryable, userId: string, farmId: string) {
  const access = await assertCan(db, userId, farmId, "farm.view");
  const today = todayIn(access.farm.timezone);
  const counts = await db.query<{ crops: number; blocks: number; batches: number; staged_crops: number; tasks: number; members: number }>(
    `SELECT (SELECT count(*)::int FROM crops WHERE farm_id=$1 AND archived_at IS NULL) AS crops,
            (SELECT count(*)::int FROM blocks WHERE farm_id=$1 AND archived_at IS NULL) AS blocks,
            (SELECT count(*)::int FROM plantings WHERE farm_id=$1 AND archived_at IS NULL) AS batches,
            (SELECT count(DISTINCT crop_id)::int FROM crop_stages WHERE farm_id=$1) AS staged_crops,
            (SELECT count(*)::int FROM tasks WHERE farm_id=$1) AS tasks,
            (SELECT count(*)::int FROM memberships WHERE farm_id=$1) AS members`,
    [farmId],
  );
  const c = counts.rows[0]!;
  const tasks = await db.query<TaskRow>(
    `SELECT t.id, t.title, t.details, t.due_on::text AS due_on, t.status, t.assigned_to, au.name AS assignee_name,
            t.planting_id, p.batch_code, t.block_id, b.name AS block_name, NULL AS done_at, NULL AS done_by_name, NULL AS completion_note, t.source_key, t.schedule_state, t.revision
       FROM tasks t LEFT JOIN users au ON au.id=t.assigned_to
       LEFT JOIN plantings p ON p.id=t.planting_id AND p.farm_id=t.farm_id LEFT JOIN blocks b ON b.id=t.block_id AND b.farm_id=t.farm_id
      WHERE t.farm_id=$1 AND t.status='open' AND (t.due_on IS NULL OR t.due_on <= $2)
      ORDER BY t.due_on NULLS LAST, t.created_at LIMIT 100`,
    [farmId, today],
  );
  const active = await db.query<BatchRow>(`${BATCH_SELECT} WHERE p.farm_id=$1 AND p.archived_at IS NULL AND p.status IN ('planned','growing','harvesting') ORDER BY p.planted_on NULLS LAST`, [farmId]);
  const stageRows = await db.query<{ id: string; crop_id: string; name: string; starts_day: number; instructions: string | null; worker_checks: string | null; ask_owner_when: string | null }>(
    `SELECT id, crop_id, name, starts_day, instructions, worker_checks, ask_owner_when FROM crop_stages WHERE farm_id=$1 ORDER BY starts_day, position`,
    [farmId],
  );
  const stagesByCrop = new Map<string, Stage[]>();
  for (const s of stageRows.rows) {
    const list = stagesByCrop.get(s.crop_id) ?? [];
    list.push({ id: s.id, name: s.name, startsDay: s.starts_day, instructions: s.instructions, workerChecks: s.worker_checks, askOwnerWhen: s.ask_owner_when });
    stagesByCrop.set(s.crop_id, list);
  }
  const [guides, confirmations] = await Promise.all([loadGuideIndex(db, farmId), loadConfirmations(db, farmId)]);
  const batches = active.rows.map((b) => {
    const guide = guideFor(guides, b);
    const stages: Stage[] = guide ? guide.stages : (stagesByCrop.get(b.crop_id) ?? []);
    return {
      ...b,
      label: cropLabel({ name: b.crop_name, variety: b.crop_variety }),
      stage: effectiveStage(stages, dayZero(b)?.date ?? null, today, confirmations.get(b.id) ?? null),
      guide: guide ? { version: guide.version, scope: guide.scope, reviewed: guide.reviewed } : null,
      hasGuide: stages.length > 0,
      harvest: expectedHarvest({ plantedOn: dayZero(b)?.date ?? null, expectedHarvestOn: b.expected_harvest_on }, { daysToHarvest: b.days_to_harvest }),
    };
  });
  const questions = await listLogs(db, userId, farmId, { needsOwner: true, limit: 20 });
  const soon = addDays(today, 14);
  return {
    farm: access.farm,
    role: access.role,
    today,
    checklist: {
      farm: true,
      blocks: c.blocks > 0,
      crops: c.crops > 0,
      batches: c.batches > 0,
      guide: c.staged_crops > 0,
      tasks: c.tasks > 0,
      team: c.members > 1,
    },
    counts: c,
    tasksDue: tasks.rows,
    batches,
    harvestSoon: batches.filter((b) => b.harvest.date && b.harvest.date >= today && b.harvest.date <= soon),
    questions,
  };
}
