import Link from "next/link";
import { ReliabilityChart } from "@/components/ReliabilityChart";
import { Badge, Card, Hint, PageTitle, Stat, Table, td, th, tr } from "@/components/ui";
import { compName, modelDescription, modelName, reportName } from "@/lib/data/labels";
import { getReports } from "@/lib/data/store";
import { verdictOf } from "@/lib/data/verdict";
import { formatInt, formatNum, formatPct, formatSigned } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export default async function ModelsPage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { locale, t } = await getI18n();
  const reports = getReports();
  const report = reports.find((x) => x.id === r) ?? reports[0];
  if (!report) return <p className="text-slate-400">{t("shell.noData")}</p>;

  const champ = report.models.find((m) => m.key === report.champion);
  const base = report.models.find((m) => m.key === "baseline");
  const market = report.models.find((m) => m.key === "market");
  const vb = report.vsBaseline[report.champion];
  const vm = report.vsMarket?.[report.champion];
  const bestLoss = Math.min(...report.models.map((m) => m.logLoss));
  const firstSeason = report.models[0]?.perSeason ?? [];
  const params = Object.entries(report.eloParams);

  return (
    <div className="space-y-6">
      <PageTitle title={t("models.title")} subtitle={t("models.subtitle")} />

      <div className="flex flex-wrap gap-2" role="tablist">
        {reports.map((x) => (
          <Link
            key={x.id}
            href={`/models?r=${x.id}`}
            role="tab"
            aria-selected={x.id === report.id}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium",
              x.id === report.id ? "border-sky-500/40 bg-sky-500/15 text-sky-300" : "border-slate-800 text-slate-300 hover:bg-slate-900",
            )}
          >
            {reportName(t, x.id)}
          </Link>
        ))}
      </div>

      <Card className="border-sky-500/20">
        <h2 className="text-base font-semibold text-white">{t("models.verdict.title")}</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-300">
          <li>
            {t(`models.verdict.baseline.${verdictOf(vb)}` as "models.verdict.baseline.better", {
              model: modelName(t, report.champion),
              diff: formatSigned(vb?.logLossDiff, locale, 4),
              lo: formatSigned(vb?.lo, locale, 4),
              hi: formatSigned(vb?.hi, locale, 4),
            })}
          </li>
          {vm ? (
            <li>
              {t(`models.verdict.market.${verdictOf(vm)}` as "models.verdict.market.better", {
                model: modelName(t, report.champion),
                diff: formatSigned(vm.logLossDiff, locale, 4),
                lo: formatSigned(vm.lo, locale, 4),
                hi: formatSigned(vm.hi, locale, 4),
              })}
            </li>
          ) : (
            <li>{t("models.verdict.nomarket")}</li>
          )}
          <li>{t("models.verdict.calibration", { ece: formatPct(champ?.ece, locale, 2) })}</li>
        </ul>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("col.testMatches")} value={formatInt(report.nMatches, locale)} hint={`${report.testStart} → ${report.testEnd}`} />
        <Stat label={t("models.trainMatches")} value={formatInt(report.trainMatches, locale)} hint={t("models.trainMatches.hint", { date: report.testStart })} />
        <Stat label={t("metric.logLoss")} value={formatNum(champ?.logLoss, locale, 4)} hint={t("models.champion", { model: modelName(t, report.champion) })} />
        <Stat label={t("metric.accuracy")} value={formatPct(champ?.accuracy, locale)} hint={t("models.baselineAcc", { acc: formatPct(base?.accuracy, locale) })} />
      </div>

      <Card>
        <h2 className="mb-1 text-base font-semibold text-white">{t("models.tiers.title")}</h2>
        <p className="mb-3 text-sm text-slate-400">
          {t("models.tiers.subtitle", { from: report.tiers.chosenOn.from, to: report.tiers.chosenOn.to })}
        </p>
        <Table>
          <thead>
            <tr>
              <th className={th}>{t("models.tiers.col.tier")}</th>
              <th className={th}>{t("models.tiers.col.threshold")}</th>
              <th className={th}>{t("models.tiers.col.target")}</th>
              <th className={th}>{t("models.tiers.col.hit")}</th>
              <th className={th}>{t("models.tiers.col.coverage")}</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["strong", t("pick.strong"), `≥ ${formatPct(report.tiers.thresholds.strong, locale)}`, report.tiers.targets.strong],
                [
                  "lean",
                  t("pick.lean"),
                  `${formatPct(report.tiers.thresholds.lean, locale)} – ${formatPct(report.tiers.thresholds.strong, locale)}`,
                  report.tiers.targets.lean,
                ],
                ["none", t("pick.none"), `< ${formatPct(report.tiers.thresholds.lean, locale)}`, null],
                ["picks", t("models.tiers.picks"), `≥ ${formatPct(report.tiers.thresholds.lean, locale)}`, null],
                ["all", t("models.tiers.all"), "—", null],
              ] as const
            ).map(([key, label, range, target]) => {
              const stat = report.tiers.test[key];
              return (
                <tr key={key} className={tr}>
                  <td className={`${td} font-medium text-white`}>{label}</td>
                  <td className={`${td} tabular-nums`}>{range}</td>
                  <td className={`${td} tabular-nums text-slate-400`}>{target === null ? "—" : formatPct(target, locale, 0)}</td>
                  <td className={cn(td, "tabular-nums", key === "strong" && "font-semibold text-emerald-300")}>{formatPct(stat.hitRate, locale)}</td>
                  <td className={`${td} tabular-nums`}>
                    {formatPct(stat.coverage, locale)} <span className="text-xs text-slate-500">({formatInt(stat.n, locale)})</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        <p className="mt-3 text-xs text-slate-500">{t("pick.hint")}</p>
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold text-white">{t("models.table.title")}</h2>
        <Table>
          <thead>
            <tr>
              <th className={th}>{t("col.model")}</th>
              <th className={th}>
                <Hint label={t("metric.logLoss")} explanation={t("hint.logLoss")} />
              </th>
              <th className={th}>
                <Hint label={t("metric.brier")} explanation={t("hint.brier")} />
              </th>
              {report.sport === "football" && (
                <th className={th}>
                  <Hint label={t("metric.rps")} explanation={t("hint.rps")} />
                </th>
              )}
              <th className={th}>{t("metric.accuracy")}</th>
              <th className={th}>
                <Hint label={t("metric.ece")} explanation={t("hint.ece")} />
              </th>
            </tr>
          </thead>
          <tbody>
            {report.models.map((m) => (
              <tr key={m.key} className={tr}>
                <td className={td}>
                  <div className="font-medium text-white">
                    {modelName(t, m.key)}{" "}
                    {m.key === report.champion && <Badge variant="info">{t("badge.champion")}</Badge>}
                  </div>
                  <div className="max-w-sm text-xs text-slate-500">{modelDescription(t, m.key)}</div>
                </td>
                <td className={cn(td, "tabular-nums", m.logLoss === bestLoss && "font-semibold text-emerald-300")}>{formatNum(m.logLoss, locale, 4)}</td>
                <td className={`${td} tabular-nums`}>{formatNum(m.brier, locale, 4)}</td>
                {report.sport === "football" && <td className={`${td} tabular-nums`}>{formatNum(m.rps, locale, 4)}</td>}
                <td className={`${td} tabular-nums`}>{formatPct(m.accuracy, locale)}</td>
                <td className={`${td} tabular-nums`}>{formatPct(m.ece, locale, 2)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="mt-3 text-xs text-slate-500">{t("models.table.note")}</p>
        {report.excluded > 0 && <p className="mt-1 text-xs text-slate-500">{t("models.excluded", { n: report.excluded })}</p>}
      </Card>

      <Card>
        <h2 className="mb-1 text-base font-semibold text-white">{t("models.ci.title")}</h2>
        <p className="mb-3 text-sm text-slate-400">{t("models.ci.subtitle")}</p>
        <Table>
          <thead>
            <tr>
              <th className={th}>{t("col.model")}</th>
              <th className={th}>{t("col.vsBaseline")}</th>
              {report.vsMarket && <th className={th}>{t("col.vsMarket")}</th>}
            </tr>
          </thead>
          <tbody>
            {report.models
              .filter((m) => m.key !== "baseline")
              .map((m) => {
                const b = report.vsBaseline[m.key];
                const mk = report.vsMarket?.[m.key];
                return (
                  <tr key={m.key} className={tr}>
                    <td className={`${td} font-medium text-white`}>{modelName(t, m.key)}</td>
                    <td className={`${td} tabular-nums`}>
                      {formatSigned(b?.logLossDiff, locale, 4)}{" "}
                      <span className="text-xs text-slate-500">
                        [{formatSigned(b?.lo, locale, 4)}; {formatSigned(b?.hi, locale, 4)}]
                      </span>
                    </td>
                    {report.vsMarket && (
                      <td className={`${td} tabular-nums`}>
                        {m.key === "market" ? (
                          "—"
                        ) : (
                          <>
                            {formatSigned(mk?.logLossDiff, locale, 4)}{" "}
                            <span className="text-xs text-slate-500">
                              [{formatSigned(mk?.lo, locale, 4)}; {formatSigned(mk?.hi, locale, 4)}]
                            </span>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {champ && (
          <ReliabilityChart
            title={t("models.reliability.title")}
            caption={t("models.reliability.caption")}
            xLabel={t("models.reliability.x")}
            yLabel={t("models.reliability.y")}
            series={[
              { label: modelName(t, report.champion), color: "#38bdf8", bins: champ.reliability },
              ...(market ? [{ label: modelName(t, "market"), color: "#fbbf24", bins: market.reliability }] : []),
            ]}
          />
        )}
        <Card>
          <h3 className="mb-3 text-sm font-semibold text-white">{t("models.season.title")}</h3>
          <Table>
            <thead>
              <tr>
                <th className={th}>{t("col.season")}</th>
                <th className={th}>{t("col.matches")}</th>
                <th className={th}>{modelName(t, report.champion)}</th>
                <th className={th}>{modelName(t, "baseline")}</th>
                {market && <th className={th}>{modelName(t, "market")}</th>}
              </tr>
            </thead>
            <tbody>
              {(champ?.perSeason ?? firstSeason).map((s) => {
                const b = base?.perSeason.find((x) => x.season === s.season);
                const mk = market?.perSeason.find((x) => x.season === s.season);
                return (
                  <tr key={s.season} className={tr}>
                    <td className={td}>{s.season}</td>
                    <td className={`${td} tabular-nums`}>{formatInt(s.n, locale)}</td>
                    <td className={`${td} tabular-nums`}>{formatNum(s.logLoss, locale, 4)}</td>
                    <td className={`${td} tabular-nums text-slate-400`}>{formatNum(b?.logLoss, locale, 4)}</td>
                    {market && <td className={`${td} tabular-nums text-slate-400`}>{formatNum(mk?.logLoss, locale, 4)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      </div>

      {report.roi && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-white">{t("models.roi.title")}</h2>
          <p className="mb-3 text-sm text-slate-400">{t("models.roi.subtitle")}</p>
          <Table>
            <thead>
              <tr>
                <th className={th}>{t("col.model")}</th>
                <th className={th}>{t("models.roi.threshold")}</th>
                <th className={th}>{t("models.roi.bets")}</th>
                <th className={th}>{t("models.roi.roi")}</th>
              </tr>
            </thead>
            <tbody>
              {report.roi
                .filter((x) => x.bets >= 20)
                .map((x) => (
                  <tr key={`${x.key}-${x.threshold}`} className={tr}>
                    <td className={`${td} font-medium text-white`}>{modelName(t, x.key)}</td>
                    <td className={`${td} tabular-nums`}>{formatPct(x.threshold, locale, 0)}</td>
                    <td className={`${td} tabular-nums`}>{formatInt(x.bets, locale)}</td>
                    <td className={cn(td, "tabular-nums", x.roi < 0 ? "text-rose-300" : "text-emerald-300")}>
                      {formatPct(x.roi, locale)}{" "}
                      <span className="text-xs text-slate-500">
                        [{formatPct(x.lo, locale)}; {formatPct(x.hi, locale)}]
                      </span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </Table>
          <p className="mt-3 text-xs text-slate-500">{t("models.roi.note")}</p>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-sm font-semibold text-white">{t("models.byComp.title")}</h3>
          <Table>
            <thead>
              <tr>
                <th className={th}>{t("col.competition")}</th>
                <th className={th}>{t("col.matches")}</th>
                <th className={th}>{modelName(t, report.champion)}</th>
                <th className={th}>{modelName(t, "baseline")}</th>
              </tr>
            </thead>
            <tbody>
              {report.byCompetition.map((c) => (
                <tr key={c.id} className={tr}>
                  <td className={td}>{compName(t, c.id)}</td>
                  <td className={`${td} tabular-nums`}>{formatInt(c.n, locale)}</td>
                  <td className={`${td} tabular-nums`}>{formatNum(c.logLoss[report.champion], locale, 4)}</td>
                  <td className={`${td} tabular-nums text-slate-400`}>{formatNum(c.logLoss.baseline, locale, 4)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <h3 className="mb-1 text-sm font-semibold text-white">{t("models.params.title")}</h3>
          <p className="mb-3 text-xs text-slate-400">{t("models.params.subtitle", { date: report.testStart })}</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            {params.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-slate-800/60 py-1">
                <dt className="font-mono text-xs text-slate-400">{k}</dt>
                <dd className="tabular-nums text-slate-100">{formatNum(v, locale, 2)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
