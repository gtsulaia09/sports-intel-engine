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
