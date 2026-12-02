import { shinDevig } from "./devig";
import { fitPoisson, poissonPmf, scoreGrid, dayNumber, type FbMatch, type FbStats, type PoissonParams } from "./football";
import { bootstrapMeanCi, logLoss } from "./metrics";
import { buildTierReport, type TierReport, type TierTargets } from "./picks";
import { RollingPool } from "./stacking";

/**
 * Football match-event markets, all evaluated with the same chronological walk-forward as 1X2:
 *
 * - Goals (over/under 1.5, 2.5, 3.5; both teams to score; half-time/full-time) come from a Dixon–Coles
 *   score grid. Two grids are built per match: one from the statistical goal model, one from goal rates
 *   implied by the pre-match 1X2 and over/under 2.5 odds. A calibrated stack combines them.
 * - Count statistics (corners, yellow cards, shots, shots on target, fouls) use per-league, time-decayed
 *   "for/against" team strengths fitted exactly like the goal model, a negative-binomial total with a
 *   walk-forward dispersion estimate, a referee multiplier for cards where the source names referees, and
 *   a calibrated stack against the league base rate.
 * - Red cards: probability of at least one, scaled from the expected yellow cards.
 *
 * Every number comes from football-data.co.uk match rows; markets without a real data column (throw-ins,
 * offsides, possession) are not modelled.
 */

export type StatKey = "corners" | "yellows" | "shots" | "shotsOnTarget" | "fouls";
export const STAT_KEYS: StatKey[] = ["corners", "yellows", "shots", "shotsOnTarget", "fouls"];

export const STAT_LINES: Record<StatKey, number[]> = {
  corners: [8.5, 9.5, 10.5, 11.5],
  yellows: [2.5, 3.5, 4.5, 5.5],
  shots: [20.5, 23.5, 26.5],
  shotsOnTarget: [6.5, 8.5, 10.5],
  fouls: [19.5, 22.5, 25.5],
};
export const GOAL_LINES = [1.5, 2.5, 3.5];

export type MarketFamily = "goals" | "btts" | "htft" | "corners" | "yellows" | "reds" | "shots" | "shotsOnTarget" | "fouls";

export interface MarketDef {
  id: string;
  family: MarketFamily;
  line?: number;
  /** Outcome keys, translated in the UI (e.g. ["over", "under"]). */
  outcomes: string[];
}

const HTFT_OUTCOMES = ["HH", "HD", "HA", "DH", "DD", "DA", "AH", "AD", "AA"];

export const MARKETS: MarketDef[] = [
  ...GOAL_LINES.map((line) => ({ id: `goals_${line}`, family: "goals" as const, line, outcomes: ["over", "under"] })),
  { id: "btts", family: "btts", outcomes: ["yes", "no"] },
  { id: "htft", family: "htft", outcomes: HTFT_OUTCOMES },
  ...STAT_KEYS.flatMap((stat) =>
    STAT_LINES[stat].map((line) => ({ id: `${stat}_${line}`, family: stat as MarketFamily, line, outcomes: ["over", "under"] })),
  ),
  { id: "reds_any", family: "reds", outcomes: ["yes", "no"] },
];

export const MARKET_SOURCES: Record<MarketFamily, { columns: string[]; benchmark?: string[] }> = {
  goals: { columns: ["FTHG", "FTAG", "AvgH/D/A", "Avg>2.5", "Avg<2.5"], benchmark: ["AvgC>2.5", "AvgC<2.5"] },
  btts: { columns: ["FTHG", "FTAG", "AvgH/D/A", "Avg>2.5", "Avg<2.5"] },
  htft: { columns: ["HTHG", "HTAG", "FTHG", "FTAG", "AvgH/D/A", "Avg>2.5", "Avg<2.5"] },
  corners: { columns: ["HC", "AC"] },
  yellows: { columns: ["HY", "AY", "Referee"] },
  reds: { columns: ["HR", "AR", "HY", "AY"] },
  shots: { columns: ["HS", "AS"] },
  shotsOnTarget: { columns: ["HST", "AST"] },
  fouls: { columns: ["HF", "AF"] },
};

