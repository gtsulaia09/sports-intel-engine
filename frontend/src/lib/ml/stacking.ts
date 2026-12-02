import { solveLinear } from "./math";

/**
 * Log-linear (conditional-logit) pooling of several probability forecasts:
 *
 *   p_k ∝ exp( b_k + Σ_j w_j · log q_jk )
 *
 * One weight per input model (shared across outcomes) plus one bias per outcome (the reference outcome's
 * bias is fixed at 0). This is a calibrated ensemble: the weights decide how much each model is trusted,
 * their sum acts as a temperature (sharpening or flattening over/under-confident inputs) and the biases
 * fix systematic outcome-level miscalibration such as under-predicted draws.
 *
 * The objective is convex, so Newton's method converges in a handful of iterations.
 */
export interface LogLinearPool {
  weights: number[];
  bias: number[];
  /** Number of rows the pool was fitted on (0 = fallback/default pool). */
  n: number;
}

export interface PoolRow {
  /** inputs[j][k] = probability that model j gives to outcome k. */
  inputs: number[][];
  y: number;
  w?: number;
}

const EPS = 1e-6;

function features(inputs: number[][], k: number, nClasses: number, ref: number): number[] {
  const f: number[] = inputs.map((q) => Math.log(Math.max(EPS, q[k])));
  for (let c = 0; c < nClasses; c++) if (c !== ref) f.push(c === k ? 1 : 0);
  return f;
}

export function defaultPool(nModels: number, nClasses: number): LogLinearPool {
  return { weights: new Array<number>(nModels).fill(1 / nModels), bias: new Array<number>(nClasses).fill(0), n: 0 };
}

export function applyPool(pool: LogLinearPool, inputs: number[][]): number[] {
  const nClasses = inputs[0].length;
  const logits = new Array<number>(nClasses);
  let max = -Infinity;
  for (let k = 0; k < nClasses; k++) {
    let z = pool.bias[k] ?? 0;
    for (let j = 0; j < inputs.length; j++) z += pool.weights[j] * Math.log(Math.max(EPS, inputs[j][k]));
    logits[k] = z;
    if (z > max) max = z;
  }
  let s = 0;
  const out = logits.map((z) => {
    const e = Math.exp(z - max);
    s += e;
    return e;
  });
  return out.map((v) => v / s);
}

/**
 * Maximum-likelihood fit with a small ridge penalty pulling the weights towards `prior` (default: equal
 * weights) so that a pool fitted on few rows stays close to a plain geometric average.
 */
export function fitPool(
  rows: PoolRow[],
  nModels: number,
  nClasses: number,
  opts: { l2?: number; ref?: number; prior?: number[]; iterations?: number } = {},
): LogLinearPool {
  const ref = opts.ref ?? nClasses - 1;
  const l2 = opts.l2 ?? 2;
  const prior = opts.prior ?? new Array<number>(nModels).fill(1 / nModels);
  const dim = nModels + nClasses - 1;
  if (rows.length === 0) return defaultPool(nModels, nClasses);
  const theta = [...prior, ...new Array<number>(nClasses - 1).fill(0)];
  const feats = rows.map((r) => Array.from({ length: nClasses }, (_, k) => features(r.inputs, k, nClasses, ref)));

  for (let iter = 0; iter < (opts.iterations ?? 25); iter++) {
    const grad = new Array<number>(dim).fill(0);
    const H: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
    for (let i = 0; i < rows.length; i++) {
      const w = rows[i].w ?? 1;
      const f = feats[i];
      const z = f.map((fk) => fk.reduce((s, v, d) => s + v * theta[d], 0));
      const m = Math.max(...z);
      const e = z.map((v) => Math.exp(v - m));
      const se = e.reduce((a, b) => a + b, 0);
      const p = e.map((v) => v / se);
      const fbar = new Array<number>(dim).fill(0);
      for (let k = 0; k < nClasses; k++) for (let d = 0; d < dim; d++) fbar[d] += p[k] * f[k][d];
      for (let d = 0; d < dim; d++) grad[d] += w * (fbar[d] - f[rows[i].y][d]);
      for (let k = 0; k < nClasses; k++) {
        if (p[k] < 1e-12) continue;
        for (let a = 0; a < dim; a++) {
          const da = f[k][a] - fbar[a];
          if (da === 0) continue;
          for (let b = 0; b <= a; b++) H[a][b] += w * p[k] * da * (f[k][b] - fbar[b]);
        }
      }
    }
    for (let a = 0; a < dim; a++) for (let b = 0; b < a; b++) H[b][a] = H[a][b];
    for (let j = 0; j < nModels; j++) {
      grad[j] += l2 * (theta[j] - prior[j]);
      H[j][j] += l2;
    }
    for (let d = nModels; d < dim; d++) H[d][d] += 1e-6;
    const step = solveLinear(H, grad);
    let maxStep = 0;
    for (let d = 0; d < dim; d++) {
      const s = Math.max(-1, Math.min(1, step[d]));
      theta[d] -= s;
      maxStep = Math.max(maxStep, Math.abs(s));
    }
    if (maxStep < 1e-7) break;
  }
  const bias = new Array<number>(nClasses).fill(0);
  let b = nModels;
  for (let c = 0; c < nClasses; c++) if (c !== ref) bias[c] = theta[b++];
  return { weights: theta.slice(0, nModels).map((v) => (Number.isFinite(v) ? v : 0)), bias: bias.map((v) => (Number.isFinite(v) ? v : 0)), n: rows.length };
}

/**
 * Keeps a rolling set of out-of-sample component forecasts and refits the pool on a schedule.
 * Only rows whose outcome is already known (added after the match) are ever used, so a forecast can
 * never be informed by its own result.
 */
export class RollingPool {
  private rows: Array<PoolRow & { day: number }> = [];
  pool: LogLinearPool;

  constructor(
    readonly nModels: number,
    readonly nClasses: number,
    readonly opts: { windowDays: number; minRows: number; l2?: number; prior?: number[]; ref?: number; maxRows?: number },
  ) {
    this.pool = opts.prior
      ? { weights: [...opts.prior], bias: new Array<number>(nClasses).fill(0), n: 0 }
      : defaultPool(nModels, nClasses);
  }

  add(day: number, inputs: number[][], y: number): void {
    this.rows.push({ day, inputs, y });
  }

  refit(today: number): void {
    const from = today - this.opts.windowDays;
    this.rows = this.rows.filter((r) => r.day >= from);
    let usable = this.rows.filter((r) => r.day < today);
    if (usable.length < this.opts.minRows) return;
    const max = this.opts.maxRows ?? Infinity;
    if (usable.length > max) {
      // Even stride over the window keeps the fit representative while bounding its cost.
      const stride = usable.length / max;
      usable = Array.from({ length: max }, (_, k) => usable[Math.floor(k * stride)]);
    }
    this.pool = fitPool(usable, this.nModels, this.nClasses, { l2: this.opts.l2, prior: this.opts.prior, ref: this.opts.ref });
  }

  apply(inputs: number[][]): number[] {
    return applyPool(this.pool, inputs);
  }

  get size(): number {
    return this.rows.length;
  }
}
