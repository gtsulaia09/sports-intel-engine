import Link from "next/link";
import { Card, PageTitle, Table, td, th, tr } from "@/components/ui";
import { compName, reportName } from "@/lib/data/labels";
import { getRatings, getReports } from "@/lib/data/store";
import { formatInt, formatNum } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export default async function RatingsPage({ searchParams }: { searchParams: Promise<{ r?: string; c?: string }> }) {
  const { r, c } = await searchParams;
  const { locale, t } = await getI18n();
  const reports = getReports();
  const all = getRatings();
  const id = reports.find((x) => x.id === r)?.id ?? reports[0]?.id ?? "football";
  const rows = all[id] ?? [];
  const comps = [...new Set(rows.map((x) => x.competitionId))];
  const filtered = (c && comps.includes(c) ? rows.filter((x) => x.competitionId === c) : rows).slice(0, 50);
  const showGames = id !== "football";

  return (
    <div className="space-y-6">
      <PageTitle title={t("ratings.title")} subtitle={t("ratings.subtitle")} />
      <div className="flex flex-wrap gap-2">
        {reports.map((x) => (
          <Link
            key={x.id}
            href={`/ratings?r=${x.id}`}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium",
              x.id === id ? "border-sky-500/40 bg-sky-500/15 text-sky-300" : "border-slate-800 text-slate-300 hover:bg-slate-900",
            )}
          >
            {reportName(t, x.id)}
          </Link>
        ))}
      </div>
      {comps.length > 1 && (
        <div className="flex flex-wrap gap-2 text-xs">
          <Link href={`/ratings?r=${id}`} className={cn("rounded-md border px-2.5 py-1", !c ? "border-sky-500/40 text-sky-300" : "border-slate-800 text-slate-400")}>
            {t("filter.allCompetitions")}
          </Link>
          {comps.map((x) => (
            <Link
              key={x}
              href={`/ratings?r=${id}&c=${x}`}
              className={cn("rounded-md border px-2.5 py-1", c === x ? "border-sky-500/40 text-sky-300" : "border-slate-800 text-slate-400 hover:bg-slate-900")}
            >
              {compName(t, x)}
            </Link>
          ))}
        </div>
      )}
      <Card className="p-0">
        <Table>
          <thead>
            <tr>
              <th className={th}>#</th>
              <th className={th}>{t(id === "tennis" ? "ratings.col.player" : "ratings.col.team")}</th>
              <th className={th}>{t("col.competition")}</th>
              <th className={th}>{t("ratings.col.rating")}</th>
              {showGames && <th className={th}>{t("ratings.col.games")}</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map((row, i) => (
              <tr key={row.id} className={tr}>
                <td className={`${td} tabular-nums text-slate-500`}>{i + 1}</td>
                <td className={`${td} font-medium text-white`}>{row.name}</td>
                <td className={`${td} text-slate-400`}>{compName(t, row.competitionId)}</td>
                <td className={`${td} tabular-nums`}>{formatNum(row.rating, locale, 0)}</td>
                {showGames && <td className={`${td} tabular-nums text-slate-400`}>{formatInt(row.games, locale)}</td>}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <p className="text-xs text-slate-500">{t("ratings.note")}</p>
    </div>
  );
}
