import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, ShieldAlert } from "lucide-react";
import { Badge, Card, MetricHint } from "@/components/ui";
import { getEvents, getLedger, getModels, getSportsAndCompetitions } from "@/lib/queries";
import { numFmt, pct, sportLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [{ sports, competitions }, events, models, ledger] = await Promise.all([
    getSportsAndCompetitions(),
    getEvents(),
    getModels(),
    getLedger(),
  ]);

  const activeSports = sports.filter((s) => s.status === "active");
  const upcoming = events.filter((e) => e.status === "scheduled");
  const champions = models.filter((m) => m.is_champion);
  const settled = ledger.filter((l) => l.brier_score !== null);
  const avgBrier =
    settled.length > 0
      ? settled.reduce((s, r) => s + Number(r.brier_score ?? 0), 0) / settled.length
      : 0;
  const degradedComps = competitions.filter((c) => c.quality_status !== "healthy");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Multi-Sport Forecasting Command Center
          </h1>
          <p className="text-sm text-slate-400">
            Calibrated probability modeling, pre-kickoff immutable SHA-256 locks, and Pinnacle CLV benchmarking across 5 core sports.
          </p>
        </div>
        <Link
          href="/predictions"
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          Explore Upcoming Slate <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="text-xs text-slate-400">Active Calibrated Sports</div>
          <div className="mt-1 text-2xl font-bold text-white">{activeSports.length}</div>
          <div className="mt-1 text-xs text-emerald-300">Football, NBA, EuroLeague, ATP, WTA</div>
        </Card>
        <Card>
          <div className="text-xs text-slate-400">Upcoming Fixtures Ready</div>
          <div className="mt-1 text-2xl font-bold text-white">{upcoming.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            {upcoming.filter((u) => u.lock_id).length} already SHA-256 locked
          </div>
        </Card>
        <Card>
          <div className="text-xs text-slate-400">
            <MetricHint
              label="Settled Ledger Brier"
              explanation="Mean squared probability error (0 is perfect, 0.25 is 50/50 coin-flip). Computed strictly from immutable pre-kickoff locks."
            />
          </div>
          <div className="mt-1 text-2xl font-bold text-white">{numFmt(avgBrier, 4)}</div>
          <div className="mt-1 text-xs text-slate-400">{settled.length} verified pre-match locks</div>
        </Card>
        <Card>
          <div className="text-xs text-slate-400">Data Quality Gate Alerts</div>
          <div className="mt-1 text-2xl font-bold text-white">{degradedComps.length}</div>
          <div className="mt-1 text-xs text-amber-300">
            {degradedComps.length > 0
              ? `${degradedComps[0].name} using Tier-3 shrinkage`
              : "All competitions healthy"}
          </div>
        </Card>
      </div>

      {/* Sport Champions Overview */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Active Sport Champions (Walk-Forward Selected)</h2>
          <Link href="/models" className="text-xs text-sky-400 hover:underline">
            View ablations &amp; bootstrap CIs &rarr;
          </Link>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {champions.map((m) => (
            <Card key={m.id} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Badge variant="info">{sportLabel(m.sport_id)}</Badge>
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3" /> {m.version_tag}
                </Badge>
              </div>
              <div className="text-sm font-semibold text-white">{m.model_family}</div>
              <div className="text-xs text-slate-400">{m.competition_scope}</div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-950/70 p-2.5 text-xs">
                <div>
                  <div className="text-slate-500">Brier</div>
                  <div className="font-semibold text-white">{numFmt(m.brier_score, 4)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Log Loss</div>
                  <div className="font-semibold text-white">{numFmt(m.log_loss, 4)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Calibrator</div>
                  <div className="font-semibold text-sky-300">{m.calibrator_name}</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Upcoming Highlighted Fixtures */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Next Pre-Match Slate</h2>
          <Link href="/ledger" className="text-xs text-sky-400 hover:underline">
            Inspect SHA-256 ledger &rarr;
          </Link>
        </div>
        <div className="grid gap-3">
          {upcoming.slice(0, 5).map((ev) => {
            const comp = ((ev.sport_features_json as Record<string, unknown>).computed ??
              {}) as Record<string, number>;
            const pHome = Number(comp.pHome ?? comp.pSymmetricA ?? 0.5);
            const pAway = Number(comp.pAway ?? comp.pSymmetricB ?? 0.5);
            return (
              <Card key={ev.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info">{sportLabel(ev.sport_id)}</Badge>
                    <span className="text-xs text-slate-400">{ev.competition_name}</span>
                    {ev.quality_status !== "healthy" && (
                      <Badge variant="warning">
                        <ShieldAlert className="h-3 w-3" /> Caution: Shrinkage
                      </Badge>
                    )}
                    {ev.lock_id && (
                      <Badge variant="success">
                        <Lock className="h-3 w-3" /> Locked
                      </Badge>
                    )}
                  </div>
                  <div className="font-semibold text-white">
                    {ev.home_name} vs {ev.away_name}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right text-xs">
                    <div className="font-semibold text-white">
                      {pct(pHome)} {ev.sport_id === "football" ? `/ ${pct(comp.pDraw)} ` : ""}/ {pct(pAway)}
                    </div>
                    <div className="text-slate-400">Open De-Vig: {pct(ev.devig_open.home)}</div>
                  </div>
                  <Link
                    href={`/events/${ev.id}`}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    Simulate &amp; Lock
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
