"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { userMessage } from "@/server/errors";
import { removePoster, updatePoster } from "@/server/posters";

export type PosterResult = { ok?: string; error?: string } | undefined;

export async function updatePosterAction(farmId: string, posterId: string, _: PosterResult, form: FormData): Promise<PosterResult> {
  const user = await requireUser();
  try {
    await updatePoster(await getDb(), user.id, farmId, posterId, { title: String(form.get("title") ?? ""), paper: String(form.get("paper") ?? "") });
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}/posters`, "layout");
  return { ok: "Saved." };
}

export async function removePosterAction(farmId: string, posterId: string): Promise<PosterResult> {
  const user = await requireUser();
  try {
    await removePoster(await getDb(), user.id, farmId, posterId);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}/posters`, "layout");
  redirect(`/farms/${farmId}/posters`);
}
