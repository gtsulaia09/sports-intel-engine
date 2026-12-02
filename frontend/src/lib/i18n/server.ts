import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, pickLocaleFromAcceptLanguage, type Locale } from "./config";
import { createTranslator, type Translator } from "./translate";

export async function getLocale(): Promise<Locale> {
  const jar = await cookies();
  const value = jar.get(LOCALE_COOKIE)?.value;
  if (isLocale(value)) return value;
  const hdrs = await headers();
  return pickLocaleFromAcceptLanguage(hdrs.get("accept-language")) ?? DEFAULT_LOCALE;
}

export async function getI18n(): Promise<{ locale: Locale; t: Translator }> {
  const locale = await getLocale();
  return { locale, t: createTranslator(locale) };
}
