import type { Translator } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/config";
import { formatNum } from "@/lib/i18n/format";
import type { MessageKey } from "@/lib/i18n/messages/en";
import type { EventRecord, SportId } from "./types";

export function compName(t: Translator, id: string): string {
  return t(`comp.${id}` as MessageKey) === `comp.${id}` ? id : t(`comp.${id}` as MessageKey);
}

export function modelName(t: Translator, key: string): string {
  const k = `model.${key}` as MessageKey;
  return t(k) === k ? key : t(k);
}

export function modelDescription(t: Translator, key: string): string {
  const k = `modeldesc.${key}` as MessageKey;
  return t(k) === k ? "" : t(k);
}

export function sportName(t: Translator, id: string): string {
  return t(`sport.${id}` as MessageKey);
}

export function reportName(t: Translator, id: string): string {
  return t(`report.${id}` as MessageKey);
}

export function outcomeLabels(t: Translator, ev: Pick<EventRecord, "sport">): string[] {
  if (ev.sport === "football") return [t("outcome.home"), t("outcome.draw"), t("outcome.away")];
  if (ev.sport === "tennis") return [t("outcome.player1"), t("outcome.player2")];
  return [t("outcome.home"), t("outcome.away")];
}

export function sportOfReport(reportId: string): SportId {
  return reportId === "football" ? "football" : reportId === "tennis" ? "tennis" : "basketball";
}

/** "corners_9.5" -> "Corners over/under 9.5" (decimal separator follows the locale). */
export function marketName(t: Translator, locale: Locale, id: string): string {
  const cut = id.lastIndexOf("_");
  const family = cut > 0 && /\d/.test(id.slice(cut + 1)) ? id.slice(0, cut) : id === "reds_any" ? "reds" : id;
  const line = cut > 0 && /\d/.test(id.slice(cut + 1)) ? Number(id.slice(cut + 1)) : null;
  return t(`market.${family}` as MessageKey, line === null ? undefined : { line: formatNum(line, locale, 1) });
}

export function marketOutcome(t: Translator, key: string): string {
  return t(`mo.${key}` as MessageKey);
}

export function familyName(t: Translator, family: string): string {
  return t(`family.${family}` as MessageKey);
}
