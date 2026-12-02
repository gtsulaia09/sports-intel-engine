import { clamp, mean, sigmoid } from "./math";
import { bootstrapMeanCi, brier, logLoss, normalise, rps, summarise, type MetricSummary } from "./metrics";
import { shinDevig } from "./devig";
import { RollingPool } from "./stacking";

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
  /** Closing 1X2 odds. Only ever used as a benchmark, never as a model input. */
  oddsClose: number[] | null;
  /**
   * Pre-match 1X2 odds as published by football-data.co.uk before the round (Friday for weekend games,
   * Tuesday for midweek games). The same columns appear in fixtures.csv for upcoming games, so using them
   * as a model input in the backtest mirrors exactly what production forecasts can see.
   */
  oddsPre: number[] | null;
  /** Match statistics published by football-data.co.uk (null where the file has none). */
  stats?: FbStats | null;
  /** Half-time score [home, away]. */
  ht?: [number, number] | null;
  referee?: string | null;
  /** Over/under 2.5 goals odds [over, under]: pre-match (model input) and closing (benchmark). */
  ouPre?: number[] | null;
  ouClose?: number[] | null;
}

/** Per-team match statistics, [home, away]. */
export interface FbStats {
  shots: [number, number];
  shotsOnTarget: [number, number];
  corners: [number, number];
  fouls: [number, number];
  yellows: [number, number];
  reds: [number, number];
}

export interface FbFixture {
  id: string;
  date: string;
  time: string;
  league: string;
  home: string;
  away: string;
  odds: number[] | null;
  ouOdds?: number[] | null;
  referee?: string | null;
}

/** Country and division of every league, so ratings can follow promoted and relegated clubs. */
export const FB_LEAGUES: Record<string, { country: string; tier: number }> = {
  E0: { country: "ENG", tier: 1 },
  E1: { country: "ENG", tier: 2 },
  SP1: { country: "ESP", tier: 1 },
  SP2: { country: "ESP", tier: 2 },
  D1: { country: "GER", tier: 1 },
  D2: { country: "GER", tier: 2 },
  I1: { country: "ITA", tier: 1 },
  I2: { country: "ITA", tier: 2 },
  F1: { country: "FRA", tier: 1 },
  F2: { country: "FRA", tier: 2 },
  N1: { country: "NED", tier: 1 },
  P1: { country: "POR", tier: 1 },
  B1: { country: "BEL", tier: 1 },
};

export const countryOf = (league: string): string => FB_LEAGUES[league]?.country ?? league;
const tierOf = (league: string): number => FB_LEAGUES[league]?.tier ?? 1;

/**
 * - baseline: historical home/draw/away rates
 * - elo, poisson: the two statistical components
 * - ensemble: calibrated stack of elo + poisson (no odds)
 * - market_pre: de-vigged pre-match odds (known before kick-off)
 * - blend: calibrated stack of elo + poisson + pre-match odds (the production forecast)
 * - market: de-vigged closing odds (benchmark only)
 */
export type FbModelKey = "baseline" | "elo" | "poisson" | "ensemble" | "market_pre" | "blend" | "market";

export const FB_MODEL_KEYS: FbModelKey[] = ["baseline", "elo", "poisson", "ensemble", "market_pre", "blend", "market"];

const DAY_MS = 86_400_000;

export function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

export function outcomeIndex(hg: number, ag: number): number {
  return hg > ag ? 0 : hg === ag ? 1 : 2;
}

