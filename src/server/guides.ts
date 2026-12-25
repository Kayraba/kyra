// Versioned growing guides. The owner drafts, then publishes; workers only ever see published
// versions. A batch uses its own override if one is published, else its block's, else the crop's.
import type { Database, Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { AppError, invalid, notFound } from "./errors";
import { withReschedule, type RescheduleDecisions } from "./reschedule";
import { todayIn } from "@/domain/dates";
import { cleanStages, guideFor, loadGuideIndex, syncCropStages, type GuideStage, type GuideTarget, type GuideVersion, type StageDraftInput } from "./guide-core";
export * from "./guide-core";

const SELECT = `SELECT g.id, g.crop_id, g.scope, g.block_id, g.planting_id, g.version, g.status, g.stages, g.note, g.migrated, g.reviewed,
         g.published_at::text AS published_at, u.name AS published_by_name, g.created_at::text AS created_at
    FROM guide_versions g LEFT JOIN users u ON u.id=g.published_by`;
const targetKey = (t: GuideTarget) => (t.scope === "block" ? t.blockId : t.scope === "batch" ? t.plantingId : t.cropId) ?? "";

function checkTarget(t: GuideTarget) {
  if (!isUuid(t.cropId)) throw notFound("Crop not found.");
  if (!["crop", "block", "batch"].includes(t.scope)) throw invalid("Unknown kind of guide.");
  if (t.scope === "block" && !isUuid(t.blockId)) throw invalid("Choose the block this guide is for.");
  if (t.scope === "batch" && !isUuid(t.plantingId)) throw invalid("Choose the batch this guide is for.");
}

/** Published version in use, the draft (editors only), and the history, for one target. */
export async function guideState(db: Queryable, userId: string, farmId: string, t: GuideTarget) {
  const { role } = await assertCan(db, userId, farmId, "farm.view");
  checkTarget(t);
  const r = await db.query<GuideVersion>(`${SELECT} WHERE g.farm_id=$1 AND g.crop_id=$2 AND g.scope=$3 AND COALESCE(g.block_id, g.planting_id, g.crop_id)=$4 ORDER BY g.version DESC`, [farmId, t.cropId, t.scope, targetKey(t)]);
  const editor = role === "owner" || role === "manager";
  const published = r.rows.filter((v) => v.status === "published");
  return { published: published[0] ?? null, draft: editor ? (r.rows.find((v) => v.status === "draft") ?? null) : null, history: published, canPublish: role === "owner" };
}

async function checkOwnership(q: Queryable, farmId: string, t: GuideTarget) {
  const c = await q.query(`SELECT 1 FROM crops WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [t.cropId, farmId]);
  if (!c.rows.length) throw notFound("Crop not found.");
  if (t.scope === "block" && !(await q.query(`SELECT 1 FROM blocks WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [t.blockId, farmId])).rows.length) throw invalid("That block is not on this farm.");
  if (t.scope === "batch" && !(await q.query(`SELECT 1 FROM plantings WHERE id=$1 AND farm_id=$2 AND crop_id=$3 AND archived_at IS NULL`, [t.plantingId, farmId, t.cropId])).rows.length) throw invalid("That batch is not a batch of this crop.");
}

/** Saves the draft for a target (creating it as the next version number). Workers never see it. */
export async function saveGuideDraft(db: Database, userId: string, farmId: string, t: GuideTarget, stages: StageDraftInput[], note?: string) {
  await assertCan(db, userId, farmId, "records.edit");
  checkTarget(t);
  const list = cleanStages(stages);
  return db.tx(async (q) => {
    await checkOwnership(q, farmId, t);
    const key = targetKey(t);
    const cur = await q.query<{ id: string; status: string; version: number }>(`SELECT id, status, version FROM guide_versions WHERE farm_id=$1 AND crop_id=$2 AND scope=$3 AND COALESCE(block_id, planting_id, crop_id)=$4 ORDER BY version DESC FOR UPDATE`, [farmId, t.cropId, t.scope, key]);
    const draft = cur.rows.find((v) => v.status === "draft");
    const n = (note ?? "").trim().slice(0, 500) || null;
    if (draft) {
      await q.query(`UPDATE guide_versions SET stages=$3, note=$4 WHERE id=$1 AND farm_id=$2`, [draft.id, farmId, JSON.stringify(list), n]);
      return { id: draft.id, version: draft.version };
    }
    const version = (cur.rows[0]?.version ?? 0) + 1;
    const r = await q.query<{ id: string }>(
      `INSERT INTO guide_versions (farm_id, crop_id, scope, block_id, planting_id, version, status, stages, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,'draft',$7,$8,$9) RETURNING id`,
      [farmId, t.cropId, t.scope, t.scope === "block" ? t.blockId : null, t.scope === "batch" ? t.plantingId : null, version, JSON.stringify(list), n, userId],
    );
    await audit(q, farmId, userId, "guide_draft", "crop", t.cropId, { scope: t.scope, version });
    return { id: r.rows[0]!.id, version };
  });
}