/* ------------------------------------------------------------------ goal grids */

const HALF_MAX = 7;

/** Goal rates implied by pre-match odds: match the 1X2 supremacy and, when present, the over 2.5 price. */
export function impliedLambdas(odds1x2: number[] | null | undefined, oddsOU: number[] | null | undefined, rho: number): [number, number] | null {
  if (!odds1x2) return null;
  const m = shinDevig(odds1x2).probs;
  const over = oddsOU ? shinDevig(oddsOU).probs[0] : null;
  const target = (lh: number, la: number): [number, number] => {
    const g = scoreGrid(lh, la, rho);
    return over === null ? [g.pHome - m[0], g.pAway - m[2]] : [g.pHome - g.pAway - (m[0] - m[2]), g.pOver25 - over];
  };
  let lh = 1.45;
  let la = 1.15;
  for (let iter = 0; iter < 30; iter++) {
    const f = target(lh, la);
    if (Math.abs(f[0]) + Math.abs(f[1]) < 1e-6) break;
    const e = 1e-4;
    const fh = target(lh + e, la);
    const fa = target(lh, la + e);
    const j = [
      [(fh[0] - f[0]) / e, (fa[0] - f[0]) / e],
      [(fh[1] - f[1]) / e, (fa[1] - f[1]) / e],
    ];
    const det = j[0][0] * j[1][1] - j[0][1] * j[1][0];
    if (Math.abs(det) < 1e-12) break;
    const dh = (f[0] * j[1][1] - f[1] * j[0][1]) / det;
    const da = (j[0][0] * f[1] - j[1][0] * f[0]) / det;
    lh = Math.min(6, Math.max(0.08, lh - Math.max(-0.5, Math.min(0.5, dh))));
    la = Math.min(6, Math.max(0.08, la - Math.max(-0.5, Math.min(0.5, da))));
  }
  return [lh, la];
}

/** Goal markets from one pair of full-time goal rates and the league's first-half share of goals. */
export function goalMarkets(lh: number, la: number, rho: number, firstHalfShare: number): Record<string, number[]> {
  const g = scoreGrid(lh, la, rho);
  const out: Record<string, number[]> = {};
  for (const line of GOAL_LINES) {
    let over = 0;
    g.matrix.forEach((row, h) => row.forEach((p, a) => (h + a > line ? (over += p) : 0)));
    out[`goals_${line}`] = [over, 1 - over];
  }
  out.btts = [g.pBtts, 1 - g.pBtts];
  // Half-time/full-time: independent Poisson halves with the league's first-half share of goals.
  const s = firstHalfShare;
  const h1 = (k: number, l: number) => poissonPmf(k, l);
  const res = (x: number, y: number) => (x > y ? 0 : x === y ? 1 : 2);
  const htft = new Array<number>(9).fill(0);
  const ph1 = Array.from({ length: HALF_MAX + 1 }, (_, k) => h1(k, lh * s));
  const pa1 = Array.from({ length: HALF_MAX + 1 }, (_, k) => h1(k, la * s));
  const ph2 = Array.from({ length: HALF_MAX + 1 }, (_, k) => h1(k, lh * (1 - s)));
  const pa2 = Array.from({ length: HALF_MAX + 1 }, (_, k) => h1(k, la * (1 - s)));
  for (let i = 0; i <= HALF_MAX; i++)
    for (let j = 0; j <= HALF_MAX; j++) {
      const pHt = ph1[i] * pa1[j];
      const ht = res(i, j);
      for (let k = 0; k <= HALF_MAX; k++)
        for (let l = 0; l <= HALF_MAX; l++) htft[ht * 3 + res(i + k, j + l)] += pHt * ph2[k] * pa2[l];
    }
  const tot = htft.reduce((a, b) => a + b, 0);
  out.htft = htft.map((v) => v / tot);
  return out;
}

/* ------------------------------------------------------------------ counts */

