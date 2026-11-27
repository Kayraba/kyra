// Reading guides: which published version applies to a batch, and the stage someone confirmed.
// (Kept apart from guides.ts so schedules can use it without pulling in the editing workflow.)
import crypto from "node:crypto";
import type { Queryable } from "./db-core";
import { isUuid } from "./farms";
import { invalid } from "./errors";
import { SOURCES, type GuideSource } from "@/domain/guide-source";

export interface GuideStage {
  id: string;
  name: string;
  startsDay: number;
  instructions: string | null;
  workerChecks: string | null;
  askOwnerWhen: string | null;
  source: GuideSource | null;
  sourceNote: string | null;
}
export type GuideScope = "crop" | "block" | "batch";
export interface GuideTarget {
  cropId: string;
  scope: GuideScope;
  blockId?: string | null;
  plantingId?: string | null;
}
export interface GuideVersion {
  id: string;
  crop_id: string;
  scope: GuideScope;
  block_id: string | null;
  planting_id: string | null;
  version: number;
  status: "draft" | "published";
  stages: GuideStage[];
  note: string | null;
  migrated: boolean;
  reviewed: boolean;
  published_at: string | null;
  published_by_name: string | null;
  created_at: string;
}

export interface StageDraftInput {
  id?: string;
  name: string;
  startsDay: number | string;
  instructions?: string | null;
  workerChecks?: string | null;
  askOwnerWhen?: string | null;
  source?: string | null;
  sourceNote?: string | null;
}

export function cleanStages(stages: StageDraftInput[]): GuideStage[] {
  if (stages.length > 40) throw invalid("Up to 40 stages per guide.");
  const seen = new Set<string>();
  return stages.map((s, i) => {
    const name = String(s.name ?? "").trim();
    const day = Number(s.startsDay);
    if (!name) throw invalid(`Stage ${i + 1} needs a name.`);
    if (name.length > 120) throw invalid(`Stage ${i + 1}: name is too long.`);
    if (!Number.isInteger(day) || day < 0 || day > 3650) throw invalid(`Stage "${name}": "starts on day" must be a whole number from 0 to 3650.`);
    const t = (v?: string | null, n = 4000) => (v ?? "").trim().slice(0, n) || null;
    const source = s.source && (SOURCES as readonly string[]).includes(s.source) ? (s.source as GuideSource) : null;
    if (s.source && !source) throw invalid(`Stage "${name}": unknown kind of source.`);
    const id = s.id && isUuid(s.id) && !seen.has(s.id) ? s.id : crypto.randomUUID();
    seen.add(id);
    return { id, name, startsDay: day, instructions: t(s.instructions), workerChecks: t(s.workerChecks), askOwnerWhen: t(s.askOwnerWhen), source, sourceNote: t(s.sourceNote, 300) };
  });
}

/** The crop's published stages are also kept as rows (schedules and tasks refer to them by id). */
export async function syncCropStages(q: Queryable, farmId: string, cropId: string, stages: GuideStage[]) {
  const ids = stages.map((s) => s.id);
  // A stage id may only ever refer to this crop's own stage.
  const foreign = await q.query(`SELECT 1 FROM crop_stages WHERE id = ANY($3::uuid[]) AND NOT (farm_id=$1 AND crop_id=$2) LIMIT 1`, [farmId, cropId, ids]);
  if (foreign.rows.length) throw invalid("This guide could not be saved. Reload the page and try again.");
  await q.query(`DELETE FROM crop_stages WHERE farm_id=$1 AND crop_id=$2 AND NOT (id = ANY($3::uuid[]))`, [farmId, cropId, ids]);
  for (const [i, s] of stages.entries())
    await q.query(
      `INSERT INTO crop_stages (id, farm_id, crop_id, position, name, starts_day, instructions, worker_checks, ask_owner_when) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET position=EXCLUDED.position, name=EXCLUDED.name, starts_day=EXCLUDED.starts_day, instructions=EXCLUDED.instructions, worker_checks=EXCLUDED.worker_checks, ask_owner_when=EXCLUDED.ask_owner_when`,
      [s.id, farmId, cropId, i, s.name, s.startsDay, s.instructions, s.workerChecks, s.askOwnerWhen],
    );
}

