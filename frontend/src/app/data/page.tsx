import { ExternalLink } from "lucide-react";
import { Card, PageTitle, Table, td, th, tr } from "@/components/ui";
import { getMeta } from "@/lib/data/store";
import { formatDateTime, formatInt } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/messages/en";

const LIMITS: MessageKey[] = ["data.limit.1", "data.limit.2", "data.limit.3", "data.limit.4", "data.limit.5", "data.limit.6", "data.limit.7"];
const METHOD: MessageKey[] = ["data.method.1", "data.method.2", "data.method.3", "data.method.4", "data.method.5", "data.method.6"];

export default async function DataPage() {
  const { locale, t } = await getI18n();
  const meta = getMeta();
  return (
    <div className="space-y-6">
      <PageTitle title={t("data.title")} subtitle={t("data.subtitle")} />
      <Card className="p-0">
        <Table>
          <thead>
            <tr>
              <th className={th}>{t("data.col.source")}</th>
              <th className={th}>{t("col.sport")}</th>
              <th className={th}>{t("data.col.rows")}</th>
              <th className={th}>{t("data.col.range")}</th>
              <th className={th}>{t("data.col.upcoming")}</th>
              <th className={th}>{t("data.col.fetched")}</th>
            </tr>
          </thead>
          <tbody>
            {meta.sources.map((s) => (
              <tr key={s.id} className={tr}>
                <td className={td}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-white hover:text-sky-300">
                    {s.name} <ExternalLink className="h-3 w-3" />
                  </a>
                </td>
                <td className={`${td} text-slate-400`}>{t(`sport.${s.sport}` as MessageKey)}</td>
                <td className={`${td} tabular-nums`}>{formatInt(s.rows, locale)}</td>
                <td className={`${td} whitespace-nowrap text-xs tabular-nums text-slate-400`}>
                  {s.firstDate} → {s.lastDate}
                </td>
                <td className={`${td} tabular-nums`}>{formatInt(s.upcoming, locale)}</td>
                <td className={`${td} whitespace-nowrap text-xs text-slate-400`}>{formatDateTime(s.fetchedAt, locale)} UTC</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 text-base font-semibold text-white">{t("data.method.title")}</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-300">
            {METHOD.map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ol>
        </Card>
        <Card>
          <h2 className="mb-2 text-base font-semibold text-white">{t("data.limit.title")}</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-300">
            {LIMITS.map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 text-base font-semibold text-white">{t("data.refresh.title")}</h2>
        <p className="text-sm leading-relaxed text-slate-300">{t("data.refresh.body")}</p>
        <pre className="mt-3 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-300">
          cd frontend{"\n"}npm install{"\n"}npm run data:refresh
        </pre>
        <p className="mt-3 text-xs text-slate-500">{t("data.free")}</p>
      </Card>
    </div>
  );
}
