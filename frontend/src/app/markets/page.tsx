import { Badge, Card, Hint, PageTitle, Table, td, th, tr } from "@/components/ui";
import { groupName, ladderTitle, singleTitle, unavailableName } from "@/lib/data/labels";
import { getMarkets } from "@/lib/data/store";
import type { Interval, MarketAcc, TierReport } from "@/lib/data/types";
import { verdictOf } from "@/lib/data/verdict";
import { formatInt, formatNum, formatPct, formatSigned } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

const GROUPS = ["goals", "halves", "handicap", "corners", "cards", "fouls", "shotsOnTarget", "shots"];
const ladderGroup = (stat: string, side: string) =>
  stat === "goals" ? (side === "hcp" ? "handicap" : "goals") : stat === "goals1h" || stat === "goals2h" ? "halves" : stat;

export default async function MarketsPage() {
  const { locale, t } = await getI18n();
  const data = getMarkets();
  if (!data || !data.ladders) return <p className="text-slate-400">{t("markets.none")}</p>;
  const home = t("board.homeTeam");
  const away = t("board.awayTeam");
  const goalsTotal = data.ladders.find((l) => l.id === "goals.total");
  const targets = data.ladders[0]?.tiers.targets;

  const verdictCell = (v: Interval) => {
    const verdict = verdictOf(v);
    return (
      <td className={td}>
        <div className="tabular-nums text-xs text-slate-400">{formatSigned(v.logLossDiff, locale, 4)}</div>
        <Badge variant={verdict === "better" ? "success" : verdict === "worse" ? "danger" : "muted"}>{t(`verdict.${verdict}` as "verdict.better")}</Badge>
      </td>
    );
  };
  const hitCell = (a: MarketAcc) => (
    <td className={`${td} tabular-nums`}>
      <span className="font-semibold text-white">{formatPct(a.hitRate, locale)}</span>{" "}
      <span className="text-xs text-slate-500">
        ({t("markets.col.base")} {formatPct(a.baseHitRate, locale)})
      </span>
    </td>
  );
  const llCell = (a: MarketAcc) => (
    <td className={`${td} tabular-nums`}>
      {formatNum(a.logLoss, locale, 4)} <span className="text-xs text-slate-500">({formatNum(a.baseLogLoss, locale, 4)})</span>
    </td>
  );
  const strongCell = (tiers: TierReport | null) => {
    const s = tiers?.test.strong;
    return (
      <td className={`${td} tabular-nums`}>
        {s && s.n > 0 ? (
          <>
            <span className="font-semibold text-emerald-300">{formatPct(s.hitRate, locale)}</span>{" "}
            <span className="text-xs text-slate-500">({formatPct(s.coverage, locale, 0)})</span>
          </>
        ) : (
          <span className="text-xs text-slate-600">—</span>
        )}
      </td>
    );
  };

  return (
    <div className="space-y-6">
      <PageTitle title={t("markets.title")} subtitle={t("markets.subtitle")} />
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm leading-relaxed text-emerald-100">
        {t("markets.honesty")}
      </div>
      <p className="text-xs text-slate-500">{t("markets.window", { from: data.testStart, to: data.testEnd })}</p>

      {GROUPS.map((g) => {
        const ladders = data.ladders.filter((l) => ladderGroup(l.stat, l.side) === g);
        const singles = data.singles.filter((s) => s.group === g);
        if (ladders.length + singles.length === 0) return null;
        return (
          <Card key={g} className="p-0">
            <h2 className="px-5 pt-4 text-base font-semibold text-white">{groupName(t, g)}</h2>
            <Table className="mt-2">
              <thead>
                <tr>
                  <th className={th}>{t("markets.col.market")}</th>
                  <th className={th}>{t("markets.col.n")}</th>
                  <th className={th}>
                    <Hint label={t("markets.col.main")} explanation={t("markets.main.hint")} />
                  </th>
                  <th className={th}>{t("markets.col.logLoss")}</th>
                  <th className={th}>{t("markets.col.vsBase")}</th>
                  <th className={th}>{t("markets.col.strong")}</th>
                  <th className={th}>{t("markets.col.mae")}</th>
                </tr>
              </thead>
              <tbody>
                {ladders.map((l) => (
                  <tr key={l.id} className={tr}>
                    <td className={`${td} font-medium text-white`}>
                      {ladderTitle(t, l, home, away)}
                      <div className="text-xs font-normal text-slate-500">
                        {formatNum(l.lines[0].line, locale, 1)} … {formatNum(l.lines[l.lines.length - 1].line, locale, 1)}
                      </div>
                    </td>
                    <td className={`${td} tabular-nums`}>{formatInt(l.main.n, locale)}</td>
                    {hitCell(l.main)}
                    {llCell(l.all)}
                    {verdictCell(l.vsBaseline)}
                    {strongCell(l.tiers)}
                    <td className={`${td} tabular-nums text-xs text-slate-300`}>
                      {l.mae ? t("markets.mae.value", { model: formatNum(l.mae.model, locale, 2), base: formatNum(l.mae.baseline, locale, 2) }) : "—"}
                    </td>
                  </tr>
                ))}
                {singles.map((s) => (
                  <tr key={s.id} className={tr}>
                    <td className={`${td} font-medium text-white`}>{singleTitle(t, locale, s.id, home, away)}</td>
                    <td className={`${td} tabular-nums`}>{formatInt(s.summary.n, locale)}</td>
                    {hitCell(s.summary)}
                    {llCell(s.summary)}
                    {verdictCell(s.vsBaseline)}
                    {strongCell(s.tiers)}
                    <td className={`${td} text-xs text-slate-600`}>—</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        );
      })}

      {goalsTotal?.closing && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-white">{t("markets.closing.title")}</h2>
          <p className="text-sm leading-relaxed text-slate-300">
            {t("markets.closing.body", {
              n: formatInt(goalsTotal.closing.n, locale),
              model: formatNum(goalsTotal.closing.blendLogLoss, locale, 4),
              market: formatNum(goalsTotal.closing.logLoss, locale, 4),
            })}
          </p>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-0">
          <h2 className="px-5 pt-4 text-base font-semibold text-white">{t("markets.sources.title")}</h2>
          <Table className="mt-2">
            <thead>
              <tr>
                <th className={th}>{t("markets.sources.col.family")}</th>
                <th className={th}>{t("markets.sources.col.columns")}</th>
              </tr>
            </thead>
            <tbody>
              {GROUPS.filter((g) => data.sources[g]).map((g) => (
                <tr key={g} className={tr}>
                  <td className={`${td} font-medium text-white`}>{groupName(t, g)}</td>
                  <td className={`${td} font-mono text-xs text-slate-300`}>
                    {data.sources[g].columns.join(", ")}
                    {data.sources[g].benchmark && (
                      <div className="mt-0.5 text-slate-500">
                        {t("markets.sources.col.benchmark")}: {data.sources[g].benchmark?.join(", ")}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="px-5 pb-4 pt-3">
            <h3 className="mb-1.5 text-sm font-semibold text-amber-300">{t("markets.unavailable.title")}</h3>
            <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-400">
              {data.unavailable.map((u) => (
                <li key={u}>{unavailableName(t, u)}</li>
              ))}
            </ul>
          </div>
        </Card>
        <Card>
          <h2 className="mb-2 text-base font-semibold text-white">{t("markets.method.title")}</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-300">
            <li>{t("markets.method.1")}</li>
            <li>{t("markets.method.2")}</li>
            <li>{t("markets.method.3")}</li>
            <li>
              {t("markets.method.4", {
                strong: formatPct(targets?.strong, locale, 0),
                lean: formatPct(targets?.lean, locale, 0),
              })}
            </li>
          </ol>
        </Card>
      </div>
    </div>
  );
}
