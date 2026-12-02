import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreGrid, type FbMatch } from "../src/lib/ml/football";
import { goalMarkets, impliedLambdas, overProbability, walkForwardMarkets } from "../src/lib/ml/football-markets";
import { seededRandom } from "../src/lib/ml/math";

test("implied goal rates recover the rates behind fair 1X2 and over/under prices", () => {
  const g = scoreGrid(1.7, 1.05, -0.05);
  const fair1x2 = [1 / g.pHome, 1 / g.pDraw, 1 / g.pAway];
  const fairOu = [1 / g.pOver25, 1 / (1 - g.pOver25)];
  const l = impliedLambdas(fair1x2, fairOu, -0.05);
  assert.ok(l);
  assert.ok(Math.abs(l[0] - 1.7) < 0.02 && Math.abs(l[1] - 1.05) < 0.02, `got ${l}`);
});

test("goal markets are proper distributions and HT/FT agrees with the full-time result", () => {
  const m = goalMarkets(1.5, 1.2, 0, 0.45);
  for (const id of ["goals_1.5", "goals_2.5", "goals_3.5", "btts", "htft"]) {
    assert.ok(Math.abs(m[id].reduce((a, b) => a + b, 0) - 1) < 1e-9, id);
  }
  const g = scoreGrid(1.5, 1.2, 0);
  const ftHome = m.htft[0] + m.htft[3] + m.htft[6];
  assert.ok(Math.abs(ftHome - g.pHome) < 0.005, `${ftHome} vs ${g.pHome}`);
  assert.ok(m["goals_1.5"][0] > m["goals_2.5"][0] && m["goals_2.5"][0] > m["goals_3.5"][0]);
});

test("negative-binomial over probability reduces to Poisson and is monotone in the line", () => {
  assert.ok(Math.abs(overProbability(10, 1, 9.5) - overProbability(10, 1.0001, 9.5)) < 1e-3);
  assert.ok(overProbability(10, 1.4, 8.5) > overProbability(10, 1.4, 9.5));
  // Over-dispersion fattens both tails: a high line becomes more likely.
  assert.ok(overProbability(10, 1.6, 14.5) > overProbability(10, 1, 14.5));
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
  const opts = { predictFrom: "2019-01-01" };
  const base = walkForwardMarkets(matches, goals, opts);
  const rows = base.rows.get("corners_9.5") ?? [];
  const target = rows[rows.length - 200];
  assert.ok(target);
  assert.ok((base.state.pools.get("corners_9.5")?.noOdds.pool.n ?? 0) > 0, "pool was fitted");
  const altered = matches.map((m) =>
    m.date >= target.date && m.stats
      ? { ...m, hg: m.ag + 2, ag: 0, stats: { ...m.stats, corners: [m.stats.corners[0] + 9, 0] as [number, number], yellows: [6, 6] as [number, number] } }
      : m,
  );
  const again = walkForwardMarkets(altered, goals, opts);
  for (const id of ["corners_9.5", "yellows_4.5", "goals_2.5", "htft", "reds_any"]) {
    const before = (base.rows.get(id) ?? []).find((r) => r.id === target.id);
    const after = (again.rows.get(id) ?? []).find((r) => r.id === target.id);
    assert.ok(before && after, id);
    assert.deepEqual(after.blend, before.blend, `${id} forecast changed when future data changed`);
    assert.deepEqual(after.model, before.model, `${id} model changed when future data changed`);
  }
});
