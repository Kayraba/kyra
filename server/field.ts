// Offline field mode: a compact snapshot for phones, and a sync endpoint that applies queued
// actions exactly once (each carries a unique key) and re-checks permissions every time.
import type { Database } from "./db-core";
import { assertCan } from "./farms";
import { addLog, recordHarvest, setTaskDone, todaySummary } from "./operations";
import { feedSteps, planText } from "./cropbook";
import { recordApplication } from "./fertiliser";
import { farmOptions } from "./options";
import { AppError, userMessage } from "./errors";
import { addDays } from "@/domain/dates";
import { can } from "@/domain/permissions";

export async function fieldSnapshot(db: Database, userId: string, farmId: string) {
  const t = await todaySummary(db, userId, farmId);
  const horizon = addDays(t.today, 7);
  const tasks = await db.query<{ id: string; title: string; details: string | null; due_on: string | null; assignee_name: string | null; assigned_to: string | null; batch_code: string | null; block_name: string | null; source_key: string | null; revision: number; schedule_state: string | null }>(
    `SELECT t.id, t.title, t.details, t.due_on::text AS due_on, u.name AS assignee_name, t.assigned_to, p.batch_code, b.name AS block_name, t.source_key, t.revision, t.schedule_state
       FROM tasks t LEFT JOIN users u ON u.id=t.assigned_to
       LEFT JOIN plantings p ON p.id=t.planting_id AND p.farm_id=t.farm_id LEFT JOIN blocks b ON b.id=t.block_id AND b.farm_id=t.farm_id
      WHERE t.farm_id=$1 AND t.status='open' AND (t.due_on IS NULL OR t.due_on <= $2)
      ORDER BY t.due_on NULLS LAST, t.created_at LIMIT 200`,
    [farmId, horizon],
  );
  const opts = await farmOptions(db, farmId);
  const products = await db.query<{ id: string; name: string; unit: "kg" | "L" }>(`SELECT id, name, unit FROM fertilisers WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]);
  const feeding = (await feedSteps(db, farmId, t.today, addDays(t.today, -7), horizon)).filter((f) => !f.appliedOn);
  return {
    version: 2,
    generatedAt: new Date().toISOString(),
    farm: { id: t.farm.id, name: t.farm.name, timezone: t.farm.timezone },
    role: t.role,
    me: userId,
    today: t.today,
    can: { completeTasks: can(t.role, "tasks.complete"), harvest: can(t.role, "harvests.record"), log: can(t.role, "logs.write"), apply: can(t.role, "applications.record") },
    tasks: tasks.rows.map((x) => ({ ...x, mine: x.assigned_to === userId, anyone: x.assigned_to === null })),
    batches: t.batches.map((b) => ({
      id: b.id,
      code: b.batch_code,
      label: b.label,
      block: b.block_name,
      day: b.stage.day,
      // "confirmed" = someone saw it in the field; otherwise it is the calendar's estimate.
      stage: b.stage.current ? { name: b.stage.current.name, do: b.stage.current.instructions, check: b.stage.current.workerChecks, ask: b.stage.current.askOwnerWhen, confirmed: !!b.stage.confirmed } : null,
      guide: b.guide,
      watering: b.watering,
    })),
    blocks: opts.blocks,
    products: products.rows,
    // Feeding steps from the schedules (a week back to a week ahead) that have no application recorded yet.
    feeding: feeding.map((f) => ({
      key: f.key,
      batchId: f.batchId,
      batchCode: f.batchCode,
      date: f.date,
      title: f.title.replace(/^Feed: /, ""),
      details: f.details,
      apply: planText(f.plan),
      fertiliserId: f.plan?.fertiliserId ?? null,
      amount: f.plan?.amount ?? null,
      unit: f.plan?.unit ?? null,
    })),
  };
}

export type Mutation =
  | { key: string; type: "harvest"; data: { plantingId: string; harvestedOn: string; quantity: string; unit: string; grade?: string; notes?: string } }
  | { key: string; type: "log"; data: { loggedOn: string; kind: string; note: string; plantingId?: string; blockId?: string; needsOwner?: boolean } }
  | { key: string; type: "task_done"; data: { taskId: string; note?: string; /** the task's revision when the phone downloaded it */ seen?: number } }
  | { key: string; type: "application"; data: { appliedOn: string; fertiliserId: string; plantingId?: string; blockId?: string; amount: string; unit: string; method?: string; scheduleKey?: string; notes?: string } };

export type MutationResult = { key: string; status: "applied" | "duplicate" | "rejected"; message?: string };

export async function applyMutations(db: Database, userId: string, farmId: string, input: unknown): Promise<MutationResult[]> {
  await assertCan(db, userId, farmId, "farm.view"); // membership still valid?
  if (!Array.isArray(input)) throw new AppError("invalid", "Expected a list of changes.");
  if (input.length > 200) throw new AppError("invalid", "Too many changes in one sync (max 200).");
  const out: MutationResult[] = [];
  for (const raw of input as Mutation[]) {
    const key = typeof raw?.key === "string" ? raw.key.slice(0, 80) : "";
    if (!/^[\w-]{8,80}$/.test(key)) {
      out.push({ key: key || "?", status: "rejected", message: "Missing or invalid key." });
      continue;
    }
    try {
      if (raw.type === "harvest") {
        const r = await recordHarvest(db, userId, farmId, { ...raw.data, idempotencyKey: `field-${key}` });
        out.push({ key, status: r.created ? "applied" : "duplicate" });
      } else if (raw.type === "log") {
        const r = await addLog(db, userId, farmId, { ...raw.data, idempotencyKey: `field-${key}` });
        out.push({ key, status: r.created ? "applied" : "duplicate" });
      } else if (raw.type === "application") {
        const r = await recordApplication(db, userId, farmId, { ...raw.data, idempotencyKey: `field-${key}` });
        out.push({ key, status: r.created ? "applied" : "duplicate" });
      } else if (raw.type === "task_done") {
        const t = await db.query<{ status: string; revision: number; due_on: string | null; title: string }>(`SELECT status, revision, due_on::text AS due_on, title FROM tasks WHERE id=$1::uuid AND farm_id=$2`, [raw.data?.taskId, farmId]).catch(() => ({ rows: [] }));
        const cur = t.rows[0];
        if (cur?.status === "done") out.push({ key, status: "duplicate", message: "Already marked done." });
        else if (cur && typeof raw.data?.seen === "number" && raw.data.seen !== cur.revision)
          // The plan changed after this phone downloaded it: don't tick off work that may have been done on the wrong day.
          out.push({ key, status: "rejected", message: `“${cur.title}” was changed after your phone last updated${cur.due_on ? ` — it is now due ${cur.due_on}` : ""}. Check it and mark it done again if it still applies.` });
        else {
          await setTaskDone(db, userId, farmId, String(raw.data?.taskId ?? ""), true, raw.data?.note);
          out.push({ key, status: "applied" });
        }
      } else out.push({ key, status: "rejected", message: "Unknown change type." });
    } catch (e) {
      out.push({ key, status: "rejected", message: userMessage(e) });
    }
  }
  return out;
}
