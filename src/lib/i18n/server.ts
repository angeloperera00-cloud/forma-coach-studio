import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createI18n, DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type I18n, type Locale } from "./core";

/**
 * Tonia is an Italian-only app: every screen, message and document is in Italian.
 * (The English catalogue is kept for a possible future use but is not offered.)
 * Set ENABLE_ENGLISH=true to re-enable the language cookie.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  if (process.env.ENABLE_ENGLISH !== "true") return DEFAULT_LOCALE;
  try {
    const value = (await cookies()).get(LOCALE_COOKIE)?.value;
    return isLocale(value) ? value : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
});

export const getI18n = cache(async (): Promise<I18n> => createI18n(await getLocale()));
