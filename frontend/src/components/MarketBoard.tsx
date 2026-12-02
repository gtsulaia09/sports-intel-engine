"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { PickBadge } from "@/components/PickBadge";
import { Badge, Card } from "@/components/ui";
import { groupName, ladderSide, ladderTitle, outcomeName, singleTitle, statName } from "@/lib/data/labels";
import type { EventMarkets, LadderDefRecord, MarketPick } from "@/lib/data/types";
import { useI18n } from "@/lib/i18n/client";
import { formatNum, formatOdds, formatPct } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";

const GROUPS = ["goals", "halves", "handicap", "corners", "cards", "fouls", "shotsOnTarget", "shots"] as const;
type Group = (typeof GROUPS)[number];
const WINDOW = 3;

export interface TierHits {
  strong: number | null;
  lean: number | null;
}

function groupOfLadder(d: LadderDefRecord): Group {
  if (d.stat === "goals") return d.side === "hcp" ? "handicap" : "goals";
  if (d.stat === "goals1h" || d.stat === "goals2h") return "halves";
  return d.stat as Group;
}

/** 0 = over / home covers, 1 = under / away covers (same rule as the pipeline). */
const ladderOutcome = (value: number, side: string, line: number) => (side === "hcp" ? (value + line > 0 ? 0 : 1) : value > line ? 0 : 1);

