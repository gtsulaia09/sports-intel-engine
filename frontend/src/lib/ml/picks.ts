/**
 * Confidence tiers. A forecast is only shown as a pick when its top probability clears a threshold that was
 * chosen on pre-test forecasts to reach a target hit rate. Everything below the "lean" threshold is shown
 * as a toss-up with no pick, because calling a 40/30/30 football match or a 55/45 basketball game a "pick"
 * mostly produces misses.
 */
export type PickTier = "strong" | "lean" | "none";

export interface TierThresholds {
  strong: number;
  lean: number;
}

export interface TierTargets {
  strong: number;
  lean: number;
}

export interface TierStat {
  n: number;
  coverage: number;
  hitRate: number;
}

export interface TierReport {
  thresholds: TierThresholds;
  targets: TierTargets;
  /** Where the thresholds were chosen (always before the test window). */
  chosenOn: { from: string; to: string; n: number };
  test: { strong: TierStat; lean: TierStat; none: TierStat; picks: TierStat; all: TierStat };
}

/**
 * Target hit rates on pre-test forecasts. Football has three outcomes (the favourite wins only ~50% of the
 * time overall), so its targets are lower than for two-outcome sports, where ~67% of favourites win.
 */
export const TIER_TARGETS: Record<string, TierTargets> = {
  football: { strong: 0.7, lean: 0.58 },
  nba: { strong: 0.8, lean: 0.7 },
  euroleague: { strong: 0.8, lean: 0.7 },
  tennis: { strong: 0.8, lean: 0.7 },
};

interface Row {
  probs: number[];
  outcome: number;
  /** false = never a pick (e.g. a market forecast that only repeats the league base rate). */
  eligible?: boolean;
}

const top = (p: number[]): { k: number; p: number } => {
  let k = 0;
  for (let i = 1; i < p.length; i++) if (p[i] > p[k]) k = i;
  return { k, p: p[k] };
};

/** Smallest threshold whose forecasts at or above it reach the target hit rate on at least `minN` matches. */
function thresholdFor(rows: Row[], target: number, minN: number): number {
  const scored = rows.filter((r) => r.eligible !== false).map((r) => {
    const t = top(r.probs);
    return { p: t.p, hit: t.k === r.outcome ? 1 : 0 };
  });
  scored.sort((a, b) => b.p - a.p);
  // Walk from the most confident forecast down, tracking the running hit rate of everything above.
  let hits = 0;
  let best = 1.01;
  for (let i = 0; i < scored.length; i++) {
    hits += scored[i].hit;
    const n = i + 1;
    const nextP = i + 1 < scored.length ? scored[i + 1].p : -1;
    if (nextP === scored[i].p) continue;
    if (n >= minN && hits / n >= target) best = scored[i].p;
  }
  return Math.round(best * 1000) / 1000;
}

export function chooseThresholds(rows: Row[], targets: TierTargets, minN = 150): TierThresholds {
  const strong = thresholdFor(rows, targets.strong, minN);
  const lean = Math.min(strong, thresholdFor(rows, targets.lean, minN));
  return { strong, lean };
}

export function pickOf(probs: number[], thr: TierThresholds): { outcome: number; p: number; tier: PickTier } {
  const t = top(probs);
  const tier: PickTier = t.p >= thr.strong ? "strong" : t.p >= thr.lean ? "lean" : "none";
  return { outcome: t.k, p: t.p, tier };
}

export function tierStats(rows: Row[], thr: TierThresholds): TierReport["test"] {
  const acc = { strong: [0, 0], lean: [0, 0], none: [0, 0] } as Record<PickTier, [number, number]>;
  for (const r of rows) {
    const pk = r.eligible === false ? { ...pickOf(r.probs, thr), tier: "none" as PickTier } : pickOf(r.probs, thr);
    acc[pk.tier][0]++;
    acc[pk.tier][1] += pk.outcome === r.outcome ? 1 : 0;
  }
  const n = rows.length;
  const stat = (c: number, h: number): TierStat => ({ n: c, coverage: n > 0 ? c / n : 0, hitRate: c > 0 ? h / c : 0 });
  return {
    strong: stat(acc.strong[0], acc.strong[1]),
    lean: stat(acc.lean[0], acc.lean[1]),
    none: stat(acc.none[0], acc.none[1]),
    picks: stat(acc.strong[0] + acc.lean[0], acc.strong[1] + acc.lean[1]),
    all: stat(n, acc.strong[1] + acc.lean[1] + acc.none[1]),
  };
}

export function buildTierReport(
  rows: Array<Row & { date: string }>,
  validation: { from: string; to: string },
  testStart: string,
  targets: TierTargets,
): TierReport {
  const valid = rows.filter((r) => r.date >= validation.from && r.date < validation.to);
  const thresholds = chooseThresholds(valid, targets);
  const test = rows.filter((r) => r.date >= testStart);
  return { thresholds, targets, chosenOn: { ...validation, n: valid.length }, test: tierStats(test, thresholds) };
}
