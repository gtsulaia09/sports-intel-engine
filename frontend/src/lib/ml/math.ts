export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export function std(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return Math.sqrt(s / (xs.length - 1));
}

/** Deterministic PRNG (mulberry32) so bootstrap intervals are reproducible. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Solves A x = b with Gaussian elimination and partial pivoting. */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) continue;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = Math.abs(M[i][i]) < 1e-12 ? 0 : s / M[i][i];
  }
  return x;
}

export interface LogisticModel {
  weights: number[];
  intercept: number;
  means: number[];
  scales: number[];
}

/**
 * L2-regularised binary logistic regression fitted with Newton-Raphson (IRLS).
 * Features are standardised internally; the intercept is not penalised.
 */
export function fitLogistic(
  X: number[][],
  y: number[],
  opts: { l2?: number; fitIntercept?: boolean; sampleWeights?: number[] } = {},
): LogisticModel {
  const l2 = opts.l2 ?? 1;
  const fitIntercept = opts.fitIntercept ?? true;
  const n = X.length;
  const p = n > 0 ? X[0].length : 0;
  const means = new Array<number>(p).fill(0);
  const scales = new Array<number>(p).fill(1);
  if (n === 0) return { weights: new Array<number>(p).fill(0), intercept: 0, means, scales };

  for (let j = 0; j < p; j++) {
    const col = X.map((r) => r[j]);
    means[j] = fitIntercept ? mean(col) : 0;
    const s = fitIntercept ? std(col) : Math.sqrt(mean(col.map((v) => v * v)));
    scales[j] = s > 1e-9 ? s : 1;
  }
  const Z = X.map((r) => r.map((v, j) => (v - means[j]) / scales[j]));
  const dim = p + 1;
  let w = new Array<number>(dim).fill(0);
  const sw = opts.sampleWeights ?? new Array<number>(n).fill(1);

  for (let iter = 0; iter < 30; iter++) {
    const grad = new Array<number>(dim).fill(0);
    const H: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
    for (let i = 0; i < n; i++) {
      let z = fitIntercept ? w[p] : 0;
      for (let j = 0; j < p; j++) z += w[j] * Z[i][j];
      const pr = sigmoid(z);
      const g = (pr - y[i]) * sw[i];
      const h = Math.max(1e-6, pr * (1 - pr)) * sw[i];
      for (let j = 0; j < p; j++) {
        grad[j] += g * Z[i][j];
        for (let k = 0; k <= j; k++) H[j][k] += h * Z[i][j] * Z[i][k];
        H[p][j] += h * Z[i][j];
      }
      grad[p] += g;
      H[p][p] += h;
    }
    for (let j = 0; j < p; j++) {
      grad[j] += l2 * w[j];
      H[j][j] += l2;
      for (let k = 0; k < j; k++) H[k][j] = H[j][k];
    }
    for (let j = 0; j < p; j++) H[j][p] = H[p][j];
    if (!fitIntercept) {
      grad[p] = 0;
      H[p][p] = 1;
      for (let j = 0; j < p; j++) {
        H[p][j] = 0;
        H[j][p] = 0;
      }
    } else {
      H[p][p] += 1e-6;
    }
    const step = solveLinear(H, grad);
    let maxStep = 0;
    for (let j = 0; j < dim; j++) {
      w[j] -= step[j];
      maxStep = Math.max(maxStep, Math.abs(step[j]));
    }
    if (maxStep < 1e-7) break;
  }
  w = w.map((v) => (Number.isFinite(v) ? v : 0));
  return { weights: w.slice(0, p), intercept: fitIntercept ? w[p] : 0, means, scales };
}

export function predictLogistic(model: LogisticModel, x: number[]): number {
  let z = model.intercept;
  for (let j = 0; j < model.weights.length; j++) {
    z += (model.weights[j] * (x[j] - model.means[j])) / model.scales[j];
  }
  return sigmoid(z);
}

/** Linear contribution of each (standardised) feature to the logit, for explanations. */
export function logisticContributions(model: LogisticModel, x: number[]): number[] {
  return model.weights.map((w, j) => (w * (x[j] - model.means[j])) / model.scales[j]);
}

export interface RidgeModel {
  weights: number[];
  intercept: number;
}

export function fitRidge(X: number[][], y: number[], l2 = 1): RidgeModel {
  const n = X.length;
  const p = n > 0 ? X[0].length : 0;
  if (n === 0) return { weights: new Array<number>(p).fill(0), intercept: 0 };
  const xm = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) xm[j] = mean(X.map((r) => r[j]));
  const ym = mean(y);
  const A: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const b = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      const xj = X[i][j] - xm[j];
      b[j] += xj * (y[i] - ym);
      for (let k = 0; k < p; k++) A[j][k] += xj * (X[i][k] - xm[k]);
    }
  }
  for (let j = 0; j < p; j++) A[j][j] += l2;
  const w = solveLinear(A, b);
  let intercept = ym;
  for (let j = 0; j < p; j++) intercept -= w[j] * xm[j];
  return { weights: w, intercept };
}

export function predictRidge(model: RidgeModel, x: number[]): number {
  let z = model.intercept;
  for (let j = 0; j < model.weights.length; j++) z += model.weights[j] * x[j];
  return z;
}
