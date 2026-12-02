import { clamp, fitLogistic, mean, predictLogistic, sigmoid, type LogisticModel } from "./math";
import { bootstrapMeanCi, logLoss, summarise, type MetricSummary } from "./metrics";
import { shinDevig } from "./devig";
import { RollingPool } from "./stacking";

/**
 * Two-outcome sports (basketball, tennis). "home" is the first listed side; for tennis the ordering is
 * arbitrary, so the engine is run in `symmetric` mode (no home edge, no intercept).
 */
export interface BinMatch {
  id: string;
  date: string;
  ts: string;
  comp: string;
  season: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  neutral?: boolean;
  surface?: string;
  /** Men's Grand Slam match (best of five sets). */
  bestOf5?: boolean;
  /** Decimal odds [first side, second side] that were available before the start (never closing-only). */
  odds?: number[] | null;
}

export interface BinFixture {
  id: string;
  date: string;
  ts: string;
  comp: string;
  season: string;
  home: string;
  away: string;
  neutral?: boolean;
  surface?: string;
  bestOf5?: boolean;
  odds?: number[] | null;
}

export interface BinParams {
  k: number;
  hfa: number;
  carry: number;
  movExp: number;
  kBoost: number;
  /** Rating below 1500 given to a side with no history (qualifiers, newly promoted clubs). */
  newGap: number;
  /** Weight of the surface-specific rating inside the Elo forecast (tennis; 0 elsewhere). */
  surfBlend: number;
}

export const DEFAULT_BIN_PARAMS: BinParams = { k: 20, hfa: 60, carry: 0.75, movExp: 0.4, kBoost: 0, newGap: 0, surfBlend: 0 };

/**
 * - baseline: historical first-side win rate (0.5 in tennis)
 * - elo, logistic: statistical components
 * - ensemble: calibrated stack of elo + logistic (no odds)
 * - market: de-vigged pre-game odds, where a free source exists (NBA)
 * - blend: calibrated stack of elo + logistic + market (production forecast where odds exist)
 */
export type BinModelKey = "baseline" | "elo" | "logistic" | "ensemble" | "market" | "blend";
export const BIN_MODEL_KEYS: BinModelKey[] = ["baseline", "elo", "logistic", "ensemble", "market", "blend"];

const DAY_MS = 86_400_000;
const LN10_400 = Math.LN10 / 400;

export function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

interface TeamState {
  lastDay: number | null;
  margins: number[];
  wins: number[];
  games: number;
  season: string | null;
}

export interface BinFeatures {
  vector: number[];
  eloHome: number;
  eloAway: number;
  restHome: number | null;
  restAway: number | null;
  formHome: number;
  formAway: number;
}

export const BIN_FEATURE_NAMES = ["elo", "surface_elo", "rest", "back_to_back", "form_margin", "form_wins", "best_of_5", "experience"] as const;

export class BinaryEngine {
  readonly elo = new Map<string, number>();
  private readonly surfaceElo = new Map<string, number>();
  readonly state = new Map<string, TeamState>();

  constructor(
    readonly params: BinParams,
    readonly symmetric: boolean,
  ) {}

  private team(comp: string, name: string): TeamState {
    const key = `${comp}|${name}`;
    let s = this.state.get(key);
    if (!s) {
      s = { lastDay: null, margins: [], wins: [], games: 0, season: null };
      this.state.set(key, s);
    }
    return s;
  }

  rating(comp: string, name: string): number {
    return this.elo.get(`${comp}|${name}`) ?? 1500 - this.params.newGap;
  }

  private surfaceRating(comp: string, name: string, surface: string): number {
    return this.surfaceElo.get(`${comp}|${surface}|${name}`) ?? this.rating(comp, name);
  }

  startSeason(comp: string, name: string, season: string): void {
    const s = this.team(comp, name);
    if (s.season === season) return;
    if (s.season !== null) {
      const key = `${comp}|${name}`;
      const r = this.elo.get(key) ?? 1500;
      this.elo.set(key, this.params.carry * r + (1 - this.params.carry) * 1500);
    }
    s.season = season;
  }

