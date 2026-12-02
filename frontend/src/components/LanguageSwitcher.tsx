"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { LOCALES, LOCALE_COOKIE, type Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

const LABEL: Record<Locale, string> = { en: "EN", ru: "RU" };
const FULL: Record<Locale, string> = { en: "English", ru: "Русский" };

export function LanguageSwitcher() {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    if (next === locale) return;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  }

  return (
    <div
      role="group"
      aria-label={t("lang.label")}
      className={cn("inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 p-0.5", pending && "opacity-70")}
    >
      <Languages className="ml-1.5 h-3.5 w-3.5 text-slate-400" aria-hidden />
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => choose(l)}
          aria-pressed={l === locale}
          title={FULL[l]}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
            l === locale ? "bg-sky-500 text-slate-950" : "text-slate-300 hover:bg-slate-800",
          )}
        >
          {LABEL[l]}
        </button>
      ))}
    </div>
  );
}
