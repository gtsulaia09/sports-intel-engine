import { mean, seededRandom } from "./math";

const EPS = 1e-9;

export function normalise(p: number[]): number[] {
  const s = p.reduce((a, b) => a + b, 0);
  return p.map((v) => Math.max(EPS, v) / Math.max(EPS, s));
}

export function logLoss(p: number[], y: number): number {
  return -Math.log(Math.max(EPS, p[y]));
}

export function brier(p: number[], y: number): number {
  let s = 0;
  for (let k = 0; k < p.length; k++) s += (p[k] - (k === y ? 1 : 0)) ** 2;
  return s;
}

/** Ranked probability score for ordered outcomes (home, draw, away). */
export function rps(p: number[], y: number): number {
  let cumP = 0;
  let cumO = 0;
  let total = 0;
  for (let k = 0; k < p.length - 1; k++) {
    cumP += p[k];
    cumO += k === y ? 1 : 0;
    total += (cumP - cumO) ** 2;
  }
  return total / Math.max(1, p.length - 1);
}

export interface ReliabilityBin {
  lo: number;
  hi: number;
  n: number;
  meanPredicted: number;
  observedFrequency: number;
}

/** Pooled class-wise reliability: every class probability is compared with its indicator. */
export function reliability(preds: number[][], ys: number[], bins = 10): { bins: ReliabilityBin[]; ece: number } {
  const acc = Array.from({ length: bins }, () => ({ n: 0, sp: 0, so: 0 }));
  let total = 0;
  for (let i = 0; i < preds.length; i++) {
    for (let k = 0; k < preds[i].length; k++) {
      if (preds[i].length === 2 && k === 1) continue;
      const p = preds[i][k];
      const b = Math.min(bins - 1, Math.floor(p * bins));
      acc[b].n++;
      acc[b].sp += p;
      acc[b].so += ys[i] === k ? 1 : 0;
      total++;
    }
  }
  let ece = 0;
  const out: ReliabilityBin[] = acc.map((a, b) => {
    if (a.n > 0) ece += (a.n / total) * Math.abs(a.sp / a.n - a.so / a.n);
    return {
      lo: b / bins,
      hi: (b + 1) / bins,
      n: a.n,
      meanPredicted: a.n > 0 ? a.sp / a.n : 0,
      observedFrequency: a.n > 0 ? a.so / a.n : 0,
    };
  });
  return { bins: out, ece: total > 0 ? ece : 0 };
}

export interface BootstrapCi {
  mean: number;
  lo: number;
  hi: number;
}

/** Percentile bootstrap CI of the mean of paired per-match differences. */
export function bootstrapMeanCi(diffs: number[], resamples = 1500, seed = 17): BootstrapCi {
  const n = diffs.length;
  if (n === 0) return { mean: 0, lo: 0, hi: 0 };
  const rnd = seededRandom(seed);
  const means: number[] = [];
  for (let r = 0; r < resamples; r++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += diffs[Math.floor(rnd() * n)];
    means.push(s / n);
  }
  means.sort((a, b) => a - b);
  return {
    mean: mean(diffs),
    lo: means[Math.floor(0.025 * resamples)],
    hi: means[Math.floor(0.975 * resamples)],
  };
}

export interface ScoredPrediction {
  date: string;
  probs: number[];
  outcome: number;
}

export interface MetricSummary {
  n: number;
  accuracy: number;
  brier: number;
  logLoss: number;
  rps: number | null;
  ece: number;
  reliability: ReliabilityBin[];
}

export function summarise(preds: ScoredPrediction[], opts: { ordered?: boolean } = {}): MetricSummary {
  const n = preds.length;
  if (n === 0) {
    return { n: 0, accuracy: 0, brier: 0, logLoss: 0, rps: null, ece: 0, reliability: [] };
  }
  let correct = 0;
  for (const p of preds) {
    let best = 0;
    for (let k = 1; k < p.probs.length; k++) if (p.probs[k] > p.probs[best]) best = k;
    if (best === p.outcome) correct++;
  }
  const rel = reliability(
    preds.map((p) => p.probs),
    preds.map((p) => p.outcome),
  );
  return {
    n,
    accuracy: correct / n,
    brier: mean(preds.map((p) => brier(p.probs, p.outcome))),
    logLoss: mean(preds.map((p) => logLoss(p.probs, p.outcome))),
    rps: opts.ordered ? mean(preds.map((p) => rps(p.probs, p.outcome))) : null,
    ece: rel.ece,
    reliability: rel.bins,
  };
}

export function round(x: number, digits = 4): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}