/** Writes a guide straight to "published" (library copies, the old save-in-place API, imports). */
export async function publishStagesDirect(q: Queryable, farmId: string, userId: string | null, cropId: string, stages: StageDraftInput[], note: string | null, reviewed = true) {
  const list = cleanStages(stages);
  await q.query(`DELETE FROM guide_versions WHERE farm_id=$1 AND crop_id=$2 AND scope='crop' AND status='draft'`, [farmId, cropId]);
  const v = await q.query<{ v: number }>(`SELECT COALESCE(max(version),0)+1 AS v FROM guide_versions WHERE farm_id=$1 AND crop_id=$2 AND scope='crop'`, [farmId, cropId]);
  const r = await q.query<{ id: string }>(
    `INSERT INTO guide_versions (farm_id, crop_id, scope, version, status, stages, note, created_by, published_by, published_at, reviewed) VALUES ($1,$2,'crop',$3,'published',$4,$5,$6,$6,now(),$7) RETURNING id`,
    [farmId, cropId, v.rows[0]!.v, JSON.stringify(list), note, userId, reviewed],
  );
  await syncCropStages(q, farmId, cropId, list);
  return { id: r.rows[0]!.id, version: v.rows[0]!.v, stages: list };
}

// ---------- Which guide applies to a batch ----------

export interface AppliedGuide {
  versionId: string;
  version: number;
  scope: GuideScope;
  stages: GuideStage[];
  publishedAt: string | null;
  /** false: copied from the crop library and not yet published by the owner. */
  reviewed: boolean;
}
export interface GuideIndex {
  crop: Map<string, AppliedGuide>;
  block: Map<string, AppliedGuide>; // `${cropId}:${blockId}`
  batch: Map<string, AppliedGuide>;
}

/** Every published guide of the farm, latest version per target — loaded in one query. */
export async function loadGuideIndex(q: Queryable, farmId: string): Promise<GuideIndex> {
  const r = await q.query<{ id: string; crop_id: string; scope: GuideScope; block_id: string | null; planting_id: string | null; version: number; stages: GuideStage[]; published_at: string | null; reviewed: boolean }>(
    `SELECT DISTINCT ON (crop_id, scope, COALESCE(block_id, planting_id, crop_id)) id, crop_id, scope, block_id, planting_id, version, stages, published_at::text AS published_at, reviewed
       FROM guide_versions WHERE farm_id=$1 AND status='published' ORDER BY crop_id, scope, COALESCE(block_id, planting_id, crop_id), version DESC`,
    [farmId],
  );
  const idx: GuideIndex = { crop: new Map(), block: new Map(), batch: new Map() };
  for (const g of r.rows) {
    const a: AppliedGuide = { versionId: g.id, version: g.version, scope: g.scope, stages: g.stages, publishedAt: g.published_at, reviewed: g.reviewed };
    if (g.scope === "crop") idx.crop.set(g.crop_id, a);
    else if (g.scope === "block") idx.block.set(`${g.crop_id}:${g.block_id}`, a);
    else idx.batch.set(g.planting_id!, a);
  }
  return idx;
}

/** A batch's own override wins, then its block's, then the crop's guide. */
export function guideFor(idx: GuideIndex, b: { id: string; crop_id: string; block_id: string | null }): AppliedGuide | null {
  return idx.batch.get(b.id) ?? (b.block_id ? idx.block.get(`${b.crop_id}:${b.block_id}`) : undefined) ?? idx.crop.get(b.crop_id) ?? null;
}

/** The id of the published guide version a batch is following right now (kept with work records). */
export async function guideVersionForBatch(q: Queryable, farmId: string, plantingId: string | null | undefined): Promise<string | null> {
  if (!plantingId || !isUuid(plantingId)) return null;
  const b = await q.query<{ id: string; crop_id: string; block_id: string | null }>(`SELECT id, crop_id, block_id FROM plantings WHERE id=$1 AND farm_id=$2`, [plantingId, farmId]);
  if (!b.rows[0]) return null;
  return guideFor(await loadGuideIndex(q, farmId), b.rows[0])?.versionId ?? null;
}

// ---------- Confirmed stage ----------

export interface Confirmation {
  id: string;
  planting_id: string;
  stage_id: string;
  stage_name: string;
  observation: string;
  confirmed_on: string;
  confirmed_by_name: string | null;
  guide_version: number | null;
}

/** The latest confirmation that still stands, per batch. */
export async function loadConfirmations(q: Queryable, farmId: string, plantingId?: string): Promise<Map<string, Confirmation>> {
  const r = await q.query<Confirmation>(
    `SELECT DISTINCT ON (c.planting_id) c.id, c.planting_id, c.stage_id, c.stage_name, c.observation, c.confirmed_on::text AS confirmed_on, u.name AS confirmed_by_name, g.version AS guide_version
       FROM stage_confirmations c LEFT JOIN users u ON u.id=c.confirmed_by LEFT JOIN guide_versions g ON g.id=c.guide_version_id
      WHERE c.farm_id=$1 AND c.withdrawn_at IS NULL AND ($2::uuid IS NULL OR c.planting_id=$2) ORDER BY c.planting_id, c.created_at DESC`,
    [farmId, plantingId ?? null],
  );
  return new Map(r.rows.map((c) => [c.planting_id, c]));
}