/** P(total > line) for a negative binomial with mean `mu` and variance `phi * mu` (Poisson when phi ≤ 1). */
export function overProbability(mu: number, phi: number, line: number): number {
  const kMax = Math.floor(line);
  let cdf = 0;
  if (phi <= 1.02) {
    for (let k = 0; k <= kMax; k++) cdf += poissonPmf(k, mu);
  } else {
    const r = mu / (phi - 1);
    const p = r / (r + mu);
    let pmf = Math.pow(p, r);
    for (let k = 0; k <= kMax; k++) {
      cdf += pmf;
      pmf *= ((k + r) / (k + 1)) * (1 - p);
    }
  }
  return Math.min(1 - 1e-6, Math.max(1e-6, 1 - cdf));
}

interface CountModel {
  params: Map<string, PoissonParams>;
  lastFit: Map<string, number>;
  history: Map<string, FbMatch[]>;
  /** Rolling sums for the dispersion of match totals: Σ(y-μ)², Σμ. */
  sq: number;
  mu: number;
}

/** Decay and ridge strength of the for/against count models, per statistic (tuned before the test window). */
export interface StatConfig {
  xi: number;
  reg: number;
}
export const DEFAULT_STAT_CONFIG: Record<StatKey, StatConfig> = {
  corners: { xi: 0.002, reg: 5 },
  yellows: { xi: 0.002, reg: 5 },
  shots: { xi: 0.002, reg: 5 },
  shotsOnTarget: { xi: 0.002, reg: 5 },
  fouls: { xi: 0.002, reg: 5 },
};
const REFEREE_SHRINK = 8;
const DECAY_PER_DAY = 0.002;

interface RefereeState {
  /** Decayed sums of observed and expected yellow cards in the referee's matches. */
  obs: number;
  exp: number;
  day: number;
}

export interface MarketRow {
  id: string;
  date: string;
  league: string;
  y: number;
  blend: number[];
  model: number[];
  baseline: number[];
  /** Pre-match market-implied probabilities (goals markets only). */
  implied?: number[];
  /** De-vigged closing over/under 2.5 (benchmark only). */
  closing?: number[];
  /** Expected total for count statistics (model, baseline) and the actual total. */
  expected?: { model: number; baseline: number; actual: number };
}

export interface MarketsState {
  counts: Record<StatKey, CountModel>;
  referees: Map<string, RefereeState>;
  rates: Map<string, Record<string, number[]>>;
  globalRates: Record<string, number[]>;
  leagueAvg: Map<string, Record<StatKey | "reds" | "htShare", [number, number]>>;
  pools: Map<string, { withOdds: RollingPool; noOdds: RollingPool }>;
  rho: number;
}

export interface MarketForecast {
  probs: Record<string, number[]>;
  /** League base rate per market at forecast time (used to decide whether a line is a pick). */
  baseline: Record<string, number[]>;
  expected: Partial<Record<StatKey, [number, number]>>;
  lambdas: [number, number] | null;
  implied: [number, number] | null;
}

const POOL_WINDOW = 1100;
const POOL_MIN = 1500;

function newState(): MarketsState {
  const counts = Object.fromEntries(
    STAT_KEYS.map((k) => [k, { params: new Map(), lastFit: new Map(), history: new Map(), sq: 0, mu: 0 }]),
  ) as Record<StatKey, CountModel>;
  const pools = new Map<string, { withOdds: RollingPool; noOdds: RollingPool }>();
  for (const m of MARKETS) {
    const k = m.outcomes.length;
    const isGoals = m.family === "goals" || m.family === "btts" || m.family === "htft";
    pools.set(m.id, {
      withOdds: new RollingPool(isGoals ? 3 : 2, k, { windowDays: POOL_WINDOW, minRows: POOL_MIN, prior: isGoals ? [0.25, 0.75, 0] : [0.9, 0.1], ref: k - 1 }),
      noOdds: new RollingPool(2, k, { windowDays: POOL_WINDOW, minRows: POOL_MIN, prior: [0.9, 0.1], ref: k - 1 }),
    });
  }
  return { counts, referees: new Map(), rates: new Map(), globalRates: {}, leagueAvg: new Map(), pools, rho: -0.05 };
}

