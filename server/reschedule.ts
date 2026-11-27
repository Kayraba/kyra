// One rescheduling workflow for every way a batch can change (batch editor, workbook, block
// reassignment, crop defaults). The change runs inside a transaction; the schedule is worked out
// before and after it with the same code the batch page uses, and open schedule tasks follow.
// The preview is that very calculation, rolled back — so what is shown is what will be saved.
import crypto from "node:crypto";
import type { Database, Queryable } from "./db-core";
import { audit } from "./farms";
import { BATCH_INFO, loadScheduleContext, scheduleFor, type ScheduleBatch, type ScheduleItem } from "./cropbook";
import { planBatches } from "./planning";
import { planWarnings } from "@/domain/planning";

interface TaskSnap {
  id: string;
  source_key: string;
  title: string;
  due_on: string | null;
  scheduled_on: string | null;
  status: "open" | "done";
  block_id: string | null;
  assignee: string | null;
  revision: number;
  schedule_state: string | null;
}
interface Snap {
  batches: Map<string, { b: ScheduleBatch; items: Map<string, ScheduleItem>; harvest: string | null; block: string | null }>;
  tasks: TaskSnap[];
  warnings: Map<string, string>;
}

async function snapshot(q: Queryable, farmId: string, today: string, rotationYears: number): Promise<Snap> {
  const [batches, tasks, blocks, ctx, plan] = await Promise.all([
    q.query<ScheduleBatch>(`${BATCH_INFO} WHERE p.farm_id=$1 AND p.archived_at IS NULL`, [farmId]),
    q.query<TaskSnap>(
      `SELECT t.id, t.source_key, t.title, t.due_on::text AS due_on, t.scheduled_on::text AS scheduled_on, t.status, t.block_id, u.name AS assignee, t.revision, t.schedule_state
         FROM tasks t LEFT JOIN users u ON u.id=t.assigned_to WHERE t.farm_id=$1 AND t.source_key LIKE 'sched:%' ORDER BY t.due_on NULLS LAST, t.id`,
      [farmId],
    ),
    q.query<{ id: string; name: string }>(`SELECT id, name FROM blocks WHERE farm_id=$1`, [farmId]),
    loadScheduleContext(q, farmId),
    planBatches(q, farmId),
  ]);
  const blockName = new Map(blocks.rows.map((b) => [b.id, b.name]));
  const snap: Snap = { batches: new Map(), tasks: tasks.rows, warnings: new Map() };
  for (const b of batches.rows) {
    const items = scheduleFor(ctx, b, today).items;
    snap.batches.set(b.id, { b, items: new Map(items.map((i) => [i.key, i])), harvest: items.find((i) => i.key === "ms:harvest")?.date ?? null, block: b.block_id ? (blockName.get(b.block_id) ?? null) : null });
  }
  for (const w of planWarnings(plan, rotationYears)) snap.warnings.set(`${w.kind}:${w.blockId}:${[w.a, w.b].sort().join(":")}`, w.message);
  return snap;
}

export interface TaskChange {
  taskId: string;
  title: string;
  assignee: string | null;
  from: string | null;
  to: string | null;
}
export interface BatchPreview {
  id: string;
  code: string;
  /** Plain sentences: what changed on the batch itself. */
  changes: string[];
  harvest: { before: string | null; after: string | null } | null;
  block: { before: string | null; after: string | null } | null;
  /** Open tasks made from the schedule: they move with the batch. */
  move: TaskChange[];
  /** Stay as they are, with the reason. */
  keep: (TaskChange & { reason: "done" | "moved by hand" })[];
  /** From before Kyra tracked hand-moved tasks, on a date that matches no schedule: you decide. */
  review: TaskChange[];
  /** The step is no longer in the batch's schedule. */
  obsolete: TaskChange[];
}
export interface ReschedulePreview {
  token: string;
  /** True when a confirmation was sent but the records changed since that preview was made. */
  stale: boolean;
  batches: BatchPreview[];
  warnings: string[];
}
export interface RescheduleDecisions {
  token: string;
  /** For tasks under "review": move with the batch, or keep the date (default). */
  review?: Record<string, "move" | "keep">;
  /** For obsolete steps: remove the task, keep it as an ordinary task, or leave it marked (default). */
  obsolete?: Record<string, "remove" | "keep" | "mark">;
}

