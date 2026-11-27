"use server";
import { cookies } from "next/headers";
import { secureCookies } from "@/server/auth";
import { revalidatePath } from "next/cache";
import { LOCALE_COOKIE, isLocale } from "@/i18n/core";

/** Remembers the visitor's language for a year, on this device. */
export async function setLocaleAction(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: false, secure: await secureCookies() });
  revalidatePath("/", "layout");
}