function statPair(s: FbStats, k: StatKey): [number, number] {
  return s[k];
}

function baseRate(state: MarketsState, league: string, id: string, k: number): number[] {
  const l = state.rates.get(league)?.[id];
  const g = state.globalRates[id];
  const prior = g && g.reduce((a, b) => a + b, 0) > 0 ? g : new Array<number>(k).fill(1);
  const gs = prior.reduce((a, b) => a + b, 0);
  const counts = l ?? new Array<number>(k).fill(0);
  const n = counts.reduce((a, b) => a + b, 0);
  // League frequency shrunk towards the all-league frequency (20 pseudo-matches).
  return counts.map((c, i) => (c + (20 * prior[i]) / gs) / (n + 20));
}

function leagueMean(state: MarketsState, league: string, key: StatKey | "reds" | "htShare", fallback: number): number {
  const v = state.leagueAvg.get(league)?.[key];
  return v && v[1] > 5 ? v[0] / v[1] : fallback;
}

/**
 * How many more (or fewer) yellow cards a referee shows than the teams' card rates predict, as a ratio
 * shrunk towards 1 with REFEREE_SHRINK matches' worth of average bookings.
 */
function refereeFactor(state: MarketsState, referee: string | null | undefined, today: number): number {
  if (!referee) return 1;
  const r = state.referees.get(referee);
  if (!r) return 1;
  const decay = Math.exp(-DECAY_PER_DAY * (today - r.day));
  const pseudo = REFEREE_SHRINK * 4;
  return (r.obs * decay + pseudo) / (r.exp * decay + pseudo);
}

/** Expected [home, away] counts for a statistic from the fitted for/against strengths. */
function expectedCounts(state: MarketsState, stat: StatKey, league: string, home: string, away: string): [number, number] | null {
  const p = state.counts[stat].params.get(league);
  if (!p) return null;
  const mu = p.mu.get(league);
  const h = p.home.get(league);
  if (mu === undefined || h === undefined) return null;
  return [
    Math.exp(mu + h + (p.att.get(home) ?? 0) - (p.def.get(away) ?? 0)),
    Math.exp(mu + (p.att.get(away) ?? 0) - (p.def.get(home) ?? 0)),
  ];
}

function dispersion(c: CountModel): number {
  return c.mu > 50 ? Math.max(1, c.sq / c.mu) : 1.2;
}

export interface MarketInput {
  league: string;
  home: string;
  away: string;
  date: string;
  lambdas: [number, number] | null;
  /** Dixon–Coles correction from the same pre-match fit as `lambdas`. */
  rho: number;
  odds: number[] | null | undefined;
  ouOdds: number[] | null | undefined;
  referee: string | null | undefined;
}

/** Component forecasts for every market; shared by the backtest and live fixtures. */
export function marketComponents(state: MarketsState, input: MarketInput): {
  model: Record<string, number[]>;
  implied: Record<string, number[]> | null;
  baseline: Record<string, number[]>;
  expected: Partial<Record<StatKey, [number, number]>>;
  impliedLambdas: [number, number] | null;
} {
  const today = dayNumber(input.date);
  state.rho = input.rho;
  const share = leagueMean(state, input.league, "htShare", 0.45);
  const model: Record<string, number[]> = {};
  const baseline: Record<string, number[]> = {};
  for (const m of MARKETS) baseline[m.id] = baseRate(state, input.league, m.id, m.outcomes.length);
  if (input.lambdas) Object.assign(model, goalMarkets(input.lambdas[0], input.lambdas[1], state.rho, share));
  const il = impliedLambdas(input.odds, input.ouOdds, state.rho);
  const implied = il ? goalMarkets(il[0], il[1], state.rho, share) : null;
  const expected: Partial<Record<StatKey, [number, number]>> = {};
  for (const stat of STAT_KEYS) {
    let e = expectedCounts(state, stat, input.league, input.home, input.away);
    if (!e) continue;
    if (stat === "yellows") {
      const f = refereeFactor(state, input.referee, today);
      e = [e[0] * f, e[1] * f];
    }
    expected[stat] = e;
    const phi = dispersion(state.counts[stat]);
    for (const line of STAT_LINES[stat]) {
      const over = overProbability(e[0] + e[1], phi, line);
      model[`${stat}_${line}`] = [over, 1 - over];
    }
  }
  if (expected.yellows) {
    const avgY = leagueMean(state, input.league, "yellows", 4);
    const avgR = leagueMean(state, input.league, "reds", 0.12);
    const lam = avgR * ((expected.yellows[0] + expected.yellows[1]) / Math.max(0.5, avgY));
    model.reds_any = [1 - Math.exp(-lam), Math.exp(-lam)];
  }
  return { model, implied, baseline, expected, impliedLambdas: il };
}

