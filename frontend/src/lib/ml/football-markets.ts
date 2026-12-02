import { shinDevig } from "./devig";
import { fitPoisson, poissonPmf, scoreGrid, dayNumber, type FbMatch, type FbStats, type PoissonParams } from "./football";
import { bootstrapMeanCi } from "./metrics";
import { buildTierReport, type TierReport, type TierTargets } from "./picks";
import { RollingPool } from "./stacking";

/**
 * Football match-event markets laid out the way bookmakers list them: every count statistic has a full
 * over/under ladder (total, home team, away team, handicap), plus result-style specials (most corners,
 * odd/even, half-time result, HT/FT, 3-way handicaps, red cards...).
 *
 * Each match gets full probability distributions, so any line a bookmaker shows can be priced:
 * - goals: Dixon–Coles score grids from the statistical goal model and from goal rates implied by the
 *   pre-match 1X2 and over/under 2.5 odds; halves are Poisson splits with the league's first-half share;
 * - corners, cards (yellow + red), fouls, shots on target, shots: per-league time-decayed for/against team
 *   strengths, negative-binomial team and total counts with walk-forward dispersion, and a referee
 *   multiplier for cards where the source names referees.
 * Calibrated stacks (one per ladder or special, refitted monthly on earlier forecasts) combine each model
 * with the league base rate. Everything is scored with the same chronological walk-forward as 1X2.
 *
 * Only football-data.co.uk columns are used. Markets without a free data column — offsides, throw-ins,
 * goal kicks, first-half corners/cards/fouls, first/last corner or card, goal timing, player markets — are
 * not modelled.
 */

export type StatKey = "corners" | "cards" | "fouls" | "shotsOnTarget" | "shots";
export const STAT_KEYS: StatKey[] = ["corners", "cards", "fouls", "shotsOnTarget", "shots"];
export type LadderStat = StatKey | "goals" | "goals1h" | "goals2h";
export type Side = "total" | "home" | "away" | "hcp";

export interface LadderDef {
  id: string;
  stat: LadderStat;
  side: Side;
  /** Over/under lines; for "hcp" the handicap added to the home side (home covers if home + line > away). */
  lines: number[];
}

const halfLines = (from: number, to: number): number[] => {
  const out: number[] = [];
  for (let x = from; x <= to + 1e-9; x += 1) out.push(Math.round(x * 10) / 10);
  return out;
};

/** Line ranges follow what bookmakers list (e.g. Adjarabet: corners 4.5–15.5, cards 2.5–6.5, shots ~28.5–33.5). */
export const LADDERS: LadderDef[] = [
  { id: "goals.total", stat: "goals", side: "total", lines: halfLines(0.5, 8.5) },
  { id: "goals.home", stat: "goals", side: "home", lines: halfLines(0.5, 4.5) },
  { id: "goals.away", stat: "goals", side: "away", lines: halfLines(0.5, 4.5) },
  { id: "goals.hcp", stat: "goals", side: "hcp", lines: halfLines(-3.5, 3.5) },
  { id: "goals1h.total", stat: "goals1h", side: "total", lines: halfLines(0.5, 3.5) },
  { id: "goals1h.home", stat: "goals1h", side: "home", lines: halfLines(0.5, 2.5) },
  { id: "goals1h.away", stat: "goals1h", side: "away", lines: halfLines(0.5, 2.5) },
  { id: "goals2h.total", stat: "goals2h", side: "total", lines: halfLines(0.5, 3.5) },
  { id: "corners.total", stat: "corners", side: "total", lines: halfLines(4.5, 15.5) },
  { id: "corners.home", stat: "corners", side: "home", lines: halfLines(1.5, 10.5) },
  { id: "corners.away", stat: "corners", side: "away", lines: halfLines(1.5, 10.5) },
  { id: "corners.hcp", stat: "corners", side: "hcp", lines: halfLines(-4.5, 4.5) },
  { id: "cards.total", stat: "cards", side: "total", lines: halfLines(0.5, 8.5) },
  { id: "cards.home", stat: "cards", side: "home", lines: halfLines(0.5, 5.5) },
  { id: "cards.away", stat: "cards", side: "away", lines: halfLines(0.5, 5.5) },
  { id: "cards.hcp", stat: "cards", side: "hcp", lines: halfLines(-2.5, 2.5) },
  { id: "fouls.total", stat: "fouls", side: "total", lines: halfLines(15.5, 32.5) },
  { id: "fouls.home", stat: "fouls", side: "home", lines: halfLines(6.5, 17.5) },
  { id: "fouls.away", stat: "fouls", side: "away", lines: halfLines(6.5, 17.5) },
  { id: "shotsOnTarget.total", stat: "shotsOnTarget", side: "total", lines: halfLines(4.5, 16.5) },
  { id: "shotsOnTarget.home", stat: "shotsOnTarget", side: "home", lines: halfLines(1.5, 9.5) },
  { id: "shotsOnTarget.away", stat: "shotsOnTarget", side: "away", lines: halfLines(1.5, 9.5) },
  { id: "shots.total", stat: "shots", side: "total", lines: halfLines(16.5, 38.5) },
  { id: "shots.home", stat: "shots", side: "home", lines: halfLines(6.5, 22.5) },
  { id: "shots.away", stat: "shots", side: "away", lines: halfLines(6.5, 22.5) },
];

export type SingleGroup = "goals" | "halves" | "handicap" | "corners" | "cards" | "fouls" | "shotsOnTarget" | "shots";

export interface SingleDef {
  id: string;
  group: SingleGroup;
  /** Outcome keys, translated in the UI. */
  outcomes: string[];
}

const HTFT_OUTCOMES = ["HH", "HD", "HA", "DH", "DD", "DA", "AH", "AD", "AA"];
const R3 = ["1", "X", "2"];