/** Bookmaker-style market board for one football match: graded picks, then every ladder and special by category. */
export function MarketBoard({
  markets,
  ladderDefs,
  singleDefs,
  tierHits,
  home,
  away,
  matchProbs,
}: {
  markets: EventMarkets;
  ladderDefs: LadderDefRecord[];
  singleDefs: Array<{ id: string; group: string; outcomes: string[] }>;
  tierHits: Record<string, TierHits>;
  home: string;
  away: string;
  matchProbs: number[];
}) {
  const { t, locale } = useI18n();
  const [group, setGroup] = useState<Group>("goals");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const ladderById = useMemo(() => new Map(ladderDefs.map((d) => [d.id, d])), [ladderDefs]);
  const singleById = useMemo(() => new Map(singleDefs.map((d) => [d.id, d])), [singleDefs]);
  const finished = markets.values !== undefined;

  const pickLabel = (pk: MarketPick) => {
    const ld = ladderById.get(pk.market);
    if (ld && pk.line !== undefined) return { title: ladderTitle(t, ld, home, away), choice: ladderSide(t, locale, ld.side, pk.line, pk.outcome, home, away) };
    const sd = singleById.get(pk.market);
    return { title: singleTitle(t, locale, pk.market, home, away), choice: sd ? outcomeName(t, sd.outcomes[pk.outcome]) : "" };
  };
  const pickResult = (pk: MarketPick): boolean | null => {
    const ld = ladderById.get(pk.market);
    if (ld && pk.line !== undefined) {
      const v = markets.values?.[pk.market];
      return v === undefined ? null : ladderOutcome(v, ld.side, pk.line) === pk.outcome;
    }
    const o = markets.outcomes?.[pk.market];
    return o === undefined ? null : o === pk.outcome;
  };

  const ladders = ladderDefs.filter((d) => groupOfLadder(d) === group && markets.ladders[d.id]);
  const singles = singleDefs.filter((d) => d.group === group && markets.singles[d.id]);
  const statForGroup = group === "goals" || group === "halves" || group === "handicap" ? null : group;
  const expected = statForGroup ? markets.expected[statForGroup] : undefined;
  const fair = (p: number) => formatOdds(1 / Math.max(1e-6, p), locale);

  const cell = (label: string, p: number, won: boolean | null) => (
    <div className={cn("flex items-center justify-between gap-2 rounded-md px-2 py-1", p >= 0.5 ? "bg-sky-500/10" : "")}>
      <span className="truncate text-slate-300">
        {won === true && <Check className="mr-1 inline h-3.5 w-3.5 text-emerald-400" />}
        {label}
      </span>
      <span className="whitespace-nowrap tabular-nums">
        <span className={p >= 0.5 ? "font-semibold text-white" : "text-slate-200"}>{formatPct(p, locale, 0)}</span>{" "}
        <span className="text-xs text-slate-500">{fair(p)}</span>
      </span>
    </div>
  );

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-white">{t("event.markets.title")}</h2>
        <Link href="/markets" className="text-xs text-sky-300 hover:text-sky-200">
          {t("event.markets.more")}
        </Link>
      </div>

      <div className="mb-5">
        <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">{t("event.markets.picks")}</div>
        {markets.picks.length === 0 ? (
          <p className="text-sm text-slate-400">{t("event.markets.noPicks")}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {markets.picks.slice(0, 10).map((pk) => {
              const { title, choice } = pickLabel(pk);
              const hit = tierHits[pk.market]?.[pk.tier];
              const result = finished ? pickResult(pk) : null;
              return (
                <li key={`${pk.market}-${pk.line ?? ""}`} className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-sm">
                    <div className="text-xs text-slate-400">{title}</div>
                    <div className="font-medium text-white">{choice}</div>
                    <div className="text-xs text-slate-400">
                      {formatPct(pk.p, locale)} · {fair(pk.p)}
                      {hit !== null && hit !== undefined && <> · {t("event.markets.pickHit", { hit: formatPct(hit, locale) })}</>}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <PickBadge tier={pk.tier} label={t(`pick.${pk.tier}`)} />
                    {result !== null &&
                      (result ? (
                        <Badge variant="success">
                          <Check className="h-3 w-3" /> {t("result.hit")}
                        </Badge>
                      ) : (
                        <Badge variant="danger">
                          <X className="h-3 w-3" /> {t("result.miss")}
                        </Badge>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist">
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            role="tab"
            aria-selected={group === g}
            onClick={() => setGroup(g)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium",
              group === g ? "border-sky-500/40 bg-sky-500/15 text-sky-300" : "border-slate-800 text-slate-300 hover:bg-slate-900",
            )}
          >
            {groupName(t, g)}
          </button>
        ))}
      </div>

      {expected && (
        <p className="mb-3 text-sm text-slate-300">
          {statName(t, group)}:{" "}
          {t("board.expected", {
            home: formatNum(expected[0], locale, 1),
            away: formatNum(expected[1], locale, 1),
            total: formatNum(expected[0] + expected[1], locale, 1),
          })}
          {finished && statForGroup && markets.values?.[`${statForGroup}.total`] !== undefined && (
            <span className="ml-2 text-slate-400">· {t("board.result", { value: markets.values[`${statForGroup}.total`] })}</span>
          )}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {ladders.map((d) => {
          const over = markets.ladders[d.id];
          let main = 0;
          over.forEach((p, k) => (Math.abs(p - 0.5) < Math.abs(over[main] - 0.5) ? (main = k) : 0));
          const all = expanded[d.id] === true;
          const from = all ? 0 : Math.max(0, main - WINDOW);
          const to = all ? over.length : Math.min(over.length, main + WINDOW + 1);
          const value = markets.values?.[d.id];
          return (
            <div key={d.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">{ladderTitle(t, d, home, away)}</h3>
                {value !== undefined && d.side !== "hcp" && <span className="text-xs text-slate-400">{t("board.result", { value })}</span>}
              </div>
              <div className="space-y-1 text-sm">
                {d.lines.slice(from, to).map((line, idx) => {
                  const k = from + idx;
                  const won = value === undefined ? null : ladderOutcome(value, d.side, line);
                  return (
                    <div key={line} className="grid grid-cols-2 gap-2">
                      {cell(ladderSide(t, locale, d.side, line, 0, home, away), over[k], won === null ? null : won === 0)}
                      {cell(ladderSide(t, locale, d.side, line, 1, home, away), 1 - over[k], won === null ? null : won === 1)}
                    </div>
                  );
                })}
              </div>
              {over.length > 2 * WINDOW + 1 && (
                <button
                  type="button"
                  onClick={() => setExpanded({ ...expanded, [d.id]: !all })}
                  className="mt-2 text-xs text-sky-300 hover:text-sky-200"
                >
                  {t(all ? "board.showLess" : "board.showAll")}
                </button>
              )}
            </div>
          );
        })}

        {singles.map((d) => {
          const p = markets.singles[d.id];
          const result = markets.outcomes?.[d.id];
          return (
            <div key={d.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
              <h3 className="mb-2 text-sm font-semibold text-white">{singleTitle(t, locale, d.id, home, away)}</h3>
              <div className={cn("grid gap-1 text-sm", d.outcomes.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
                {d.outcomes.map((o, i) => (
                  <div key={o}>{cell(outcomeName(t, o), p[i], result === undefined ? null : result === i)}</div>
                ))}
              </div>
            </div>
          );
        })}

        {group === "handicap" && matchProbs.length === 3 && (
          <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
            <h3 className="text-sm font-semibold text-white">{t("single.dc")}</h3>
            <p className="mb-2 text-xs text-slate-500">{t("board.derived")}</p>
            <div className="grid grid-cols-3 gap-1 text-sm">
              {cell(outcomeName(t, "1X"), matchProbs[0] + matchProbs[1], null)}
              {cell(outcomeName(t, "12"), matchProbs[0] + matchProbs[2], null)}
              {cell(outcomeName(t, "X2"), matchProbs[1] + matchProbs[2], null)}
            </div>
            <h3 className="mb-2 mt-3 text-sm font-semibold text-white">{t("single.dnb")}</h3>
            <div className="grid grid-cols-2 gap-1 text-sm">
              {cell(home, matchProbs[0] / (matchProbs[0] + matchProbs[2]), null)}
              {cell(away, matchProbs[2] / (matchProbs[0] + matchProbs[2]), null)}
            </div>
          </div>
        )}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-slate-500">{t("board.hint")}</p>
    </Card>
  );
}
