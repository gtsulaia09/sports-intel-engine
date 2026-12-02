"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Minus, Search, X } from "lucide-react";
import { LocalTime } from "@/components/LocalTime";
import { PickBadge } from "@/components/PickBadge";
import { ProbBar } from "@/components/ProbBar";
import { Badge, Card, Table, td, th, tr } from "@/components/ui";
import { useI18n } from "@/lib/i18n/client";
import { formatPct, formatSigned } from "@/lib/i18n/format";
import type { MessageKey } from "@/lib/i18n/messages/en";
import type { EventPick, SportId } from "@/lib/data/types";
import { cn } from "@/lib/utils";

export interface ExplorerRow {
  id: string;
  sport: SportId;
  comp: string;
  start: string;
  home: string;
  away: string;
  status: "upcoming" | "finished";
  probs: number[];
  market: number[] | null;
  pick: EventPick;
  result: { homeScore: number; awayScore: number; outcome: number } | null;
}

type TierFilter = "all" | "picks" | "strong";

const PAGE = 60;
const SPORTS: Array<SportId | "all"> = ["all", "football", "basketball", "tennis"];

const select = "h-9 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none";

export function EventsExplorer({ rows, compLabels }: { rows: ExplorerRow[]; compLabels: Record<string, string> }) {
  const { t, locale } = useI18n();
  const [sport, setSport] = useState<SportId | "all">("all");
  const [status, setStatus] = useState<"upcoming" | "finished">("upcoming");
  const [comp, setComp] = useState("all");
  const [query, setQuery] = useState("");
  const [tier, setTier] = useState<TierFilter>("all");
  const [limit, setLimit] = useState(PAGE);

  const comps = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) if (sport === "all" || r.sport === sport) ids.add(r.comp);
    return [...ids].sort((a, b) => (compLabels[a] ?? a).localeCompare(compLabels[b] ?? b));
  }, [rows, sport, compLabels]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = rows.filter(
      (r) =>
        r.status === status &&
        (sport === "all" || r.sport === sport) &&
        (comp === "all" || r.comp === comp) &&
        (tier === "all" || (tier === "strong" ? r.pick.tier === "strong" : r.pick.tier !== "none")) &&
        (q === "" || r.home.toLowerCase().includes(q) || r.away.toLowerCase().includes(q)),
    );
    out.sort((a, b) => (status === "upcoming" ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start)));
    return out;
  }, [rows, status, sport, comp, query, tier]);

  const labels = (r: ExplorerRow) =>
    r.sport === "football" ? ["1", "X", "2"] : r.sport === "tennis" ? ["P1", "P2"] : ["H", "A"];
  const sideName = (r: ExplorerRow, k: number) =>
    r.sport === "football" ? [r.home, t("outcome.draw"), r.away][k] : [r.home, r.away][k];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-700 p-0.5" role="group" aria-label={t("filter.status")}>
            {(["upcoming", "finished"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => {
                  setStatus(s);
                  setLimit(PAGE);
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium",
                  status === s ? "bg-sky-500 text-slate-950" : "text-slate-300 hover:bg-slate-800",
                )}
              >
                {t(`status.${s}` as MessageKey)}
              </button>
            ))}
          </div>
          <select
            aria-label={t("col.sport")}
            className={select}
            value={sport}
            onChange={(e) => {
              setSport(e.target.value as SportId | "all");
              setComp("all");
              setLimit(PAGE);
            }}
          >
            {SPORTS.map((s) => (
              <option key={s} value={s}>
                {t(s === "all" ? "filter.allSports" : (`sport.${s}` as MessageKey))}
              </option>
            ))}
          </select>
          <select
            aria-label={t("col.competition")}
            className={select}
            value={comp}
            onChange={(e) => {
              setComp(e.target.value);
              setLimit(PAGE);
            }}
          >
            <option value="all">{t("filter.allCompetitions")}</option>
            {comps.map((c) => (
              <option key={c} value={c}>
                {compLabels[c] ?? c}
              </option>
            ))}
          </select>
          <select
            aria-label={t("filter.tier")}
            className={select}
            value={tier}
            onChange={(e) => {
              setTier(e.target.value as TierFilter);
              setLimit(PAGE);
            }}
          >
            <option value="all">{t("filter.tier.all")}</option>
            <option value="picks">{t("filter.tier.picks")}</option>
            <option value="strong">{t("filter.tier.strong")}</option>
          </select>
          <label className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE);
              }}
              placeholder={t("filter.search")}
              className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </label>
        </div>
      </Card>

      <Card className="p-0">
        {filtered.length === 0 ? (
          <p className="p-6 text-sm text-slate-400">{t(status === "upcoming" ? "empty.upcoming" : "empty.finished")}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th className={th}>{t("col.when")}</th>
                <th className={th}>{t("col.match")}</th>
                <th className={th}>{t("col.model")}</th>
                <th className={th} title={t("pick.hint")}>
                  {t("col.pick")}
                </th>
                <th className={th}>{t("col.market")}</th>
                <th className={th}>{t(status === "upcoming" ? "col.gap" : "col.result")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((r) => {
                const pick = r.pick.outcome;
                const gap = r.market ? r.probs[pick] - r.market[pick] : null;
                return (
                  <tr key={r.id} className={tr}>
                    <td className={`${td} whitespace-nowrap text-xs text-slate-400`}>
                      <LocalTime iso={r.start} />
                      <div className="text-slate-500">{compLabels[r.comp] ?? r.comp}</div>
                    </td>
                    <td className={td}>
                      <Link href={`/events/${r.id}`} className="font-medium text-white hover:text-sky-300">
                        {r.home} <span className="text-slate-500">—</span> {r.away}
                      </Link>
                    </td>
                    <td className={`${td} min-w-[190px]`}>
                      <ProbBar probs={r.probs} />
                      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-400">
                        {r.probs.map((p, i) => (
                          <span key={i} className={i === pick ? "font-semibold text-sky-300" : ""}>
                            {labels(r)[i]} {formatPct(p, locale, 0)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      <PickBadge
                        tier={r.pick.tier}
                        label={t(`pick.${r.pick.tier}` as MessageKey)}
                        detail={r.pick.tier === "none" ? undefined : `${sideName(r, pick)} · ${formatPct(r.pick.p, locale, 0)}`}
                      />
                    </td>
                    <td className={`${td} min-w-[150px]`}>
                      {r.market ? (
                        <div className="flex justify-between gap-2 text-[11px] tabular-nums text-slate-400">
                          {r.market.map((p, i) => (
                            <span key={i}>{formatPct(p, locale, 0)}</span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-600">—</span>
                      )}
                    </td>
                    <td className={`${td} whitespace-nowrap text-sm`}>
                      {r.status === "finished" && r.result ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="font-semibold tabular-nums text-white">
                            {r.sport === "tennis" ? t(r.result.outcome === 0 ? "outcome.player1" : "outcome.player2") : `${r.result.homeScore}:${r.result.awayScore}`}
                          </span>
                          {r.pick.tier === "none" ? (
                            <Badge variant="muted">
                              <Minus className="h-3 w-3" /> {t("result.noPick")}
                            </Badge>
                          ) : r.result.outcome === pick ? (
                            <Badge variant="success">
                              <Check className="h-3 w-3" /> {t("result.hit")}
                            </Badge>
                          ) : (
                            <Badge variant="danger">
                              <X className="h-3 w-3" /> {t("result.miss")}
                            </Badge>
                          )}
                        </span>
                      ) : gap === null ? (
                        <span className="text-xs text-slate-600">—</span>
                      ) : (
                        <span className={cn("tabular-nums", gap > 0 ? "text-emerald-300" : "text-rose-300")}>
                          {formatSigned(gap * 100, locale, 1)} {t("unit.pp")}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {filtered.length > limit && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setLimit(limit + PAGE)}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
          >
            {t("action.showMore", { shown: Math.min(limit, filtered.length), total: filtered.length })}
          </button>
        </div>
      )}
    </div>
  );
}