export function marketForecast(state: MarketsState, input: MarketInput): MarketForecast {
  return combineComponents(state, input, marketComponents(state, input));
}

function combineComponents(state: MarketsState, input: MarketInput, c: ReturnType<typeof marketComponents>): MarketForecast {
  const probs: Record<string, number[]> = {};
  for (const m of MARKETS) {
    const model = c.model[m.id];
    if (!model) continue;
    const pools = state.pools.get(m.id);
    if (!pools) continue;
    const isGoals = m.family === "goals" || m.family === "btts" || m.family === "htft";
    probs[m.id] =
      isGoals && c.implied?.[m.id]
        ? pools.withOdds.apply([model, c.implied[m.id], c.baseline[m.id]])
        : pools.noOdds.apply([model, c.baseline[m.id]]);
  }
  return { probs, baseline: c.baseline, expected: c.expected, lambdas: input.lambdas, implied: c.impliedLambdas };
}

function outcomeOf(m: FbMatch, def: MarketDef): number | null {
  const goals = m.hg + m.ag;
  switch (def.family) {
    case "goals":
      return goals > (def.line as number) ? 0 : 1;
    case "btts":
      return m.hg > 0 && m.ag > 0 ? 0 : 1;
    case "htft": {
      if (!m.ht) return null;
      const r = (x: number, y: number) => (x > y ? 0 : x === y ? 1 : 2);
      return r(m.ht[0], m.ht[1]) * 3 + r(m.hg, m.ag);
    }
    case "reds":
      return m.stats ? (m.stats.reds[0] + m.stats.reds[1] > 0 ? 0 : 1) : null;
    default: {
      if (!m.stats) return null;
      const s = statPair(m.stats, def.family as StatKey);
      return s[0] + s[1] > (def.line as number) ? 0 : 1;
    }
  }
}

export interface MarketsWalkForward {
  state: MarketsState;
  rows: Map<string, MarketRow[]>;
}

/**
 * Chronological walk-forward over all markets. `goals` holds the goal model's pre-match rates and low-score
 * correction for each match (from the 1X2 walk-forward, which also uses only earlier matches).
 */