export const SINGLES: SingleDef[] = [
  { id: "btts", group: "goals", outcomes: ["yes", "no"] },
  { id: "goals.oddeven", group: "goals", outcomes: ["odd", "even"] },
  { id: "wtn.home", group: "goals", outcomes: ["yes", "no"] },
  { id: "wtn.away", group: "goals", outcomes: ["yes", "no"] },
  { id: "result.1h", group: "halves", outcomes: R3 },
  { id: "result.2h", group: "halves", outcomes: R3 },
  { id: "btts.1h", group: "halves", outcomes: ["yes", "no"] },
  { id: "htft", group: "halves", outcomes: HTFT_OUTCOMES },
  { id: "goals.h3@-2", group: "handicap", outcomes: R3 },
  { id: "goals.h3@-1", group: "handicap", outcomes: R3 },
  { id: "goals.h3@+1", group: "handicap", outcomes: R3 },
  { id: "goals.h3@+2", group: "handicap", outcomes: R3 },
  { id: "corners.most", group: "corners", outcomes: R3 },
  { id: "corners.h3@-1", group: "corners", outcomes: R3 },
  { id: "corners.h3@+1", group: "corners", outcomes: R3 },
  { id: "corners.oddeven", group: "corners", outcomes: ["odd", "even"] },
  { id: "corners.range", group: "corners", outcomes: ["0-8", "9-11", "12+"] },
  { id: "cards.most", group: "cards", outcomes: R3 },
  { id: "reds.any", group: "cards", outcomes: ["yes", "no"] },
  { id: "reds.home", group: "cards", outcomes: ["yes", "no"] },
  { id: "reds.away", group: "cards", outcomes: ["yes", "no"] },
  { id: "fouls.most", group: "fouls", outcomes: R3 },
  { id: "shotsOnTarget.most", group: "shotsOnTarget", outcomes: R3 },
  { id: "shots.most", group: "shots", outcomes: R3 },
];

const GOAL_SINGLES = new Set(["btts", "goals.oddeven", "wtn.home", "wtn.away", "result.1h", "result.2h", "btts.1h", "htft", "goals.h3@-2", "goals.h3@-1", "goals.h3@+1", "goals.h3@+2"]);
const isGoalLadder = (l: LadderDef) => l.stat === "goals" || l.stat === "goals1h" || l.stat === "goals2h";

/** football-data.co.uk columns behind each group of markets. */
export const MARKET_SOURCES: Record<string, { columns: string[]; benchmark?: string[] }> = {
  goals: { columns: ["FTHG", "FTAG", "AvgH/D/A", "Avg>2.5", "Avg<2.5"], benchmark: ["AvgC>2.5", "AvgC<2.5"] },
  halves: { columns: ["HTHG", "HTAG", "FTHG", "FTAG", "AvgH/D/A", "Avg>2.5", "Avg<2.5"] },
  handicap: { columns: ["FTHG", "FTAG", "AvgH/D/A", "Avg>2.5", "Avg<2.5"] },
  corners: { columns: ["HC", "AC"] },
  cards: { columns: ["HY", "AY", "HR", "AR", "Referee"] },
  fouls: { columns: ["HF", "AF"] },
  shotsOnTarget: { columns: ["HST", "AST"] },
  shots: { columns: ["HS", "AS"] },
};

/** Bookmaker markets with no free data column: listed on the site as not forecast. */
export const UNAVAILABLE_MARKETS = ["offsides", "throwIns", "goalKicks", "halfCounts", "firstEvents", "goalTiming", "players"];

/* ------------------------------------------------------------------ helpers */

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

/** Negative-binomial pmf with mean `mu` and variance `phi·mu` (Poisson when phi ≤ 1.02), truncated and renormalised. */
export function countPmf(mu: number, phi: number): number[] {
  const max = Math.ceil(mu * 3 + 20);
  const out = new Array<number>(max + 1).fill(0);
  if (phi <= 1.02) {
    let p = Math.exp(-mu);
    for (let k = 0; k <= max; k++) {
      out[k] = p;
      p *= mu / (k + 1);
    }
  } else {
    const r = mu / (phi - 1);
    const q = r / (r + mu);
    let p = Math.pow(q, r);
    for (let k = 0; k <= max; k++) {
      out[k] = p;
      p *= ((k + r) / (k + 1)) * (1 - q);
    }
  }
  const s = out.reduce((a, b) => a + b, 0);
  return out.map((v) => v / s);
}

const clampP = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
/** P(count > line) from a pmf. */
export const overOf = (pmf: number[], line: number): number => {
  let under = 0;
  for (let k = 0; k <= Math.floor(line) && k < pmf.length; k++) under += pmf[k];
  return clampP(1 - under);
};
const pair = (p: number) => [p, 1 - p];

interface DiffPmf {
  offset: number;
  pmf: number[];
}

/** Distribution of home − away from two independent pmfs. */
function differencePmf(home: number[], away: number[]): DiffPmf {
  const offset = away.length - 1;
  const pmf = new Array<number>(home.length + away.length - 1).fill(0);
  for (let h = 0; h < home.length; h++) {
    if (home[h] < 1e-12) continue;
    for (let a = 0; a < away.length; a++) pmf[h - a + offset] += home[h] * away[a];
  }
  return { offset, pmf };
}

const diffCover = (d: DiffPmf, line: number) => {
  let p = 0;
  d.pmf.forEach((v, i) => (i - d.offset + line > 0 ? (p += v) : 0));
  return clampP(p);
};
const diff3 = (d: DiffPmf, shift: number): number[] => {
  const out = [0, 0, 0];
  d.pmf.forEach((v, i) => {
    const x = i - d.offset + shift;
    out[x > 0 ? 0 : x === 0 ? 1 : 2] += v;
  });
  return out.map(clampP);
};

/* ------------------------------------------------------------------ goal distributions */

interface GoalDists {
  ft: number[][];
  h1: number[][];
  h2: number[][];
}

const HALF_MAX = 7;