export async function discardGuideDraft(db: Queryable, userId: string, farmId: string, t: GuideTarget) {
  await assertCan(db, userId, farmId, "records.edit");
  checkTarget(t);
  await db.query(`DELETE FROM guide_versions WHERE farm_id=$1 AND crop_id=$2 AND scope=$3 AND COALESCE(block_id, planting_id, crop_id)=$4 AND status='draft'`, [farmId, t.cropId, t.scope, targetKey(t)]);
}

/**
 * Publishes the draft: from now on it is the official guide for its target. Only an owner publishes.
 * Schedule tasks made from stages follow the new stage days through the same preview as a batch move.
 */
export async function publishGuide(db: Database, userId: string, farmId: string, t: GuideTarget, confirm?: RescheduleDecisions) {
  const { farm, role } = await assertCan(db, userId, farmId, "records.edit");
  if (role !== "owner") throw new AppError("forbidden", "Only the owner publishes a guide. Your draft is saved for the owner to review.");
  checkTarget(t);
  return withReschedule(db, { farmId, userId, today: todayIn(farm.timezone), rotationYears: farm.settings?.rotationYears ?? 0 }, confirm, async (q) => {
    await checkOwnership(q, farmId, t);
    const d = await q.query<{ id: string; version: number; stages: GuideStage[] }>(`SELECT id, version, stages FROM guide_versions WHERE farm_id=$1 AND crop_id=$2 AND scope=$3 AND COALESCE(block_id, planting_id, crop_id)=$4 AND status='draft' FOR UPDATE`, [farmId, t.cropId, t.scope, targetKey(t)]);
    const draft = d.rows[0];
    if (!draft) throw invalid("There is no draft to publish. Change the guide and save the draft first.");
    await q.query(`UPDATE guide_versions SET status='published', reviewed=true, published_by=$3, published_at=now() WHERE id=$1 AND farm_id=$2`, [draft.id, farmId, userId]);
    if (t.scope === "crop") await syncCropStages(q, farmId, t.cropId, draft.stages);
    await audit(q, farmId, userId, "guide_publish", "crop", t.cropId, { scope: t.scope, version: draft.version });
    return { id: draft.id, version: draft.version };
  });
}

/** The owner or a manager records the stage they actually saw. The calendar estimate is kept beside it. */
export async function confirmStage(db: Database, userId: string, farmId: string, input: { plantingId: string; stageId: string; observation: string }) {
  const { farm } = await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(input.plantingId)) throw notFound("Batch not found.");
  const observation = String(input.observation ?? "").trim();
  if (!observation) throw invalid("Say what you saw — a few words are enough.");
  if (observation.length > 2000) throw invalid("That note is too long.");
  return db.tx(async (q) => {
    const b = await q.query<{ id: string; crop_id: string; block_id: string | null }>(`SELECT id, crop_id, block_id FROM plantings WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [input.plantingId, farmId]);
    if (!b.rows[0]) throw notFound("Batch not found.");
    const guide = guideFor(await loadGuideIndex(q, farmId), b.rows[0]);
    const stage = guide?.stages.find((s) => s.id === input.stageId);
    if (!guide || !stage) throw invalid("Choose a stage from the guide this batch uses.");
    const r = await q.query<{ id: string }>(
      `INSERT INTO stage_confirmations (farm_id, planting_id, stage_id, stage_name, guide_version_id, observation, confirmed_on, confirmed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [farmId, input.plantingId, stage.id, stage.name, guide.versionId, observation, todayIn(farm.timezone), userId],
    );
    await audit(q, farmId, userId, "confirm_stage", "planting", input.plantingId, { stage: stage.name });
    return r.rows[0]!.id;
  });
}

/** Back to the calendar estimate. The confirmation stays in the history. */
export async function withdrawConfirmation(db: Queryable, userId: string, farmId: string, plantingId: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(plantingId)) throw notFound("Batch not found.");
  await db.query(`UPDATE stage_confirmations SET withdrawn_at=now() WHERE farm_id=$1 AND planting_id=$2 AND withdrawn_at IS NULL`, [farmId, plantingId]);
  await audit(db, farmId, userId, "withdraw_stage", "planting", plantingId);
}