export function walkForwardMarkets(
  matches: FbMatch[],
  goals: Map<string, { lambdas: [number, number]; rho: number }>,
  opts: { predictFrom: string; refitDays?: number; statConfig?: Record<StatKey, StatConfig>; stats?: StatKey[] } = {
    predictFrom: "2019-08-01",
  },
): MarketsWalkForward {
  const refitDays = opts.refitDays ?? 7;
  const statConfig = opts.statConfig ?? DEFAULT_STAT_CONFIG;
  const activeStats = opts.stats ?? STAT_KEYS;
  const state = newState();
  const rows = new Map<string, MarketRow[]>(MARKETS.map((m) => [m.id, []]));
  const sorted = [...matches].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  let i = 0;
  let lastMonth = "";
  while (i < sorted.length) {
    const date = sorted[i].date;
    let j = i;
    while (j < sorted.length && sorted[j].date === date) j++;
    const day = sorted.slice(i, j);
    i = j;
    const today = dayNumber(date);
    if (date.slice(0, 7) !== lastMonth) {
      for (const p of state.pools.values()) {
        p.withOdds.refit(today);
        p.noOdds.refit(today);
      }
      lastMonth = date.slice(0, 7);
    }
    for (const league of new Set(day.map((m) => m.league))) {
      for (const stat of activeStats) {
        const c = state.counts[stat];
        const hist = c.history.get(league) ?? [];
        const last = c.lastFit.get(league);
        if (hist.length > 100 && (last === undefined || today - last >= refitDays)) {
          const cfg = { ...statConfig[stat], maxAgeDays: 800, eloPrior: 0 };
          c.params.set(league, fitPoisson(hist, today, cfg, c.params.get(league) ?? null, last === undefined ? 30 : 6));
          c.lastFit.set(league, today);
        }
      }
    }
    for (const m of day) {
      const g = goals.get(m.id);
      const input: MarketInput = {
        league: m.league,
        home: m.home,
        away: m.away,
        date: m.date,
        lambdas: g?.lambdas ?? null,
        rho: g?.rho ?? -0.05,
        odds: m.oddsPre,
        ouOdds: m.ouPre,
        referee: m.referee,
      };
      const comp = marketComponents(state, input);
      const fc = combineComponents(state, input, comp);
      for (const def of MARKETS) {
        const y = outcomeOf(m, def);
        const model = comp.model[def.id];
        if (y === null || !model) continue;
        const isGoals = def.family === "goals" || def.family === "btts" || def.family === "htft";
        const implied = comp.implied?.[def.id];
        if (date >= opts.predictFrom) {
          const row: MarketRow = { id: m.id, date, league: m.league, y, blend: fc.probs[def.id], model, baseline: comp.baseline[def.id] };
          if (implied) row.implied = implied;
          if (def.id === "goals_2.5" && m.ouClose) row.closing = shinDevig(m.ouClose).probs;
          if (!isGoals && def.family !== "reds" && m.stats) {
            const stat = def.family as StatKey;
            const e = comp.expected[stat];
            if (e && def.line === STAT_LINES[stat][0]) {
              const s = statPair(m.stats, stat);
              row.expected = { model: e[0] + e[1], baseline: leagueMean(state, m.league, stat, e[0] + e[1]), actual: s[0] + s[1] };
            }
          }
          (rows.get(def.id) as MarketRow[]).push(row);
          const pools = state.pools.get(def.id);
          if (pools) {
            if (isGoals && implied) pools.withOdds.add(today, [model, implied, comp.baseline[def.id]], y);
            else pools.noOdds.add(today, [model, comp.baseline[def.id]], y);
          }
        }
      }
    }
    // Learn from the day's results only after every forecast for the day has been made.
    for (const m of day) {
      for (const def of MARKETS) {
        const y = outcomeOf(m, def);
        if (y === null) continue;
        const lr = state.rates.get(m.league) ?? {};
        lr[def.id] = lr[def.id] ?? new Array<number>(def.outcomes.length).fill(0);
        lr[def.id][y]++;
        state.rates.set(m.league, lr);
        state.globalRates[def.id] = state.globalRates[def.id] ?? new Array<number>(def.outcomes.length).fill(0);
        state.globalRates[def.id][y]++;
      }
      const avg = state.leagueAvg.get(m.league) ?? ({} as Record<StatKey | "reds" | "htShare", [number, number]>);
      const bump = (k: StatKey | "reds" | "htShare", v: number, w = 1) => {
        const cur = avg[k] ?? [0, 0];
        avg[k] = [cur[0] * 0.998 + v, cur[1] * 0.998 + w];
      };
      if (m.ht && m.hg + m.ag > 0) bump("htShare", m.ht[0] + m.ht[1], m.hg + m.ag);
      if (m.stats) {
        for (const stat of STAT_KEYS) {
          const s = statPair(m.stats, stat);
          bump(stat, s[0] + s[1]);
          const e = expectedCounts(state, stat, m.league, m.home, m.away);
          if (e) {
            const c = state.counts[stat];
            c.sq = c.sq * 0.9995 + (s[0] + s[1] - e[0] - e[1]) ** 2;
            c.mu = c.mu * 0.9995 + e[0] + e[1];
          }
          const hist = state.counts[stat].history.get(m.league);
          const mapped = { ...m, hg: s[0], ag: s[1] };
          if (hist) hist.push(mapped);
          else state.counts[stat].history.set(m.league, [mapped]);
        }
        bump("reds", m.stats.reds[0] + m.stats.reds[1]);
        if (m.referee) {
          const e = expectedCounts(state, "yellows", m.league, m.home, m.away);
          const expY = e ? e[0] + e[1] : leagueMean(state, m.league, "yellows", 4);
          const r = state.referees.get(m.referee);
          const decay = r ? Math.exp(-DECAY_PER_DAY * (today - r.day)) : 1;
          state.referees.set(m.referee, {
            obs: (r?.obs ?? 0) * decay + m.stats.yellows[0] + m.stats.yellows[1],
            exp: (r?.exp ?? 0) * decay + expY,
            day: today,
          });
        }
      }
      state.leagueAvg.set(m.league, avg);
    }
  }
  const end = sorted.length > 0 ? dayNumber(sorted[sorted.length - 1].date) + 1 : 0;
  for (const p of state.pools.values()) {
    p.withOdds.refit(end);
    p.noOdds.refit(end);
  }
  return { state, rows };
}

