"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { requireUser, SESSION_COOKIE } from "@/server/auth";
import { getDb } from "@/server/db";
import { deleteAccount, deleteFarm } from "@/server/backup";
import { userMessage } from "@/server/errors";

export type DataResult = { error?: string } | undefined;

export async function deleteFarmAction(farmId: string, _: DataResult, form: FormData): Promise<DataResult> {
  const user = await requireUser();
  try {
    await deleteFarm(await getDb(), user.id, farmId, String(form.get("confirm") ?? ""));
  } catch (e) {
    return { error: userMessage(e) };
  }
  redirect("/farms");
}

export async function deleteAccountAction(_: DataResult, form: FormData): Promise<DataResult> {
  const user = await requireUser();
  try {
    await deleteAccount(await getDb(), user.id, String(form.get("password") ?? ""));
  } catch (e) {
    return { error: userMessage(e) };
  }
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/?deleted=1");
}
