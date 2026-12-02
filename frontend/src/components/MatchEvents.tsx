import Link from "next/link";
import { Check, X } from "lucide-react";
import { PickBadge } from "@/components/PickBadge";
import { Badge, Card, Table, td, th, tr } from "@/components/ui";
import { familyName, marketName, marketOutcome } from "@/lib/data/labels";
import type { EventMarkets, MarketsFile } from "@/lib/data/types";
import type { Locale } from "@/lib/i18n/config";
import { formatNum, formatPct } from "@/lib/i18n/format";
import type { Translator } from "@/lib/i18n/translate";

const STATS = ["corners", "yellows", "shots", "shotsOnTarget", "fouls"] as const;
const GOAL_MARKETS = ["goals_1.5", "goals_2.5", "goals_3.5", "btts"];

/** Goals, HT/FT and expected match statistics for one football match, with graded picks. */
export function MatchEvents({
  markets,
  report,
  home,
  away,
  t,
  locale,
}: {
  markets: EventMarkets;
  report: MarketsFile | null;
  home: string;
  away: string;
  t: Translator;
  locale: Locale;
}) {
  const byId = new Map((report?.markets ?? []).map((m) => [m.id, m]));
  const outcomesOf = (id: string) => byId.get(id)?.outcomes ?? (id === "htft" ? [] : ["over", "under"]);
  const htft = markets.probs.htft
    ? markets.probs.htft
        .map((p, i) => ({ p, key: outcomesOf("htft")[i] ?? String(i), i }))
        .sort((a, b) => b.p - a.p)
        .slice(0, 4)
    : [];

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-white">{t("event.markets.title")}</h2>
        <Link href="/markets" className="text-xs text-sky-300 hover:text-sky-200">
          {t("event.markets.more")}
        </Link>
      </div>

      <div className="mb-4">
        <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">{t("event.markets.picks")}</div>
        {markets.picks.length === 0 ? (
          <p className="text-sm text-slate-400">{t("event.markets.noPicks")}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {markets.picks.slice(0, 8).map((pk) => {
              const tierStat = byId.get(pk.market)?.tiers?.test[pk.tier];
              const result = markets.outcomes?.[pk.market];
              return (
                <li key={pk.market} className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-sm">
                    <div className="font-medium text-white">
                      {marketName(t, locale, pk.market)}: {marketOutcome(t, outcomesOf(pk.market)[pk.outcome])}
                    </div>
                    <div className="text-xs text-slate-400">
                      {formatPct(pk.p, locale)} · {t("event.markets.pickHit", { hit: formatPct(tierStat?.hitRate, locale) })}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <PickBadge tier={pk.tier} label={t(`pick.${pk.tier}`)} />
                    {result !== undefined &&
                      (result === pk.outcome ? (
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

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">{t("event.markets.goals")}</div>
          <dl className="space-y-1.5 text-sm">
            {GOAL_MARKETS.filter((id) => markets.probs[id]).map((id) => (
              <div key={id} className="flex justify-between gap-3">
                <dt className="text-slate-400">{marketName(t, locale, id)}</dt>
                <dd className="tabular-nums text-slate-100">
                  {marketOutcome(t, outcomesOf(id)[0])} {formatPct(markets.probs[id][0], locale)} · {marketOutcome(t, outcomesOf(id)[1])}{" "}
                  {formatPct(markets.probs[id][1], locale)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {htft.length > 0 && (
          <div>
            <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">{t("event.markets.htft")}</div>
            <dl className="space-y-1.5 text-sm">
              {htft.map((o) => (
                <div key={o.key} className="flex justify-between gap-3">
                  <dt className="text-slate-400">
                    {marketOutcome(t, o.key)}
                    {markets.outcomes?.htft === o.i && <Check className="ml-1 inline h-3.5 w-3.5 text-emerald-400" />}
                  </dt>
                  <dd className="tabular-nums text-slate-100">{formatPct(o.p, locale)}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>

      {Object.keys(markets.expected).length > 0 && (
        <div className="mt-5">
          <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">{t("event.markets.stats")}</div>
          <Table>
            <thead>
              <tr>
                <th className={th}>{t("event.markets.col.stat")}</th>
                <th className={th}>{home}</th>
                <th className={th}>{away}</th>
                <th className={th}>{t("event.markets.col.total")}</th>
                <th className={th}>{t("event.markets.col.lines")}</th>
              </tr>
            </thead>
            <tbody>
              {STATS.filter((s) => markets.expected[s]).map((s) => {
                const [h, a] = markets.expected[s];
                const lines = Object.keys(markets.probs)
                  .filter((id) => id.startsWith(`${s}_`))
                  .sort((x, y) => Number(x.split("_")[1]) - Number(y.split("_")[1]));
                return (
                  <tr key={s} className={tr}>
                    <td className={`${td} font-medium text-white`}>{familyName(t, s)}</td>
                    <td className={`${td} tabular-nums`}>{formatNum(h, locale, 1)}</td>
                    <td className={`${td} tabular-nums`}>{formatNum(a, locale, 1)}</td>
                    <td className={`${td} tabular-nums font-semibold text-white`}>{formatNum(h + a, locale, 1)}</td>
                    <td className={`${td} text-xs tabular-nums text-slate-300`}>
                      {lines.map((id) => `${formatNum(Number(id.split("_")[1]), locale, 1)}: ${formatPct(markets.probs[id][0], locale, 0)}`).join(" · ")}
                    </td>
                  </tr>
                );
              })}
              {markets.probs.reds_any && (
                <tr className={tr}>
                  <td className={`${td} font-medium text-white`}>{familyName(t, "reds")}</td>
                  <td className={td} colSpan={3} />
                  <td className={`${td} text-xs tabular-nums text-slate-300`}>
                    {marketName(t, locale, "reds_any")}: {formatPct(markets.probs.reds_any[0], locale, 0)}
                  </td>
                </tr>
              )}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  );
}
