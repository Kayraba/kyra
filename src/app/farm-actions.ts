"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { requireUser } from "@/server/auth";
import { acceptInvite, changeRole, createFarm, createInvite, removeMember, revokeInvite, updateFarm } from "@/server/farms";
import { changePassword } from "@/server/auth-core";
import { userMessage } from "@/server/errors";

export type ActionState = { error?: string; ok?: string; data?: Record<string, string> } | undefined;

export async function createFarmAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let id: string;
  try {
    const f = await createFarm(await getDb(), user.id, {
      name: String(form.get("name") ?? ""),
      location: String(form.get("location") ?? ""),
      timezone: String(form.get("timezone") ?? "UTC"),
      areaUnit: String(form.get("areaUnit") ?? "m2"),
      currency: String(form.get("currency") ?? "EUR"),
    });
    id = f.id;
  } catch (e) {
    return { error: userMessage(e) };
  }
  redirect(`/farms/${id}?new=1`);
}

export async function updateFarmAction(farmId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  try {
    await updateFarm(await getDb(), user.id, farmId, {
      name: String(form.get("name") ?? ""),
      location: String(form.get("location") ?? ""),
      timezone: String(form.get("timezone") ?? "UTC"),
      areaUnit: String(form.get("areaUnit") ?? "m2"),
      currency: String(form.get("currency") ?? "EUR"),
    });
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}`, "layout");
  return { ok: "Farm settings saved." };
}

export async function createInviteAction(farmId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  try {
    const inv = await createInvite(await getDb(), user.id, farmId, String(form.get("role") ?? "worker"), String(form.get("note") ?? ""));
    revalidatePath(`/farms/${farmId}/settings`);
    return { ok: "Invite link created. Copy it now — for security it is only shown once.", data: { token: inv.token } };
  } catch (e) {
    return { error: userMessage(e) };
  }
}

export async function revokeInviteAction(farmId: string, inviteId: string) {
  const user = await requireUser();
  await revokeInvite(await getDb(), user.id, farmId, inviteId);
  revalidatePath(`/farms/${farmId}/settings`);
}

export async function changeRoleAction(farmId: string, memberId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  try {
    await changeRole(await getDb(), user.id, farmId, memberId, String(form.get("role") ?? ""));
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath(`/farms/${farmId}/settings`);
  return { ok: "Role updated." };
}

export async function removeMemberAction(farmId: string, memberId: string): Promise<ActionState> {
  const user = await requireUser();
  try {
    await removeMember(await getDb(), user.id, farmId, memberId);
  } catch (e) {
    return { error: userMessage(e) };
  }
  if (memberId === user.id) redirect("/farms");
  revalidatePath(`/farms/${farmId}/settings`);
  return { ok: "Removed." };
}

export async function acceptInviteAction(token: string) {
  const user = await requireUser();
  const farmId = await acceptInvite(await getDb(), user.id, token);
  redirect(`/farms/${farmId}`);
}

export async function changePasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const next = String(form.get("next") ?? "");
  if (next !== String(form.get("confirm") ?? "")) return { error: "The new passwords don't match." };
  try {
    await changePassword(await getDb(), user.id, String(form.get("current") ?? ""), next);
  } catch (e) {
    return { error: userMessage(e) };
  }
  return { ok: "Password changed." };
}