interface Planned {
  preview: ReschedulePreview;
  ops: { batchId: string; newBlock: string | null; oldBlock: string | null; sync: { id: string; scheduled: string; title: string | null }[] }[];
}

const KEY = /^sched:([0-9a-f-]{36}):(.+)$/i;

function diff(before: Snap, after: Snap): Planned {
  const out: Planned = { preview: { token: "", stale: false, batches: [], warnings: [] }, ops: [] };
  const hash = crypto.createHash("sha256");
  for (const [id, a] of after.batches) {
    const b = before.batches.get(id);
    if (!b) continue; // a new batch has no tasks yet
    const tasks = before.tasks.filter((t) => KEY.exec(t.source_key)?.[1] === id);
    const dates = (x: ScheduleBatch) => [x.sown_on, x.planted_on, x.expected_harvest_on, x.ends_on, x.crop_id, x.nursery_days, x.days_to_harvest, x.harvest_weeks].join("|");
    const moved = dates(a.b) !== dates(b.b) || [...a.items].some(([k, i]) => b.items.get(k)?.date !== i.date) || a.items.size !== b.items.size;
    const blockChanged = a.b.block_id !== b.b.block_id;
    if (!moved && !blockChanged) continue;
    const p: BatchPreview = { id, code: a.b.batch_code, changes: [], harvest: a.harvest !== b.harvest ? { before: b.harvest, after: a.harvest } : null, block: blockChanged ? { before: b.block, after: a.block } : null, move: [], keep: [], review: [], obsolete: [] };
    const say = (label: string, x: string | null, y: string | null) => x !== y && p.changes.push(`${label}: ${x ?? "not set"} → ${y ?? "not set"}`); // ISO dates, formatted where shown
    say("Sown in nursery", b.b.sown_on, a.b.sown_on);
    say("Planted on", b.b.planted_on, a.b.planted_on);
    say("Expected harvest (your own date)", b.b.expected_harvest_on, a.b.expected_harvest_on);
    say("Block free from", b.b.ends_on, a.b.ends_on);
    if (blockChanged) p.changes.push(`Block: ${b.block ?? "none"} → ${a.block ?? "none"}`);
    const op: Planned["ops"][number] = { batchId: id, newBlock: a.b.block_id, oldBlock: b.b.block_id, sync: [] };
    for (const t of tasks) {
      const itemKey = KEY.exec(t.source_key)![2]!;
      const now = a.items.get(itemKey);
      const was = b.items.get(itemKey);
      const row = { taskId: t.id, title: t.title, assignee: t.assignee, from: t.due_on, to: now?.date ?? null };
      if (t.status === "done") {
        if (!now || now.date !== t.due_on) p.keep.push({ ...row, to: t.due_on, reason: "done" });
        continue;
      }
      if (!now) {
        if (t.schedule_state !== "obsolete") p.obsolete.push(row);
        continue;
      }
      // Title follows the batch code / step name only when nobody rewrote it.
      const title = was && t.title === `${b.b.batch_code}: ${was.title}`.slice(0, 200) ? `${a.b.batch_code}: ${now.title}`.slice(0, 200) : null;
      const byHand = t.scheduled_on !== null ? t.due_on !== t.scheduled_on : null;
      if (t.due_on === now.date) op.sync.push({ id: t.id, scheduled: now.date, title });
      else if (byHand === true) {
        p.keep.push({ ...row, to: t.due_on, reason: "moved by hand" });
        op.sync.push({ id: t.id, scheduled: now.date, title: null });
      } else if (byHand === false || (was && t.due_on === was.date)) p.move.push(row);
      else p.review.push(row);
    }
    if (p.move.length || p.review.length || p.obsolete.length || p.keep.length || (blockChanged && tasks.some((t) => t.status === "open"))) out.preview.batches.push(p);
    out.ops.push(op);
    hash.update(JSON.stringify([id, dates(b.b), b.b.block_id, dates(a.b), a.b.block_id, tasks.map((t) => [t.id, t.revision, t.status, t.due_on])]));
  }
  for (const [k, msg] of after.warnings) if (!before.warnings.has(k)) out.preview.warnings.push(msg);
  hash.update(JSON.stringify(out.preview.warnings));
  out.preview.batches.sort((x, y) => x.code.localeCompare(y.code, undefined, { numeric: true }));
  out.preview.token = hash.digest("hex").slice(0, 32);
  return out;
}

