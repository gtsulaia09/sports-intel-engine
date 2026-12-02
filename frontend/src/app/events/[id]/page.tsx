import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { LocalTime } from "@/components/LocalTime";
import { MarketBoard, type TierHits } from "@/components/MarketBoard";
import { PickBadge } from "@/components/PickBadge";
import { ProbBar } from "@/components/ProbBar";
import { WhatIfPanel } from "@/components/WhatIfPanel";
import { Badge, Card, Hint, PageTitle, Table, td, th, tr } from "@/components/ui";
import { compName, modelName, outcomeLabels, reportName } from "@/lib/data/labels";
import { getEvent, getLedger, getMarkets, getReports } from "@/lib/data/store";
import { formatDateTime, formatNum, formatOdds, formatPct, formatSigned } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getEvent(decodeURIComponent(id));
  if (!event) notFound();
  const { locale, t } = await getI18n();
  const labels = outcomeLabels(t, event);
  const reports = getReports();
  const report = reports.find((r) => (event.sport === "football" ? r.id === "football" : event.sport === "tennis" ? r.id === "tennis" : r.id === (event.competitionId === "NBA" ? "nba" : "euroleague")));
  const ledgerEntry = getLedger().find((l) => l.eventId === event.id);
  const pick = event.pick.outcome;
  const ctx = event.context;
  const modelOrder = ["baseline", "elo", "poisson", "logistic", "ensemble", "market_pre", "market", "blend"].filter((k) => event.modelProbs[k]);
  const sideNames = event.sport === "football" ? [event.home, t("outcome.draw"), event.away] : [event.home, event.away];
  const tierStat = report?.tiers.test[event.pick.tier];
  const marketsFile = event.sport === "football" ? getMarkets() : null;
  const tierHits: Record<string, TierHits> = {};
  for (const m of [...(marketsFile?.ladders ?? []), ...(marketsFile?.singles ?? [])]) {
    const tiers = m.tiers;
    if (!tiers) continue;
    tierHits[m.id] = {
      strong: tiers.test.strong.n > 0 ? tiers.test.strong.hitRate : null,
      lean: tiers.test.lean.n > 0 ? tiers.test.lean.hitRate : null,
    };
  }
  const isUpcoming = event.status === "upcoming";
  const eloProbs = event.modelProbs.elo;

  return (
    <div className="space-y-6">
      <Link href="/predictions" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-sky-300">
        <ArrowLeft className="h-3.5 w-3.5" /> {t("event.back")}
      </Link>

      <PageTitle title={`${event.home} — ${event.away}`} subtitle={`${compName(t, event.competitionId)} · ${event.season}${ctx.tournament ? ` · ${ctx.tournament}` : ""}`}>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          <LocalTime iso={event.startUtc} />
          <Badge variant={isUpcoming ? "info" : "muted"}>{t(isUpcoming ? "status.upcoming" : "status.finished")}</Badge>
          {ctx.surface && <Badge variant="default">{t(`surface.${ctx.surface}` as "surface.hard")}</Badge>}
        </div>
      </PageTitle>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">{t("event.forecast")}</h2>
            <span className="text-xs text-slate-500">
              {t("event.champion", { model: report ? modelName(t, report.champion) : "" })}
            </span>
          </div>
          <div className="mt-4">
            <ProbBar probs={event.probs} className="h-4" />
            <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${event.probs.length}, minmax(0, 1fr))` }}>
              {event.probs.map((p, i) => (
                <div key={i} className={i === pick ? "rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5" : "p-2.5"}>
                  <div className="text-xs text-slate-400">{labels[i]}</div>
                  <div className="text-2xl font-semibold tabular-nums text-white">{formatPct(p, locale)}</div>
                  <div className="text-xs tabular-nums text-slate-500">
                    <Hint label={`${t("event.fairOdds")} ${formatOdds(1 / p, locale)}`} explanation={t("event.fairOdds.hint")} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-sm">
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("event.verdict")}</span>
              <PickBadge tier={event.pick.tier} label={t(`pick.${event.pick.tier}` as "pick.strong")} />
            </div>
            <p className="leading-relaxed text-slate-300">
              {t(`event.verdict.${event.pick.tier}` as "event.verdict.strong", {
                outcome: sideNames[pick],
                p: formatPct(event.pick.p, locale),
                hit: formatPct(tierStat?.hitRate, locale),
                n: tierStat?.n ?? 0,
              })}
            </p>
            {event.result && event.pick.tier !== "none" && (
              <p className={event.result.outcome === pick ? "mt-1 text-emerald-300" : "mt-1 text-rose-300"}>
                {t(event.result.outcome === pick ? "event.verdict.result.hit" : "event.verdict.result.miss")}
              </p>
            )}
          </div>
          {event.result && (
            <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-sm">
              <span className="text-slate-400">{t("event.finalResult")}: </span>
              <strong className="text-white">
                {event.sport === "tennis"
                  ? t(event.result.outcome === 0 ? "outcome.player1" : "outcome.player2")
                  : `${event.result.homeScore}:${event.result.awayScore}`}
              </strong>{" "}
              <span className="text-slate-400">
                · {t("event.assigned", { p: formatPct(event.probs[event.result.outcome], locale) })}
              </span>
              {event.retrospective && <p className="mt-1 text-xs text-slate-500">{t("event.retrospective")}</p>}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-semibold text-white">{t("event.context")}</h2>
          <dl className="space-y-2 text-sm">
            {ctx.ratingHome !== null && ctx.ratingAway !== null && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">{t("event.rating")}</dt>
                <dd className="tabular-nums text-slate-100">
                  {formatNum(ctx.ratingHome, locale, 0)} / {formatNum(ctx.ratingAway, locale, 0)}
                </dd>
              </div>
            )}
            {ctx.restHome !== null && ctx.restAway !== null && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">{t("event.rest")}</dt>
                <dd className="tabular-nums text-slate-100">
                  {ctx.restHome} / {ctx.restAway}
                </dd>
              </div>
            )}
            {ctx.formHome !== null && ctx.formAway !== null && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">{t(event.sport === "football" ? "event.form.points" : "event.form.margin")}</dt>
                <dd className="tabular-nums text-slate-100">
                  {formatNum(ctx.formHome, locale, event.sport === "football" ? 0 : 1)} / {formatNum(ctx.formAway, locale, event.sport === "football" ? 0 : 1)}
                </dd>
              </div>
            )}
            {ctx.expectedGoals && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">{t("event.xg")}</dt>
                <dd className="tabular-nums text-slate-100">
                  {formatNum(ctx.expectedGoals.home, locale, 2)} / {formatNum(ctx.expectedGoals.away, locale, 2)}
                </dd>
              </div>
            )}
            {ctx.btts !== undefined && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">{t("event.btts")}</dt>
                <dd className="tabular-nums text-slate-100">{formatPct(ctx.btts, locale)}</dd>
              </div>
            )}
            {ctx.over25 !== undefined && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">{t("event.over25")}</dt>
                <dd className="tabular-nums text-slate-100">{formatPct(ctx.over25, locale)}</dd>
              </div>
            )}
          </dl>
          {ctx.topScores && (
            <div className="mt-4">
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">{t("event.topScores")}</div>
              <div className="flex flex-wrap gap-1.5">
                {ctx.topScores.map((s) => (
                  <Badge key={`${s.home}-${s.away}`} variant="muted" className="tabular-nums">
                    {s.home}:{s.away} · {formatPct(s.p, locale)}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {ctx.markets && marketsFile && (
        <MarketBoard
          markets={ctx.markets}
          ladderDefs={marketsFile.ladderDefs}
          singleDefs={marketsFile.singleDefs}
          tierHits={tierHits}
          home={event.home}
          away={event.away}
          matchProbs={event.probs}
        />
      )}

      <Card>
        <h2 className="mb-3 text-base font-semibold text-white">{t("event.models")}</h2>
        <Table>
          <thead>
            <tr>
              <th className={th}>{t("col.model")}</th>
              {labels.map((l) => (
                <th key={l} className={th}>
                  {l}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modelOrder.map((k) => (
              <tr key={k} className={tr}>
                <td className={`${td} font-medium text-white`}>
                  {modelName(t, k)} {report?.champion === k && <Badge variant="info">{t("badge.champion")}</Badge>}
                </td>
                {event.modelProbs[k].map((p, i) => (
                  <td key={i} className={`${td} tabular-nums`}>
                    {formatPct(p, locale)}
                  </td>
                ))}
              </tr>
            ))}
            {event.market && (
              <tr className={tr}>
                <td className={`${td} text-slate-400`}>{t(event.market.kind === "opening" ? "event.odds.opening" : "event.odds.closing")}</td>
                {event.market.odds.map((o, i) => (
                  <td key={i} className={`${td} tabular-nums text-slate-400`}>
                    {formatOdds(o, locale)}
                  </td>
                ))}
              </tr>
            )}
            {event.market && (
              <tr className={tr}>
                <td className={`${td} text-slate-400`}>{t("event.gap")}</td>
                {event.probs.map((p, i) => (
                  <td key={i} className={`${td} tabular-nums ${p - (event.market?.probs[i] ?? p) > 0 ? "text-emerald-300" : "text-rose-300"}`}>
                    {formatSigned((p - (event.market?.probs[i] ?? p)) * 100, locale, 1)} {t("unit.pp")}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </Table>
        {event.market && (
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            {t("event.market.note", { overround: formatPct(event.market.overround, locale, 1) })}
          </p>
        )}
        {!event.market && <p className="mt-3 text-xs text-slate-500">{t("event.nomarket")}</p>}
      </Card>

      {isUpcoming && ctx.ratingHome !== null && ctx.ratingAway !== null && eloProbs && report && (
        <WhatIfPanel
          sport={event.sport}
          home={event.home}
          away={event.away}
          ratingHome={ctx.ratingHome}
          ratingAway={ctx.ratingAway}
          eloProbs={eloProbs}
          eloParams={report.eloParams}
          labels={labels}
        />
      )}

      <Card>
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-emerald-400" />
          <h2 className="text-base font-semibold text-white">{t("event.ledger.title")}</h2>
        </div>
        {ledgerEntry ? (
          <div className="mt-2 space-y-1 text-sm text-slate-300">
            <p>
              {t("event.ledger.locked", { when: formatDateTime(ledgerEntry.lockedAtUtc, locale) })}
            </p>
            <p className="break-all font-mono text-xs text-slate-500">SHA-256: {ledgerEntry.hash}</p>
            <Link href="/ledger" className="text-sky-300 hover:text-sky-200">
              {t("event.ledger.open")}
            </Link>
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-400">{t(isUpcoming ? "event.ledger.pending" : "event.ledger.notLocked")}</p>
        )}
        {report && <p className="mt-3 text-xs text-slate-500">{t("event.source", { report: reportName(t, report.id) })}</p>}
      </Card>
    </div>
  );
}