function goalDists(lh: number, la: number, rho: number, share: number): GoalDists {
  const ft = scoreGrid(lh, la, rho).matrix;
  const half = (s: number) => {
    const ph = Array.from({ length: HALF_MAX + 1 }, (_, k) => poissonPmf(k, lh * s));
    const pa = Array.from({ length: HALF_MAX + 1 }, (_, k) => poissonPmf(k, la * s));
    const m = ph.map((x) => pa.map((y) => x * y));
    const tot = m.flat().reduce((a, b) => a + b, 0);
    return m.map((row) => row.map((v) => v / tot));
  };
  return { ft, h1: half(share), h2: half(1 - share) };
}

const matrixMarginals = (m: number[][]) => {
  const home = new Array<number>(m.length).fill(0);
  const away = new Array<number>(m[0].length).fill(0);
  const total = new Array<number>(m.length + m[0].length).fill(0);
  m.forEach((row, h) =>
    row.forEach((p, a) => {
      home[h] += p;
      away[a] += p;
      total[h + a] += p;
    }),
  );
  return { home, away, total };
};

const matrixDiff = (m: number[][]): DiffPmf => {
  const offset = m[0].length - 1;
  const pmf = new Array<number>(m.length + m[0].length - 1).fill(0);
  m.forEach((row, h) => row.forEach((p, a) => (pmf[h - a + offset] += p)));
  return { offset, pmf };
};

/** Every goal-based market from one set of goal distributions. */
export function goalMarketProbs(g: GoalDists): { ladders: Record<string, number[]>; singles: Record<string, number[]> } {
  const ft = matrixMarginals(g.ft);
  const h1 = matrixMarginals(g.h1);
  const h2 = matrixMarginals(g.h2);
  const d = matrixDiff(g.ft);
  const ladders: Record<string, number[]> = {};
  for (const l of LADDERS) {
    if (!isGoalLadder(l)) continue;
    const src = l.stat === "goals" ? ft : l.stat === "goals1h" ? h1 : h2;
    ladders[l.id] = l.lines.map((line) =>
      l.side === "hcp" ? diffCover(d, line) : overOf(l.side === "home" ? src.home : l.side === "away" ? src.away : src.total, line),
    );
  }
  let btts = 0;
  let odd = 0;
  let wtnH = 0;
  let wtnA = 0;
  g.ft.forEach((row, h) =>
    row.forEach((p, a) => {
      if (h > 0 && a > 0) btts += p;
      if ((h + a) % 2 === 1) odd += p;
      if (h > a && a === 0) wtnH += p;
      if (a > h && h === 0) wtnA += p;
    }),
  );
  const res = (m: number[][]) => {
    const out = [0, 0, 0];
    m.forEach((row, h) => row.forEach((p, a) => (out[h > a ? 0 : h === a ? 1 : 2] += p)));
    return out.map(clampP);
  };
  let btts1h = 0;
  g.h1.forEach((row, h) => row.forEach((p, a) => (h > 0 && a > 0 ? (btts1h += p) : 0)));
  const htft = new Array<number>(9).fill(0);
  const r = (x: number, y: number) => (x > y ? 0 : x === y ? 1 : 2);
  for (let i = 0; i <= HALF_MAX; i++)
    for (let j = 0; j <= HALF_MAX; j++) {
      const p1 = g.h1[i][j];
      if (p1 < 1e-12) continue;
      for (let k = 0; k <= HALF_MAX; k++) for (let l = 0; l <= HALF_MAX; l++) htft[r(i, j) * 3 + r(i + k, j + l)] += p1 * g.h2[k][l];
    }
  const ht = htft.reduce((a, b) => a + b, 0);
  return {
    ladders,
    singles: {
      btts: pair(clampP(btts)),
      "goals.oddeven": pair(clampP(odd)),
      "wtn.home": pair(clampP(wtnH)),
      "wtn.away": pair(clampP(wtnA)),
      "result.1h": res(g.h1),
      "result.2h": res(g.h2),
      "btts.1h": pair(clampP(btts1h)),
      htft: htft.map((v) => clampP(v / ht)),
      "goals.h3@-2": diff3(d, -2),
      "goals.h3@-1": diff3(d, -1),
      "goals.h3@+1": diff3(d, 1),
      "goals.h3@+2": diff3(d, 2),
    },
  };
}

export function goalDistributions(lh: number, la: number, rho: number, firstHalfShare: number): GoalDists {
  return goalDists(lh, la, rho, firstHalfShare);
}

/* ------------------------------------------------------------------ state */

export interface StatConfig {
  xi: number;
  reg: number;
}
export const DEFAULT_STAT_CONFIG: Record<StatKey, StatConfig> = {
  corners: { xi: 0.004, reg: 150 },
  cards: { xi: 0.007, reg: 60 },
  fouls: { xi: 0.007, reg: 60 },
  shotsOnTarget: { xi: 0.004, reg: 60 },
  shots: { xi: 0.012, reg: 60 },
};

interface CountModel {
  params: Map<string, PoissonParams>;
  lastFit: Map<string, number>;
  history: Map<string, FbMatch[]>;
  /** Rolling dispersion sums: match totals and single-team counts (Σ(y−μ)², Σμ). */
  sqT: number;
  muT: number;
  sqS: number;
  muS: number;
}

interface RefereeState {
  obs: number;
  exp: number;
  day: number;
}

export interface MarketsState {
  counts: Record<StatKey, CountModel>;
  referees: Map<string, RefereeState>;
  /** Base-rate counts per league and market key: [over, under] for ladder lines, outcome counts for specials. */
  rates: Map<string, Map<string, number[]>>;
  globalRates: Map<string, number[]>;
  leagueAvg: Map<string, Record<string, [number, number]>>;
  pools: Map<string, { withOdds: RollingPool; noOdds: RollingPool }>;
}

const POOL_WINDOW = 1100;
const POOL_MIN = 1500;
const POOL_MAX_ROWS = 8000;
const REFEREE_SHRINK = 8;
const DECAY_PER_DAY = 0.002;

