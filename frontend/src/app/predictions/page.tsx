import { EventsExplorer, type ExplorerRow } from "@/components/EventsExplorer";
import { PageTitle } from "@/components/ui";
import { compName } from "@/lib/data/labels";
import { getEvents } from "@/lib/data/store";
import { getI18n } from "@/lib/i18n/server";

export default async function PredictionsPage() {
  const { t } = await getI18n();
  const events = getEvents();
  const rows: ExplorerRow[] = events.map((e) => ({
    id: e.id,
    sport: e.sport,
    comp: e.competitionId,
    start: e.startUtc,
    home: e.home,
    away: e.away,
    status: e.status,
    probs: e.probs,
    market: e.market?.probs ?? null,
    pick: e.pick,
    result: e.result ?? null,
  }));
  const compLabels = Object.fromEntries([...new Set(events.map((e) => e.competitionId))].map((id) => [id, compName(t, id)]));
  return (
    <div className="space-y-6">
      <PageTitle title={t("pred.title")} subtitle={t("pred.subtitle")} />
      <EventsExplorer rows={rows} compLabels={compLabels} />
      <p className="text-xs text-slate-500">{t("pred.note")}</p>
    </div>
  );
}
