import { clamp, mean, sigmoid } from "./math";
import { bootstrapMeanCi, brier, logLoss, normalise, rps, summarise, type MetricSummary } from "./metrics";
import { shinDevig } from "./devig";

export interface FbMatch {
  id: string;
  date: string;
  time: string;
  league: string;
  season: string;
  home: string;
  away: string;
  hg: number;
  ag: number;
  oddsClose: number[] | null;
  oddsOpen: number[] | null;
}

export interface FbFixture {
  id: string;
  date: string;
  time: string;
  league: string;
  home: string;
  away: string;
  odds: number[] | null;
}

export type FbModelKey = "baseline" | "elo" | "poisson" | "ensemble" | "market" | "market_aware";

export const FB_MODEL_KEYS: FbModelKey[] = ["baseline", "elo", "poisson", "ensemble", "market", "market_aware"];

const DAY_MS = 86_400_000;

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

export function outcomeIndex(hg: number, ag: number): number {
  return hg > ag ? 0 : hg === ag ? 1 : 2;
}

/* ------------------------------------------------------------------ Elo */

export interface FbEloParams {
  k: number;
  hfa: number;
  scale: number;
  draw: number;
  goalExp: number;
  carry: number;
}

export const DEFAULT_FB_ELO: FbEloParams = { k: 16, hfa: 70, scale: 1, draw: 0.38, goalExp: 0.5, carry: 0.85 };

export class FootballElo {
  readonly ratings = new Map<string, number>();
  readonly seasonSeen = new Map<string, string>();
  readonly lastDay = new Map<string, number>();
  readonly recent = new Map<string, number[]>();

  constructor(readonly params: FbEloParams = DEFAULT_FB_ELO) {}

  private key(league: string, team: string): string {
    return `${league}|${team}`;
  }

  rating(league: string, team: string): number {
    return this.ratings.get(this.key(league, team)) ?? 1470;
  }

  startSeason(league: string, season: string, teams: string[]): void {
    for (const t of teams) {
      const k = this.key(league, t);
      const prev = this.seasonSeen.get(k);
      if (prev === season) continue;
      if (this.ratings.has(k)) {
        const r = this.ratings.get(k) as number;
        this.ratings.set(k, this.params.carry * r + (1 - this.params.carry) * 1500);
      } else {
        this.ratings.set(k, 1450);
      }
      this.seasonSeen.set(k, season);
    }
  }

  probs(league: string, home: string, away: string): number[] {
    const { hfa, scale, draw } = this.params;
    const d = ((this.rating(league, home) - this.rating(league, away) + hfa) * Math.LN10) / 400 * scale;
    const ph = sigmoid(d - draw);
    const pa = sigmoid(-d - draw);
    return [ph, Math.max(0.02, 1 - ph - pa), pa];
  }

  update(m: Pick<FbMatch, "league" | "home" | "away" | "hg" | "ag" | "date">): void {
    const p = this.probs(m.league, m.home, m.away);
    const expected = p[0] + 0.5 * p[1];
    const actual = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
    const margin = (1 + Math.abs(m.hg - m.ag)) ** this.params.goalExp;
    const delta = this.params.k * margin * (actual - expected);
    const kh = this.key(m.league, m.home);
    const ka = this.key(m.league, m.away);
    this.ratings.set(kh, this.rating(m.league, m.home) + delta);
    this.ratings.set(ka, this.rating(m.league, m.away) - delta);
    const day = dayNumber(m.date);
    this.lastDay.set(kh, day);
    this.lastDay.set(ka, day);
    const pts = (r: number) => r;
    const homePts = pts(m.hg > m.ag ? 3 : m.hg === m.ag ? 1 : 0);
    const awayPts = pts(m.hg < m.ag ? 3 : m.hg === m.ag ? 1 : 0);
    const hr = this.recent.get(kh) ?? [];
    hr.push(homePts);
    this.recent.set(kh, hr.slice(-5));
    const ar = this.recent.get(ka) ?? [];
    ar.push(awayPts);
    this.recent.set(ka, ar.slice(-5));
  }

  form(league: string, team: string): number | null {
    const r = this.recent.get(this.key(league, team));
    return r && r.length > 0 ? r.reduce((a, b) => a + b, 0) : null;
  }

