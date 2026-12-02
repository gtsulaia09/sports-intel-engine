"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import { formatDateTime } from "@/lib/i18n/format";

/** Server render is in UTC; the browser swaps in its own time zone after hydration. */
export function LocalTime({ iso }: { iso: string }) {
  const { locale } = useI18n();
  const [text, setText] = useState(() => `${formatDateTime(iso, locale)} UTC`);
  useEffect(() => {
    setText(formatDateTime(iso, locale, Intl.DateTimeFormat().resolvedOptions().timeZone));
  }, [iso, locale]);
  return <time dateTime={iso}>{text}</time>;
}
