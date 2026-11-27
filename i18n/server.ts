// The visitor's language on the server: the "kyra_lang" cookie, otherwise the farm server's default
// (KYRA_DEFAULT_LANGUAGE=fr or en; French when it isn't set).
import "server-only";
import { cache, use } from "react";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, makeT, type Locale, type T } from "./core";

export function serverDefaultLocale(): Locale {
  const v = process.env.KYRA_DEFAULT_LANGUAGE?.trim().toLowerCase();
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

export const getLocale = cache(async (): Promise<Locale> => {
  try {
    const v = (await cookies()).get(LOCALE_COOKIE)?.value;
    return isLocale(v) ? v : serverDefaultLocale();
  } catch {
    return serverDefaultLocale(); // outside a request (scripts, tests)
  }
});

export const getT = cache(async (): Promise<T> => makeT(await getLocale()));

/** For server components that are not async. */
export function useT(): T {
  return use(getT());
}