async function apply(q: Queryable, farmId: string, userId: string, plan: Planned, d: RescheduleDecisions | undefined) {
  const stamp = `revision=revision+1, updated_at=now()`;
  for (const op of plan.ops) {
    const p = plan.preview.batches.find((b) => b.id === op.batchId);
    for (const s of op.sync) await q.query(`UPDATE tasks SET scheduled_on=$3, title=COALESCE($4, title) WHERE id=$1 AND farm_id=$2`, [s.id, farmId, s.scheduled, s.title]);
    for (const m of p?.move ?? []) await q.query(`UPDATE tasks SET due_on=$3, scheduled_on=$3, schedule_state=NULL, ${stamp} WHERE id=$1 AND farm_id=$2 AND status='open'`, [m.taskId, farmId, m.to]);
    for (const r of p?.review ?? []) {
      if (d?.review?.[r.taskId] === "move") await q.query(`UPDATE tasks SET due_on=$3, scheduled_on=$3, ${stamp} WHERE id=$1 AND farm_id=$2 AND status='open'`, [r.taskId, farmId, r.to]);
      else await q.query(`UPDATE tasks SET scheduled_on=$3 WHERE id=$1 AND farm_id=$2`, [r.taskId, farmId, r.to]); // from now on it counts as moved by hand
    }
    for (const o of p?.obsolete ?? []) {
      const what = d?.obsolete?.[o.taskId] ?? "mark";
      if (what === "remove") await q.query(`DELETE FROM tasks WHERE id=$1 AND farm_id=$2 AND status='open'`, [o.taskId, farmId]);
      else if (what === "keep") await q.query(`UPDATE tasks SET source_key=NULL, scheduled_on=NULL, schedule_state=NULL, ${stamp} WHERE id=$1 AND farm_id=$2`, [o.taskId, farmId]);
      else await q.query(`UPDATE tasks SET schedule_state='obsolete', ${stamp} WHERE id=$1 AND farm_id=$2`, [o.taskId, farmId]);
    }
    // Open schedule tasks that pointed at the batch's old block follow it to the new one.
    if (op.newBlock !== op.oldBlock)
      await q.query(`UPDATE tasks SET block_id=$3, ${stamp} WHERE farm_id=$1 AND status='open' AND source_key LIKE $2 AND block_id IS NOT DISTINCT FROM $4`, [farmId, `sched:${op.batchId}:%`, op.newBlock, op.oldBlock]);
    if (p) await audit(q, farmId, userId, "reschedule", "planting", op.batchId, { moved: p.move.length, kept: p.keep.length, review: p.review.length, obsolete: p.obsolete.length });
  }
}

class NeedsPreview extends Error {
  constructor(public preview: ReschedulePreview) {
    super("preview");
  }
}

export type Rescheduled<T> = { ok: true; value: T; preview: ReschedulePreview } | { ok: false; preview: ReschedulePreview };

/**
 * Runs `change` in a transaction and carries it through to the crew's tasks.
 * When tasks (or new warnings) are affected and the caller hasn't confirmed this exact preview,
 * nothing is saved and the preview is returned. `mode: "preview"` never saves.
 */
export async function withReschedule<T>(
  db: Database,
  ctx: { farmId: string; userId: string; today: string; rotationYears: number },
  decisions: RescheduleDecisions | undefined,
  change: (q: Queryable) => Promise<T>,
  mode: "save" | "preview" = "save",
): Promise<Rescheduled<T>> {
  try {
    return await db.tx(async (q) => {
      // Lock the farm's schedule tasks so two saves can't interleave between preview and write.
      await q.query(`SELECT id FROM tasks WHERE farm_id=$1 AND source_key LIKE 'sched:%' FOR UPDATE`, [ctx.farmId]);
      const before = await snapshot(q, ctx.farmId, ctx.today, ctx.rotationYears);
      const value = await change(q);
      const plan = diff(before, await snapshot(q, ctx.farmId, ctx.today, ctx.rotationYears));
      const needs = plan.preview.batches.length > 0 || plan.preview.warnings.length > 0;
      if (mode === "preview" || (needs && decisions?.token !== plan.preview.token)) throw new NeedsPreview({ ...plan.preview, stale: !!decisions && mode === "save" });
      await apply(q, ctx.farmId, ctx.userId, plan, decisions);
      return { ok: true as const, value, preview: plan.preview };
    });
  } catch (e) {
    if (e instanceof NeedsPreview) return { ok: false, preview: e.preview };
    throw e;
  }
}