  private hfa(m: { neutral?: boolean }): number {
    return this.symmetric || m.neutral ? 0 : this.params.hfa;
  }

  /** Rating difference used by the Elo forecast (overall rating blended with the surface rating). */
  private diff(m: BinFixture): number {
    const overall = this.rating(m.comp, m.home) - this.rating(m.comp, m.away);
    const w = m.surface ? this.params.surfBlend : 0;
    const surface = m.surface ? this.surfaceRating(m.comp, m.home, m.surface) - this.surfaceRating(m.comp, m.away, m.surface) : 0;
    return (1 - w) * overall + w * surface + this.hfa(m);
  }

  eloProb(m: BinFixture): number {
    return sigmoid(this.diff(m) * LN10_400);
  }

  features(m: BinFixture): BinFeatures {
    const h = this.team(m.comp, m.home);
    const a = this.team(m.comp, m.away);
    const day = dayNumber(m.date);
    const rest = (s: TeamState) => (s.lastDay === null ? null : clamp(day - s.lastDay, 0, 7));
    const rh = rest(h);
    const ra = rest(a);
    const eloH = this.rating(m.comp, m.home);
    const eloA = this.rating(m.comp, m.away);
    const surfaceDiff = m.surface
      ? this.surfaceRating(m.comp, m.home, m.surface) - this.surfaceRating(m.comp, m.away, m.surface)
      : 0;
    const form = (s: TeamState) => (s.margins.length > 0 ? mean(s.margins) : 0);
    const winForm = (s: TeamState) => (s.wins.length > 0 ? mean(s.wins) - 0.5 : 0);
    const b2b = (r: number | null) => (r !== null && r <= 1 ? 1 : 0);
    const eloDiff = this.diff(m) * LN10_400;
    const vector = [
      eloDiff,
      surfaceDiff * LN10_400,
      ((rh ?? 4) - (ra ?? 4)) / 3,
      b2b(rh) - b2b(ra),
      (form(h) - form(a)) / 10,
      winForm(h) - winForm(a),
      m.bestOf5 ? eloDiff : 0,
      Math.log1p(h.games) - Math.log1p(a.games),
    ];
    return { vector, eloHome: eloH, eloAway: eloA, restHome: rh, restAway: ra, formHome: form(h), formAway: form(a) };
  }

  update(m: BinMatch): void {
    const y = m.homeScore > m.awayScore ? 1 : 0;
    const p = sigmoid((this.rating(m.comp, m.home) - this.rating(m.comp, m.away) + this.hfa(m)) * LN10_400);
    const margin = Math.abs(m.homeScore - m.awayScore);
    const mov = (1 + margin / 10) ** this.params.movExp;
    const hs = this.team(m.comp, m.home);
    const as = this.team(m.comp, m.away);
    const boost = (s: TeamState) => 1 + (this.params.kBoost * 10) / (s.games + 10);
    const kh = this.params.k * mov * boost(hs);
    const ka = this.params.k * mov * boost(as);
    const keyH = `${m.comp}|${m.home}`;
    const keyA = `${m.comp}|${m.away}`;
    this.elo.set(keyH, this.rating(m.comp, m.home) + kh * (y - p));
    this.elo.set(keyA, this.rating(m.comp, m.away) - ka * (y - p));
    if (m.surface) {
      const sh = this.surfaceRating(m.comp, m.home, m.surface);
      const sa = this.surfaceRating(m.comp, m.away, m.surface);
      const ps = sigmoid((sh - sa) * LN10_400);
      this.surfaceElo.set(`${m.comp}|${m.surface}|${m.home}`, sh + kh * (y - ps));
      this.surfaceElo.set(`${m.comp}|${m.surface}|${m.away}`, sa - ka * (y - ps));
    }
    const day = dayNumber(m.date);
    const record = (s: TeamState, signedMargin: number, won: number) => {
      s.lastDay = day;
      s.games++;
      s.margins.push(signedMargin);
      s.wins.push(won);
      if (s.margins.length > 10) s.margins.shift();
      if (s.wins.length > 10) s.wins.shift();
    };
    record(hs, m.homeScore - m.awayScore, y);
    record(as, m.awayScore - m.homeScore, 1 - y);
  }
}