function newState(): MarketsState {
  const counts = Object.fromEntries(
    STAT_KEYS.map((k) => [k, { params: new Map(), lastFit: new Map(), history: new Map(), sqT: 0, muT: 0, sqS: 0, muS: 0 }]),
  ) as Record<StatKey, CountModel>;
  const pools = new Map<string, { withOdds: RollingPool; noOdds: RollingPool }>();
  const add = (id: string, k: number, goals: boolean) =>
    pools.set(id, {
      withOdds: new RollingPool(goals ? 3 : 2, k, {
        windowDays: POOL_WINDOW,
        minRows: POOL_MIN,
        prior: goals ? [0.25, 0.75, 0] : [0.9, 0.1],
        ref: k - 1,
        maxRows: POOL_MAX_ROWS,
      }),
      noOdds: new RollingPool(2, k, { windowDays: POOL_WINDOW, minRows: POOL_MIN, prior: [0.9, 0.1], ref: k - 1, maxRows: POOL_MAX_ROWS }),
    });
  for (const l of LADDERS) add(l.id, 2, isGoalLadder(l));
  for (const s of SINGLES) add(s.id, s.outcomes.length, GOAL_SINGLES.has(s.id));
  return { counts, referees: new Map(), rates: new Map(), globalRates: new Map(), leagueAvg: new Map(), pools };
}

function baseRate(state: MarketsState, league: string, key: string, k: number): number[] {
  const g = state.globalRates.get(key);
  const prior = g && g.reduce((a, b) => a + b, 0) > 0 ? g : new Array<number>(k).fill(1);
  const gs = prior.reduce((a, b) => a + b, 0);
  const counts = state.rates.get(league)?.get(key) ?? new Array<number>(k).fill(0);
  const n = counts.reduce((a, b) => a + b, 0);
  // League frequency shrunk towards the all-league frequency (20 pseudo-matches).
  return counts.map((c, i) => clampP((c + (20 * prior[i]) / gs) / (n + 20)));
}

function bumpRate(state: MarketsState, league: string, key: string, k: number, y: number) {
  const lr = state.rates.get(league) ?? new Map<string, number[]>();
  const arr = lr.get(key) ?? new Array<number>(k).fill(0);
  arr[y]++;
  lr.set(key, arr);
  state.rates.set(league, lr);
  const g = state.globalRates.get(key) ?? new Array<number>(k).fill(0);
  g[y]++;
  state.globalRates.set(key, g);
}

function leagueMean(state: MarketsState, league: string, key: string, fallback: number): number {
  const v = state.leagueAvg.get(league)?.[key];
  return v && v[1] > 5 ? v[0] / v[1] : fallback;
}

/** Cards shown by this referee relative to what the two teams' card rates predict, shrunk towards 1. */
function refereeFactor(state: MarketsState, referee: string | null | undefined, today: number): number {
  if (!referee) return 1;
  const r = state.referees.get(referee);
  if (!r) return 1;
  const decay = Math.exp(-DECAY_PER_DAY * (today - r.day));
  const pseudo = REFEREE_SHRINK * 4;
  return (r.obs * decay + pseudo) / (r.exp * decay + pseudo);
}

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

const dispersion = (sq: number, mu: number) => (mu > 50 ? Math.max(1, sq / mu) : 1.2);

/** Cards = yellow + red cards shown, the way bookmakers count "number of cards". */
function statPair(s: FbStats, k: StatKey): [number, number] {
  if (k === "cards") return [s.yellows[0] + s.reds[0], s.yellows[1] + s.reds[1]];
  return s[k];
}

/* ------------------------------------------------------------------ forecasts */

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

interface Components {
  /** Model probabilities: ladder id -> P(over) per line; single id -> outcome probabilities. */
  ladders: Record<string, number[]>;
  singles: Record<string, number[]>;
  impliedLadders: Record<string, number[]> | null;
  impliedSingles: Record<string, number[]> | null;
  expected: Partial<Record<StatKey, [number, number]>>;
  impliedLambdas: [number, number] | null;
}

function components(state: MarketsState, input: MarketInput): Components {
  const today = dayNumber(input.date);
  const share = leagueMean(state, input.league, "htShare", 0.45);
  const ladders: Record<string, number[]> = {};
  const singles: Record<string, number[]> = {};
  if (input.lambdas) {
    const g = goalMarketProbs(goalDists(input.lambdas[0], input.lambdas[1], input.rho, share));
    Object.assign(ladders, g.ladders);
    Object.assign(singles, g.singles);
  }
  const il = impliedLambdas(input.odds, input.ouOdds, input.rho);
  const implied = il ? goalMarketProbs(goalDists(il[0], il[1], input.rho, share)) : null;
  const expected: Partial<Record<StatKey, [number, number]>> = {};
  for (const stat of STAT_KEYS) {
    let e = expectedCounts(state, stat, input.league, input.home, input.away);
    if (!e) continue;
    if (stat === "cards") {
      const f = refereeFactor(state, input.referee, today);
      e = [e[0] * f, e[1] * f];
    }
    expected[stat] = e;
    const c = state.counts[stat];
    const total = countPmf(e[0] + e[1], dispersion(c.sqT, c.muT));
    const phiS = dispersion(c.sqS, c.muS);
    const home = countPmf(e[0], phiS);
    const away = countPmf(e[1], phiS);
    const d = differencePmf(home, away);
    for (const l of LADDERS) {
      if (l.stat !== stat) continue;
      ladders[l.id] = l.lines.map((line) =>
        l.side === "hcp" ? diffCover(d, line) : overOf(l.side === "home" ? home : l.side === "away" ? away : total, line),
      );
    }
    singles[`${stat}.most`] = diff3(d, 0);
    if (stat === "corners") {
      singles["corners.h3@-1"] = diff3(d, -1);
      singles["corners.h3@+1"] = diff3(d, 1);
      let odd = 0;
      total.forEach((p, k) => (k % 2 === 1 ? (odd += p) : 0));
      singles["corners.oddeven"] = pair(clampP(odd));
      const lo = total.slice(0, 9).reduce((a, b) => a + b, 0);
      const mid = total.slice(9, 12).reduce((a, b) => a + b, 0);
      singles["corners.range"] = [clampP(lo), clampP(mid), clampP(1 - lo - mid)];
    }
    if (stat === "cards") {
      const avgC = leagueMean(state, input.league, "cards", 4.2);
      const avgR = leagueMean(state, input.league, "reds", 0.12);
      const scale = avgR / Math.max(0.5, avgC);
      const lh = e[0] * scale;
      const la = e[1] * scale;
      singles["reds.any"] = pair(clampP(1 - Math.exp(-(lh + la))));
      singles["reds.home"] = pair(clampP(1 - Math.exp(-lh)));
      singles["reds.away"] = pair(clampP(1 - Math.exp(-la)));
    }
  }
  return { ladders, singles, impliedLadders: implied?.ladders ?? null, impliedSingles: implied?.singles ?? null, expected, impliedLambdas: il };
}

