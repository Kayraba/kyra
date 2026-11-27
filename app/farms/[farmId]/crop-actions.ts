"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { userMessage } from "@/server/errors";
import { assignBlock, createSuccession, previewSuccession, rescheduleTask, setSeedStatus, type SuccessionRequest } from "@/server/season";
import { addFromLibrary, createScheduleTasks, saveFeedPlan, type FeedInput } from "@/server/cropbook";

import type { RescheduleDecisions, ReschedulePreview } from "@/server/reschedule";

export type CropResult = { ok?: string; error?: string } | undefined;

export async function addFromLibraryAction(farmId: string, key: string, variety: string): Promise<CropResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = await addFromLibrary(await getDb(), user.id, farmId, key, variety);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}`, "layout");
  redirect(`/farms/${farmId}/crops/${id}?added=1`);
}

export async function saveFeedPlanAction(farmId: string, cropId: string, steps: FeedInput[]): Promise<CropResult> {
  const user = await requireUser();
  try {
    await saveFeedPlan(await getDb(), user.id, farmId, cropId, steps);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}`, "layout");
  return { ok: "Feeding plan saved." };
}

export async function createScheduleTasksAction(farmId: string, batchId: string, kinds: ("feed" | "stage" | "milestone")[]): Promise<CropResult> {
  const user = await requireUser();
  try {
    const r = await createScheduleTasks(await getDb(), user.id, farmId, batchId, kinds);
    revalidatePath(`/farms/${farmId}`, "layout");
    return { ok: r.created ? `${r.created} task${r.created === 1 ? "" : "s"} added. They appear on Today when due.` : "Nothing new to add — upcoming steps already have tasks." };
  } catch (e) {
    return { error: userMessage(e) };
  }
}


export async function previewSuccessionAction(farmId: string, req: SuccessionRequest) {
  const user = await requireUser();
  try {
    return { data: await previewSuccession(await getDb(), user.id, farmId, req) };
  } catch (e) {
    return { error: userMessage(e) };
  }
}

export async function createSuccessionAction(farmId: string, req: SuccessionRequest): Promise<CropResult> {
  const user = await requireUser();
  try {
    const r = await createSuccession(await getDb(), user.id, farmId, req);
    revalidatePath(`/farms/${farmId}`, "layout");
    return { ok: `Added ${r.codes.length} planned batch${r.codes.length === 1 ? "" : "es"}: ${r.codes.join(", ")}.` };
  } catch (e) {
    return { error: userMessage(e) };
  }
}

export async function rescheduleTaskAction(farmId: string, taskId: string, dueOn: string): Promise<CropResult> {
  const user = await requireUser();
  try {
    await rescheduleTask(await getDb(), user.id, farmId, taskId, dueOn);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}`, "layout");
  return { ok: "Moved." };
}

export async function assignBlockAction(farmId: string, batchId: string, blockId: string, confirm?: RescheduleDecisions): Promise<CropResult & { preview?: ReschedulePreview }> {
  const user = await requireUser();
  try {
    const r = await assignBlock(await getDb(), user.id, farmId, batchId, blockId || null, confirm);
    if (!r.ok) return { preview: r.preview };
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}`, "layout");
  return { ok: "Placed." };
}

export async function seedStatusAction(farmId: string, cropId: string, status: string): Promise<CropResult> {
  const user = await requireUser();
  try {
    await setSeedStatus(await getDb(), user.id, farmId, cropId, status);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}/seeds`);
  return { ok: "Saved." };
}
