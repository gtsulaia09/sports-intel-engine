import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreGrid, type FbMatch } from "../src/lib/ml/football";
import {
  LADDERS,
  bestLadderPick,
  countPmf,
  goalDistributions,
  goalMarketProbs,
  impliedLambdas,
  overOf,
  walkForwardMarkets,
} from "../src/lib/ml/football-markets";
import { seededRandom } from "../src/lib/ml/math";

test("implied goal rates recover the rates behind fair 1X2 and over/under prices", () => {
  const g = scoreGrid(1.7, 1.05, -0.05);
  const fair1x2 = [1 / g.pHome, 1 / g.pDraw, 1 / g.pAway];
  const fairOu = [1 / g.pOver25, 1 / (1 - g.pOver25)];
  const l = impliedLambdas(fair1x2, fairOu, -0.05);
  assert.ok(l);
  assert.ok(Math.abs(l[0] - 1.7) < 0.02 && Math.abs(l[1] - 1.05) < 0.02, `got ${l}`);
});

test("goal ladders and specials are proper, monotone and consistent with the score grid", () => {
  const m = goalMarketProbs(goalDistributions(1.5, 1.2, 0, 0.45));
  const total = m.ladders["goals.total"];
  for (let k = 1; k < total.length; k++) assert.ok(total[k] < total[k - 1], "P(over) falls as the line rises");
  for (const id of ["btts", "htft", "result.1h", "result.2h", "goals.h3@-1"]) {
    assert.ok(Math.abs(m.singles[id].reduce((a, b) => a + b, 0) - 1) < 1e-6, id);
  }
  const g = scoreGrid(1.5, 1.2, 0);
  const ftHome = m.singles.htft[0] + m.singles.htft[3] + m.singles.htft[6];
  assert.ok(Math.abs(ftHome - g.pHome) < 0.005, `${ftHome} vs ${g.pHome}`);
  // Handicap ladder: home −0.5 is a home win, home +0.5 is "home or draw".
  const hcp = LADDERS.find((l) => l.id === "goals.hcp");
  assert.ok(hcp);
  assert.ok(Math.abs(m.ladders["goals.hcp"][hcp.lines.indexOf(-0.5)] - g.pHome) < 1e-6);
  assert.ok(Math.abs(m.ladders["goals.hcp"][hcp.lines.indexOf(0.5)] - (g.pHome + g.pDraw)) < 1e-6);
});

test("count distributions: negative binomial reduces to Poisson, is monotone and fattens tails", () => {
  assert.ok(Math.abs(overOf(countPmf(10, 1), 9.5) - overOf(countPmf(10, 1.0001), 9.5)) < 1e-3);
  assert.ok(overOf(countPmf(10, 1.4), 8.5) > overOf(countPmf(10, 1.4), 9.5));
  assert.ok(overOf(countPmf(10, 1.6), 14.5) > overOf(countPmf(10, 1), 14.5));
});

test("ladder picks need a real edge over the base rate", () => {
  assert.equal(bestLadderPick([0.9, 0.6], [0.88, 0.58]), null);
  const pk = bestLadderPick([0.9, 0.7, 0.3], [0.85, 0.55, 0.4]);
  assert.ok(pk);
  assert.equal(pk.index, 1);
  assert.equal(pk.side, 0);
});

function history(): FbMatch[] {
  const rnd = seededRandom(5);
  const teams = Array.from({ length: 12 }, (_, i) => `T${i}`);
  const cornersFor = teams.map(() => 3 + rnd() * 4);
  const out: FbMatch[] = [];
  for (let d = 0; d < 1300; d++) {
    const date = new Date(Date.UTC(2018, 7, 1) + d * 86_400_000).toISOString().slice(0, 10);
    for (let k = 0; k < 2; k++) {
      const h = Math.floor(rnd() * 12);
      const a = (h + 1 + Math.floor(rnd() * 11)) % 12;
      const pois = (l: number) => {
        let n = 0;
        let p = Math.exp(-l);
        let s = p;
        const u = rnd();
        while (u > s && n < 30) {
          n++;
          p *= l / n;
          s += p;
        }
        return n;
      };
      const hg = pois(1.5);
      const ag = pois(1.1);
      out.push({
        id: `m${d}-${k}`,
        date,
        time: "15:00",
        league: "E0",
        season: `${date.slice(0, 4)}`,
        home: teams[h],
        away: teams[a],
        hg,
        ag,
        oddsClose: [2.2, 3.3, 3.4],
        oddsPre: [2.2, 3.3, 3.4],
        ouPre: [1.9, 1.95],
        ouClose: [1.9, 1.95],
        ht: [Math.min(hg, pois(0.7)), Math.min(ag, pois(0.5))],
        referee: k === 0 ? "Ref A" : "Ref B",
        stats: {
          shots: [pois(13), pois(11)],
          shotsOnTarget: [pois(4.5), pois(3.8)],
          corners: [pois(cornersFor[h]), pois(cornersFor[a])],
          fouls: [pois(11), pois(11.5)],
          yellows: [pois(1.8), pois(2.1)],
          reds: [rnd() < 0.06 ? 1 : 0, rnd() < 0.07 ? 1 : 0],
        },
      });
    }
  }
  return out;
}

test("event markets: a forecast never depends on its own or any later statistics", () => {
  const matches = history();
  const goals = new Map(matches.map((m) => [m.id, { lambdas: [1.5, 1.1] as [number, number], rho: -0.05 }]));
  const target = matches[matches.length - 400];
  const opts = { predictFrom: "2019-01-01", testStart: "2020-06-01", keepFrom: target.date };
  const base = walkForwardMarkets(matches, goals, opts);
  assert.ok((base.state.pools.get("corners.total")?.noOdds.pool.n ?? 0) > 0, "calibration pool was fitted");
  const altered = matches.map((m) =>
    m.date >= target.date && m.stats
      ? {
          ...m,
          hg: m.ag + 2,
          ag: 0,
          ht: [0, 0] as [number, number],
          stats: { ...m.stats, corners: [m.stats.corners[0] + 9, 0] as [number, number], yellows: [6, 6] as [number, number], reds: [1, 1] as [number, number] },
        }
      : m,
  );
  const again = walkForwardMarkets(altered, goals, opts);
  const before = base.recent.get(target.id);
  const after = again.recent.get(target.id);
  assert.ok(before && after);
  assert.deepEqual(after.forecast.ladders, before.forecast.ladders, "ladder forecasts changed when future data changed");
  assert.deepEqual(after.forecast.singles, before.forecast.singles, "special forecasts changed when future data changed");
});