export interface BinPrediction {
  id: string;
  date: string;
  comp: string;
  /** 1 when the first-listed side won. */
  homeWon: number;
  probs: Partial<Record<BinModelKey, number>>;
}

export interface BinWalkForward {
  predictions: BinPrediction[];
  engine: BinaryEngine;
  logistic: LogisticModel | null;
  ensemblePool: RollingPool;
  blendPool: RollingPool;
  baselineRate: number;
}

export interface BinOptions {
  symmetric: boolean;
  predictFrom?: string;
  refitDays?: number;
  warmupRows?: number;
}

const POOL_WINDOW_DAYS = 1100;
const POOL_MIN_ROWS = 600;
const pairOf = (p: number): number[] => [p, 1 - p];

/** Same code path for the backtest and for live fixtures. */
function binaryForecast(
  engine: BinaryEngine,
  logistic: LogisticModel | null,
  ensemblePool: RollingPool,
  blendPool: RollingPool,
  baselineRate: number,
  m: BinFixture,
): { probs: Partial<Record<BinModelKey, number>>; features: BinFeatures } {
  const features = engine.features(m);
  const probs: Partial<Record<BinModelKey, number>> = {};
  probs.baseline = baselineRate;
  probs.elo = clamp(engine.eloProb(m), 0.01, 0.99);
  if (logistic) {
    probs.logistic = clamp(predictLogistic(logistic, features.vector), 0.01, 0.99);
    probs.ensemble = clamp(ensemblePool.apply([pairOf(probs.elo), pairOf(probs.logistic)])[0], 0.01, 0.99);
    if (m.odds) {
      probs.market = clamp(shinDevig(m.odds).probs[0], 0.01, 0.99);
      probs.blend = clamp(blendPool.apply([pairOf(probs.elo), pairOf(probs.logistic), pairOf(probs.market)])[0], 0.01, 0.99);
    }
  }
  return { probs, features };
}

export function walkForwardBinary(matches: BinMatch[], params: BinParams, opts: BinOptions, skipLogistic = false): BinWalkForward {
  const refitDays = opts.refitDays ?? 30;
  const predictFrom = opts.predictFrom ?? "0000-00-00";
  const sorted = [...matches].sort((a, b) => a.ts.localeCompare(b.ts));
  const engine = new BinaryEngine(params, opts.symmetric);
  const predictions: BinPrediction[] = [];
  const rowsX: number[][] = [];
  const rowsY: number[] = [];
  let logistic: LogisticModel | null = null;
  let lastFit = -Infinity;
  const ensemblePool = new RollingPool(2, 2, { windowDays: POOL_WINDOW_DAYS, minRows: POOL_MIN_ROWS, prior: [0.5, 0.5], ref: 1 });
  const blendPool = new RollingPool(3, 2, { windowDays: POOL_WINDOW_DAYS, minRows: POOL_MIN_ROWS, prior: [0.15, 0.15, 0.7], ref: 1 });
  let lastMonth = "";
  let wins = 0;
  let total = 0;

  let i = 0;
  while (i < sorted.length) {
    const date = sorted[i].date;
    let j = i;
    while (j < sorted.length && sorted[j].date === date) j++;
    const day = sorted.slice(i, j);
    i = j;
    const today = dayNumber(date);
    const month = date.slice(0, 7);
    if (month !== lastMonth) {
      ensemblePool.refit(today);
      blendPool.refit(today);
      lastMonth = month;
    }
    for (const m of day) {
      engine.startSeason(m.comp, m.home, m.season);
      engine.startSeason(m.comp, m.away, m.season);
    }
    if (!skipLogistic && rowsX.length > (opts.warmupRows ?? 400) && today - lastFit >= refitDays) {
      logistic = fitLogistic(rowsX, rowsY, { l2: 20, fitIntercept: !opts.symmetric });
      lastFit = today;
    }
    const baselineRate = opts.symmetric ? 0.5 : total > 50 ? wins / total : 0.58;
    for (const m of day) {
      const { probs, features } = binaryForecast(engine, logistic, ensemblePool, blendPool, baselineRate, m);
      const y = m.homeScore > m.awayScore ? 1 : 0;
      if (date >= predictFrom) {
        predictions.push({ id: m.id, date: m.date, comp: m.comp, homeWon: y, probs });
        const out = y === 1 ? 0 : 1;
        if (probs.elo !== undefined && probs.logistic !== undefined) {
          ensemblePool.add(today, [pairOf(probs.elo), pairOf(probs.logistic)], out);
          if (probs.market !== undefined) blendPool.add(today, [pairOf(probs.elo), pairOf(probs.logistic), pairOf(probs.market)], out);
        }
      }
      rowsX.push(features.vector);
      rowsY.push(y);
    }
    for (const m of day) {
      engine.update(m);
      wins += m.homeScore > m.awayScore ? 1 : 0;
      total++;
    }
  }
  const end = sorted.length > 0 ? dayNumber(sorted[sorted.length - 1].date) + 1 : 0;
  ensemblePool.refit(end);
  blendPool.refit(end);
  if (!skipLogistic && rowsX.length > 0) {
    logistic = fitLogistic(rowsX, rowsY, { l2: 20, fitIntercept: !opts.symmetric });
  }
  return {
    predictions,
    engine,
    logistic,
    ensemblePool,
    blendPool,
    baselineRate: opts.symmetric ? 0.5 : total > 0 ? wins / total : 0.58,
  };
}

