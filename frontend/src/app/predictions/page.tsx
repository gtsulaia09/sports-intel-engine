import { PredictionsFilterClient } from "@/components/PredictionsFilterClient";
import { getEvents } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function PredictionsPage() {
  const events = await getEvents();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Multi-Sport Predictions Hub</h1>
        <p className="text-sm text-slate-400">
          Compare strictly separated <code className="text-sky-300">odds_free</code> vs.{" "}
          <code className="text-sky-300">market_aware</code> probabilities against Shin &amp; multiplicative de-vigged opening lines.
        </p>
      </div>

      <PredictionsFilterClient events={events} />
    </div>
  );
}