  restDays(league: string, team: string, onDate: string): number | null {
    const last = this.lastDay.get(this.key(league, team));
    return last === undefined ? null : dayNumber(onDate) - last;
  }
}

/* -------------------------------------------------------------- Poisson */

export interface PoissonParams {
  mu: number;
  home: number;
  rho: number;
  att: Map<string, number>;
  def: Map<string, number>;
}

export interface PoissonConfig {
  xi: number;
  reg: number;
  maxAgeDays: number;
}

export const DEFAULT_POISSON: PoissonConfig = { xi: 0.0016, reg: 4, maxAgeDays: 1500 };

function tauDc(x: number, y: number, lh: number, la: number, rho: number): number {
  if (x === 0 && y === 0) return Math.max(1e-6, 1 - lh * la * rho);
  if (x === 0 && y === 1) return Math.max(1e-6, 1 + lh * rho);
  if (x === 1 && y === 0) return Math.max(1e-6, 1 + la * rho);
  if (x === 1 && y === 1) return Math.max(1e-6, 1 - rho);
  return 1;
}

export function fitPoisson(
  data: FbMatch[],
  asOfDay: number,
  cfg: PoissonConfig,
  prev: PoissonParams | null,
  sweeps: number,
): PoissonParams {
  const rows = data
    .map((m) => ({ m, age: asOfDay - dayNumber(m.date) }))
    .filter((r) => r.age >= 0 && r.age <= cfg.maxAgeDays);
  const w = rows.map((r) => Math.exp(-cfg.xi * r.age));
  const teams = new Set<string>();
  for (const r of rows) {
    teams.add(r.m.home);
    teams.add(r.m.away);
  }
  const att = new Map<string, number>();
  const def = new Map<string, number>();
  for (const t of teams) {
    att.set(t, prev?.att.get(t) ?? 0);
    def.set(t, prev?.def.get(t) ?? 0);
  }
  let mu = prev?.mu ?? Math.log(1.3);
  let home = prev?.home ?? 0.25;

  for (let s = 0; s < sweeps; s++) {
    const ga = new Map<string, number>();
    const ha = new Map<string, number>();
    const gd = new Map<string, number>();
    const hd = new Map<string, number>();
    let gMu = 0;
    let hMu = 0;
    let gH = 0;
    let hH = 0;
    for (let i = 0; i < rows.length; i++) {
      const { m } = rows[i];
      const lh = Math.exp(mu + home + (att.get(m.home) ?? 0) - (def.get(m.away) ?? 0));
      const la = Math.exp(mu + (att.get(m.away) ?? 0) - (def.get(m.home) ?? 0));
      const rh = w[i] * (m.hg - lh);
      const ra = w[i] * (m.ag - la);
      ga.set(m.home, (ga.get(m.home) ?? 0) + rh);
      ha.set(m.home, (ha.get(m.home) ?? 0) + w[i] * lh);
      ga.set(m.away, (ga.get(m.away) ?? 0) + ra);
      ha.set(m.away, (ha.get(m.away) ?? 0) + w[i] * la);
      gd.set(m.away, (gd.get(m.away) ?? 0) - rh);
      hd.set(m.away, (hd.get(m.away) ?? 0) + w[i] * lh);
      gd.set(m.home, (gd.get(m.home) ?? 0) - ra);
      hd.set(m.home, (hd.get(m.home) ?? 0) + w[i] * la);
      gMu += rh + ra;
      hMu += w[i] * (lh + la);
      gH += rh;
      hH += w[i] * lh;
    }
    for (const t of teams) {
      const a = att.get(t) as number;
      const d = def.get(t) as number;
      att.set(t, a + (0.6 * ((ga.get(t) ?? 0) - cfg.reg * a)) / ((ha.get(t) ?? 0) + cfg.reg));
      def.set(t, d + (0.6 * ((gd.get(t) ?? 0) - cfg.reg * d)) / ((hd.get(t) ?? 0) + cfg.reg));
    }
    gMu = 0;
    hMu = 0;
    gH = 0;
    hH = 0;
    for (let i = 0; i < rows.length; i++) {
      const { m } = rows[i];
      const lh = Math.exp(mu + home + (att.get(m.home) ?? 0) - (def.get(m.away) ?? 0));
      const la = Math.exp(mu + (att.get(m.away) ?? 0) - (def.get(m.home) ?? 0));
      gMu += w[i] * (m.hg - lh + m.ag - la);
      hMu += w[i] * (lh + la);
      gH += w[i] * (m.hg - lh);
      hH += w[i] * lh;
    }
    mu += gMu / Math.max(1e-6, hMu);
    home += gH / Math.max(1e-6, hH);
  }

  let ma = 0;
  let md = 0;
  for (const t of teams) {
    ma += att.get(t) as number;
    md += def.get(t) as number;
  }
  ma /= Math.max(1, teams.size);
  md /= Math.max(1, teams.size);
  for (const t of teams) {
    att.set(t, (att.get(t) as number) - ma);
    def.set(t, (def.get(t) as number) - md);
  }
  mu += ma - md;

  let bestRho = 0;
  let bestLl = -Infinity;
  for (let r = -0.2; r <= 0.1001; r += 0.025) {
    let ll = 0;
    for (let i = 0; i < rows.length; i++) {
      const { m } = rows[i];
      if (m.hg > 1 || m.ag > 1) continue;
      const lh = Math.exp(mu + home + (att.get(m.home) ?? 0) - (def.get(m.away) ?? 0));
      const la = Math.exp(mu + (att.get(m.away) ?? 0) - (def.get(m.home) ?? 0));
      ll += w[i] * Math.log(tauDc(m.hg, m.ag, lh, la, r));
    }
    if (ll > bestLl) {
      bestLl = ll;
      bestRho = r;
    }
  }
  return { mu, home, rho: bestRho, att, def };
}

