import { createHash } from "node:crypto";

export function clampProb(p: number, eps = 1e-6): number {
  return Math.min(1 - eps, Math.max(eps, p));
}

export function logit(p: number): number {
  const c = clampProb(p);
  return Math.log(c / (1 - c));
}

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/**
 * Shin (1991, 1993) 2-way de-vig solver via bisection.
 * Accounts for favorite-longshot bias rather than scaling odds naively.
 */
export function shinDevigTwoWay(oddsA: number, oddsB: number): {
  pA: number;
  pB: number;
  overround: number;
  z: number;
} {
  const qA = 1 / Math.max(1.01, oddsA);
  const qB = 1 / Math.max(1.01, oddsB);
  const sumQ = qA + qB;
  const overround = sumQ - 1;

  if (sumQ <= 1.0001) {
    return { pA: qA / sumQ, pB: qB / sumQ, overround, z: 0 };
  }

  const impliedFromZ = (z: number): [number, number] => {
    const pFromQ = (q: number) =>
      (Math.sqrt(z * z + 4 * (1 - z) * ((q * q) / sumQ)) - z) / (2 * (1 - z));
    return [pFromQ(qA), pFromQ(qB)];
  };

  let lo = 0;
  let hi = 0.45;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const [pA, pB] = impliedFromZ(mid);
    if (pA + pB > 1) lo = mid;
    else hi = mid;
  }

  const z = (lo + hi) / 2;
  const [rawA, rawB] = impliedFromZ(z);
  const norm = rawA + rawB;
  return {
    pA: rawA / norm,
    pB: rawB / norm,
    overround: Number(overround.toFixed(4)),
    z: Number(z.toFixed(5)),
  };
}

/**
 * 3-way multiplicative de-vig (Home / Draw / Away).
 */
export function devigThreeWay(
  oddsHome: number,
  oddsDraw: number,
  oddsAway: number,
): { pHome: number; pDraw: number; pAway: number; overround: number } {
  const qH = 1 / Math.max(1.01, oddsHome);
  const qD = 1 / Math.max(1.01, oddsDraw);
  const qA = 1 / Math.max(1.01, oddsAway);
  const sum = qH + qD + qA;
  return {
    pHome: qH / sum,
    pDraw: qD / sum,
    pAway: qA / sum,
    overround: Number((sum - 1).toFixed(4)),
  };
}

/**
 * Rational approximation of inverse standard normal CDF Phi^-1(p)
 * (Acklam's algorithm, max relative error < 1.15e-9).
 */
export function normalInvCdf(p: number): number {
  const x = clampProb(p, 1e-8);
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416,
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  if (x < pLow) {
    const q = Math.sqrt(-2 * Math.log(x));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (x <= pHigh) {
    const q = x - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - x));
  return -(
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

export function sha256Hex(payload: unknown): string {
  return createHash("sha256")
    .update(typeof payload === "string" ? payload : JSON.stringify(payload))
    .digest("hex");
}

export function rankedProbabilityScore(probs: number[], outcomeIndex: number): number {
  let cumP = 0;
  let cumO = 0;
  let total = 0;
  for (let k = 0; k < probs.length - 1; k++) {
    cumP += probs[k];
    cumO += k === outcomeIndex ? 1 : 0;
    total += (cumP - cumO) ** 2;
  }
  return total / Math.max(1, probs.length - 1);
}