/** Base-rate keys per ladder line, built once (string building per line per match was a hot spot). */
const LADDER_KEYS = new Map<string, string[]>(LADDERS.map((l) => [l.id, l.lines.map((line) => `${l.id}@${line}`)]));

export interface MarketForecast {
  /** Ladder id -> calibrated P(over) per line (for "hcp": P(home covers)). */
  ladders: Record<string, number[]>;
  singles: Record<string, number[]>;
  /** League base rate for the same markets (used to decide whether a forecast is worth a pick). */
  baseLadders: Record<string, number[]>;
  baseSingles: Record<string, number[]>;
  expected: Partial<Record<StatKey, [number, number]>>;
  impliedLambdas: [number, number] | null;
}

function combine(state: MarketsState, input: MarketInput, c: Components): MarketForecast {
  const ladders: Record<string, number[]> = {};
  const baseLadders: Record<string, number[]> = {};
  for (const l of LADDERS) {
    const model = c.ladders[l.id];
    if (!model) continue;
    const pools = state.pools.get(l.id) as { withOdds: RollingPool; noOdds: RollingPool };
    const implied = c.impliedLadders?.[l.id];
    baseLadders[l.id] = (LADDER_KEYS.get(l.id) as string[]).map((key) => baseRate(state, input.league, key, 2)[0]);
    ladders[l.id] = model.map((p, i) => {
      const base = pair(baseLadders[l.id][i]);
      const out = implied ? pools.withOdds.apply([pair(p), pair(implied[i]), base]) : pools.noOdds.apply([pair(p), base]);
      return clampP(out[0]);
    });
  }
  const singles: Record<string, number[]> = {};
  const baseSingles: Record<string, number[]> = {};
  for (const s of SINGLES) {
    const model = c.singles[s.id];
    if (!model) continue;
    const pools = state.pools.get(s.id) as { withOdds: RollingPool; noOdds: RollingPool };
    const base = baseRate(state, input.league, s.id, s.outcomes.length);
    baseSingles[s.id] = base;
    const implied = c.impliedSingles?.[s.id];
    singles[s.id] = implied ? pools.withOdds.apply([model, implied, base]) : pools.noOdds.apply([model, base]);
  }
  return { ladders, singles, baseLadders, baseSingles, expected: c.expected, impliedLambdas: c.impliedLambdas };
}

/** Live forecast for an upcoming fixture: the same code path the backtest scores. */
export function marketForecast(state: MarketsState, input: MarketInput): MarketForecast {
  return combine(state, input, components(state, input));
}

/* ------------------------------------------------------------------ outcomes */

/** Realised value behind a ladder (a count, or home − away for handicaps); null when the data is missing. */
export function ladderValue(m: FbMatch, l: LadderDef): number | null {
  let v: [number, number] | null;
  if (l.stat === "goals") v = [m.hg, m.ag];
  else if (l.stat === "goals1h") v = m.ht ?? null;
  else if (l.stat === "goals2h") v = m.ht ? [m.hg - m.ht[0], m.ag - m.ht[1]] : null;
  else v = m.stats ? statPair(m.stats, l.stat) : null;
  if (!v) return null;
  return l.side === "home" ? v[0] : l.side === "away" ? v[1] : l.side === "hcp" ? v[0] - v[1] : v[0] + v[1];
}

/** 0 = over (or home covers the handicap), 1 = under. */
export const ladderOutcome = (value: number, l: Pick<LadderDef, "side">, line: number) =>
  l.side === "hcp" ? (value + line > 0 ? 0 : 1) : value > line ? 0 : 1;

export function singleOutcome(m: FbMatch, id: string): number | null {
  const r3 = (x: number, y: number) => (x > y ? 0 : x === y ? 1 : 2);
  const yn = (b: boolean) => (b ? 0 : 1);
  switch (id) {
    case "btts":
      return yn(m.hg > 0 && m.ag > 0);
    case "goals.oddeven":
      return (m.hg + m.ag) % 2 === 1 ? 0 : 1;
    case "wtn.home":
      return yn(m.hg > m.ag && m.ag === 0);
    case "wtn.away":
      return yn(m.ag > m.hg && m.hg === 0);
    case "result.1h":
      return m.ht ? r3(m.ht[0], m.ht[1]) : null;
    case "result.2h":
      return m.ht ? r3(m.hg - m.ht[0], m.ag - m.ht[1]) : null;
    case "btts.1h":
      return m.ht ? yn(m.ht[0] > 0 && m.ht[1] > 0) : null;
    case "htft":
      return m.ht ? r3(m.ht[0], m.ht[1]) * 3 + r3(m.hg, m.ag) : null;
    case "goals.h3@-2":
      return r3(m.hg - 2, m.ag);
    case "goals.h3@-1":
      return r3(m.hg - 1, m.ag);
    case "goals.h3@+1":
      return r3(m.hg + 1, m.ag);
    case "goals.h3@+2":
      return r3(m.hg + 2, m.ag);
  }
  if (!m.stats) return null;
  const s = m.stats;
  switch (id) {
    case "corners.h3@-1":
      return r3(s.corners[0] - 1, s.corners[1]);
    case "corners.h3@+1":
      return r3(s.corners[0] + 1, s.corners[1]);
    case "corners.oddeven":
      return (s.corners[0] + s.corners[1]) % 2 === 1 ? 0 : 1;
    case "corners.range": {
      const t = s.corners[0] + s.corners[1];
      return t <= 8 ? 0 : t <= 11 ? 1 : 2;
    }
    case "reds.any":
      return yn(s.reds[0] + s.reds[1] > 0);
    case "reds.home":
      return yn(s.reds[0] > 0);
    case "reds.away":
      return yn(s.reds[1] > 0);
  }
  if (id.endsWith(".most")) {
    const v = statPair(s, id.slice(0, -5) as StatKey);
    return r3(v[0], v[1]);
  }
  return null;
}

