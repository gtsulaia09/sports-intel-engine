import { Badge, Card, Hint, PageTitle, Table, td, th, tr } from "@/components/ui";
import { compName, familyName, marketName } from "@/lib/data/labels";
import { getMarkets } from "@/lib/data/store";
import { verdictOf } from "@/lib/data/verdict";
import { formatInt, formatNum, formatPct, formatSigned } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

const FAMILY_ORDER = ["goals", "btts", "htft", "corners", "yellows", "reds", "shots", "shotsOnTarget", "fouls"];

export default async function MarketsPage() {
  const { locale, t } = await getI18n();
  const data = getMarkets();
  if (!data) return <p className="text-slate-400">{t("markets.none")}</p>;
  const ou25 = data.markets.find((m) => m.id === "goals_2.5");
  const targets = data.markets.find((m) => m.tiers)?.tiers?.targets;

  return (
    <div className="space-y-6">
      <PageTitle title={t("markets.title")} subtitle={t("markets.subtitle")} />
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm leading-relaxed text-emerald-100">
        {t("markets.honesty")}
      </div>

      <Card className="p-0">
        <div className="px-5 pt-4 text-xs text-slate-500">{t("markets.window", { from: data.testStart, to: data.testEnd })}</div>
        <Table className="mt-2">
          <thead>
            <tr>
              <th className={th}>{t("markets.col.market")}</th>
              <th className={th}>{t("markets.col.n")}</th>
              <th className={th}>
                <Hint label={t("markets.col.hit")} explanation={t("markets.hit.hint")} />
              </th>
              <th className={th}>{t("markets.col.logLoss")}</th>
              <th className={th}>{t("markets.col.vsBase")}</th>
              <th className={th}>{t("markets.col.strong")}</th>
              <th className={th}>{t("markets.col.mae")}</th>
            </tr>
          </thead>
          <tbody>
            {FAMILY_ORDER.flatMap((family) => data.markets.filter((m) => m.family === family)).map((m) => {
              const v = verdictOf(m.vsBaseline);
              const strong = m.tiers?.test.strong;
              return (
                <tr key={m.id} className={tr}>
                  <td className={`${td} font-medium text-white`}>{marketName(t, locale, m.id)}</td>
                  <td className={`${td} tabular-nums`}>{formatInt(m.n, locale)}</td>
                  <td className={`${td} tabular-nums`}>
                    <span className="font-semibold text-white">{formatPct(m.blend.hitRate, locale)}</span>{" "}
                    <span className="text-xs text-slate-500">
                      ({t("markets.col.base")} {formatPct(m.baseline.hitRate, locale)})
                    </span>
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {formatNum(m.blend.logLoss, locale, 4)} <span className="text-xs text-slate-500">({formatNum(m.baseline.logLoss, locale, 4)})</span>
                  </td>
                  <td className={td}>
                    <div className="tabular-nums text-xs text-slate-400">{formatSigned(m.vsBaseline.logLossDiff, locale, 4)}</div>
                    <Badge variant={v === "better" ? "success" : v === "worse" ? "danger" : "muted"}>{t(`verdict.${v}` as "verdict.better")}</Badge>
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {strong && strong.n > 0 ? (
                      <>
                        <span className="font-semibold text-emerald-300">{formatPct(strong.hitRate, locale)}</span>{" "}
                        <span className="text-xs text-slate-500">({formatPct(strong.coverage, locale, 0)})</span>
                      </>
                    ) : (
                      <span className="text-xs text-slate-600">—</span>
                    )}
                  </td>
                  <td className={`${td} tabular-nums text-xs text-slate-300`}>
                    {m.mae ? t("markets.mae.value", { model: formatNum(m.mae.model, locale, 2), base: formatNum(m.mae.baseline, locale, 2) }) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      {ou25?.closing && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-white">{t("markets.closing.title")}</h2>
          <p className="text-sm leading-relaxed text-slate-300">
            {t("markets.closing.body", {
              n: formatInt(ou25.closing.n, locale),
              model: formatNum(ou25.closing.blendOnSame.logLoss, locale, 4),
              market: formatNum(ou25.closing.logLoss, locale, 4),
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
                <th className={th}>{t("markets.sources.col.leagues")}</th>
              </tr>
            </thead>
            <tbody>
              {FAMILY_ORDER.filter((f) => data.sources[f]).map((family) => {
                const leagues = [...new Set(data.markets.filter((m) => m.family === family).flatMap((m) => m.leagues))].sort();
                return (
                  <tr key={family} className={tr}>
                    <td className={`${td} font-medium text-white`}>{familyName(t, family)}</td>
                    <td className={`${td} font-mono text-xs text-slate-300`}>
                      {data.sources[family].columns.join(", ")}
                      {data.sources[family].benchmark && (
                        <div className="mt-0.5 text-slate-500">
                          {t("markets.sources.col.benchmark")}: {data.sources[family].benchmark?.join(", ")}
                        </div>
                      )}
                    </td>
                    <td className={`${td} text-xs text-slate-400`}>{leagues.map((l) => compName(t, l)).join(", ")}</td>
                  </tr>
                );
              })}
              {data.unavailable.map((u) => (
                <tr key={u} className={tr}>
                  <td className={`${td} font-medium text-slate-400`}>{familyName(t, u)}</td>
                  <td className={cn(td, "text-xs text-amber-300")} colSpan={2}>
                    {t("markets.sources.unavailable")}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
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