export function predictFixture(wf: BinWalkForward, fixture: BinFixture): { probs: Partial<Record<BinModelKey, number>>; features: BinFeatures } {
  wf.engine.startSeason(fixture.comp, fixture.home, fixture.season);
  wf.engine.startSeason(fixture.comp, fixture.away, fixture.season);
  const out = binaryForecast(wf.engine, wf.logistic, wf.ensemblePool, wf.blendPool, wf.baselineRate, fixture);
  if (out.probs.logistic === undefined && out.probs.elo !== undefined) {
    out.probs.logistic = out.probs.elo;
    out.probs.ensemble = out.probs.elo;
  }
  return out;
}

/** Coordinate-descent search on pre-test data only; the test window is never touched. */
export function tuneBinary(matches: BinMatch[], validationStart: string, testStart: string, symmetric: boolean, surfaces = false): BinParams {
  const train = matches.filter((m) => m.date < testStart);
  const loss = (params: BinParams) => {
    const wf = walkForwardBinary(train, params, { symmetric, predictFrom: validationStart }, true);
    const rows = wf.predictions;
    return rows.length === 0 ? Infinity : mean(rows.map((r) => logLoss([r.probs.elo as number, 1 - (r.probs.elo as number)], r.homeWon === 1 ? 0 : 1)));
  };
  const space: { [K in keyof BinParams]: number[] } = {
    k: [6, 10, 14, 20, 28, 40, 56, 80],
    hfa: symmetric ? [0] : [20, 40, 60, 80, 100, 120],
    carry: [0.5, 0.65, 0.8, 0.9, 1],
    movExp: [0, 0.2, 0.4, 0.7, 1, 1.3],
    kBoost: [0, 1, 2, 4, 8, 16],
    newGap: [0, 50, 100, 150, 200],
    surfBlend: surfaces ? [0, 0.2, 0.35, 0.5, 0.7] : [0],
  };
  let best = { ...DEFAULT_BIN_PARAMS, hfa: symmetric ? 0 : DEFAULT_BIN_PARAMS.hfa };
  let bestLoss = loss(best);
  for (let round = 0; round < 3; round++) {
    let improved = false;
    for (const key of Object.keys(space) as Array<keyof BinParams>) {
      for (const value of space[key]) {
        if (value === best[key]) continue;
        const candidate = { ...best, [key]: value };
        const l = loss(candidate);
        if (l < bestLoss - 1e-6) {
          bestLoss = l;
          best = candidate;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return best;
}

export interface BinModelReport extends MetricSummary {
  key: BinModelKey;
  perSeason: Array<{ season: string; n: number; logLoss: number; accuracy: number }>;
}

export interface BinReport {
  testStart: string;
  testEnd: string;
  nMatches: number;
  /** Test matches left out because a scored model had no forecast for them (e.g. no odds). */
  excluded: number;
  keys: BinModelKey[];
  models: BinModelReport[];
  vsBaseline: Record<string, { logLossDiff: number; lo: number; hi: number }>;
  vsMarket?: Record<string, { logLossDiff: number; lo: number; hi: number }>;
  byComp: Array<{ comp: string; n: number; logLoss: Partial<Record<BinModelKey, number>>; accuracy: Partial<Record<BinModelKey, number>> }>;
}

function seasonOf(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const start = m >= 8 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

const pair = (p: number): number[] => [p, 1 - p];
const outcome = (won: number): number => (won === 1 ? 0 : 1);

export function buildBinaryReport(predictions: BinPrediction[], testStart: string, keys: BinModelKey[]): BinReport {
  const window = predictions.filter((p) => p.date >= testStart);
  const test = window.filter((p) => keys.every((k) => p.probs[k] !== undefined));
  const models: BinModelReport[] = keys.map((key) => {
    const scored = test.map((p) => ({ date: p.date, probs: pair(p.probs[key] as number), outcome: outcome(p.homeWon) }));
    const summary = summarise(scored);
    const bySeason = new Map<string, BinPrediction[]>();
    for (const p of test) {
      const s = seasonOf(p.date);
      const arr = bySeason.get(s);
      if (arr) arr.push(p);
      else bySeason.set(s, [p]);
    }
    return {
      key,
      ...summary,
      perSeason: [...bySeason.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([season, rows]) => ({
          season,
          n: rows.length,
          logLoss: mean(rows.map((r) => logLoss(pair(r.probs[key] as number), outcome(r.homeWon)))),
          accuracy: mean(rows.map((r) => ((r.probs[key] as number) > 0.5 ? r.homeWon : 1 - r.homeWon))),
        })),
    };
  });
  const diffCi = (key: BinModelKey, ref: BinModelKey, seed: number) => {
    const diffs = test.map(
      (p) => logLoss(pair(p.probs[key] as number), outcome(p.homeWon)) - logLoss(pair(p.probs[ref] as number), outcome(p.homeWon)),
    );
    const ci = bootstrapMeanCi(diffs, 1500, seed);
    return { logLossDiff: ci.mean, lo: ci.lo, hi: ci.hi };
  };
  const vsBaseline: BinReport["vsBaseline"] = {};
  for (const key of keys) vsBaseline[key] = diffCi(key, "baseline", 5);
  let vsMarket: BinReport["vsMarket"];
  if (keys.includes("market")) {
    vsMarket = {};
    for (const key of keys) vsMarket[key] = diffCi(key, "market", 9);
  }
  const comps = new Map<string, BinPrediction[]>();
  for (const p of test) {
    const arr = comps.get(p.comp);
    if (arr) arr.push(p);
    else comps.set(p.comp, [p]);
  }
  const byComp = [...comps.entries()].map(([comp, rows]) => ({
    comp,
    n: rows.length,
    logLoss: Object.fromEntries(
      keys.map((k) => [k, mean(rows.map((r) => logLoss(pair(r.probs[k] as number), outcome(r.homeWon))))]),
    ) as Partial<Record<BinModelKey, number>>,
    accuracy: Object.fromEntries(
      keys.map((k) => [k, mean(rows.map((r) => ((r.probs[k] as number) > 0.5 ? r.homeWon : 1 - r.homeWon)))]),
    ) as Partial<Record<BinModelKey, number>>,
  }));
  return {
    testStart,
    testEnd: test.length > 0 ? test[test.length - 1].date : testStart,
    nMatches: test.length,
    excluded: window.length - test.length,
    keys,
    models,
    vsBaseline,
    vsMarket,
    byComp,
  };
}