/* ------------------------------------------------------------------ evaluation */

/** Streaming log loss / Brier / hit-rate sums, so ~200 lines per match never have to be held in memory. */
class Acc {
  n = 0;
  ll = 0;
  llBase = 0;
  br = 0;
  brBase = 0;
  hit = 0;
  hitBase = 0;
  add(p: number[], base: number[], y: number) {
    const top = (q: number[]) => q.indexOf(Math.max(...q));
    this.n++;
    this.ll -= Math.log(Math.max(1e-9, p[y]));
    this.llBase -= Math.log(Math.max(1e-9, base[y]));
    for (let k = 0; k < p.length; k++) {
      this.br += (p[k] - (k === y ? 1 : 0)) ** 2;
      this.brBase += (base[k] - (k === y ? 1 : 0)) ** 2;
    }
    this.hit += top(p) === y ? 1 : 0;
    this.hitBase += top(base) === y ? 1 : 0;
  }
  summary() {
    const n = Math.max(1, this.n);
    return {
      n: this.n,
      logLoss: this.ll / n,
      baseLogLoss: this.llBase / n,
      brier: this.br / n,
      baseBrier: this.brBase / n,
      hitRate: this.hit / n,
      baseHitRate: this.hitBase / n,
    };
  }
}

export type AccSummary = ReturnType<Acc["summary"]>;

/** Pick candidates stored compactly: one entry per match (top-side probability, hit, eligibility, day). */
class TierStore {
  private p: number[] = [];
  private hit: number[] = [];
  private ok: number[] = [];
  private day: string[] = [];
  push(date: string, p: number, hit: boolean, eligible: boolean) {
    this.day.push(date);
    this.p.push(Math.round(p * 1e4) / 1e4);
    this.hit.push(hit ? 1 : 0);
    this.ok.push(eligible ? 1 : 0);
  }
  get length() {
    return this.p.length;
  }
  rows() {
    return this.p.map((p, i) => ({ date: this.day[i], probs: [p, 1 - p], outcome: this.hit[i] ? 0 : 1, eligible: this.ok[i] === 1 }));
  }
}

/**
 * A market forecast only counts as a pick when it is at least this much more confident than the league's
 * base rate for the same side; otherwise "over 19.5 fouls" would be a strong pick in nearly every match.
 */
export const MARKET_MIN_LIFT = 0.05;
export const MARKET_TIER_TARGETS: TierTargets = { strong: 0.75, lean: 0.65 };

export interface LadderPick {
  index: number;
  /** 0 = over / home covers, 1 = under / away covers. */
  side: number;
  p: number;
  lift: number;
}

/** For a ladder, the line and side where the forecast beats the base rate the most (the one shown as a pick). */
export function bestLadderPick(over: number[], base: number[]): LadderPick | null {
  let best: LadderPick | null = null;
  over.forEach((po, i) => {
    for (const side of [0, 1]) {
      const p = side === 0 ? po : 1 - po;
      const b = side === 0 ? base[i] : 1 - base[i];
      const lift = p - b;
      if (p < 0.5 || lift < MARKET_MIN_LIFT) continue;
      if (!best || lift > best.lift + 1e-9 || (Math.abs(lift - best.lift) <= 1e-9 && p > best.p)) best = { index: i, side, p, lift };
    }
  });
  return best;
}

export function bestSinglePick(p: number[], base: number[]): { outcome: number; p: number } | null {
  const k = p.indexOf(Math.max(...p));
  return p[k] - base[k] >= MARKET_MIN_LIFT ? { outcome: k, p: p[k] } : null;
}

interface LadderEval {
  lines: Acc[];
  all: Acc;
  main: Acc;
  diffs: number[];
  tier: TierStore;
  mae: { model: number; base: number; n: number };
  closing?: { n: number; ll: number; llBlend: number };
}

interface SingleEval {
  acc: Acc;
  diffs: number[];
  tier: TierStore;
}

export interface RecentMarkets {
  forecast: MarketForecast;
  /** Realised ladder values (counts, or home − away for handicaps). */
  values: Record<string, number>;
  /** Realised outcome index for each special. */
  outcomes: Record<string, number>;
}

export interface MarketsWalkForward {
  state: MarketsState;
  ladders: Map<string, LadderEval>;
  singles: Map<string, SingleEval>;
  /** Calibrated forecasts and results for matches on or after `keepFrom` (recent finished events). */
  recent: Map<string, RecentMarkets>;
}

/**
 * Chronological walk-forward over every market. `goals` holds the goal model's pre-match rates and
 * low-score correction for each match (from the 1X2 walk-forward, which also only uses earlier matches).
 */
