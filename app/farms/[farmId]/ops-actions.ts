"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { userMessage } from "@/server/errors";
import { addLog, createTasks, deleteHarvest, deleteTask, keepTaskStandalone, recordHarvest, resolveLog, setTaskDone, setTaskEstimate } from "@/server/operations";
import { confirmStage, discardGuideDraft, publishGuide, saveGuideDraft, withdrawConfirmation, type GuideTarget, type StageDraftInput } from "@/server/guides";
import { saveWorkbook, type SaveInput, type SaveResult } from "@/server/workbook";
import type { RescheduleDecisions, ReschedulePreview } from "@/server/reschedule";

export type OpResult = { ok?: string; error?: string } | undefined;

async function run(farmId: string, fn: (db: Awaited<ReturnType<typeof getDb>>, userId: string) => Promise<unknown>, ok: string): Promise<OpResult> {
  const user = await requireUser();
  try {
    await fn(await getDb(), user.id);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}`, "layout");
  return { ok };
}

export async function saveWorkbookAction(farmId: string, input: SaveInput, confirm?: RescheduleDecisions): Promise<SaveResult> {
  const user = await requireUser();
  try {
    const res = await saveWorkbook(await getDb(), user.id, farmId, input, confirm);
    if (res.ok) revalidatePath(`/farms/${farmId}`, "layout");
    return res;
  } catch (e) {
    return { ok: false, message: userMessage(e), errors: {} };
  }
}

export type GuideActionResult = { ok?: string; error?: string; preview?: ReschedulePreview } | undefined;

export async function saveGuideDraftAction(farmId: string, target: GuideTarget, stages: StageDraftInput[]): Promise<GuideActionResult> {
  return run(farmId, (db, uid) => saveGuideDraft(db, uid, farmId, target, stages), "Draft saved. Workers still see the published guide.");
}

/** Saves the draft (when stages are given) and publishes it. Returns a preview when crew tasks would move. */
export async function publishGuideAction(farmId: string, target: GuideTarget, stages: StageDraftInput[] | null, confirm?: RescheduleDecisions): Promise<GuideActionResult> {
  const user = await requireUser();
  try {
    const db = await getDb();
    if (stages) await saveGuideDraft(db, user.id, farmId, target, stages);
    const r = await publishGuide(db, user.id, farmId, target, confirm);
    if (!r.ok) return { preview: r.preview };
    revalidatePath(`/farms/${farmId}`, "layout");
    return { ok: `Version ${r.value.version} published. Workers now see it.` };
  } catch (e) {
    revalidatePath(`/farms/${farmId}`, "layout");
    return { error: userMessage(e) };
  }
}

export async function discardGuideDraftAction(farmId: string, target: GuideTarget): Promise<GuideActionResult> {
  return run(farmId, (db, uid) => discardGuideDraft(db, uid, farmId, target), "Draft discarded.");
}

export async function confirmStageAction(farmId: string, plantingId: string, stageId: string, observation: string): Promise<OpResult> {
  return run(farmId, (db, uid) => confirmStage(db, uid, farmId, { plantingId, stageId, observation }), "Stage confirmed.");
}

export async function withdrawConfirmationAction(farmId: string, plantingId: string): Promise<OpResult> {
  return run(farmId, (db, uid) => withdrawConfirmation(db, uid, farmId, plantingId), "Back to the calendar estimate.");
}

export async function setTaskDoneAction(farmId: string, taskId: string, done: boolean, note?: string): Promise<OpResult> {
  const user = await requireUser();
  try {
    const r = await setTaskDone(await getDb(), user.id, farmId, taskId, done, note);
    revalidatePath(`/farms/${farmId}`, "layout");
    if (!done) return { ok: "Reopened." };
    const n = (v: number) => String(v);
    if (!r.seeds || (r.seeds.used === 0 && r.seeds.short === 0)) return { ok: "Marked done." };
    return { ok: r.seeds.short > 0 ? `Marked done. ${n(r.seeds.used)} seeds taken from stock — ${n(r.seeds.short)} more were needed than the lots hold.` : `Marked done. ${n(r.seeds.used)} seeds taken from stock.` };
  } catch (e) {
    return { error: userMessage(e) };
  }
}

export async function setTaskEstimateAction(farmId: string, taskId: string, minutes: string): Promise<OpResult> {
  return run(farmId, (db, uid) => setTaskEstimate(db, uid, farmId, taskId, minutes), "Time saved.");
}

export async function deleteTaskAction(farmId: string, taskId: string): Promise<OpResult> {
  return run(farmId, (db, uid) => deleteTask(db, uid, farmId, taskId), "Task deleted.");
}

export async function keepTaskAction(farmId: string, taskId: string): Promise<OpResult> {
  return run(farmId, (db, uid) => keepTaskStandalone(db, uid, farmId, taskId), "Kept as an ordinary task.");
}

export async function createTaskAction(farmId: string, _: OpResult, form: FormData): Promise<OpResult> {
  const g = (k: string) => String(form.get(k) ?? "");
  return run(
    farmId,
    (db, uid) =>
      createTasks(db, uid, farmId, {
        title: g("title"),
        details: g("details"),
        dueOn: g("dueOn"),
        assignedTo: g("assignedTo"),
        plantingId: g("plantingId"),
        blockId: g("blockId"),
        repeatEveryDays: Number(g("repeatEvery")) || 0,
        repeatCount: Number(g("repeatCount")) || 1,
        estimateMinutes: g("estimate"),
      }),
    "Task added.",
  );
}

export async function recordHarvestAction(farmId: string, _: OpResult, form: FormData): Promise<OpResult> {
  const g = (k: string) => String(form.get(k) ?? "");
  return run(
    farmId,
    (db, uid) =>
      recordHarvest(db, uid, farmId, {
        plantingId: g("plantingId"),
        harvestedOn: g("harvestedOn"),
        quantity: g("quantity"),
        unit: g("unit"),
        grade: g("grade"),
        notes: g("notes"),
        idempotencyKey: g("idem"),
      }),
    "Harvest recorded.",
  );
}

export async function deleteHarvestAction(farmId: string, id: string): Promise<OpResult> {
  return run(farmId, (db, uid) => deleteHarvest(db, uid, farmId, id), "Harvest entry removed.");
}

export async function addLogAction(farmId: string, _: OpResult, form: FormData): Promise<OpResult> {
  const g = (k: string) => String(form.get(k) ?? "");
  const file = form.get("photo");
  const photo = file instanceof Blob && file.size > 0 ? { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type } : null;
  return run(
    farmId,
    (db, uid) => addLog(db, uid, farmId, { loggedOn: g("loggedOn"), kind: g("kind"), note: g("note"), title: g("title"), photo, plantingId: g("plantingId"), blockId: g("blockId"), needsOwner: form.get("needsOwner") === "on" }),
    "Saved to the field log.",
  );
}

export async function resolveLogAction(farmId: string, id: string): Promise<OpResult> {
  return run(farmId, (db, uid) => resolveLog(db, uid, farmId, id), "Marked as answered.");
}