export interface ScoreGrid {
  lambdaHome: number;
  lambdaAway: number;
  rho: number;
  matrix: number[][];
  pHome: number;
  pDraw: number;
  pAway: number;
  pBtts: number;
  pOver25: number;
}

const MAX_GOALS = 8;

export function scoreGrid(lambdaHome: number, lambdaAway: number, rho: number): ScoreGrid {
  const pmf = (k: number, l: number) => {
    let f = 1;
    for (let i = 2; i <= k; i++) f *= i;
    return (Math.exp(-l) * l ** k) / f;
  };
  const matrix: number[][] = [];
  let total = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    const row: number[] = [];
    for (let a = 0; a <= MAX_GOALS; a++) {
      const v = pmf(h, lambdaHome) * pmf(a, lambdaAway) * tauDc(h, a, lambdaHome, lambdaAway, rho);
      row.push(v);
      total += v;
    }
    matrix.push(row);
  }
  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let pBtts = 0;
  let pOver25 = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      matrix[h][a] /= total;
      const p = matrix[h][a];
      if (h > a) pHome += p;
      else if (h === a) pDraw += p;
      else pAway += p;
      if (h > 0 && a > 0) pBtts += p;
      if (h + a >= 3) pOver25 += p;
    }
  }
  return { lambdaHome, lambdaAway, rho, matrix, pHome, pDraw, pAway, pBtts, pOver25 };
}

export function poissonGrid(params: PoissonParams, home: string, away: string): ScoreGrid {
  const lh = Math.exp(params.mu + params.home + (params.att.get(home) ?? 0) - (params.def.get(away) ?? 0));
  const la = Math.exp(params.mu + (params.att.get(away) ?? 0) - (params.def.get(home) ?? 0));
  return scoreGrid(clamp(lh, 0.15, 5), clamp(la, 0.15, 5), params.rho);
}

/* ------------------------------------------------------------ Backtest */

export interface FbPrediction {
  id: string;
  date: string;
  league: string;
  outcome: number;
  probs: Partial<Record<FbModelKey, number[]>>;
  oddsClose: number[] | null;
}

export interface FbTuning {
  elo: FbEloParams;
  poisson: PoissonConfig;
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    const arr = out.get(k);
    if (arr) arr.push(it);
    else out.set(k, [it]);
  }
  return out;
}

function leagueSeasonTeams(matches: FbMatch[]): Map<string, string[]> {
  const out = new Map<string, Set<string>>();
  for (const m of matches) {
    const k = `${m.league}|${m.season}`;
    const set = out.get(k) ?? new Set<string>();
    set.add(m.home);
    set.add(m.away);
    out.set(k, set);
  }
  return new Map([...out.entries()].map(([k, v]) => [k, [...v]]));
}

