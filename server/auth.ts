import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, isServerless } from "./db";
import { userForSession, createSession, deleteSession, type SessionUser } from "./auth-core";

export const SESSION_COOKIE = "kyra_session";

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userForSession(await getDb(), token);
});

export async function requireUser(): Promise<SessionUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/signin");
  return u;
}

/**
 * Cookies are marked "secure" (sent over HTTPS only) when KYRA_SECURE_COOKIES=true, or — unless it is
 * set to false — when the request reached the host over HTTPS (Netlify, Render and most hosts say so).
 */
export async function secureCookies(): Promise<boolean> {
  const v = process.env.KYRA_SECURE_COOKIES?.trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
}

export async function startSession(userId: string) {
  const { token, expires } = await createSession(await getDb(), userId);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await secureCookies(),
    path: "/",
    expires,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(await getDb(), token);
  jar.delete(SESSION_COOKIE);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  // Netlify puts the visitor's real address in its own header; elsewhere that header could be forged.
  const nf = isServerless() ? h.get("x-nf-client-connection-ip")?.trim() : undefined;
  return nf || h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

export const signupAllowed = () => process.env.KYRA_ALLOW_SIGNUP !== "false";
