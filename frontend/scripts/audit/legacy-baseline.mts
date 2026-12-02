/**
 * "Before" numbers for the accuracy audit: runs the models exactly as they were at the base commit on the
 * same frozen data snapshot as the "after" run.
 *
 *   git archive b643bfa frontend/src/lib frontend/scripts | tar -x -C /tmp/legacy
 *   LEGACY=/tmp/legacy/frontend npx tsx scripts/audit/legacy-baseline.mts
 *
 * The legacy loaders read the same download cache (.cache/pipeline), so both runs see identical matches.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readFileSync } from "node:fs";
import { AUDIT_AS_OF, HIGH_CONFIDENCE, TEST_START, auditMetrics, type ScoredRow } from "./metrics";

const LEGACY = process.env.LEGACY;
if (!LEGACY) throw new Error("set LEGACY to the extracted base-commit frontend directory");
const imp = (rel: string) => import(path.join(LEGACY, rel));

const fb = await imp("src/lib/ml/football.ts");
const bin = await imp("src/lib/ml/binary.ts");
const devig = await imp("src/lib/ml/devig.ts");
const { loadFootball } = await imp("scripts/pipeline/football-source.ts");
const { loadNba, loadEuroleague } = await imp("scripts/pipeline/basketball-source.ts");
const { loadTennis } = await imp("scripts/pipeline/tennis-source.ts");

const tuning = JSON.parse(readFileSync(path.join(LEGACY, "../frontend-data-tuning.json"), "utf8"));
const NOW = new Date(`${AUDIT_AS_OF}T00:00:00Z`);
const before = (d: string) => d < AUDIT_AS_OF;

const out: Record<string, unknown> = { asOf: AUDIT_AS_OF, baseCommit: "b643bfa", generatedAt: new Date().toISOString(), sports: {} };
const sports = out.sports as Record<string, unknown>;

{
  const src = await loadFootball(NOW);
  const matches = src.matches.filter((m: { date: string }) => before(m.date));
  const wf = fb.walkForward(matches, tuning.football.params, { predictFrom: "2019-08-01" });
  const test = wf.predictions.filter((p: { date: string; probs: Record<string, number[] | undefined> }) => p.date >= TEST_START.football && p.probs.ensemble);
  const rows: ScoredRow[] = test.map((p: { probs: { ensemble: number[] }; outcome: number }) => ({ probs: p.probs.ensemble, outcome: p.outcome }));
  const withClose = test.filter((p: { oddsClose: number[] | null }) => p.oddsClose);
  sports.football = {
    model: "ensemble",
    ...auditMetrics(rows, HIGH_CONFIDENCE.football),
    closingMarketSameMatches: auditMetrics(
      withClose.map((p: { oddsClose: number[]; outcome: number }) => ({ probs: devig.shinDevig(p.oddsClose).probs, outcome: p.outcome })),
      HIGH_CONFIDENCE.football,
    ),
    modelOnMarketMatches: auditMetrics(
      withClose.map((p: { probs: { ensemble: number[] }; outcome: number }) => ({ probs: p.probs.ensemble, outcome: p.outcome })),
      HIGH_CONFIDENCE.football,
    ),
  };
  console.log("football", JSON.stringify(sports.football).slice(0, 300));
}

const runBinary = (id: string, matchesAll: Array<{ date: string }>, symmetric: boolean, validationStart: string, champion: string) => {
  const matches = matchesAll.filter((m) => before(m.date));
  const wf = bin.walkForwardBinary(matches, tuning[id].params, { symmetric, predictFrom: validationStart });
  const test = wf.predictions.filter((p: { date: string; probs: Record<string, number | undefined> }) => p.date >= TEST_START[id] && p.probs.ensemble !== undefined);
  const rows: ScoredRow[] = test.map((p: { probs: Record<string, number>; homeWon: number }) => ({
    probs: [p.probs[champion], 1 - p.probs[champion]],
    outcome: p.homeWon === 1 ? 0 : 1,
  }));
  sports[id] = { model: champion, ...auditMetrics(rows, HIGH_CONFIDENCE[id]) };
  console.log(id, JSON.stringify(sports[id]).slice(0, 300));
};

const [nba, euro, tennis] = await Promise.all([loadNba(NOW), loadEuroleague(NOW), loadTennis(NOW)]);
runBinary("nba", nba.matches, false, "2021-10-01", "logistic");
runBinary("euroleague", euro.matches, false, "2021-10-01", "logistic");
runBinary("tennis", tennis.matches, true, "2022-06-01", "ensemble");

// The legacy tennis loader double-counted women's matches from combined events in the ATP pool and kept
// walkovers. Scoring the legacy *model* on the corrected data separates the data fix from the model fix.
{
  const fixed = await import("../pipeline/tennis-source");
  const src = await fixed.loadTennis(NOW);
  const legacyShape = src.matches.map((m: { bestOf5?: boolean }) => {
    const { bestOf5: _drop, ...rest } = m;
    void _drop;
    return rest;
  });
  runBinary("tennis", legacyShape as Array<{ date: string }>, true, "2022-06-01", "ensemble");
  sports.tennis_legacy_model_fixed_data = sports.tennis;
}
runBinary("tennis", tennis.matches, true, "2022-06-01", "ensemble");

const file = path.join(process.cwd(), "data", "audit", "accuracy-before.json");
await mkdir(path.dirname(file), { recursive: true });
await writeFile(file, `${JSON.stringify(out, null, 2)}\n`);
console.log("wrote", file);