/* ------------------------------------------------------------------ reports */

export interface ScoreSet {
  logLoss: number;
  brier: number;
  hitRate: number;
}

export interface MarketReport {
  id: string;
  family: MarketFamily;
  line?: number;
  outcomes: string[];
  n: number;
  blend: ScoreSet;
  model: ScoreSet;
  baseline: ScoreSet;
  /** Pre-match market-implied probabilities (goals markets with odds). */
  implied?: ScoreSet & { n: number };
  /** De-vigged closing over/under 2.5 on the same matches (benchmark only). */
  closing?: ScoreSet & { n: number; blendOnSame: ScoreSet };
  vsBaseline: { logLossDiff: number; lo: number; hi: number };
  /** Mean absolute error of the expected total vs the league average (count statistics). */
  mae?: { model: number; baseline: number; n: number };
  tiers: TierReport | null;
  leagues: string[];
}

function scores(rows: Array<{ p: number[]; y: number }>): ScoreSet {
  let ll = 0;
  let br = 0;
  let hit = 0;
  for (const r of rows) {
    ll += logLoss(r.p, r.y);
    for (let k = 0; k < r.p.length; k++) br += (r.p[k] - (k === r.y ? 1 : 0)) ** 2;
    let best = 0;
    for (let k = 1; k < r.p.length; k++) if (r.p[k] > r.p[best]) best = k;
    hit += best === r.y ? 1 : 0;
  }
  const n = Math.max(1, rows.length);
  return { logLoss: ll / n, brier: br / n, hitRate: hit / n };
}

export const MARKET_TIER_TARGETS: TierTargets = { strong: 0.75, lean: 0.65 };

/**
 * A market line only counts as a pick when the forecast is at least this much more confident than the
 * league's base rate for the same side. Without it, lines such as "over 19.5 fouls" or "no red card" would
 * be "strong picks" in almost every match while saying nothing the league average does not already say.
 */
export const MARKET_MIN_LIFT = 0.05;

/** True when the forecast's favourite side beats the league base rate for that side by MARKET_MIN_LIFT. */
export function beatsBaseRate(p: number[], base: number[]): boolean {
  let k = 0;
  for (let i = 1; i < p.length; i++) if (p[i] > p[k]) k = i;
  return p[k] - (base[k] ?? 0) >= MARKET_MIN_LIFT;
}

