"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Lock, RefreshCw, Sliders } from "lucide-react";
import type { EventWithMeta } from "@/lib/queries";
import { fairOdds, pct } from "@/lib/utils";
import { Badge, Button, Card } from "./ui";

export function EventSimulatorClient({ event }: { event: EventWithMeta }) {
  const router = useRouter();
  const f = event.sport_features_json as Record<string, unknown>;
  const initialComputed = (f.computed ?? {}) as Record<string, unknown>;
  const mktAware = (f.market_aware_probs ?? {}) as Record<string, number>;

  const [featureMode, setFeatureMode] = useState<"odds_free" | "market_aware">("odds_free");
  const [simResult, setSimResult] = useState<Record<string, unknown>>(initialComputed);
  const [simLoading, setSimLoading] = useState(false);
  const [lockLoading, setLockLoading] = useState(false);
  const [lockMsg, setLockMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Sport-specific interactive parameters
  const [fbHomeAtk, setFbHomeAtk] = useState(Number(f.baseAttackHome ?? 1.65));
  const [fbAwayAtk, setFbAwayAtk] = useState(Number(f.baseAttackAway ?? 1.2));
  const [fbRho, setFbRho] = useState(Number(f.rho ?? -0.0313));
  const [fbShrink, setFbShrink] = useState(Number(f.tierShrinkage ?? 0));

  const [nbaHomeInj, setNbaHomeInj] = useState(Number(f.homeInjuryImpactElo ?? -14));
  const [nbaAwayInj, setNbaAwayInj] = useState(Number(f.awayInjuryImpactElo ?? -42));
  const [nbaAwayB2b, setNbaAwayB2b] = useState(Boolean(f.awayB2B ?? true));

  const [elPm10, setElPm10] = useState(Number(f.pm10Diff ?? 4.8));
  const [elRest, setElRest] = useState(Number(f.restDiffCapped ?? 2));
  const [elB2b, setElB2b] = useState(Number(f.b2bDiff ?? 0));

  const [tenSurfA, setTenSurfA] = useState(Number(f.surfaceMatchesA ?? 35));
  const [tenIdleB, setTenIdleB] = useState(Number(f.daysIdleB ?? 18));
  const [tenServeEdge, setTenServeEdge] = useState(Number(f.serveEdgePct ?? 2.5));

  async function runSimulator() {
    setSimLoading(true);
    setErrMsg(null);
    try {
      let payload: Record<string, unknown> = { sport: event.sport_id };
      if (event.sport_id === "football") {
        payload = {
          sport: "football",
          baseAttackHome: fbHomeAtk,
          baseAttackAway: fbAwayAtk,
          rho: fbRho,
          eloDiff: event.home_elo - event.away_elo,
          tierShrinkage: fbShrink,
        };
      } else if (event.sport_id === "nba") {
        payload = {
          sport: "nba",
          eloHome: event.home_elo,
          eloAway: event.away_elo,
          homeB2B: Boolean(f.homeB2B),
          awayB2B: nbaAwayB2b,
          homeInjuryImpactElo: nbaHomeInj,
          awayInjuryImpactElo: nbaAwayInj,
          standaloneSpreadHome: Number(event.market_open_json.spread_home ?? -5.5),
        };
      } else if (event.sport_id === "euroleague") {
        payload = {
          sport: "euroleague",
          eloDiff: event.home_elo - event.away_elo,
          pm10Diff: elPm10,
          venueWinDiff: Number(f.venueWinDiff ?? 0.18),
          restDiffCapped: elRest,
          b2bDiff: elB2b,
          isEurocup: Number(f.isEurocup ?? 0),
          homeAvgPtsFor: Number(f.homeAvgPtsFor ?? 85),
          awayAvgPtsFor: Number(f.awayAvgPtsFor ?? 80),
        };
      } else {
        payload = {
          sport: event.sport_id,
          overallEloA: event.home_elo,
          surfaceEloA: Number(f.surfaceEloA ?? event.home_elo + 20),
          surfaceMatchesA: tenSurfA,
          daysIdleA: Number(f.daysIdleA ?? 12),
          overallEloB: event.away_elo,
          surfaceEloB: Number(f.surfaceEloB ?? event.away_elo - 15),
          surfaceMatchesB: Number(f.surfaceMatchesB ?? 25),
          daysIdleB: tenIdleB,
          serveEdgePct: tenServeEdge,
          bestOf: Number(f.bestOf ?? 3),
        };
      }

      const res = await fetch("/api/v1/simulator", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Simulator failed");
      setSimResult(data);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Failed to run model");
    } finally {
      setSimLoading(false);
    }
  }

  async function lockPrediction() {
    setLockLoading(true);
    setLockMsg(null);
    setErrMsg(null);
    try {
      const res = await fetch("/api/v1/predictions/lock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId: event.id, featureMode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Lock failed");
      setLockMsg(`Locked SHA-256: ${String(data.recordSha256).slice(0, 16)}...`);
      router.refresh();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Failed to lock prediction");
    } finally {
      setLockLoading(false);
    }
  }

  const isFootball = event.sport_id === "football";
  const pHome =
    featureMode === "market_aware" && mktAware.home !== undefined
      ? mktAware.home
      : Number(simResult.pHome ?? simResult.pSymmetricA ?? 0.5);
  const pDraw = isFootball
    ? featureMode === "market_aware" && mktAware.draw !== undefined
      ? mktAware.draw
      : Number(simResult.pDraw ?? 0.25)
    : null;
  const pAway =
    featureMode === "market_aware" && mktAware.away !== undefined
      ? mktAware.away
      : Number(simResult.pAway ?? simResult.pSymmetricB ?? 0.5);

  const edgeHome = pHome - event.devig_open.home;
  const topScores = (simResult.topScores as Array<{ score: string; prob: number }> | undefined) ?? [];

  return (
    <div className="space-y-6">
      {/* Mode Switch + Lock Action */}
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400">Feature Mode:</span>
          <Button
            size="sm"
            variant={featureMode === "odds_free" ? "primary" : "outline"}
            onClick={() => setFeatureMode("odds_free")}
          >
            Odds-Free (Pure Sport Signal)
          </Button>
          <Button
            size="sm"
            variant={featureMode === "market_aware" ? "primary" : "outline"}
            onClick={() => setFeatureMode("market_aware")}
          >
            Market-Aware (+ Open Odds)
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {event.status === "scheduled" ? (
            <Button size="sm" onClick={lockPrediction} disabled={lockLoading}>
              <Lock className="h-3.5 w-3.5" />
              {lockLoading ? "Locking..." : "Lock Pre-Kickoff Prediction (SHA-256)"}
            </Button>
          ) : (
            <Badge variant="muted">Event Finished — Lock Closed</Badge>
          )}
        </div>
      </Card>

      {lockMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{lockMsg} — Recorded permanently in Immutable Ledger.</span>
        </div>
      )}
      {errMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errMsg}</span>
        </div>
      )}

      {/* Probability Comparison Grid */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <div className="text-xs text-slate-400">{event.home_name} Win Probability</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white">{pct(pHome)}</span>
            <span className="text-xs text-slate-400">Fair odds {fairOdds(pHome)}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-slate-400">De-vigged Open: {pct(event.devig_open.home)}</span>
            <Badge variant={edgeHome >= 0 ? "success" : "muted"}>
              Delta {edgeHome >= 0 ? "+" : ""}
              {pct(edgeHome)}
            </Badge>
          </div>
        </Card>

        {isFootball && pDraw !== null ? (
          <Card>
            <div className="text-xs text-slate-400">Draw Probability</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-white">{pct(pDraw)}</span>
              <span className="text-xs text-slate-400">Fair odds {fairOdds(pDraw)}</span>
            </div>
            <div className="mt-2 text-xs text-slate-400">
              De-vigged Open: {pct(event.devig_open.draw)} · Overround {pct(event.devig_open.overround)}
            </div>
          </Card>
        ) : (
          <Card>
            <div className="text-xs text-slate-400">Sport-Specific Derived Line</div>
            {event.sport_id === "nba" && (
              <>
                <div className="mt-1 text-2xl font-bold text-white">
                  {Number(simResult.derivedSpreadHome ?? 0) > 0 ? "+" : ""}
                  {String(simResult.derivedSpreadHome ?? "—")} pts
                </div>
                <div className="mt-2 text-xs text-slate-400">
                  Normal margin N(13.6·&Phi;⁻¹(p)) · Consistency gap:{" "}
                  <span
                    className={
                      simResult.consistencyWarning ? "text-amber-300 font-semibold" : "text-emerald-300"
                    }
                  >
                    {String(simResult.spreadConsistencyGapPts ?? "0")} pts
                  </span>
                </div>
              </>
            )}
            {event.sport_id === "euroleague" && (
              <>
                <div className="mt-1 text-2xl font-bold text-white">
                  {String(simResult.projectedTotal ?? "—")} pts total
                </div>
                <div className="mt-2 text-xs text-slate-400">
                  Ridge Total Estimator · Logit {String(simResult.logitScore ?? "—")}
                </div>
              </>
            )}
            {(event.sport_id === "atp" || event.sport_id === "wta") && (
              <>
                <div className="mt-1 text-2xl font-bold text-white">
                  Gap {pct(Number(simResult.symmetryGap ?? 0), 2)}
                </div>
                <div className="mt-2 text-xs text-slate-400">
                  Two-perspective symmetry check ({simResult.lowConfidenceWarning ? "Caution: threshold/history" : "Symmetric & verified"})
                </div>
              </>
            )}
          </Card>
        )}

        <Card>
          <div className="text-xs text-slate-400">{event.away_name} Win Probability</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white">{pct(pAway)}</span>
            <span className="text-xs text-slate-400">Fair odds {fairOdds(pAway)}</span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            De-vigged Open: {pct(event.devig_open.away)} · Overround {pct(event.devig_open.overround)}
          </div>
        </Card>
      </div>

      {/* Interactive Engine Workbench */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Sliders className="h-4 w-4 text-sky-400" />
              Interactive Quantitative Stress-Test ({event.sport_name})
            </h3>
            <p className="text-xs text-slate-400">
              Adjust pre-match parameters to inspect how the clean-room engine recomputes probabilities without post-match leakage.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={runSimulator} disabled={simLoading}>
            <RefreshCw className={`h-3.5 w-3.5 ${simLoading ? "animate-spin" : ""}`} />
            {simLoading ? "Computing..." : "Recompute Model"}
          </Button>
        </div>

        {event.sport_id === "football" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3 text-xs">
              <label className="block">
                <span className="text-slate-300">Home Expected Attack (&lambda;_home): {fbHomeAtk.toFixed(2)}</span>
                <input type="range" min={0.6} max={3.0} step={0.05} value={fbHomeAtk} onChange={(e) => setFbHomeAtk(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
              </label>
              <label className="block">
                <span className="text-slate-300">Away Expected Attack (&lambda;_away): {fbAwayAtk.toFixed(2)}</span>
                <input type="range" min={0.5} max={2.8} step={0.05} value={fbAwayAtk} onChange={(e) => setFbAwayAtk(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
              </label>
              <label className="block">
                <span className="text-slate-300">Dixon-Coles Low-Score Correlation (&rho;): {fbRho.toFixed(4)}</span>
                <input type="range" min={-0.12} max={0.06} step={0.005} value={fbRho} onChange={(e) => setFbRho(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
              </label>
              <label className="block">
                <span className="text-slate-300">Tier-3 Safety Shrinkage: {pct(fbShrink, 0)}</span>
                <input type="range" min={0} max={0.35} step={0.05} value={fbShrink} onChange={(e) => setFbShrink(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
              </label>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="info">BTTS Yes: {pct(Number(simResult.pBttsYes ?? 0))}</Badge>
                <Badge variant="info">Over 2.5 Goals: {pct(Number(simResult.pOver25 ?? 0))}</Badge>
                <Badge variant="muted">&lambda;_H {String(simResult.lambdaHome ?? "—")} / &lambda;_A {String(simResult.lambdaAway ?? "—")}</Badge>
              </div>
              <div className="text-xs font-medium text-slate-300">Top Exact Scorelines (Dixon-Coles Grid)</div>
              <div className="grid grid-cols-3 gap-2">
                {topScores.map((s) => (
                  <div key={s.score} className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
                    <div className="font-semibold text-white">{s.score}</div>
                    <div className="text-slate-400">{pct(s.prob)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {event.sport_id === "nba" && (
          <div className="grid gap-4 sm:grid-cols-3 text-xs">
            <label className="block">
              <span className="text-slate-300">Home T-60 Injury Elo Impact: {nbaHomeInj}</span>
              <input type="range" min={-120} max={0} step={2} value={nbaHomeInj} onChange={(e) => setNbaHomeInj(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
            <label className="block">
              <span className="text-slate-300">Away T-60 Injury Elo Impact: {nbaAwayInj}</span>
              <input type="range" min={-120} max={0} step={2} value={nbaAwayInj} onChange={(e) => setNbaAwayInj(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
            <label className="flex items-center gap-2 pt-4 text-slate-200">
              <input type="checkbox" checked={nbaAwayB2b} onChange={(e) => setNbaAwayB2b(e.target.checked)} className="h-4 w-4 accent-sky-400" />
              Away Team on Back-to-Back (-24 Elo)
            </label>
          </div>
        )}

        {event.sport_id === "euroleague" && (
          <div className="grid gap-4 sm:grid-cols-3 text-xs">
            <label className="block">
              <span className="text-slate-300">PM10 Margin Diff: {elPm10.toFixed(1)}</span>
              <input type="range" min={-15} max={15} step={0.5} value={elPm10} onChange={(e) => setElPm10(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
            <label className="block">
              <span className="text-slate-300">Rest Diff (7d capped): {elRest}d</span>
              <input type="range" min={-7} max={7} step={1} value={elRest} onChange={(e) => setElRest(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
            <label className="block">
              <span className="text-slate-300">B2B Diff (-1 / 0 / +1): {elB2b}</span>
              <input type="range" min={-1} max={1} step={1} value={elB2b} onChange={(e) => setElB2b(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
          </div>
        )}

        {(event.sport_id === "atp" || event.sport_id === "wta") && (
          <div className="grid gap-4 sm:grid-cols-3 text-xs">
            <label className="block">
              <span className="text-slate-300">Player A Surface Match Sample: {tenSurfA}</span>
              <input type="range" min={1} max={80} step={1} value={tenSurfA} onChange={(e) => setTenSurfA(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
            <label className="block">
              <span className="text-slate-300">Player B Layoff (Days Idle): {tenIdleB}d</span>
              <input type="range" min={0} max={180} step={5} value={tenIdleB} onChange={(e) => setTenIdleB(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
            <label className="block">
              <span className="text-slate-300">20-Match Serve Won Edge: {tenServeEdge.toFixed(1)}%</span>
              <input type="range" min={-10} max={10} step={0.5} value={tenServeEdge} onChange={(e) => setTenServeEdge(Number(e.target.value))} className="mt-1 w-full accent-sky-400" />
            </label>
          </div>
        )}
      </Card>
    </div>
  );
}