export function walkForwardMarkets(
  matches: FbMatch[],
  goals: Map<string, { lambdas: [number, number]; rho: number }>,
  opts: {
    predictFrom: string;
    testStart?: string;
    keepFrom?: string;
    refitDays?: number;
    statConfig?: Record<StatKey, StatConfig>;
    /** Tuning mode: only score each statistic's raw total-ladder model; no calibration, specials or picks. */
    modelOnly?: boolean;
  },
): MarketsWalkForward {
  const refitDays = opts.refitDays ?? 7;
  const statConfig = opts.statConfig ?? DEFAULT_STAT_CONFIG;
  const testStart = opts.testStart ?? "9999-99-99";
  const state = newState();
  const ladders = new Map<string, LadderEval>(
    LADDERS.map((l) => [l.id, { lines: l.lines.map(() => new Acc()), all: new Acc(), main: new Acc(), diffs: [], tier: new TierStore(), mae: { model: 0, base: 0, n: 0 } }]),
  );
  const singles = new Map<string, SingleEval>(SINGLES.map((s) => [s.id, { acc: new Acc(), diffs: [], tier: new TierStore() }]));
  const recent: MarketsWalkForward["recent"] = new Map();
  const sorted = [...matches].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  let i = 0;
  let lastMonth = "";
  let seq = 0;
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
      for (const stat of STAT_KEYS) {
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
      if (date < opts.predictFrom) continue;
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
      const comp = components(state, input);
      if (opts.modelOnly) {
        // Score every ladder of each statistic (total, both teams, handicap): the team split matters as much as the total.
        for (const l of LADDERS) {
          if (isGoalLadder(l)) continue;
          const model = comp.ladders[l.id];
          const value = ladderValue(m, l);
          if (!model || value === null) continue;
          const ev = ladders.get(l.id) as LadderEval;
          l.lines.forEach((line, k) => ev.all.add(pair(model[k]), pair(model[k]), ladderOutcome(value, l, line)));
        }
        continue;
      }
      const fc = combine(state, input, comp);
      const inTest = date >= testStart;
      const values: Record<string, number> = {};
      const outcomes: Record<string, number> = {};
      seq++;
      for (const l of LADDERS) {
        const over = fc.ladders[l.id];
        const model = comp.ladders[l.id];
        const value = ladderValue(m, l);
        if (!over || !model || value === null) continue;
        values[l.id] = value;
        const ev = ladders.get(l.id) as LadderEval;
        const base = fc.baseLadders[l.id];
        const implied = comp.impliedLadders?.[l.id];
        let mainIdx = 0;
        over.forEach((p, k) => (Math.abs(p - 0.5) < Math.abs(over[mainIdx] - 0.5) ? (mainIdx = k) : 0));
        if (inTest) {
          let diff = 0;
          l.lines.forEach((line, k) => {
            const y = ladderOutcome(value, l, line);
            ev.lines[k].add(pair(over[k]), pair(base[k]), y);
            ev.all.add(pair(over[k]), pair(base[k]), y);
            diff += -Math.log(Math.max(1e-9, y === 0 ? over[k] : 1 - over[k])) + Math.log(Math.max(1e-9, y === 0 ? base[k] : 1 - base[k]));
          });
          ev.diffs.push(diff / l.lines.length);
          ev.main.add(pair(over[mainIdx]), pair(base[mainIdx]), ladderOutcome(value, l, l.lines[mainIdx]));
          if (l.side === "total" && l.stat !== "goals1h" && l.stat !== "goals2h" && l.stat !== "goals") {
            const e = comp.expected[l.stat as StatKey];
            if (e) {
              ev.mae.model += Math.abs(e[0] + e[1] - value);
              ev.mae.base += Math.abs(leagueMean(state, m.league, l.stat, e[0] + e[1]) - value);
              ev.mae.n++;
            }
          }
          if (l.id === "goals.total" && m.ouClose) {
            const k = l.lines.indexOf(2.5);
            const close = shinDevig(m.ouClose).probs;
            const y = ladderOutcome(value, l, 2.5);
            ev.closing = ev.closing ?? { n: 0, ll: 0, llBlend: 0 };
            ev.closing.n++;
            ev.closing.ll -= Math.log(Math.max(1e-9, close[y]));
            ev.closing.llBlend -= Math.log(Math.max(1e-9, y === 0 ? over[k] : 1 - over[k]));
          }
        }
        const pick = bestLadderPick(over, base);
        if (pick) ev.tier.push(date, pick.p, ladderOutcome(value, l, l.lines[pick.index]) === pick.side, true);
        else ev.tier.push(date, 0.5, false, false);
        // Train the ladder's calibration on the line nearest the median and one rotating line.
        const pools = state.pools.get(l.id) as { withOdds: RollingPool; noOdds: RollingPool };
        for (const k of new Set([mainIdx, seq % l.lines.length])) {
          const y = ladderOutcome(value, l, l.lines[k]);
          const b = pair(base[k]);
          if (implied) pools.withOdds.add(today, [pair(model[k]), pair(implied[k]), b], y);
          else pools.noOdds.add(today, [pair(model[k]), b], y);
        }
      }
      for (const s of SINGLES) {
        const p = fc.singles[s.id];
        const model = comp.singles[s.id];
        const y = singleOutcome(m, s.id);
        if (!p || !model || y === null) continue;
        outcomes[s.id] = y;
        const ev = singles.get(s.id) as SingleEval;
        const base = fc.baseSingles[s.id];
        if (inTest) {
          ev.acc.add(p, base, y);
          ev.diffs.push(-Math.log(Math.max(1e-9, p[y])) + Math.log(Math.max(1e-9, base[y])));
        }
        if (s.outcomes.length <= 3) {
          const pk = bestSinglePick(p, base);
          if (pk) ev.tier.push(date, pk.p, pk.outcome === y, true);
          else ev.tier.push(date, 0.5, false, false);
        }
        const pools = state.pools.get(s.id) as { withOdds: RollingPool; noOdds: RollingPool };
        const implied = comp.impliedSingles?.[s.id];
        if (implied) pools.withOdds.add(today, [model, implied, base], y);
        else pools.noOdds.add(today, [model, base], y);
      }
      if (opts.keepFrom && date >= opts.keepFrom) recent.set(m.id, { forecast: fc, values, outcomes });
    }
    // Learn from the day's results only after every forecast for the day has been made.
    for (const m of day) learn(state, m, today, opts.modelOnly === true);
  }
  const end = sorted.length > 0 ? dayNumber(sorted[sorted.length - 1].date) + 1 : 0;
  for (const p of state.pools.values()) {
    p.withOdds.refit(end);
    p.noOdds.refit(end);
  }
  return { state, ladders, singles, recent };
}