export function seasonOfDate(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const start = m >= 7 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ Elo */

export interface FbEloParams {
  k: number;
  hfa: number;
  scale: number;
  draw: number;
  goalExp: number;
  carry: number;
  /** Share of a club's rating gap (vs 1500) kept when it changes division. */
  transfer: number;
  /** Rating penalty for a club promoted into a higher division. */
  promoGap: number;
  /** Rating bonus for a club relegated into a lower division. */
  releGap: number;
  /** Rating gap below 1500 for a club with no history in the country (e.g. up from the third tier). */
  newGap: number;
}

export const DEFAULT_FB_ELO: FbEloParams = {
  k: 16,
  hfa: 70,
  scale: 1,
  draw: 0.38,
  goalExp: 0.5,
  carry: 0.85,
  transfer: 0.6,
  promoGap: 80,
  releGap: 60,
  newGap: 60,
};

export class FootballElo {
  readonly ratings = new Map<string, number>();
  readonly seasonSeen = new Map<string, string>();
  readonly lastDay = new Map<string, number>();
  readonly recent = new Map<string, number[]>();
  /** country|team -> league the club last played in. */
  readonly lastLeague = new Map<string, string>();

  constructor(readonly params: FbEloParams = DEFAULT_FB_ELO) {}

  private key(league: string, team: string): string {
    return `${league}|${team}`;
  }

  rating(league: string, team: string): number {
    return this.ratings.get(this.key(league, team)) ?? 1500 - this.params.newGap;
  }

  startSeason(league: string, season: string, teams: string[]): void {
    const p = this.params;
    for (const t of teams) {
      const k = this.key(league, t);
      if (this.seasonSeen.get(k) === season) continue;
      const ck = `${countryOf(league)}|${t}`;
      const prevLeague = this.lastLeague.get(ck);
      if (prevLeague === league && this.ratings.has(k)) {
        const r = this.ratings.get(k) as number;
        this.ratings.set(k, p.carry * r + (1 - p.carry) * 1500);
      } else if (prevLeague !== undefined && prevLeague !== league && this.ratings.has(this.key(prevLeague, t))) {
        // Promotion or relegation: carry part of the club's strength relative to its old division.
        const prev = this.ratings.get(this.key(prevLeague, t)) as number;
        const shift = tierOf(prevLeague) > tierOf(league) ? -p.promoGap : tierOf(prevLeague) < tierOf(league) ? p.releGap : 0;
        this.ratings.set(k, 1500 + p.transfer * (prev - 1500) + shift);
      } else {
        this.ratings.set(k, 1500 - p.newGap);
      }
      this.seasonSeen.set(k, season);
      this.lastLeague.set(ck, league);
    }
  }

  probs(league: string, home: string, away: string): number[] {
    const { hfa, scale, draw } = this.params;
    const d = (((this.rating(league, home) - this.rating(league, away) + hfa) * Math.LN10) / 400) * scale;
    const ph = sigmoid(d - draw);
    const pa = sigmoid(-d - draw);
    return normalise([ph, Math.max(0.02, 1 - ph - pa), pa]);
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
    const homePts = m.hg > m.ag ? 3 : m.hg === m.ag ? 1 : 0;
    const awayPts = m.hg < m.ag ? 3 : m.hg === m.ag ? 1 : 0;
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

/**
 * Dixon–Coles model fitted per division with time-decayed weights. Attack and defence strengths are ridge-
 * shrunk towards an Elo-based prior rather than towards zero (see `PoissonConfig.eloPrior`).
 */
export interface PoissonParams {
  mu: Map<string, number>;
  home: Map<string, number>;
  rho: number;
  att: Map<string, number>;
  def: Map<string, number>;
}

export interface PoissonConfig {
  xi: number;
  reg: number;
  maxAgeDays: number;
  /**
   * Log-goal shift per 100 Elo points used as the ridge centre for attack and defence. Clubs with plenty of
   * recent matches are driven by their own data; promoted and relegated clubs, which have little history in
   * the division, lean on the Elo rating carried over from their previous division instead of being treated
   * as average.
   */
  eloPrior: number;
}

export const DEFAULT_POISSON: PoissonConfig = { xi: 0.0016, reg: 4, maxAgeDays: 1500, eloPrior: 0.08 };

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
  prior: Map<string, number> = new Map(),
): PoissonParams {
  const rows = data
    .map((m) => ({ m, age: asOfDay - dayNumber(m.date) }))
    .filter((r) => r.age >= 0 && r.age <= cfg.maxAgeDays);
  const w = rows.map((r) => Math.exp(-cfg.xi * r.age));
  const teams = new Set<string>();
  const leagues = new Set<string>();
  for (const r of rows) {
    teams.add(r.m.home);
    teams.add(r.m.away);
    leagues.add(r.m.league);
  }
  const att = new Map<string, number>();
  const def = new Map<string, number>();
  for (const t of teams) {
    att.set(t, prev?.att.get(t) ?? prior.get(t) ?? 0);
    def.set(t, prev?.def.get(t) ?? prior.get(t) ?? 0);
  }
  const mu = new Map<string, number>();
  const home = new Map<string, number>();
  for (const l of leagues) {
    mu.set(l, prev?.mu.get(l) ?? Math.log(1.3));
    home.set(l, prev?.home.get(l) ?? 0.25);
  }
  const lam = (m: FbMatch) => {
    const lh = Math.exp((mu.get(m.league) as number) + (home.get(m.league) as number) + (att.get(m.home) as number) - (def.get(m.away) as number));
    const la = Math.exp((mu.get(m.league) as number) + (att.get(m.away) as number) - (def.get(m.home) as number));
    return [lh, la];
  };

  for (let s = 0; s < sweeps; s++) {
    const ga = new Map<string, number>();
    const ha = new Map<string, number>();
    const gd = new Map<string, number>();
    const hd = new Map<string, number>();
    for (let i = 0; i < rows.length; i++) {
      const { m } = rows[i];
      const [lh, la] = lam(m);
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
    }
    for (const t of teams) {
      const a = att.get(t) as number;
      const d = def.get(t) as number;
      const c = prior.get(t) ?? 0;
      att.set(t, a + (0.6 * ((ga.get(t) ?? 0) - cfg.reg * (a - c))) / ((ha.get(t) ?? 0) + cfg.reg));
      def.set(t, d + (0.6 * ((gd.get(t) ?? 0) - cfg.reg * (d - c))) / ((hd.get(t) ?? 0) + cfg.reg));
    }
    const gMu = new Map<string, number>();
    const hMu = new Map<string, number>();
    const gH = new Map<string, number>();
    const hH = new Map<string, number>();
    for (let i = 0; i < rows.length; i++) {
      const { m } = rows[i];
      const [lh, la] = lam(m);
      gMu.set(m.league, (gMu.get(m.league) ?? 0) + w[i] * (m.hg - lh + m.ag - la));
      hMu.set(m.league, (hMu.get(m.league) ?? 0) + w[i] * (lh + la));
      gH.set(m.league, (gH.get(m.league) ?? 0) + w[i] * (m.hg - lh));
      hH.set(m.league, (hH.get(m.league) ?? 0) + w[i] * lh);
    }
    for (const l of leagues) {
      mu.set(l, (mu.get(l) as number) + (gMu.get(l) ?? 0) / Math.max(1e-6, hMu.get(l) ?? 0));
      home.set(l, (home.get(l) as number) + (gH.get(l) ?? 0) / Math.max(1e-6, hH.get(l) ?? 0));
    }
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
  for (const l of leagues) mu.set(l, (mu.get(l) as number) + ma - md);

  let bestRho = 0;
  let bestLl = -Infinity;
  for (let r = -0.2; r <= 0.1001; r += 0.025) {
    let ll = 0;
    for (let i = 0; i < rows.length; i++) {
      const { m } = rows[i];
      if (m.hg > 1 || m.ag > 1) continue;
      const [lh, la] = lam(m);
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

const MAX_GOALS = 10;

export function poissonPmf(k: number, l: number): number {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return (Math.exp(-l) * l ** k) / f;
}

export function scoreGrid(lambdaHome: number, lambdaAway: number, rho: number): ScoreGrid {
  const ph = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poissonPmf(k, lambdaHome));
  const pa = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poissonPmf(k, lambdaAway));
  const matrix: number[][] = [];
  let total = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    const row: number[] = [];
    for (let a = 0; a <= MAX_GOALS; a++) {
      const v = ph[h] * pa[a] * (h <= 1 && a <= 1 ? tauDc(h, a, lambdaHome, lambdaAway, rho) : 1);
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

export function poissonLambdas(params: PoissonParams, league: string, home: string, away: string): [number, number] | null {
  // Strengths are keyed by club; the division keys the goal level and home advantage.
  const mu = params.mu.get(league);
  const h = params.home.get(league);
  if (mu === undefined || h === undefined) return null;
  const lh = Math.exp(mu + h + (params.att.get(home) ?? 0) - (params.def.get(away) ?? 0));
  const la = Math.exp(mu + (params.att.get(away) ?? 0) - (params.def.get(home) ?? 0));
  return [clamp(lh, 0.15, 5), clamp(la, 0.15, 5)];
}

export function poissonGrid(params: PoissonParams, league: string, home: string, away: string): ScoreGrid | null {
  const l = poissonLambdas(params, league, home, away);
  return l ? scoreGrid(l[0], l[1], params.rho) : null;
}

/* ------------------------------------------------------------ Backtest */

export interface FbPrediction {
  id: string;
  date: string;
  league: string;
  outcome: number;
  probs: Partial<Record<FbModelKey, number[]>>;
  oddsClose: number[] | null;
  oddsPre: number[] | null;
  lambdas: [number, number] | null;
  /** Dixon–Coles correction of the pre-match fit that produced `lambdas`. */
  rho: number | null;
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

/** Stack settings: refit monthly on the last ~3 seasons of out-of-sample component forecasts. */
const POOL_WINDOW_DAYS = 1100;
const POOL_MIN_ROWS = 1500;

export interface FbState {
  elo: FootballElo;
  poisson: Map<string, PoissonParams>;
  ensemblePool: RollingPool;
  blendPool: RollingPool;
  baselineRates: number[];
}

export interface FbComponents {
  probs: Partial<Record<FbModelKey, number[]>>;
  grid: ScoreGrid | null;
}

/**
 * The single code path that turns the current model state into forecasts. The backtest and the live
 * pipeline both call it, so the published forecast is produced exactly the way it was evaluated.
 */
export function footballForecast(state: FbState, league: string, home: string, away: string, oddsPre: number[] | null): FbComponents {
  const probs: FbComponents["probs"] = {};
  probs.baseline = state.baselineRates;
  probs.elo = state.elo.probs(league, home, away);
  const pp = state.poisson.get(league);
  const grid = pp ? poissonGrid(pp, league, home, away) : null;
  if (grid) {
    probs.poisson = normalise([grid.pHome, grid.pDraw, grid.pAway]);
    probs.ensemble = state.ensemblePool.apply([probs.elo, probs.poisson]);
    if (oddsPre) {
      probs.market_pre = shinDevig(oddsPre).probs;
      probs.blend = state.blendPool.apply([probs.elo, probs.poisson, probs.market_pre]);
    } else {
      probs.blend = probs.ensemble;
    }
  }
  return { probs, grid };
}

/** Ridge centres for the Poisson strengths: Elo distance from the division mean, in log-goal units. */
export function eloPrior(elo: FootballElo, league: string, teams: string[], perHundred: number): Map<string, number> {
  const out = new Map<string, number>();
  if (perHundred === 0 || teams.length === 0) return out;
  const ratings = teams.map((t) => elo.rating(league, t));
  const avg = mean(ratings);
  teams.forEach((t, i) => out.set(t, ((ratings[i] - avg) / 100) * perHundred));
  return out;
}

export interface FbWalkForward extends FbState {
  predictions: FbPrediction[];
}


/**
 * Chronological walk-forward: every prediction uses only matches played strictly before its date.
 * Ratings update after each match day; Poisson strengths are refitted weekly; the stacking pools are
 * refitted monthly from earlier out-of-sample component forecasts.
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
  const ensemblePool = new RollingPool(2, 3, { windowDays: POOL_WINDOW_DAYS, minRows: POOL_MIN_ROWS, prior: [0.5, 0.5], ref: 1 });
  const blendPool = new RollingPool(3, 3, { windowDays: POOL_WINDOW_DAYS, minRows: POOL_MIN_ROWS, prior: [0.15, 0.15, 0.7], ref: 1 });
  const state: FbState = { elo, poisson, ensemblePool, blendPool, baselineRates: [0.45, 0.26, 0.29] };
  let lastMonth = "";

  for (const [date, dayMatches] of days) {
    const today = dayNumber(date);
    const month = date.slice(0, 7);
    if (month !== lastMonth) {
      ensemblePool.refit(today);
      blendPool.refit(today);
      lastMonth = month;
    }
    for (const m of dayMatches) {
      elo.startSeason(m.league, m.season, seasonTeams.get(`${m.league}|${m.season}`) ?? []);
    }
    for (const m of dayMatches) {
      const hist = history.get(m.league) ?? [];
      const last = lastFit.get(m.league);
      if (!opts.skipPoisson && hist.length > 100 && (last === undefined || today - last >= refitDays)) {
        const first = last === undefined;
        const teams = seasonTeams.get(`${m.league}|${m.season}`) ?? [];
        poisson.set(
          m.league,
          fitPoisson(hist, today, tuning.poisson, poisson.get(m.league) ?? null, first ? (opts.sweeps ?? 40) : 8, eloPrior(elo, m.league, teams, tuning.poisson.eloPrior)),
        );
        lastFit.set(m.league, today);
      }
    }
    const total = counts[0] + counts[1] + counts[2];
    state.baselineRates = total > 50 ? normalise(counts.map((c) => c / total)) : [0.45, 0.26, 0.29];
    if (date >= predictFrom) {
      for (const m of dayMatches) {
        const y = outcomeIndex(m.hg, m.ag);
        const { probs, grid } = footballForecast(state, m.league, m.home, m.away, m.oddsPre);
        if (m.oddsClose) probs.market = shinDevig(m.oddsClose).probs;
        predictions.push({
          id: m.id,
          date: m.date,
          league: m.league,
          outcome: y,
          probs,
          oddsClose: m.oddsClose,
          oddsPre: m.oddsPre,
          lambdas: grid ? [grid.lambdaHome, grid.lambdaAway] : null,
          rho: grid ? grid.rho : null,
        });
        if (probs.elo && probs.poisson) {
          ensemblePool.add(today, [probs.elo, probs.poisson], y);
          if (probs.market_pre) blendPool.add(today, [probs.elo, probs.poisson, probs.market_pre], y);
        }
      }
    }
    for (const m of dayMatches) {
      elo.update(m);
      counts[outcomeIndex(m.hg, m.ag)]++;
      const hist = history.get(m.league);
      if (hist) hist.push(m);
      else history.set(m.league, [m]);
    }
  }
  const lastDay = days.length > 0 ? dayNumber(days[days.length - 1][0]) + 1 : 0;
  ensemblePool.refit(lastDay);
  blendPool.refit(lastDay);
  const total = counts[0] + counts[1] + counts[2];
  state.baselineRates = total > 0 ? normalise(counts.map((c) => c / total)) : [0.45, 0.26, 0.29];
  return { ...state, predictions };
}

/** Hyper-parameter search restricted to matches before `testStart`, so the test window stays untouched. */
export function tuneFootball(matches: FbMatch[], validationStart: string, testStart: string): FbTuning {
  const train = matches.filter((m) => m.date < testStart);

  const eloLoss = (params: FbEloParams) => {
    const wf = walkForward(train, { elo: params, poisson: DEFAULT_POISSON }, { predictFrom: validationStart, skipPoisson: true });
    return mean(wf.predictions.map((p) => logLoss(p.probs.elo as number[], p.outcome)));
  };
  const space: { [K in keyof FbEloParams]: number[] } = {
    k: [6, 8, 10, 12, 14, 16, 20, 24],
    hfa: [30, 40, 50, 60, 70, 90],
    scale: [0.8, 0.9, 1, 1.1, 1.2],
    draw: [0.4, 0.5, 0.55, 0.6, 0.65, 0.7],
    goalExp: [0, 0.3, 0.45, 0.6, 0.75, 0.9],
    carry: [0.6, 0.7, 0.8, 0.85, 0.9, 1],
    transfer: [0.2, 0.4, 0.6, 0.8, 1],
    promoGap: [0, 40, 80, 120, 160, 200],
    releGap: [0, 40, 80, 120, 160, 200],
    newGap: [0, 30, 60, 90, 120, 160],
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

  const poissonLoss = (cfg: PoissonConfig) => {
    const wf = walkForward(train, { elo: bestElo, poisson: cfg }, { predictFrom: validationStart, refitDays: 28, sweeps: 30 });
    const rows = wf.predictions.filter((p) => p.probs.poisson);
    return rows.length > 0 ? mean(rows.map((p) => logLoss(p.probs.poisson as number[], p.outcome))) : Infinity;
  };
  const poissonSpace: { [K in keyof PoissonConfig]: number[] } = {
    xi: [0.0012, 0.0018, 0.0024, 0.0032],
    reg: [2, 4, 6, 10],
    maxAgeDays: [1500],
    eloPrior: [0, 0.05, 0.1, 0.15, 0.2],
  };
  let bestPoisson = DEFAULT_POISSON;
  let bestPoissonLoss = poissonLoss(bestPoisson);
  for (let round = 0; round < 2; round++) {
    let improved = false;
    for (const key of Object.keys(poissonSpace) as Array<keyof PoissonConfig>) {
      for (const value of poissonSpace[key]) {
        if (value === bestPoisson[key]) continue;
        const candidate = { ...bestPoisson, [key]: value };
        const loss = poissonLoss(candidate);
        if (loss < bestPoissonLoss - 1e-6) {
          bestPoissonLoss = loss;
          bestPoisson = candidate;
          improved = true;
        }
      }
    }
    if (!improved) break;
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
  /** Test matches dropped because a model input (odds or a fitted strength) was missing. */
  excluded: number;
  models: ModelReport[];
  vsMarket: Record<string, { logLossDiff: number; lo: number; hi: number; rpsDiff: number }>;
  vsBaseline: Record<string, { logLossDiff: number; lo: number; hi: number }>;
  roi: Array<{ key: FbModelKey; threshold: number; bets: number; roi: number; lo: number; hi: number }>;
  byLeague: Array<{ league: string; n: number; logLoss: Partial<Record<FbModelKey, number>>; accuracy: Partial<Record<FbModelKey, number>> }>;
}

const argmax = (p: number[]) => p.indexOf(Math.max(...p));

export function buildFootballReport(predictions: FbPrediction[], testStart: string): FbBacktestReport {
  const window = predictions.filter((p) => p.date >= testStart);
  const test = window.filter((p) => FB_MODEL_KEYS.every((k) => p.probs[k] !== undefined));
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
  for (const key of ["ensemble", "blend"] as FbModelKey[]) {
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
    logLoss: Object.fromEntries(FB_MODEL_KEYS.map((k) => [k, mean(rows.map((r) => logLoss(r.probs[k] as number[], r.outcome)))])) as Partial<
      Record<FbModelKey, number>
    >,
    accuracy: Object.fromEntries(
      FB_MODEL_KEYS.map((k) => [k, mean(rows.map((r) => (argmax(r.probs[k] as number[]) === r.outcome ? 1 : 0)))]),
    ) as Partial<Record<FbModelKey, number>>,
  }));

  return {
    testStart,
    testEnd: test.length > 0 ? test[test.length - 1].date : testStart,
    nMatches: test.length,
    excluded: window.length - test.length,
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
