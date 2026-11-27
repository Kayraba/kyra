"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { authenticate, clearRateLimit, createUser, rateLimit } from "@/server/auth-core";
import { clientIp, endSession, signupAllowed, startSession } from "@/server/auth";
import { acceptInvite } from "@/server/farms";
import { userMessage } from "@/server/errors";

export type FormState = { error?: string; fields?: Record<string, string> } | undefined;

function safeNext(v: FormDataEntryValue | null): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/farms";
}

/** New accounts allowed per address per hour (KYRA_SIGNUP_LIMIT, default 20). */
function signupLimit() {
  const n = Number(process.env.KYRA_SIGNUP_LIMIT);
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : 20;
}

export async function signUpAction(_: FormState, form: FormData): Promise<FormState> {
  const name = String(form.get("name") ?? "");
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const invite = String(form.get("invite") ?? "");
  if (!signupAllowed() && !invite) return { error: "New sign-ups are switched off on this Kyra. Ask the farm owner for an invite link.", fields: { name, email } };
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords don't match.", fields: { name, email } };
  let farmId: string | null = null;
  try {
    rateLimit(`signup:${await clientIp()}`, signupLimit(), 60 * 60_000);
    const db = await getDb();
    const user = await createUser(db, { name, email, password });
    await startSession(user.id);
    if (invite) farmId = await acceptInvite(db, user.id, invite).catch(() => null);
  } catch (e) {
    return { error: userMessage(e), fields: { name, email } };
  }
  redirect(farmId ? `/farms/${farmId}` : "/farms?welcome=1");
}

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const key = `signin:${email.trim().toLowerCase()}:${await clientIp()}`;
  try {
    rateLimit(key);
    const user = await authenticate(await getDb(), email, password);
    if (!user) return { error: "That email and password don't match an account. Check for typos, or create an account.", fields: { email } };
    clearRateLimit(key);
    await startSession(user.id);
  } catch (e) {
    return { error: userMessage(e), fields: { email } };
  }
  redirect(safeNext(form.get("next")));
}

export async function signOutAction() {
  await endSession();
  redirect("/signin?signedout=1");
}
