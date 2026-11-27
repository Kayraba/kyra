"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { userMessage } from "@/server/errors";
import { deleteApplication, recordApplication, removeFertiliser, restoreFertiliser, saveFertiliser, type ApplicationInput, type FertiliserInput } from "@/server/fertiliser";

export type FertResult = { ok?: string; error?: string } | undefined;

async function run(farmId: string, fn: (db: Awaited<ReturnType<typeof getDb>>, userId: string) => Promise<string>): Promise<FertResult> {
  const user = await requireUser();
  let ok: string;
  try {
    ok = await fn(await getDb(), user.id);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}`, "layout");
  return { ok };
}

export async function recordApplicationAction(farmId: string, input: ApplicationInput): Promise<FertResult> {
  return run(farmId, async (db, uid) => {
    const r = await recordApplication(db, uid, farmId, input);
    if (!r.created) return "Already recorded.";
    return r.taskDone ? "Application recorded. Its task was ticked off too." : "Application recorded.";
  });
}

export async function deleteApplicationAction(farmId: string, id: string): Promise<FertResult> {
  return run(farmId, async (db, uid) => {
    await deleteApplication(db, uid, farmId, id);
    return "Application removed.";
  });
}

export async function saveFertiliserAction(farmId: string, input: FertiliserInput): Promise<FertResult> {
  return run(farmId, async (db, uid) => {
    await saveFertiliser(db, uid, farmId, input);
    return input.id ? "Product saved." : "Product added.";
  });
}

export async function removeFertiliserAction(farmId: string, id: string): Promise<FertResult> {
  return run(farmId, async (db, uid) => ((await removeFertiliser(db, uid, farmId, id)) === "archived" ? "Removed from your list. Past applications keep it." : "Product deleted."));
}

export async function restoreFertiliserAction(farmId: string, id: string): Promise<FertResult> {
  return run(farmId, async (db, uid) => {
    await restoreFertiliser(db, uid, farmId, id);
    return "Product is back in your list.";
  });
}
