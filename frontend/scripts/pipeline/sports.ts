import {
  BIN_MODEL_KEYS,
  buildBinaryReport,
  predictFixture,
  tuneBinary,
  walkForwardBinary,
  type BinFixture,
  type BinMatch,
  type BinModelKey,
  type BinParams,
} from "../../src/lib/ml/binary";
import { shinDevig } from "../../src/lib/ml/devig";
import {
  FB_MODEL_KEYS,
  buildFootballReport,
  countryOf,
  footballForecast,
  seasonOfDate,
  tuneFootball,
  walkForward,
  type FbTuning,
} from "../../src/lib/ml/football";
import {
  LADDERS,
  MARKET_SOURCES,
  SINGLES,
  UNAVAILABLE_MARKETS,
  bestLadderPick,
  bestSinglePick,
  buildMarketReports,
  marketForecast,
  tuneStatConfig,
  walkForwardMarkets,
  type MarketForecast,
  type StatConfig,
  type StatKey,
} from "../../src/lib/ml/football-markets";
import { buildTierReport, pickOf, TIER_TARGETS, type TierReport } from "../../src/lib/ml/picks";
import type { EventMarkets, EventRecord, MarketPick, MarketsFile, ModelMetrics, RatingRow, SourceInfo, SportReport } from "../../src/lib/data/types";

export const DAY = 86_400_000;
export const EVENT_HORIZON_DAYS = 14;
export const RECENT_DAYS = 14;
/** Bump when the shape of tuned parameters changes, so stale tuning is never applied to a new model. */
export const TUNING_VERSION = 3;

export interface TuningFile {
  [key: string]: { tunedAt: string; version?: number; params: unknown };
}

export interface RunContext {
  now: Date;
  /** When set, only matches strictly before this date are used (frozen snapshot for audits). */
  asOf?: string;
  retune: boolean;
  tuningFile: TuningFile;
}

export interface AuditRow {
  date: string;
  probs: number[];
  outcome: number;
}

