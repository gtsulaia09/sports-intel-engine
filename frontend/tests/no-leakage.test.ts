import assert from "node:assert/strict";
import { test } from "node:test";
import { walkForwardBinary, DEFAULT_BIN_PARAMS, type BinMatch } from "../src/lib/ml/binary";
import { DEFAULT_FB_ELO, DEFAULT_POISSON, walkForward, type FbMatch } from "../src/lib/ml/football";
import { seededRandom } from "../src/lib/ml/math";

/** Deterministic synthetic football history: 2 divisions, 6 seasons, 20 clubs each, promotions every season. */
function footballHistory(): FbMatch[] {
  const rnd = seededRandom(42);
  const out: FbMatch[] = [];
  const strength = new Map<string, number>();
  const clubs = Array.from({ length: 46 }, (_, i) => `Club${i}`);
  clubs.forEach((c) => strength.set(c, rnd() - 0.5));
  for (let season = 0; season < 6; season++) {
    const top = clubs.slice(season, season + 20);
    const second = clubs.slice(season + 20, season + 40);
    for (const [league, teams] of [
      ["E0", top],
      ["E1", second],
    ] as const) {
      let day = 0;
      for (const h of teams) {
        for (const a of teams) {
          if (h === a) continue;
          day++;
          const date = new Date(Date.UTC(2017 + season, 7, 1) + Math.floor(day / 3) * 86_400_000).toISOString().slice(0, 10);
          const lh = Math.exp(0.3 + (strength.get(h) as number) - (strength.get(a) as number));
          const la = Math.exp(0.05 + (strength.get(a) as number) - (strength.get(h) as number));
          const goals = (l: number) => {
            let k = 0;
            let p = Math.exp(-l);
            let s = p;
            const u = rnd();
            while (u > s && k < 9) {
              k++;
              p *= l / k;
              s += p;
            }
            return k;
          };
          const hg = goals(lh);
          const ag = goals(la);
          const odds = [1 / Math.max(0.05, 0.45 + (strength.get(h) as number) / 3), 3.4, 1 / Math.max(0.05, 0.27 - (strength.get(h) as number) / 3)];
          out.push({
            id: `${league}-${season}-${h}-${a}`,
            date,
            time: "15:00",
            league,
            season: `${2017 + season}/${String((18 + season) % 100).padStart(2, "0")}`,
            home: h,
            away: a,
            hg,
            ag,
            oddsClose: odds,
            oddsPre: odds,
          });
        }
      }
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

test("football: a forecast never depends on its own result or any later result", () => {
  const matches = footballHistory();
  const tuning = { elo: DEFAULT_FB_ELO, poisson: DEFAULT_POISSON };
  const base = walkForward(matches, tuning, { predictFrom: "2017-09-01", refitDays: 14, sweeps: 10 });
  const target = base.predictions[base.predictions.length - 100];
  assert.ok(target.probs.blend && target.probs.poisson, "target has full forecasts");
  assert.ok(base.blendPool.pool.n > 0 && base.ensemblePool.pool.n > 0, "stacking pools were fitted before the target");
  // Flip the target's result and scramble every match on or after its date.
  const altered = matches.map((m) => (m.date >= target.date ? { ...m, hg: m.ag + 3, ag: m.hg } : m));
  const again = walkForward(altered, tuning, { predictFrom: "2017-09-01", refitDays: 14, sweeps: 10 });
  const same = again.predictions.find((p) => p.id === target.id);
  assert.ok(same);
  for (const key of ["elo", "poisson", "ensemble", "blend", "baseline"] as const) {
    assert.deepEqual(same.probs[key], target.probs[key], `${key} changed when future results changed`);
  }
});

test("two-outcome sports: a forecast never depends on its own result or any later result", () => {
  const rnd = seededRandom(7);
  const teams = Array.from({ length: 12 }, (_, i) => `T${i}`);
  const power = teams.map(() => rnd() * 10 - 5);
  const matches: BinMatch[] = [];
  for (let d = 0; d < 2200; d++) {
    const date = new Date(Date.UTC(2020, 9, 1) + d * 86_400_000).toISOString().slice(0, 10);
    const h = Math.floor(rnd() * 12);
    let a = Math.floor(rnd() * 12);
    if (a === h) a = (a + 1) % 12;
    const margin = Math.round(power[h] - power[a] + 3 + (rnd() - 0.5) * 24) || 1;
    matches.push({
      id: `g${d}`,
      date,
      ts: `${date}T19:00:00.000Z`,
      comp: "TEST",
      season: `${Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) >= 10 ? 0 : 1)}`,
      home: teams[h],
      away: teams[a],
      homeScore: 100 + Math.max(margin, 0),
      awayScore: 100 + Math.max(-margin, 0),
      odds: [1.9, 1.9],
    });
  }
  const opts = { symmetric: false, predictFrom: "2021-06-01", warmupRows: 100 };
  const base = walkForwardBinary(matches, DEFAULT_BIN_PARAMS, opts);
  const target = base.predictions[base.predictions.length - 150];
  assert.ok(target.probs.blend !== undefined && target.probs.logistic !== undefined);
  assert.ok(base.blendPool.pool.n > 0 && base.ensemblePool.pool.n > 0, "stacking pools were fitted before the target");
  const altered = matches.map((m) => (m.date >= target.date ? { ...m, homeScore: m.awayScore, awayScore: m.homeScore } : m));
  const again = walkForwardBinary(altered, DEFAULT_BIN_PARAMS, opts);
  const same = again.predictions.find((p) => p.id === target.id);
  assert.ok(same);
  assert.deepEqual(same.probs, target.probs);
});
