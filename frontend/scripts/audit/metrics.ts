/**
 * Metric definitions shared by the before/after accuracy audit. Kept dependency-free so the same file can
 * score both the legacy model snapshot and the current models on an identical data snapshot.
 */
export interface ScoredRow {
  probs: number[];
  outcome: number;
}

export interface AuditMetrics {
  n: number;
  /** Share of matches where the most likely outcome happened. */
  hitRate: number;
  logLoss: number;
  /** Multi-class Brier: sum over outcomes of (p - y)^2 (0 = perfect; 2 = worst). */
  brier: number;
  /** Hit rate and coverage for forecasts whose top probability reaches a fixed threshold. */
  highConfidence: { threshold: number; n: number; coverage: number; hitRate: number };
  /** Hit rate of the 25% most confident forecasts (a threshold-free comparison). */
  topQuartile: { n: number; hitRate: number };
}

const EPS = 1e-9;

const argmax = (p: number[]): number => {
  let best = 0;
  for (let k = 1; k < p.length; k++) if (p[k] > p[best]) best = k;
  return best;
};

export function auditMetrics(rows: ScoredRow[], threshold: number): AuditMetrics {
  const n = rows.length;
  if (n === 0) {
    return {
      n: 0,
      hitRate: 0,
      logLoss: 0,
      brier: 0,
      highConfidence: { threshold, n: 0, coverage: 0, hitRate: 0 },
      topQuartile: { n: 0, hitRate: 0 },
    };
  }
  let hits = 0;
  let ll = 0;
  let br = 0;
  let hiN = 0;
  let hiHits = 0;
  const conf: Array<{ c: number; hit: number }> = [];
  for (const r of rows) {
    const pick = argmax(r.probs);
    const hit = pick === r.outcome ? 1 : 0;
    hits += hit;
    ll += -Math.log(Math.max(EPS, r.probs[r.outcome]));
    for (let k = 0; k < r.probs.length; k++) br += (r.probs[k] - (k === r.outcome ? 1 : 0)) ** 2;
    if (r.probs[pick] >= threshold) {
      hiN++;
      hiHits += hit;
    }
    conf.push({ c: r.probs[pick], hit });
  }
  conf.sort((a, b) => b.c - a.c);
  const q = Math.max(1, Math.floor(n / 4));
  const topHits = conf.slice(0, q).reduce((s, x) => s + x.hit, 0);
  return {
    n,
    hitRate: hits / n,
    logLoss: ll / n,
    brier: br / n,
    highConfidence: { threshold, n: hiN, coverage: hiN / n, hitRate: hiN > 0 ? hiHits / hiN : 0 },
    topQuartile: { n: q, hitRate: topHits / q },
  };
}

/** Fixed per-sport thresholds so "high confidence" means the same thing before and after. */
export const HIGH_CONFIDENCE: Record<string, number> = {
  football: 0.6,
  nba: 0.7,
  euroleague: 0.7,
  tennis: 0.7,
};

/** Data snapshot used by the audit: only matches strictly before this date are loaded. */
export const AUDIT_AS_OF = "2026-12-01";

export const TEST_START: Record<string, string> = {
  football: "2023-08-01",
  nba: "2023-10-01",
  euroleague: "2023-10-01",
  tennis: "2024-01-01",
};