export function buildMarketReports(wf: MarketsWalkForward, testStart: string, tierFrom: string): MarketReport[] {
  const out: MarketReport[] = [];
  for (const def of MARKETS) {
    const all = wf.rows.get(def.id) ?? [];
    const test = all.filter((r) => r.date >= testStart && r.blend);
    if (test.length === 0) continue;
    const pick = (k: "blend" | "model" | "baseline") => scores(test.map((r) => ({ p: r[k], y: r.y })));
    const withImplied = test.filter((r) => r.implied);
    const withClosing = test.filter((r) => r.closing);
    const diffs = test.map((r) => logLoss(r.blend, r.y) - logLoss(r.baseline, r.y));
    const ci = bootstrapMeanCi(diffs, 1000, 13);
    const withExp = test.filter((r) => r.expected);
    const binary = def.outcomes.length === 2;
    out.push({
      id: def.id,
      family: def.family,
      line: def.line,
      outcomes: def.outcomes,
      n: test.length,
      blend: pick("blend"),
      model: pick("model"),
      baseline: pick("baseline"),
      implied: withImplied.length ? { n: withImplied.length, ...scores(withImplied.map((r) => ({ p: r.implied as number[], y: r.y }))) } : undefined,
      closing: withClosing.length
        ? {
            n: withClosing.length,
            ...scores(withClosing.map((r) => ({ p: r.closing as number[], y: r.y }))),
            blendOnSame: scores(withClosing.map((r) => ({ p: r.blend, y: r.y }))),
          }
        : undefined,
      vsBaseline: { logLossDiff: ci.mean, lo: ci.lo, hi: ci.hi },
      mae: withExp.length
        ? {
            n: withExp.length,
            model: withExp.reduce((s, r) => s + Math.abs((r.expected?.model ?? 0) - (r.expected?.actual ?? 0)), 0) / withExp.length,
            baseline: withExp.reduce((s, r) => s + Math.abs((r.expected?.baseline ?? 0) - (r.expected?.actual ?? 0)), 0) / withExp.length,
          }
        : undefined,
      tiers: binary
        ? buildTierReport(
            all
              .filter((r) => r.blend)
              .map((r) => ({ date: r.date, probs: r.blend, outcome: r.y, eligible: beatsBaseRate(r.blend, r.baseline) })),
            { from: tierFrom, to: testStart },
            testStart,
            MARKET_TIER_TARGETS,
          )
        : null,
      leagues: [...new Set(test.map((r) => r.league))].sort(),
    });
  }
  return out;
}

/**
 * Picks decay and ridge strength for each count statistic by validation log loss of its over/under lines,
 * using only matches before `testStart`.
 */
export function tuneStatConfig(matches: FbMatch[], validationStart: string, testStart: string): Record<StatKey, StatConfig> {
  // Goal markets are skipped while tuning (no goal rates, no odds), which keeps each run fast.
  const train = matches.filter((m) => m.date < testStart).map((m) => ({ ...m, oddsPre: null, ouPre: null }));
  const goals = new Map<string, { lambdas: [number, number]; rho: number }>();
  const best = { ...DEFAULT_STAT_CONFIG };
  const grid: StatConfig[] = [];
  for (const xi of [0.002, 0.004, 0.007, 0.012]) for (const reg of [20, 60, 150, 400]) grid.push({ xi, reg });
  const results = new Map<string, Record<StatKey, number>>();
  for (const cfg of grid) {
    const statConfig = Object.fromEntries(STAT_KEYS.map((k) => [k, cfg])) as Record<StatKey, StatConfig>;
    const wf = walkForwardMarkets(train, goals, { predictFrom: validationStart, statConfig, stats: STAT_KEYS });
    const loss = {} as Record<StatKey, number>;
    for (const stat of STAT_KEYS) {
      let total = 0;
      let n = 0;
      for (const line of STAT_LINES[stat]) {
        for (const r of wf.rows.get(`${stat}_${line}`) ?? []) {
          total += logLoss(r.model, r.y);
          n++;
        }
      }
      loss[stat] = n > 0 ? total / n : Infinity;
    }
    results.set(`${cfg.xi}|${cfg.reg}`, loss);
  }
  for (const stat of STAT_KEYS) {
    let bestLoss = Infinity;
    for (const cfg of grid) {
      const l = (results.get(`${cfg.xi}|${cfg.reg}`) as Record<StatKey, number>)[stat];
      if (l < bestLoss) {
        bestLoss = l;
        best[stat] = cfg;
      }
    }
  }
  return best;
}
