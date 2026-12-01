import { NextResponse } from "next/server";
import { requireViewer } from "@/lib/auth";
import {
  computeDixonColesGrid,
  computeEuroLeagueForecast,
  computeNbaForecast,
  computeTennisSymmetricForecast,
} from "@/lib/engines/sports-math";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.sport !== "string") {
    return NextResponse.json({ error: "Missing sport" }, { status: 400 });
  }

  const num = (k: string, fallback: number) =>
    typeof body[k] === "number" && Number.isFinite(body[k] as number) ? (body[k] as number) : fallback;

  if (body.sport === "football") {
    const result = computeDixonColesGrid({
      baseAttackHome: Math.max(0.3, Math.min(3.8, num("baseAttackHome", 1.65))),
      baseAttackAway: Math.max(0.3, Math.min(3.5, num("baseAttackAway", 1.2))),
      rho: Math.max(-0.15, Math.min(0.15, num("rho", -0.0313))),
      eloDiff: Math.max(-600, Math.min(600, num("eloDiff", 60))),
      tierShrinkage: Math.max(0, Math.min(0.4, num("tierShrinkage", 0))),
    });
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  }

  if (body.sport === "nba") {
    const result = computeNbaForecast({
      eloHome: num("eloHome", 1600),
      eloAway: num("eloAway", 1560),
      homeB2B: Boolean(body.homeB2B),
      awayB2B: Boolean(body.awayB2B),
      homeInjuryImpactElo: Math.max(-150, Math.min(0, num("homeInjuryImpactElo", 0))),
      awayInjuryImpactElo: Math.max(-150, Math.min(0, num("awayInjuryImpactElo", 0))),
      standaloneSpreadHome:
        typeof body.standaloneSpreadHome === "number" ? body.standaloneSpreadHome : undefined,
    });
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  }

  if (body.sport === "euroleague") {
    const result = computeEuroLeagueForecast({
      eloDiff: num("eloDiff", 50),
      pm10Diff: num("pm10Diff", 3.5),
      venueWinDiff: num("venueWinDiff", 0.15),
      restDiffCapped: num("restDiffCapped", 1),
      b2bDiff: num("b2bDiff", 0),
      isEurocup: body.isEurocup ? 1 : 0,
      homeAvgPtsFor: num("homeAvgPtsFor", 84),
      awayAvgPtsFor: num("awayAvgPtsFor", 81),
    });
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  }

  if (body.sport === "atp" || body.sport === "wta") {
    const result = computeTennisSymmetricForecast({
      tour: body.sport,
      overallEloA: num("overallEloA", 1900),
      surfaceEloA: num("surfaceEloA", 1920),
      surfaceMatchesA: Math.max(0, num("surfaceMatchesA", 30)),
      daysIdleA: Math.max(0, num("daysIdleA", 14)),
      overallEloB: num("overallEloB", 1840),
      surfaceEloB: num("surfaceEloB", 1825),
      surfaceMatchesB: Math.max(0, num("surfaceMatchesB", 25)),
      daysIdleB: Math.max(0, num("daysIdleB", 14)),
      serveEdgePct: Math.max(-15, Math.min(15, num("serveEdgePct", 2.0))),
      bestOf: body.sport === "atp" && body.bestOf === 5 ? 5 : 3,
    });
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  }

  return NextResponse.json({ error: "Unsupported sport" }, { status: 400 });
}
