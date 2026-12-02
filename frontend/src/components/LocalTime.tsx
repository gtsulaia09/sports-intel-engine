"use client";

import { useI18n } from "@/lib/i18n/client";
import { formatDateTime } from "@/lib/i18n/format";

/** Renders the time in Tbilisi (UTC+4) on the server and in the browser alike, so there is no hydration swap. */
export function LocalTime({ iso }: { iso: string }) {
  const { locale } = useI18n();
  return <time dateTime={iso}>{formatDateTime(iso, locale)}</time>;
}
