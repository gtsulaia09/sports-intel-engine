/**
 * Removes the bookmaker margin from decimal odds.
 * Shin (1993) is used for every market size: it models a share z of insider money
 * and, unlike simple proportional scaling, accounts for the favourite-longshot bias.
 */
export function shinDevig(odds: number[]): { probs: number[]; overround: number; z: number } {
  const q = odds.map((o) => 1 / Math.max(1.01, o));
  const sumQ = q.reduce((a, b) => a + b, 0);
  const overround = sumQ - 1;
  if (sumQ <= 1.0001) return { probs: q.map((v) => v / sumQ), overround, z: 0 };

  const fromZ = (z: number) =>
    q.map((qi) => (Math.sqrt(z * z + 4 * (1 - z) * ((qi * qi) / sumQ)) - z) / (2 * (1 - z)));

  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const total = fromZ(mid).reduce((a, b) => a + b, 0);
    if (total > 1) lo = mid;
    else hi = mid;
  }
  const z = (lo + hi) / 2;
  const raw = fromZ(z);
  const norm = raw.reduce((a, b) => a + b, 0);
  return { probs: raw.map((v) => v / norm), overround, z };
}

export function proportionalDevig(odds: number[]): number[] {
  const q = odds.map((o) => 1 / Math.max(1.01, o));
  const s = q.reduce((a, b) => a + b, 0);
  return q.map((v) => v / s);
}