export function logPool(a: number[], b: number[], alpha: number): number[] {
  return normalise(a.map((v, i) => Math.exp(alpha * Math.log(Math.max(1e-9, v)) + (1 - alpha) * Math.log(Math.max(1e-9, b[i])))));
}

export function linearPool(a: number[], b: number[], w: number): number[] {
  return normalise(a.map((v, i) => w * v + (1 - w) * b[i]));
}

function bestWeight(
  rows: Array<{ a: number[]; b: number[]; y: number }>,
  pool: (a: number[], b: number[], w: number) => number[],
  fallback: number,
): number {
  if (rows.length < 300) return fallback;
  let best = fallback;
  let bestLoss = Infinity;
  for (let step = 0; step <= 20; step++) {
    const w = step / 20;
    let loss = 0;
    for (const r of rows) loss += logLoss(pool(r.a, r.b, w), r.y);
    if (loss < bestLoss) {
      bestLoss = loss;
      best = w;
    }
  }
  return best;
}

export interface FbWalkForward {
  predictions: FbPrediction[];
  elo: FootballElo;
  poisson: Map<string, PoissonParams>;
  ensembleWeight: number;
  marketAlpha: number;
  baselineRates: number[];
}

/**
 * Chronological walk-forward: every prediction uses only matches played strictly before its date.
 * Ensemble and market blend weights are re-estimated monthly from earlier out-of-sample predictions.
 */