export interface SportOutput {
  events: EventRecord[];
  report: SportReport;
  ratings: RatingRow[];
  source: SourceInfo;
  resultsById: Map<string, { homeScore: number; awayScore: number; outcome: number; closeProbs: number[] | null }>;
  /** Champion forecasts on the test window, for the before/after audit. */
  auditRows: AuditRow[];
  /** Football only: match-event market evaluation. */
  markets?: MarketsFile;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/**
 * Event-market payload for one match: calibrated ladders and specials plus at most one pick per ladder or
 * special — the line/outcome that beats the league base rate the most, graded with that market's own
 * thresholds (chosen before the test window).
 */
function eventMarkets(fc: MarketForecast, files: MarketsFile, finished?: { values: Record<string, number>; outcomes: Record<string, number> }): EventMarkets {
  const picks: MarketPick[] = [];
  const thresholds = new Map<string, { strong: number; lean: number }>();
  for (const l of files.ladders) thresholds.set(l.id, l.tiers.thresholds);
  for (const sg of files.singles) if (sg.tiers) thresholds.set(sg.id, sg.tiers.thresholds);
  for (const l of LADDERS) {
    const over = fc.ladders[l.id];
    const thr = thresholds.get(l.id);
    if (!over || !thr) continue;
    const pk = bestLadderPick(over, fc.baseLadders[l.id]);
    if (!pk) continue;
    const tier = pickOf([pk.p, 1 - pk.p], thr).tier;
    if (tier !== "none") picks.push({ market: l.id, line: l.lines[pk.index], outcome: pk.side, p: r4(pk.p), tier });
  }
  for (const sg of SINGLES) {
    const p = fc.singles[sg.id];
    const thr = thresholds.get(sg.id);
    if (!p || !thr) continue;
    const pk = bestSinglePick(p, fc.baseSingles[sg.id]);
    if (!pk) continue;
    const tier = pickOf([pk.p, 1 - pk.p], thr).tier;
    if (tier !== "none") picks.push({ market: sg.id, outcome: pk.outcome, p: r4(pk.p), tier });
  }
  picks.sort((a, b) => (a.tier === b.tier ? b.p - a.p : a.tier === "strong" ? -1 : 1));
  return {
    ladders: Object.fromEntries(Object.entries(fc.ladders).map(([k, v]) => [k, v.map(r4)])),
    singles: Object.fromEntries(Object.entries(fc.singles).map(([k, v]) => [k, v.map(r4)])),
    expected: Object.fromEntries(Object.entries(fc.expected).map(([k, v]) => [k, [r4((v as number[])[0]), r4((v as number[])[1])]])) as Record<string, [number, number]>,
    picks,
    ...(finished ? { values: finished.values, outcomes: finished.outcomes } : {}),
  };
}

export function ukToUtc(date: string, time: string): string {
  const guess = new Date(`${date}T${time || "12:00"}:00Z`);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(guess);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const offset = h - guess.getUTCHours();
  const norm = ((offset + 36) % 24) - 12;
  return new Date(guess.getTime() - norm * 3600_000).toISOString();
}

function toMetrics(
  models: Array<{
    key: string;
    n: number;
    accuracy: number;
    brier: number;
    logLoss: number;
    rps: number | null;
    ece: number;
    reliability: ModelMetrics["reliability"];
    perSeason: Array<{ season: string; n: number; logLoss: number }>;
  }>,
): ModelMetrics[] {
  return models.map((m) => ({
    key: m.key,
    n: m.n,
    accuracy: m.accuracy,
    brier: m.brier,
    logLoss: m.logLoss,
    rps: m.rps,
    ece: m.ece,
    reliability: m.reliability,
    perSeason: m.perSeason.map((s) => ({ season: s.season, n: s.n, logLoss: s.logLoss })),
  }));
}

function shouldRetune(ctx: RunContext, key: string): boolean {
  const entry = ctx.tuningFile[key];
  return ctx.retune || !entry || entry.version !== TUNING_VERSION || ctx.now.getTime() - Date.parse(entry.tunedAt) > 120 * DAY;
}

const recentCutoff = (now: Date) => new Date(now.getTime() - RECENT_DAYS * DAY).toISOString().slice(0, 10);
const plusDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/* ------------------------------------------------------------------ football */

export interface FootballInput {
  matches: import("../../src/lib/ml/football").FbMatch[];
  fixtures: import("../../src/lib/ml/football").FbFixture[];
  fetchedAt: string;
}

export const FOOTBALL_WINDOWS = { validationStart: "2019-08-01", tierFrom: "2020-08-01", testStart: "2023-08-01" };

export function runFootball(src: FootballInput, ctx: RunContext): SportOutput {
  const { validationStart, tierFrom, testStart } = FOOTBALL_WINDOWS;
  const matches = ctx.asOf ? src.matches.filter((m) => m.date < (ctx.asOf as string)) : src.matches;
  if (shouldRetune(ctx, "football")) {
    console.log("football: tuning hyper-parameters on pre-test data");
    ctx.tuningFile.football = { tunedAt: ctx.now.toISOString(), version: TUNING_VERSION, params: tuneFootball(matches, validationStart, testStart) };
  }
  const tuning = ctx.tuningFile.football.params as FbTuning;
  const wf = walkForward(matches, tuning, { predictFrom: validationStart });
  const report = buildFootballReport(wf.predictions, testStart);
  const champion = "blend";
  const tierRows = wf.predictions
    .filter((p) => p.probs.blend)
    .map((p) => ({ date: p.date, probs: p.probs.blend as number[], outcome: p.outcome }));
  const tiers: TierReport = buildTierReport(tierRows, { from: tierFrom, to: testStart }, testStart, TIER_TARGETS.football);
  const auditRows = wf.predictions
    .filter((p) => p.date >= testStart && FB_MODEL_KEYS.every((k) => p.probs[k] !== undefined))
    .map((p) => ({ date: p.date, probs: p.probs.blend as number[], outcome: p.outcome }));

  // Match-event markets: walk-forward on the same matches, fed with the goal model's pre-match rates.
  if (shouldRetune(ctx, "football_markets")) {
    console.log("football markets: tuning count models on pre-test data");
    ctx.tuningFile.football_markets = {
      tunedAt: ctx.now.toISOString(),
      version: TUNING_VERSION,
      params: tuneStatConfig(matches, validationStart, testStart),
    };
  }
  const statConfig = ctx.tuningFile.football_markets.params as Record<StatKey, StatConfig>;
  const goals = new Map(
    wf.predictions.filter((p) => p.lambdas && p.rho !== null).map((p) => [p.id, { lambdas: p.lambdas as [number, number], rho: p.rho as number }]),
  );
  const cutoffDay = recentCutoff(ctx.now);
  const mw = walkForwardMarkets(matches, goals, { predictFrom: validationStart, testStart, keepFrom: cutoffDay, statConfig });
  const marketReports = buildMarketReports(mw, testStart, tierFrom);
  const marketsFile: MarketsFile = {
    testStart,
    testEnd: report.testEnd,
    tierFrom,
    ladderDefs: LADDERS.map((l) => ({ id: l.id, stat: l.stat, side: l.side, lines: l.lines })),
    singleDefs: SINGLES.map((sg) => ({ id: sg.id, group: sg.group, outcomes: sg.outcomes })),
    ladders: marketReports.ladders,
    singles: marketReports.singles,
    sources: MARKET_SOURCES,
    unavailable: UNAVAILABLE_MARKETS,
    statConfig,
  };
  const marketById = new Map<string, EventMarkets>();
  for (const [id, r] of mw.recent) marketById.set(id, eventMarkets(r.forecast, marketsFile, { values: r.values, outcomes: r.outcomes }));

  const byId = new Map(matches.map((m) => [m.id, m]));
  const resultsById: SportOutput["resultsById"] = new Map();
  for (const m of matches) {
    resultsById.set(m.id, {
      homeScore: m.hg,
      awayScore: m.ag,
      outcome: m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2,
      closeProbs: m.oddsClose ? shinDevig(m.oddsClose).probs : null,
    });
  }

  const events: EventRecord[] = [];
  const cutoff = recentCutoff(ctx.now);
  for (const p of wf.predictions) {
    if (p.date < cutoff) continue;
    const m = byId.get(p.id);
    if (!m || !p.probs.blend) continue;
    const modelProbs: Record<string, number[]> = {};
    for (const k of FB_MODEL_KEYS) if (p.probs[k]) modelProbs[k] = p.probs[k] as number[];
    const pre = m.oddsPre ? shinDevig(m.oddsPre) : null;
    events.push({
      id: m.id,
      sport: "football",
      competitionId: m.league,
      season: m.season,
      startUtc: ukToUtc(m.date, m.time),
      home: m.home,
      away: m.away,
      status: "finished",
      probs: p.probs.blend,
      modelProbs,
      market: m.oddsPre && pre ? { kind: "opening", odds: m.oddsPre, probs: pre.probs, overround: pre.overround } : undefined,
      pick: pickOf(p.probs.blend, tiers.thresholds),
      context: {
        ratingHome: null,
        ratingAway: null,
        restHome: null,
        restAway: null,
        formHome: null,
        formAway: null,
        ...(p.lambdas ? { expectedGoals: { home: p.lambdas[0], away: p.lambdas[1] } } : {}),
        ...(marketById.has(m.id) ? { markets: marketById.get(m.id) } : {}),
      },
      result: { homeScore: m.hg, awayScore: m.ag, outcome: m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2 },
      retrospective: true,
    });
  }

  const horizon = ctx.now.getTime() + EVENT_HORIZON_DAYS * DAY;
  for (const f of src.fixtures) {
    const startUtc = ukToUtc(f.date, f.time);
    if (Date.parse(startUtc) < ctx.now.getTime() - 2 * 3600_000 || Date.parse(startUtc) > horizon) continue;
    const season = seasonOfDate(f.date);
    wf.elo.startSeason(f.league, season, [f.home, f.away]);
    const { probs, grid } = footballForecast(wf, f.league, f.home, f.away, f.odds);
    if (!grid || !probs.blend) continue;
    const market = f.odds ? shinDevig(f.odds) : null;
    const flat: Array<{ home: number; away: number; p: number }> = [];
    grid.matrix.forEach((row, h) => row.forEach((p, a) => flat.push({ home: h, away: a, p })));
    flat.sort((x, y) => y.p - x.p);
    const modelProbs: Record<string, number[]> = {};
    for (const k of FB_MODEL_KEYS) if (probs[k]) modelProbs[k] = probs[k] as number[];
    const mf = marketForecast(mw.state, {
      league: f.league,
      home: f.home,
      away: f.away,
      date: f.date,
      lambdas: [grid.lambdaHome, grid.lambdaAway],
      rho: grid.rho,
      odds: f.odds,
      ouOdds: f.ouOdds,
      referee: f.referee,
    });
    const fixtureMarkets = eventMarkets(mf, marketsFile);
    events.push({
      id: f.id,
      sport: "football",
      competitionId: f.league,
      season,
      startUtc,
      home: f.home,
      away: f.away,
      status: "upcoming",
      probs: probs.blend,
      modelProbs,
      market: f.odds && market ? { kind: "opening", odds: f.odds, probs: market.probs, overround: market.overround } : undefined,
      pick: pickOf(probs.blend, tiers.thresholds),
      context: {
        ratingHome: wf.elo.rating(f.league, f.home),
        ratingAway: wf.elo.rating(f.league, f.away),
        restHome: wf.elo.restDays(f.league, f.home, f.date),
        restAway: wf.elo.restDays(f.league, f.away, f.date),
        formHome: wf.elo.form(f.league, f.home),
        formAway: wf.elo.form(f.league, f.away),
        expectedGoals: { home: grid.lambdaHome, away: grid.lambdaAway },
        btts: mf.singles.btts?.[0] ?? grid.pBtts,
        over25: mf.ladders["goals.total"]?.[2] ?? grid.pOver25,
        topScores: flat.slice(0, 5),
        markets: fixtureMarkets,
      },
      retrospective: false,
    });
  }

  const ratings: RatingRow[] = [];
  const active = ctx.now.getTime() - 120 * DAY;
  for (const [key, rating] of wf.elo.ratings) {
    const [league, team] = key.split("|");
    const last = wf.elo.lastDay.get(key);
    if (last === undefined || last * DAY < active) continue;
    // A promoted or relegated club keeps a stale rating in its old division; list only its current one.
    if (wf.elo.lastLeague.get(`${countryOf(league)}|${team}`) !== league) continue;
    ratings.push({ id: key, name: team, competitionId: league, rating, games: 0 });
  }
  ratings.sort((a, b) => b.rating - a.rating);

  const models = toMetrics(report.models);
  const sportReport: SportReport = {
    id: "football",
    sport: "football",
    testStart: report.testStart,
    testEnd: report.testEnd,
    nMatches: report.nMatches,
    excluded: report.excluded,
    trainMatches: matches.filter((m) => m.date < testStart).length,
    tuning,
    eloParams: { ...tuning.elo },
    champion,
    hasMarketBenchmark: true,
    marketBenchmark: "closing",
    models,
    vsBaseline: report.vsBaseline,
    vsMarket: report.vsMarket,
    roi: report.roi,
    byCompetition: report.byLeague.map((l) => ({
      id: l.league,
      n: l.n,
      logLoss: l.logLoss as Record<string, number>,
      accuracy: l.accuracy as Record<string, number>,
    })),
    tiers,
  };
  const dates = matches.map((m) => m.date);
  return {
    events,
    report: sportReport,
    ratings: ratings.slice(0, 120),
    source: {
      id: "football-data",
      name: "football-data.co.uk",
      url: "https://www.football-data.co.uk/data.php",
      sport: "football",
      rows: matches.length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      fetchedAt: src.fetchedAt,
      upcoming: src.fixtures.length,
    },
    resultsById,
    auditRows,
    markets: marketsFile,
  };
}

/* ------------------------------------------------------------ binary sports */

export interface BinarySpec {
  id: string;
  sport: "basketball" | "tennis";
  symmetric: boolean;
  surfaces: boolean;
  /** Sport has a free pre-game odds feed: the blend is the champion and the market is the benchmark. */
  hasMarket: boolean;
  validationStart: string;
  tierFrom: string;
  testStart: string;
  matches: BinMatch[];
  fixtures: BinFixture[];
  names: Record<string, string>;
  tournaments?: Record<string, string>;
  source: Omit<SourceInfo, "rows" | "firstDate" | "lastDate" | "upcoming">;
}

export function runBinary(spec: BinarySpec, ctx: RunContext): SportOutput {
  const matches = ctx.asOf ? spec.matches.filter((m) => m.date < (ctx.asOf as string)) : spec.matches;
  if (shouldRetune(ctx, spec.id)) {
    console.log(`${spec.id}: tuning hyper-parameters on pre-test data`);
    ctx.tuningFile[spec.id] = {
      tunedAt: ctx.now.toISOString(),
      version: TUNING_VERSION,
      params: tuneBinary(matches, spec.validationStart, spec.testStart, spec.symmetric, spec.surfaces),
    };
  }
  const params = ctx.tuningFile[spec.id].params as BinParams;
  const wf = walkForwardBinary(matches, params, { symmetric: spec.symmetric, predictFrom: spec.validationStart });
  const keys: BinModelKey[] = spec.hasMarket ? BIN_MODEL_KEYS : BIN_MODEL_KEYS.filter((k) => k !== "market" && k !== "blend");
  const champion: BinModelKey = spec.hasMarket ? "blend" : "ensemble";
  const report = buildBinaryReport(wf.predictions, spec.testStart, keys);
  const models = toMetrics(report.models);
  const pair = (p: number) => [p, 1 - p];
  // Where the blend has no odds to work with, the calibrated ensemble is used (same as for live fixtures).
  const chosenOf = (probs: Partial<Record<BinModelKey, number>>) => probs[champion] ?? probs.ensemble;
  const tierRows = wf.predictions
    .filter((p) => chosenOf(p.probs) !== undefined)
    .map((p) => ({ date: p.date, probs: pair(chosenOf(p.probs) as number), outcome: p.homeWon === 1 ? 0 : 1 }));
  const tiers = buildTierReport(tierRows, { from: spec.tierFrom, to: spec.testStart }, spec.testStart, TIER_TARGETS[spec.id]);
  const auditRows = wf.predictions
    .filter((p) => p.date >= spec.testStart && keys.every((k) => p.probs[k] !== undefined))
    .map((p) => ({ date: p.date, probs: pair(p.probs[champion] as number), outcome: p.homeWon === 1 ? 0 : 1 }));

  const name = (id: string) => spec.names[id] ?? id;
  const events: EventRecord[] = [];
  const byId = new Map(matches.map((m) => [m.id, m]));
  const resultsById: SportOutput["resultsById"] = new Map();
  for (const m of matches) {
    resultsById.set(m.id, {
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      outcome: m.homeScore > m.awayScore ? 0 : 1,
      closeProbs: null,
    });
  }
  const cutoff = recentCutoff(ctx.now);
  const marketInfo = (odds: number[] | null | undefined, kind: "opening" | "closing") => {
    if (!odds) return undefined;
    const d = shinDevig(odds);
    return { kind, odds, probs: d.probs, overround: d.overround };
  };
  for (const p of wf.predictions) {
    if (p.date < cutoff) continue;
    const m = byId.get(p.id);
    const chosen = chosenOf(p.probs);
    if (!m || chosen === undefined) continue;
    const modelProbs: Record<string, number[]> = {};
    for (const k of keys) if (p.probs[k] !== undefined) modelProbs[k] = pair(p.probs[k] as number);
    events.push({
      id: m.id,
      sport: spec.sport,
      competitionId: m.comp,
      season: m.season,
      startUtc: m.ts,
      home: name(m.home),
      away: name(m.away),
      status: "finished",
      probs: pair(chosen),
      modelProbs,
      market: marketInfo(m.odds, "opening"),
      pick: pickOf(pair(chosen), tiers.thresholds),
      context: {
        ratingHome: null,
        ratingAway: null,
        restHome: null,
        restAway: null,
        formHome: null,
        formAway: null,
        surface: m.surface,
        tournament: spec.tournaments?.[m.id],
      },
      result: { homeScore: m.homeScore, awayScore: m.awayScore, outcome: m.homeScore > m.awayScore ? 0 : 1 },
      retrospective: true,
    });
  }
  const horizon = ctx.now.getTime() + EVENT_HORIZON_DAYS * DAY;
  for (const f of spec.fixtures) {
    if (Date.parse(f.ts) > horizon) continue;
    const pred = predictFixture(wf, f);
    const chosen = chosenOf(pred.probs);
    if (chosen === undefined) continue;
    const modelProbs: Record<string, number[]> = {};
    for (const k of keys) if (pred.probs[k] !== undefined) modelProbs[k] = pair(pred.probs[k] as number);
    events.push({
      id: f.id,
      sport: spec.sport,
      competitionId: f.comp,
      season: f.season,
      startUtc: f.ts,
      home: name(f.home),
      away: name(f.away),
      status: "upcoming",
      probs: pair(chosen),
      modelProbs,
      market: marketInfo(f.odds, "opening"),
      pick: pickOf(pair(chosen), tiers.thresholds),
      context: {
        ratingHome: pred.features.eloHome,
        ratingAway: pred.features.eloAway,
        restHome: pred.features.restHome,
        restAway: pred.features.restAway,
        formHome: pred.features.formHome,
        formAway: pred.features.formAway,
        surface: f.surface,
        tournament: spec.tournaments?.[f.id],
      },
      retrospective: false,
    });
  }

  const ratings: RatingRow[] = [];
  const active = ctx.now.getTime() - 120 * DAY;
  for (const [key, rating] of wf.engine.elo) {
    const st = wf.engine.state.get(key);
    if (!st || st.lastDay === null || st.lastDay * DAY < active) continue;
    const [comp, id] = [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];
    ratings.push({ id: key, name: name(id), competitionId: comp, rating, games: st.games });
  }
  ratings.sort((a, b) => b.rating - a.rating);

  const dates = matches.map((m) => m.date);
  return {
    events,
    report: {
      id: spec.id,
      sport: spec.sport,
      testStart: report.testStart,
      testEnd: report.testEnd,
      nMatches: report.nMatches,
      excluded: report.excluded,
      trainMatches: matches.filter((m) => m.date < spec.testStart).length,
      tuning: params,
      eloParams: { ...params },
      champion,
      hasMarketBenchmark: spec.hasMarket,
      marketBenchmark: spec.hasMarket ? "pregame" : undefined,
      models,
      vsBaseline: report.vsBaseline,
      vsMarket: report.vsMarket,
      byCompetition: report.byComp.map((c) => ({
        id: c.comp,
        n: c.n,
        logLoss: c.logLoss as Record<string, number>,
        accuracy: c.accuracy as Record<string, number>,
      })),
      tiers,
    },
    ratings: ratings.slice(0, 150),
    source: {
      ...spec.source,
      rows: matches.length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      upcoming: spec.fixtures.length,
    },
    resultsById,
    auditRows,
  };
}

export { plusDays };
