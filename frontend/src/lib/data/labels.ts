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

const signed = (x: number, locale: Locale) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${formatNum(Math.abs(x), locale, Number.isInteger(x) ? 0 : 1)}`;

export function statName(t: Translator, stat: string): string {
  return t(`stat.${stat}` as MessageKey);
}

export function groupName(t: Translator, group: string): string {
  return t(`group.${group}` as MessageKey);
}

export function unavailableName(t: Translator, key: string): string {
  return t(`unavailable.${key}` as MessageKey);
}

export function outcomeName(t: Translator, key: string): string {
  return t(`mo.${key}` as MessageKey);
}

/** "Corners: total", "Sociedad: corners", "Corners: handicap". */
export function ladderTitle(t: Translator, def: { stat: string; side: string }, home: string, away: string): string {
  const stat = statName(t, def.stat);
  if (def.side === "total") return t("ladder.total", { stat });
  if (def.side === "hcp") return t("ladder.hcp", { stat });
  return t("ladder.team", { team: def.side === "home" ? home : away, stat: stat.toLowerCase() });
}

/** Label for one side of a ladder line: "Over 9.5" / "Under 9.5", or "Sociedad +1.5" / "Real Madrid −1.5" for handicaps. */
export function ladderSide(t: Translator, locale: Locale, side: string, line: number, outcome: number, home: string, away: string): string {
  if (side === "hcp") return outcome === 0 ? `${home} ${signed(line, locale)}` : `${away} ${signed(-line, locale)}`;
  return `${outcomeName(t, outcome === 0 ? "over" : "under")} ${formatNum(line, locale, 1)}`;
}

export function singleTitle(t: Translator, locale: Locale, id: string, home: string, away: string): string {
  const h3 = /^(goals|corners)\.h3@([+-]\d+)$/.exec(id);
  if (h3) {
    const n = Number(h3[2]);
    return t(h3[1] === "goals" ? "single.h3" : "single.corners.h3", { team: home, handicap: signed(n, locale) });
  }
  return t(`single.${id}` as MessageKey, { home, away });
}