export function walkForward(
  matches: FbMatch[],
  tuning: FbTuning,
  opts: { refitDays?: number; predictFrom?: string; sweeps?: number; skipPoisson?: boolean } = {},
): FbWalkForward {
  const refitDays = opts.refitDays ?? 7;
  const predictFrom = opts.predictFrom ?? "0000-00-00";
  const sorted = [...matches].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const days = [...groupBy(sorted, (m) => m.date).entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const seasonTeams = leagueSeasonTeams(sorted);
  const elo = new FootballElo(tuning.elo);
  const poisson = new Map<string, PoissonParams>();
  const lastFit = new Map<string, number>();
  const history = new Map<string, FbMatch[]>();
  const predictions: FbPrediction[] = [];
  const counts = [0, 0, 0];
  let ensRows: Array<{ a: number[]; b: number[]; y: number }> = [];
  let mktRows: Array<{ a: number[]; b: number[]; y: number }> = [];
  let ensW = 0.5;
  let alpha = 0.5;
  let lastMonth = "";

  for (const [date, dayMatches] of days) {
    const month = date.slice(0, 7);
    if (month !== lastMonth) {
      ensW = bestWeight(ensRows, linearPool, 0.5);
      alpha = bestWeight(mktRows, logPool, 0.5);
      lastMonth = month;
    }
    const today = dayNumber(date);
    for (const m of dayMatches) {
      elo.startSeason(m.league, m.season, seasonTeams.get(`${m.league}|${m.season}`) ?? []);
    }
    for (const m of dayMatches) {
      const hist = history.get(m.league) ?? [];
      const last = lastFit.get(m.league);
      if (!opts.skipPoisson && hist.length > 100 && (last === undefined || today - last >= refitDays)) {
        const first = last === undefined;
        poisson.set(
          m.league,
          fitPoisson(hist, today, tuning.poisson, poisson.get(m.league) ?? null, first ? (opts.sweeps ?? 40) : 8),
        );
        lastFit.set(m.league, today);
      }
    }
    if (date >= predictFrom) {
      for (const m of dayMatches) {
        const y = outcomeIndex(m.hg, m.ag);
        const total = counts[0] + counts[1] + counts[2];
        const probs: FbPrediction["probs"] = {};
        probs.baseline = total > 50 ? normalise(counts.map((c) => c / total)) : [0.45, 0.26, 0.29];
        probs.elo = elo.probs(m.league, m.home, m.away);
        const pp = poisson.get(m.league);
        if (pp) {
          const g = poissonGrid(pp, m.home, m.away);
          probs.poisson = normalise([g.pHome, g.pDraw, g.pAway]);
          probs.ensemble = linearPool(probs.elo, probs.poisson, ensW);
        }
        if (m.oddsClose) {
          probs.market = shinDevig(m.oddsClose).probs;
          if (probs.ensemble) probs.market_aware = logPool(probs.ensemble, probs.market, alpha);
        }
        predictions.push({ id: m.id, date: m.date, league: m.league, outcome: y, probs, oddsClose: m.oddsClose });
        if (probs.elo && probs.poisson) ensRows.push({ a: probs.elo, b: probs.poisson, y });
        if (probs.ensemble && probs.market) mktRows.push({ a: probs.ensemble, b: probs.market, y });
      }
    }
    for (const m of dayMatches) {
      elo.update(m);
      counts[outcomeIndex(m.hg, m.ag)]++;
      const hist = history.get(m.league);
      if (hist) hist.push(m);
      else history.set(m.league, [m]);
    }
    if (ensRows.length > 20000) ensRows = ensRows.slice(-20000);
    if (mktRows.length > 20000) mktRows = mktRows.slice(-20000);
  }
  ensW = bestWeight(ensRows, linearPool, 0.5);
  alpha = bestWeight(mktRows, logPool, 0.5);
  const total = counts[0] + counts[1] + counts[2];
  return {
    predictions,
    elo,
    poisson,
    ensembleWeight: ensW,
    marketAlpha: alpha,
    baselineRates: total > 0 ? counts.map((c) => c / total) : [0.45, 0.26, 0.29],
  };
}

function scoreOnly(
  matches: FbMatch[],
  tuning: FbTuning,
  from: string,
  to: string,
  opts: { refitDays: number; sweeps: number },
  keys: FbModelKey[],
): number {
  const wf = walkForward(matches, tuning, { refitDays: opts.refitDays, predictFrom: from, sweeps: opts.sweeps });
  const rows = wf.predictions.filter((p) => p.date < to);
  let total = 0;
  let n = 0;
  for (const p of rows) {
    for (const k of keys) {
      const pr = p.probs[k];
      if (!pr) return Infinity;
      total += logLoss(pr, p.outcome);
      n++;
    }
  }
  return n > 0 ? total / n : Infinity;
}

/** Hyper-parameter search restricted to matches before `testStart`, so the test window stays untouched. */
export function tuneFootball(matches: FbMatch[], validationStart: string, testStart: string): FbTuning {
  const train = matches.filter((m) => m.date < testStart);

  const eloLoss = (params: FbEloParams) => {
    const wf = walkForward(train, { elo: params, poisson: DEFAULT_POISSON }, {
      predictFrom: validationStart,
      skipPoisson: true,
    });
    return mean(wf.predictions.map((p) => logLoss(p.probs.elo as number[], p.outcome)));
  };
  const space: { [K in keyof FbEloParams]: number[] } = {
    k: [4, 6, 8, 12, 16, 22, 30, 40],
    hfa: [30, 50, 70, 90, 110],
    scale: [0.6, 0.8, 1, 1.2, 1.5],
    draw: [0.2, 0.3, 0.4, 0.5, 0.6],
    goalExp: [0, 0.3, 0.6, 0.9, 1.2],
    carry: [0.6, 0.7, 0.8, 0.9, 1],
  };
  let bestElo = DEFAULT_FB_ELO;
  let bestEloLoss = eloLoss(bestElo);
  for (let round = 0; round < 3; round++) {
    let improved = false;
    for (const key of Object.keys(space) as Array<keyof FbEloParams>) {
      for (const value of space[key]) {
        if (value === bestElo[key]) continue;
        const candidate = { ...bestElo, [key]: value };
        const loss = eloLoss(candidate);
        if (loss < bestEloLoss - 1e-6) {
          bestEloLoss = loss;
          bestElo = candidate;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  let bestPoisson = DEFAULT_POISSON;
  let bestPoissonLoss = Infinity;
  for (const xi of [0.0008, 0.0016, 0.0028]) {
    for (const reg of [2, 6]) {
      const cfg: PoissonConfig = { xi, reg, maxAgeDays: 1500 };
      const loss = scoreOnly(train, { elo: bestElo, poisson: cfg }, validationStart, testStart, { refitDays: 28, sweeps: 30 }, ["poisson"]);
      if (loss < bestPoissonLoss) {
        bestPoissonLoss = loss;
        bestPoisson = cfg;
      }
    }
  }
  return { elo: bestElo, poisson: bestPoisson };
}

/* ------------------------------------------------------------ Reports */

export interface ModelReport extends MetricSummary {
  key: FbModelKey;
  perSeason: Array<{ season: string; n: number; logLoss: number; rps: number }>;
}

export interface FbBacktestReport {
  testStart: string;
  testEnd: string;
  nMatches: number;
  models: ModelReport[];
  vsMarket: Record<string, { logLossDiff: number; lo: number; hi: number; rpsDiff: number }>;
  vsBaseline: Record<string, { logLossDiff: number; lo: number; hi: number }>;
  roi: Array<{ key: FbModelKey; threshold: number; bets: number; roi: number; lo: number; hi: number }>;
  byLeague: Array<{ league: string; n: number; logLoss: Partial<Record<FbModelKey, number>> }>;
}

function seasonOfDate(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const start = m >= 7 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

export function buildFootballReport(predictions: FbPrediction[], testStart: string): FbBacktestReport {
  const test = predictions.filter(
    (p) => p.date >= testStart && FB_MODEL_KEYS.every((k) => p.probs[k] !== undefined),
  );
  const models: ModelReport[] = FB_MODEL_KEYS.map((key) => {
    const scored = test.map((p) => ({ date: p.date, probs: p.probs[key] as number[], outcome: p.outcome }));
    const summary = summarise(scored, { ordered: true });
    const seasons = [...groupBy(test, (p) => seasonOfDate(p.date)).entries()].sort((a, b) => a[0].localeCompare(b[0]));
    return {
      key,
      ...summary,
      perSeason: seasons.map(([season, rows]) => ({
        season,
        n: rows.length,
        logLoss: mean(rows.map((r) => logLoss(r.probs[key] as number[], r.outcome))),
        rps: mean(rows.map((r) => rps(r.probs[key] as number[], r.outcome))),
      })),
    };
  });

  const vsMarket: FbBacktestReport["vsMarket"] = {};
  const vsBaseline: FbBacktestReport["vsBaseline"] = {};
  for (const key of FB_MODEL_KEYS) {
    const diffMarket = test.map((p) => logLoss(p.probs[key] as number[], p.outcome) - logLoss(p.probs.market as number[], p.outcome));
    const ci = bootstrapMeanCi(diffMarket, 1500, 7);
    vsMarket[key] = {
      logLossDiff: ci.mean,
      lo: ci.lo,
      hi: ci.hi,
      rpsDiff: mean(test.map((p) => rps(p.probs[key] as number[], p.outcome) - rps(p.probs.market as number[], p.outcome))),
    };
    const diffBase = test.map((p) => logLoss(p.probs[key] as number[], p.outcome) - logLoss(p.probs.baseline as number[], p.outcome));
    const cb = bootstrapMeanCi(diffBase, 1500, 11);
    vsBaseline[key] = { logLossDiff: cb.mean, lo: cb.lo, hi: cb.hi };
  }

  const roi: FbBacktestReport["roi"] = [];
  for (const key of ["ensemble", "market_aware"] as FbModelKey[]) {
    for (const threshold of [0.02, 0.05, 0.1]) {
      const profits: number[] = [];
      for (const p of test) {
        if (!p.oddsClose) continue;
        const probs = p.probs[key] as number[];
        for (let k = 0; k < 3; k++) {
          if (probs[k] * p.oddsClose[k] - 1 > threshold) profits.push(p.outcome === k ? p.oddsClose[k] - 1 : -1);
        }
      }
      const ci = bootstrapMeanCi(profits, 1000, 23);
      roi.push({ key, threshold, bets: profits.length, roi: ci.mean, lo: ci.lo, hi: ci.hi });
    }
  }

  const leagues = [...groupBy(test, (p) => p.league).entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const byLeague = leagues.map(([league, rows]) => ({
    league,
    n: rows.length,
    logLoss: Object.fromEntries(
      FB_MODEL_KEYS.map((k) => [k, mean(rows.map((r) => logLoss(r.probs[k] as number[], r.outcome)))]),
    ) as Partial<Record<FbModelKey, number>>,
  }));

  return {
    testStart,
    testEnd: test.length > 0 ? test[test.length - 1].date : testStart,
    nMatches: test.length,
    models,
    vsMarket,
    vsBaseline,
    roi,
    byLeague,
  };
}

export function brierOf(p: number[], y: number): number {
  return brier(p, y);
}
