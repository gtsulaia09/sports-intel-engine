export type SportId = "football" | "basketball" | "tennis";

export const SPORT_IDS: SportId[] = ["football", "basketball", "tennis"];

export interface CompetitionInfo {
  id: string;
  sport: SportId;
  nameKey: string;
  country?: string;
  tier?: number;
}

export interface MarketInfo {
  kind: "opening" | "closing";
  odds: number[];
  probs: number[];
  overround: number;
}

export interface MarketPick {
  /** Ladder id (e.g. "corners.total") or special id (e.g. "corners.most"). */
  market: string;
  /** Ladder line; absent for specials. */
  line?: number;
  /** Ladders: 0 = over / home covers, 1 = under / away covers. Specials: outcome index. */
  outcome: number;
  p: number;
  tier: "strong" | "lean";
}

/** Football match-event forecasts, laid out like a bookmaker's market list. */
export interface EventMarkets {
  /** Ladder id -> calibrated P(over) for each line of that ladder (handicaps: P(home covers)). */
  ladders: Record<string, number[]>;
  /** Special id -> outcome probabilities. */
  singles: Record<string, number[]>;
  /** Statistic -> expected [home, away] count. */
  expected: Record<string, [number, number]>;
  /** Strong/lean picks, at most one per ladder or special. */
  picks: MarketPick[];
  /** Finished matches: realised ladder values (counts, or home − away for handicaps). */
  values?: Record<string, number>;
  /** Finished matches: realised outcome index per special. */
  outcomes?: Record<string, number>;
}

export interface EventContext {
  ratingHome: number | null;
  ratingAway: number | null;
  restHome: number | null;
  restAway: number | null;
  formHome: number | null;
  formAway: number | null;
  surface?: string;
  tournament?: string;
  expectedGoals?: { home: number; away: number };
  btts?: number;
  over25?: number;
  topScores?: Array<{ home: number; away: number; p: number }>;
  markets?: EventMarkets;
}

export type PickTier = "strong" | "lean" | "none";

export interface EventPick {
  /** Index into `probs` of the most likely outcome. */
  outcome: number;
  p: number;
  /** "none" means the forecast is too close to call and is shown as a toss-up, not as a pick. */
  tier: PickTier;
}

export interface EventRecord {
  id: string;
  sport: SportId;
  competitionId: string;
  season: string;
  startUtc: string;
  home: string;
  away: string;
  status: "upcoming" | "finished";
  /** Outcome order: [home, draw, away] for football, [first side, second side] otherwise. */
  probs: number[];
  modelProbs: Record<string, number[]>;
  market?: MarketInfo;
  pick: EventPick;
  context: EventContext;
  result?: { homeScore: number; awayScore: number; outcome: number };
  retrospective: boolean;
}

export interface ReliabilityBin {
  lo: number;
  hi: number;
  n: number;
  meanPredicted: number;
  observedFrequency: number;
}

export interface ModelMetrics {
  key: string;
  n: number;
  accuracy: number;
  brier: number;
  logLoss: number;
  rps: number | null;
  ece: number;
  reliability: ReliabilityBin[];
  perSeason: Array<{ season: string; n: number; logLoss: number }>;
}

export interface Interval {
  logLossDiff: number;
  lo: number;
  hi: number;
}

export interface RoiRow {
  key: string;
  threshold: number;
  bets: number;
  roi: number;
  lo: number;
  hi: number;
}

export interface TierStat {
  n: number;
  coverage: number;
  hitRate: number;
}

export interface TierReport {
  thresholds: { strong: number; lean: number };
  targets: { strong: number; lean: number };
  chosenOn: { from: string; to: string; n: number };
  test: { strong: TierStat; lean: TierStat; none: TierStat; picks: TierStat; all: TierStat };
}

export interface SportReport {
  id: string;
  sport: SportId;
  testStart: string;
  testEnd: string;
  nMatches: number;
  trainMatches: number;
  tuning: unknown;
  eloParams: Record<string, number>;
  champion: string;
  hasMarketBenchmark: boolean;
  models: ModelMetrics[];
  vsBaseline: Record<string, Interval>;
  vsMarket?: Record<string, Interval>;
  roi?: RoiRow[];
  byCompetition: Array<{ id: string; n: number; logLoss: Record<string, number>; accuracy?: Record<string, number> }>;
  /** Confidence tiers of the champion: thresholds chosen before the test window, scored on it. */
  tiers: TierReport;
  /** Test-window matches left out because a scored model had no forecast (e.g. missing odds). */
  excluded: number;
  /** Market used as the benchmark, if any. */
  marketBenchmark?: "closing" | "pregame";
}

export interface RatingRow {
  id: string;
  name: string;
  competitionId: string;
  rating: number;
  games: number;
}

export interface SourceInfo {
  id: string;
  name: string;
  url: string;
  sport: SportId;
  rows: number;
  firstDate: string | null;
  lastDate: string | null;
  fetchedAt: string;
  upcoming: number;
}

export interface MetaFile {
  generatedAt: string;
  sources: SourceInfo[];
  notes: string[];
}

export interface LedgerEntry {
  seq: number;
  eventId: string;
  sport: SportId;
  competitionId: string;
  home: string;
  away: string;
  startUtc: string;
  lockedAtUtc: string;
  model: string;
  probs: number[];
  marketProbs: number[] | null;
  prevHash: string;
  hash: string;
  settlement?: {
    settledAtUtc: string;
    homeScore: number;
    awayScore: number;
    outcome: number;
    logLoss: number;
    brier: number;
    marketLogLoss: number | null;
    clv: number | null;
  };
}

export interface MarketAcc {
  n: number;
  logLoss: number;
  baseLogLoss: number;
  brier: number;
  baseBrier: number;
  hitRate: number;
  baseHitRate: number;
}

export interface LadderDefRecord {
  id: string;
  stat: string;
  side: "total" | "home" | "away" | "hcp";
  lines: number[];
}

export interface LadderReportRecord {
  id: string;
  stat: string;
  side: "total" | "home" | "away" | "hcp";
  lines: Array<{ line: number } & MarketAcc>;
  all: MarketAcc;
  main: MarketAcc;
  vsBaseline: Interval;
  tiers: TierReport;
  mae?: { model: number; baseline: number; n: number };
  closing?: { n: number; logLoss: number; blendLogLoss: number };
}

export interface SingleReportRecord {
  id: string;
  group: string;
  outcomes: string[];
  summary: MarketAcc;
  vsBaseline: Interval;
  tiers: TierReport | null;
}

export interface MarketsFile {
  testStart: string;
  testEnd: string;
  tierFrom: string;
  ladderDefs: LadderDefRecord[];
  singleDefs: Array<{ id: string; group: string; outcomes: string[] }>;
  ladders: LadderReportRecord[];
  singles: SingleReportRecord[];
  /** football-data.co.uk columns behind each group of markets. */
  sources: Record<string, { columns: string[]; benchmark?: string[] }>;
  /** Bookmaker markets with no free data source. */
  unavailable: string[];
  statConfig: Record<string, { xi: number; reg: number }>;
}
