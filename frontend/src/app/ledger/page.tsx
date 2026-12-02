import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { LocalTime } from "@/components/LocalTime";
import { Badge, Card, Hint, PageTitle, Stat, Table, td, th, tr } from "@/components/ui";
import { compName, modelName } from "@/lib/data/labels";
import { verifyLedger } from "@/lib/data/ledger-verify";
import { getLedger } from "@/lib/data/store";
import { formatInt, formatNum, formatPct, formatSigned } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export default async function LedgerPage() {
  const { locale, t } = await getI18n();
  const ledger = getLedger();
  const check = verifyLedger(ledger);
  const settled = ledger.filter((e) => e.settlement);
  const hits = settled.filter((e) => e.probs.indexOf(Math.max(...e.probs)) === e.settlement?.outcome).length;
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const ll = avg(settled.map((e) => e.settlement?.logLoss ?? 0));
  const withMarket = settled.filter((e) => e.settlement?.marketLogLoss != null);
  const llModel = avg(withMarket.map((e) => e.settlement?.logLoss ?? 0));
  const llMarket = avg(withMarket.map((e) => e.settlement?.marketLogLoss ?? 0));
  const clv = avg(settled.map((e) => e.settlement?.clv).filter((x): x is number => typeof x === "number"));
  const rows = [...ledger].reverse().slice(0, 200);

  return (
    <div className="space-y-6">
      <PageTitle title={t("ledger.title")} subtitle={t("ledger.subtitle")} />

      <Card className="flex flex-wrap items-center gap-3">
        {check.ok ? <CheckCircle2 className="h-5 w-5 text-emerald-400" /> : <XCircle className="h-5 w-5 text-rose-400" />}
        <div className="text-sm">
          <div className="font-semibold text-white">{t(check.ok ? "ledger.chain.ok" : "ledger.chain.broken", { seq: check.brokenAt ?? 0 })}</div>
          <div className="text-slate-400">{t("ledger.chain.body")}</div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("ledger.stat.locked")} value={formatInt(ledger.length, locale)} />
        <Stat label={t("ledger.stat.settled")} value={formatInt(settled.length, locale)} />
        <Stat
          label={t("ledger.stat.hit")}
          value={settled.length ? formatPct(hits / settled.length, locale) : "—"}
          hint={t("ledger.stat.hit.hint")}
        />
        <Stat
          label={t("metric.logLoss")}
          value={ll === null ? "—" : formatNum(ll, locale, 4)}
          hint={
            llMarket !== null && llModel !== null
              ? t("ledger.stat.vsMarket", { model: formatNum(llModel, locale, 4), market: formatNum(llMarket, locale, 4) })
              : t("ledger.stat.waiting")
          }
        />
      </div>
      {clv !== null && (
        <p className="text-sm text-slate-400">
          <Hint label={t("ledger.clv")} explanation={t("ledger.clv.hint")} />: {formatSigned(clv * 100, locale, 2)} {t("unit.pp")}
        </p>
      )}

      <Card className="p-0">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-slate-400">{t("ledger.empty")}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th className={th}>#</th>
                <th className={th}>{t("col.match")}</th>
                <th className={th}>{t("ledger.col.lockedAt")}</th>
                <th className={th}>{t("col.model")}</th>
                <th className={th}>{t("ledger.col.probs")}</th>
                <th className={th}>{t("col.result")}</th>
                <th className={th}>SHA-256</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const pick = e.probs.indexOf(Math.max(...e.probs));
                return (
                  <tr key={e.seq} className={tr}>
                    <td className={`${td} tabular-nums text-slate-500`}>{e.seq}</td>
                    <td className={td}>
                      <Link href={`/events/${e.eventId}`} className="font-medium text-white hover:text-sky-300">
                        {e.home} — {e.away}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {compName(t, e.competitionId)} · <LocalTime iso={e.startUtc} />
                      </div>
                    </td>
                    <td className={`${td} whitespace-nowrap text-xs text-slate-400`}>
                      <LocalTime iso={e.lockedAtUtc} />
                    </td>
                    <td className={`${td} text-slate-300`}>{modelName(t, e.model)}</td>
                    <td className={`${td} whitespace-nowrap text-xs tabular-nums text-slate-300`}>
                      {e.probs.map((p) => formatPct(p, locale, 0)).join(" / ")}
                    </td>
                    <td className={td}>
                      {e.settlement ? (
                        <Badge variant={e.settlement.outcome === pick ? "success" : "danger"}>
                          {e.settlement.homeScore}:{e.settlement.awayScore}
                        </Badge>
                      ) : (
                        <Badge variant="muted">{t("status.pending")}</Badge>
                      )}
                    </td>
                    <td className={`${td} font-mono text-xs text-slate-500`} title={e.hash}>
                      {e.hash.slice(0, 12)}…
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="text-xs leading-relaxed text-slate-500">{t("ledger.note")}</p>
    </div>
  );
}
