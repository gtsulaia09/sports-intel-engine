import assert from "node:assert/strict";
import { test } from "node:test";
import { shinDevig } from "../src/lib/ml/devig";
import { seededRandom } from "../src/lib/ml/math";
import { chooseThresholds, pickOf, tierStats } from "../src/lib/ml/picks";
import { applyPool, fitPool } from "../src/lib/ml/stacking";
import { auditMetrics } from "../scripts/audit/metrics";
import { pregameOdds } from "../scripts/pipeline/nba-odds";
import { surfaceOf } from "../scripts/pipeline/tennis-source";

test("log-linear pool sharpens an under-confident input and trusts the informative model", () => {
  const rnd = seededRandom(3);
  const rows = [];
  for (let i = 0; i < 4000; i++) {
    const p = 0.1 + 0.8 * rnd();
    const y = rnd() < p ? 0 : 1;
    // Model A is the truth flattened towards 0.5; model B is noise.
    const a = 0.5 + (p - 0.5) * 0.5;
    const b = 0.3 + 0.4 * rnd();
    rows.push({ inputs: [[a, 1 - a], [b, 1 - b]], y });
  }
  const pool = fitPool(rows, 2, 2, { l2: 0.1 });
  assert.ok(pool.weights[0] > 1.5, `weight on the informative model should exceed 1, got ${pool.weights[0]}`);
  assert.ok(Math.abs(pool.weights[1]) < 0.2, `noise model should get ~0 weight, got ${pool.weights[1]}`);
  const out = applyPool(pool, [[0.6, 0.4], [0.5, 0.5]]);
  assert.ok(Math.abs(out[0] + out[1] - 1) < 1e-12);
  assert.ok(out[0] > 0.6);
});

test("confidence tiers: thresholds reach the target on the data they were chosen on", () => {
  const rnd = seededRandom(11);
  const rows = Array.from({ length: 5000 }, () => {
    const p = 0.5 + 0.45 * rnd();
    return { probs: [p, 1 - p], outcome: rnd() < p ? 0 : 1 };
  });
  const thr = chooseThresholds(rows, { strong: 0.85, lean: 0.7 });
  assert.ok(thr.lean <= thr.strong);
  const stats = tierStats(rows, thr);
  assert.ok(stats.strong.hitRate >= 0.85 - 1e-9);
  assert.ok(stats.picks.hitRate >= 0.7 - 1e-9);
  assert.equal(stats.strong.n + stats.lean.n + stats.none.n, rows.length);
  assert.equal(pickOf([0.4, 0.35, 0.25], { strong: 0.6, lean: 0.45 }).tier, "none");
  assert.equal(pickOf([0.2, 0.3, 0.5], { strong: 0.6, lean: 0.45 }).outcome, 2);
});

test("Shin de-vig returns a proper distribution below the implied probabilities", () => {
  const { probs, overround } = shinDevig([1.8, 3.6, 4.8]);
  assert.ok(Math.abs(probs.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(overround > 0);
  assert.ok(probs[0] < 1 / 1.8);
});

test("audit metrics: hit rate, coverage and Brier on a tiny example", () => {
  const m = auditMetrics(
    [
      { probs: [0.8, 0.2], outcome: 0 },
      { probs: [0.6, 0.4], outcome: 1 },
      { probs: [0.3, 0.7], outcome: 1 },
      { probs: [0.55, 0.45], outcome: 0 },
    ],
    0.7,
  );
  assert.equal(m.hitRate, 0.75);
  assert.equal(m.highConfidence.n, 2);
  assert.equal(m.highConfidence.hitRate, 1);
  assert.ok(Math.abs(m.brier - (0.08 + 0.72 + 0.18 + 0.405) / 4) < 1e-12);
});

test("NBA odds: opening line preferred for history, live books ignored", () => {
  const line = { provider: "DraftKings", openHome: 1.8, openAway: 2.1, closeHome: 1.6, closeAway: 2.4, spread: -3 };
  assert.deepEqual(pregameOdds(line), [1.8, 2.1]);
  assert.deepEqual(pregameOdds(line, true), [1.6, 2.4]);
  assert.equal(pregameOdds({ ...line, provider: "DraftKings - Live Odds" }), null);
  assert.deepEqual(pregameOdds({ ...line, openHome: null, openAway: null }), [1.6, 2.4]);
});

test("tennis surfaces come from venue and month before the tournament name", () => {
  assert.equal(surfaceOf("Internazionali BNL d'Italia", "Rome, Italy", 5), "clay");
  assert.equal(surfaceOf("Rolex Paris Masters", "Paris, France", 11), "hard");
  assert.equal(surfaceOf("Roland Garros", "Paris, France", 6), "clay");
  assert.equal(surfaceOf("Terra Wortmann Open", "Halle, Germany", 6), "grass");
  assert.equal(surfaceOf("BMW Open by Bitpanda", "Munich, Germany", 4), "clay");
  assert.equal(surfaceOf("Porsche Tennis Grand Prix", "Stuttgart, Germany", 4), "clay");
  assert.equal(surfaceOf("Boss Open", "Stuttgart, Germany", 6), "grass");
  assert.equal(surfaceOf("Some Open", undefined, undefined), "hard");
});

test("confidence tiers: ineligible forecasts are never picks and do not set thresholds", () => {
  const rows = [
    ...Array.from({ length: 400 }, (_, i) => ({ probs: [0.9, 0.1], outcome: i % 10 === 0 ? 1 : 0, eligible: true })),
    ...Array.from({ length: 400 }, () => ({ probs: [0.55, 0.45], outcome: 1, eligible: false })),
  ];
  const thr = chooseThresholds(rows, { strong: 0.85, lean: 0.7 });
  const stats = tierStats(rows, thr);
  assert.equal(stats.picks.n, 400);
  assert.ok(Math.abs(stats.picks.hitRate - 0.9) < 1e-9);
  assert.equal(stats.none.n, 400);
});
