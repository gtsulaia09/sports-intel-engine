import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProbBar } from "@/components/ProbBar";
import { LocalTime } from "@/components/LocalTime";
import { PickBadge } from "@/components/PickBadge";
import { Badge, Card, PageTitle, Stat, Table, td, th, tr } from "@/components/ui";
import { getEvents, getLedger, getMeta, getReports } from "@/lib/data/store";
import { compName, modelName, reportName } from "@/lib/data/labels";
import { verdictOf } from "@/lib/data/verdict";
import { formatInt, formatNum, formatPct, formatSigned } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export default async function DashboardPage() {
  const { locale, t } = await getI18n();
  const reports = getReports();
  const events = getEvents();
  const ledger = getLedger();
  const meta = getMeta();
  const upcoming = events.filter((e) => e.status === "upcoming");
  const next = upcoming.slice(0, 8);
  const totalTest = reports.reduce((s, r) => s + r.nMatches, 0);
  const settled = ledger.filter((e) => e.settlement).length;

  return (
    <div className="space-y-6">
      <PageTitle title={t("dash.title")} subtitle={t("dash.subtitle")} />

      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm leading-relaxed text-emerald-100">
        <strong>{t("dash.honesty.title")}</strong> {t("dash.honesty.body")}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("dash.stat.backtest")} value={formatInt(totalTest, locale)} hint={t("dash.stat.backtest.hint")} />
        <Stat label={t("dash.stat.upcoming")} value={formatInt(upcoming.length, locale)} hint={t("dash.stat.upcoming.hint")} />
        <Stat
          label={t("dash.stat.ledger")}
          value={`${formatInt(ledger.length, locale)} / ${formatInt(settled, locale)}`}
          hint={t("dash.stat.ledger.hint")}
        />
        <Stat label={t("dash.stat.sources")} value={formatInt(meta.sources.length, locale)} hint={t("dash.stat.sources.hint")} />
      </div>

      <Card>
        <h2 className="text-base font-semibold text-white">{t("dash.scoreboard.title")}</h2>
        <p className="mb-3 mt-1 text-sm text-slate-400">{t("dash.scoreboard.subtitle")}</p>
        <Table>
          <thead>
            <tr>
              <th className={th}>{t("col.sport")}</th>
              <th className={th}>{t("col.model")}</th>
              <th className={th}>{t("col.testMatches")}</th>
              <th className={th}>{t("metric.logLoss")}</th>
              <th className={th}>{t("metric.accuracy")}</th>
              <th className={th}>{t("dash.col.strong")}</th>
              <th className={th}>{t("col.vsBaseline")}</th>
              <th className={th}>{t("col.vsMarket")}</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => {
              const champ = r.models.find((m) => m.key === r.champion);
              const vb = r.vsBaseline[r.champion];
              const vm = r.vsMarket?.[r.champion];
              const vbVerdict = verdictOf(vb);
              const vmVerdict = verdictOf(vm);
              return (
                <tr key={r.id} className={tr}>
                  <td className={`${td} font-medium text-white`}>
                    <Link href={`/models?r=${r.id}`} className="hover:text-sky-300">
                      {reportName(t, r.id)}
                    </Link>
                  </td>
                  <td className={td}>{modelName(t, r.champion)}</td>
                  <td className={`${td} tabular-nums`}>{formatInt(r.nMatches, locale)}</td>
                  <td className={`${td} tabular-nums`}>{formatNum(champ?.logLoss, locale, 4)}</td>
                  <td className={`${td} tabular-nums`}>{formatPct(champ?.accuracy, locale)}</td>
                  <td className={`${td} tabular-nums`}>
                    <div className="font-semibold text-emerald-300">{formatPct(r.tiers.test.strong.hitRate, locale)}</div>
                    <div className="text-xs text-slate-500">
                      {t("dash.col.strong.hint")}: {formatPct(r.tiers.test.strong.coverage, locale, 0)}
                    </div>
                  </td>
                  <td className={td}>
                    <div className="tabular-nums">{formatSigned(vb?.logLossDiff, locale, 4)}</div>
                    <Badge variant={vbVerdict === "better" ? "success" : vbVerdict === "worse" ? "danger" : "muted"}>
                      {t(`verdict.${vbVerdict}` as "verdict.better")}
                    </Badge>
                  </td>
                  <td className={td}>
                    {vm ? (
                      <>
                        <div className="tabular-nums">{formatSigned(vm.logLossDiff, locale, 4)}</div>
                        <Badge variant={vmVerdict === "better" ? "success" : vmVerdict === "worse" ? "warning" : "muted"}>
                          {t(`verdict.${vmVerdict}` as "verdict.better")}
                        </Badge>
                      </>
                    ) : (
                      <span className="text-xs text-slate-500">{t("market.none")}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        <p className="mt-3 text-xs text-slate-500">{t("dash.scoreboard.note")}</p>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">{t("dash.next.title")}</h2>
          <Link href="/predictions" className="inline-flex items-center gap-1 text-sm text-sky-300 hover:text-sky-200">
            {t("dash.next.all")} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {next.length === 0 ? (
          <p className="text-sm text-slate-400">{t("empty.upcoming")}</p>
        ) : (
          <ul className="divide-y divide-slate-800/80">
            {next.map((e) => (
              <li key={e.id}>
                <Link href={`/events/${e.id}`} className="grid grid-cols-1 gap-2 py-3 hover:bg-slate-800/30 sm:grid-cols-[150px_1fr_220px] sm:items-center sm:gap-4 sm:px-2">
                  <div className="text-xs text-slate-400">
                    <LocalTime iso={e.startUtc} />
                    <div className="text-slate-500">{compName(t, e.competitionId)}</div>
                  </div>
                  <div className="text-sm font-medium text-white">
                    {e.home} <span className="text-slate-500">—</span> {e.away}
                    <div className="mt-1">
                      <PickBadge
                        tier={e.pick.tier}
                        label={t(`pick.${e.pick.tier}` as "pick.strong")}
                        detail={
                          e.pick.tier === "none"
                            ? undefined
                            : `${(e.sport === "football" ? [e.home, t("outcome.draw"), e.away] : [e.home, e.away])[e.pick.outcome]} · ${formatPct(e.pick.p, locale, 0)}`
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <ProbBar probs={e.probs} />
                    <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-400">
                      {e.probs.map((p, i) => (
                        <span key={i}>{formatPct(p, locale, 0)}</span>
                      ))}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
