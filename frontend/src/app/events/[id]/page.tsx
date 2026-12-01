import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { EventSimulatorClient } from "@/components/EventSimulatorClient";
import { Badge, Card } from "@/components/ui";
import { getEventById } from "@/lib/queries";
import { sportLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const event = await getEventById(id);
  if (!event) notFound();

  const features = event.sport_features_json as Record<string, unknown>;
  const injuries = (features.injuries as Array<Record<string, unknown>> | undefined) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/predictions"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Predictions
        </Link>
        {event.lock_id && (
          <Badge variant="success">
            <Lock className="h-3 w-3" /> Latest Lock: {event.record_sha256?.slice(0, 14)}...
          </Badge>
        )}
      </div>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{sportLabel(event.sport_id)}</Badge>
          <span className="text-xs text-slate-300">{event.competition_name}</span>
          <Badge variant={event.quality_status === "healthy" ? "success" : "warning"}>
            Quality {event.quality_score}/100 ({event.quality_status})
          </Badge>
        </div>

        <h1 className="text-2xl font-bold text-white">
          {event.home_name} vs {event.away_name}
        </h1>
        <div className="text-xs text-slate-400">
          {event.venue_context} · Scheduled {new Date(event.scheduled_start_utc).toUTCString()} · Elo{" "}
          {event.home_elo} vs {event.away_elo}
        </div>
      </Card>

      {injuries.length > 0 && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold text-white">
            Frozen T-60 Official NBA Injury Snapshot
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {injuries.map((inj, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{String(inj.player)}</span>{" "}
                  <span className="text-slate-400">({String(inj.team)})</span>
                </div>
                <Badge variant={inj.status === "OUT" ? "danger" : "warning"}>
                  {String(inj.status)} · Elo {String(inj.valueImpactElo)}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      <EventSimulatorClient event={event} />
    </div>
  );
}
