import type { Locale } from "./config";

const TAG: Record<Locale, string> = { en: "en-GB", ru: "ru-RU" };

export function formatPct(value: number | null | undefined, locale: Locale, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${new Intl.NumberFormat(TAG[locale], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value * 100)}%`;
}

export function formatNum(value: number | null | undefined, locale: Locale, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(TAG[locale], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

export function formatSigned(value: number | null | undefined, locale: Locale, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const body = formatNum(Math.abs(value), locale, digits);
  return `${value < 0 ? "−" : value > 0 ? "+" : ""}${body}`;
}

export function formatInt(value: number, locale: Locale): string {
  return new Intl.NumberFormat(TAG[locale]).format(Math.round(value));
}

/** All times shown to users are Tbilisi time (UTC+4, no daylight saving). */
export const APP_TIME_ZONE = "Asia/Tbilisi";

export function formatDateTime(iso: string, locale: Locale, timeZone = APP_TIME_ZONE): string {
  return new Intl.DateTimeFormat(TAG[locale], {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
    timeZoneName: "shortOffset",
  }).format(new Date(iso));
}

export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(TAG[locale], { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

export function formatOdds(value: number | null | undefined, locale: Locale): string {
  return formatNum(value, locale, 2);
}