function learn(state: MarketsState, m: FbMatch, today: number, countsOnly: boolean) {
  for (const l of countsOnly ? [] : LADDERS) {
    const v = ladderValue(m, l);
    if (v === null) continue;
    const keys = LADDER_KEYS.get(l.id) as string[];
    l.lines.forEach((line, k) => bumpRate(state, m.league, keys[k], 2, ladderOutcome(v, l, line)));
  }
  for (const s of countsOnly ? [] : SINGLES) {
    const y = singleOutcome(m, s.id);
    if (y !== null) bumpRate(state, m.league, s.id, s.outcomes.length, y);
  }
  const avg = state.leagueAvg.get(m.league) ?? {};
  const bump = (k: string, v: number, w = 1) => {
    const cur = avg[k] ?? [0, 0];
    avg[k] = [cur[0] * 0.998 + v, cur[1] * 0.998 + w];
  };
  if (m.ht && m.hg + m.ag > 0) bump("htShare", m.ht[0] + m.ht[1], m.hg + m.ag);
  if (m.stats) {
    for (const stat of STAT_KEYS) {
      const s = statPair(m.stats, stat);
      bump(stat, s[0] + s[1]);
      const e = expectedCounts(state, stat, m.league, m.home, m.away);
      const c = state.counts[stat];
      if (e) {
        c.sqT = c.sqT * 0.9995 + (s[0] + s[1] - e[0] - e[1]) ** 2;
        c.muT = c.muT * 0.9995 + e[0] + e[1];
        c.sqS = c.sqS * 0.9995 + (s[0] - e[0]) ** 2 + (s[1] - e[1]) ** 2;
        c.muS = c.muS * 0.9995 + e[0] + e[1];
      }
      // Only the fields the strength fit reads, to keep years of history per statistic small.
      const mapped = { id: m.id, date: m.date, time: m.time, league: m.league, season: m.season, home: m.home, away: m.away, hg: s[0], ag: s[1], oddsClose: null, oddsPre: null };
      const hist = c.history.get(m.league);
      if (hist) hist.push(mapped);
      else c.history.set(m.league, [mapped]);
    }
    bump("reds", m.stats.reds[0] + m.stats.reds[1]);
    if (m.referee) {
      const e = expectedCounts(state, "cards", m.league, m.home, m.away);
      const expC = e ? e[0] + e[1] : leagueMean(state, m.league, "cards", 4.2);
      const r = state.referees.get(m.referee);
      const decay = r ? Math.exp(-DECAY_PER_DAY * (today - r.day)) : 1;
      const cards = statPair(m.stats, "cards");
      state.referees.set(m.referee, { obs: (r?.obs ?? 0) * decay + cards[0] + cards[1], exp: (r?.exp ?? 0) * decay + expC, day: today });
    }
  }
  state.leagueAvg.set(m.league, avg);
}

/* ------------------------------------------------------------------ reports */

export interface LadderReport {
  id: string;
  stat: LadderStat;
  side: Side;
  lines: Array<{ line: number } & AccSummary>;
  /** All lines of the ladder pooled. */
  all: AccSummary;
  /** Per match, the line whose forecast is closest to 50/50 (how bookmakers choose their main line). */
  main: AccSummary;
  vsBaseline: { logLossDiff: number; lo: number; hi: number };
  tiers: TierReport;
  mae?: { model: number; baseline: number; n: number };
  closing?: { n: number; logLoss: number; blendLogLoss: number };
}

export interface SingleReport {
  id: string;
  group: SingleGroup;
  outcomes: string[];
  summary: AccSummary;
  vsBaseline: { logLossDiff: number; lo: number; hi: number };
  tiers: TierReport | null;
}

export function buildMarketReports(wf: MarketsWalkForward, testStart: string, tierFrom: string): { ladders: LadderReport[]; singles: SingleReport[] } {
  const ci = (d: number[], seed: number) => {
    const c = bootstrapMeanCi(d, 1000, seed);
    return { logLossDiff: c.mean, lo: c.lo, hi: c.hi };
  };
  const ladders: LadderReport[] = [];
  for (const l of LADDERS) {
    const ev = wf.ladders.get(l.id) as LadderEval;
    if (ev.all.n === 0) continue;
    ladders.push({
      id: l.id,
      stat: l.stat,
      side: l.side,
      lines: l.lines.map((line, k) => ({ line, ...ev.lines[k].summary() })),
      all: ev.all.summary(),
      main: ev.main.summary(),
      vsBaseline: ci(ev.diffs, 13),
      tiers: buildTierReport(ev.tier.rows(), { from: tierFrom, to: testStart }, testStart, MARKET_TIER_TARGETS),
      mae: ev.mae.n > 0 ? { model: ev.mae.model / ev.mae.n, baseline: ev.mae.base / ev.mae.n, n: ev.mae.n } : undefined,
      closing: ev.closing ? { n: ev.closing.n, logLoss: ev.closing.ll / ev.closing.n, blendLogLoss: ev.closing.llBlend / ev.closing.n } : undefined,
    });
  }
  const singles: SingleReport[] = [];
  for (const s of SINGLES) {
    const ev = wf.singles.get(s.id) as SingleEval;
    if (ev.acc.n === 0) continue;
    singles.push({
      id: s.id,
      group: s.group,
      outcomes: s.outcomes,
      summary: ev.acc.summary(),
      vsBaseline: ci(ev.diffs, 17),
      tiers: ev.tier.length > 0 ? buildTierReport(ev.tier.rows(), { from: tierFrom, to: testStart }, testStart, MARKET_TIER_TARGETS) : null,
    });
  }
  return { ladders, singles };
}

/**
 * Picks decay and ridge strength for each count statistic by validation log loss averaged over its total,
 * home, away and handicap ladders, using only matches before `testStart`.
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
    const wf = walkForwardMarkets(train, goals, { predictFrom: validationStart, testStart: validationStart, statConfig, modelOnly: true });
    const loss = {} as Record<StatKey, number>;
    for (const stat of STAT_KEYS) {
      const parts = LADDERS.filter((l) => l.stat === stat).map((l) => (wf.ladders.get(l.id) as LadderEval).all.summary().logLoss);
      loss[stat] = parts.reduce((a, b) => a + b, 0) / Math.max(1, parts.length);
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
