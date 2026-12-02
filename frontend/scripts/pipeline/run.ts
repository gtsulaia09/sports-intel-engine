import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  BIN_MODEL_KEYS,
  buildBinaryReport,
  predictFixture,
  tuneBinary,
  walkForwardBinary,
  type BinFixture,
  type BinMatch,
  type BinParams,
  type BinReport,
} from "../../src/lib/ml/binary";
import { shinDevig } from "../../src/lib/ml/devig";
import {
  FB_MODEL_KEYS,
  buildFootballReport,
  linearPool,
  poissonGrid,
  tuneFootball,
  walkForward,
  type FbBacktestReport,
  type FbTuning,
} from "../../src/lib/ml/football";
import { normalise, round } from "../../src/lib/ml/metrics";
import type {
  EventRecord,
  LedgerEntry,
  MetaFile,
  ModelMetrics,
  RatingRow,
  SourceInfo,
  SportReport,
} from "../../src/lib/data/types";
import { loadEuroleague, loadNba, type BasketballSource } from "./basketball-source";
import { loadFootball } from "./football-source";
import { loadTennis } from "./tennis-source";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data");
const ARTIFACTS = path.join(DATA, "artifacts");
const DAY = 86_400_000;
const NOW = new Date();
const RETUNE = process.argv.includes("--retune");
const LOCK_HORIZON_DAYS = 7;
const EVENT_HORIZON_DAYS = 14;
const RECENT_DAYS = 14;

interface TuningFile {
  [key: string]: { tunedAt: string; params: unknown };
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const text = JSON.stringify(value, (_k, v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 1e5) / 1e5 : v));
  await writeFile(file, `${text}\n`);
}

function ukToUtc(date: string, time: string): string {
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

function seasonOfDate(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const start = m >= 7 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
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

function pickChampion(models: ModelMetrics[], candidates: string[]): string {
  return [...models].filter((m) => candidates.includes(m.key)).sort((a, b) => a.logLoss - b.logLoss)[0]?.key ?? candidates[0];
}

function recentCutoff(): string {
  return new Date(NOW.getTime() - RECENT_DAYS * DAY).toISOString().slice(0, 10);
}

function shouldRetune(file: TuningFile, key: string): boolean {
  const entry = file[key];
  return RETUNE || !entry || NOW.getTime() - Date.parse(entry.tunedAt) > 120 * DAY;
}

interface SportOutput {
  events: EventRecord[];
  report: SportReport;
  ratings: RatingRow[];
  source: SourceInfo;
  resultsById: Map<string, { homeScore: number; awayScore: number; outcome: number; closeProbs: number[] | null }>;
}

/* ------------------------------------------------------------------ football */

async function runFootball(tuningFile: TuningFile): Promise<SportOutput> {
  const src = await loadFootball(NOW);
  const validationStart = "2019-08-01";
  const testStart = "2023-08-01";
  if (shouldRetune(tuningFile, "football")) {
    console.log("football: tuning hyper-parameters on pre-test data");
    tuningFile.football = { tunedAt: NOW.toISOString(), params: tuneFootball(src.matches, validationStart, testStart) };
  }
  const tuning = tuningFile.football.params as FbTuning;
  const wf = walkForward(src.matches, tuning, { predictFrom: validationStart });
  const report: FbBacktestReport = buildFootballReport(wf.predictions, testStart);
  const models = toMetrics(report.models);
  const champion = "ensemble";
  const byId = new Map(src.matches.map((m) => [m.id, m]));
  const resultsById: SportOutput["resultsById"] = new Map();
  for (const m of src.matches) {
    resultsById.set(m.id, {
      homeScore: m.hg,
      awayScore: m.ag,
      outcome: m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2,
      closeProbs: m.oddsClose ? shinDevig(m.oddsClose).probs : null,
    });
  }

  const events: EventRecord[] = [];
  const cutoff = recentCutoff();
  for (const p of wf.predictions) {
    if (p.date < cutoff) continue;
    const m = byId.get(p.id);
    if (!m || !p.probs.ensemble) continue;
    const modelProbs: Record<string, number[]> = {};
    for (const k of FB_MODEL_KEYS) if (p.probs[k]) modelProbs[k] = p.probs[k] as number[];
    events.push({
      id: m.id,
      sport: "football",
      competitionId: m.league,
      season: m.season,
      startUtc: ukToUtc(m.date, m.time),
      home: m.home,
      away: m.away,
      status: "finished",
      probs: p.probs.ensemble,
      modelProbs,
      market: p.oddsClose
        ? { kind: "closing", odds: p.oddsClose, probs: shinDevig(p.oddsClose).probs, overround: shinDevig(p.oddsClose).overround }
        : undefined,
      context: { ratingHome: null, ratingAway: null, restHome: null, restAway: null, formHome: null, formAway: null },
      result: { homeScore: m.hg, awayScore: m.ag, outcome: m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2 },
      retrospective: true,
    });
  }

  const horizon = NOW.getTime() + EVENT_HORIZON_DAYS * DAY;
  for (const f of src.fixtures) {
    const startUtc = ukToUtc(f.date, f.time);
    if (Date.parse(startUtc) < NOW.getTime() - 2 * 3600_000 || Date.parse(startUtc) > horizon) continue;
    const season = seasonOfDate(f.date);
    wf.elo.startSeason(f.league, season, [f.home, f.away]);
    const elo = wf.elo.probs(f.league, f.home, f.away);
    const pp = wf.poisson.get(f.league);
    if (!pp) continue;
    const grid = poissonGrid(pp, f.home, f.away);
    const poisson = normalise([grid.pHome, grid.pDraw, grid.pAway]);
    const ensemble = linearPool(elo, poisson, wf.ensembleWeight);
    const market = f.odds ? shinDevig(f.odds) : null;
    const flat: Array<{ home: number; away: number; p: number }> = [];
    grid.matrix.forEach((row, h) => row.forEach((p, a) => flat.push({ home: h, away: a, p })));
    flat.sort((x, y) => y.p - x.p);
    events.push({
      id: f.id,
      sport: "football",
      competitionId: f.league,
      season,
      startUtc,
      home: f.home,
      away: f.away,
      status: "upcoming",
      probs: ensemble,
      modelProbs: {
        baseline: wf.baselineRates,
        elo,
        poisson,
        ensemble,
        ...(market ? { market: market.probs } : {}),
      },
      market: f.odds && market ? { kind: "opening", odds: f.odds, probs: market.probs, overround: market.overround } : undefined,
      context: {
        ratingHome: wf.elo.rating(f.league, f.home),
        ratingAway: wf.elo.rating(f.league, f.away),
        restHome: wf.elo.restDays(f.league, f.home, f.date),
        restAway: wf.elo.restDays(f.league, f.away, f.date),
        formHome: wf.elo.form(f.league, f.home),
        formAway: wf.elo.form(f.league, f.away),
        expectedGoals: { home: grid.lambdaHome, away: grid.lambdaAway },
        btts: grid.pBtts,
        over25: grid.pOver25,
        topScores: flat.slice(0, 5),
      },
      retrospective: false,
    });
  }

  const ratings: RatingRow[] = [];
  const active = NOW.getTime() - 120 * DAY;
  for (const [key, rating] of wf.elo.ratings) {
    const [league, team] = key.split("|");
    const last = wf.elo.lastDay.get(key);
    if (last === undefined || last * DAY < active) continue;
    ratings.push({ id: key, name: team, competitionId: league, rating, games: 0 });
  }
  ratings.sort((a, b) => b.rating - a.rating);

  const report2: SportReport = {
    id: "football",
    sport: "football",
    testStart: report.testStart,
    testEnd: report.testEnd,
    nMatches: report.nMatches,
    trainMatches: src.matches.filter((m) => m.date < testStart).length,
    tuning,
    eloParams: { ...tuning.elo },
    champion,
    hasMarketBenchmark: true,
    models,
    vsBaseline: report.vsBaseline,
    vsMarket: report.vsMarket,
    roi: report.roi,
    byCompetition: report.byLeague.map((l) => ({ id: l.league, n: l.n, logLoss: l.logLoss as Record<string, number> })),
  };
  const dates = src.matches.map((m) => m.date);
  return {
    events,
    report: report2,
    ratings: ratings.slice(0, 120),
    source: {
      id: "football-data",
      name: "football-data.co.uk",
      url: "https://www.football-data.co.uk/data.php",
      sport: "football",
      rows: src.matches.length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      fetchedAt: src.fetchedAt,
      upcoming: src.fixtures.length,
    },
    resultsById,
  };
}

/* ------------------------------------------------------------ binary sports */

interface BinarySpec {
  id: string;
  sport: "basketball" | "tennis";
  symmetric: boolean;
  validationStart: string;
  testStart: string;
  matches: BinMatch[];
  fixtures: BinFixture[];
  names: Record<string, string>;
  tournaments?: Record<string, string>;
  source: Omit<SourceInfo, "rows" | "firstDate" | "lastDate" | "upcoming">;
}

function runBinary(spec: BinarySpec, tuningFile: TuningFile): SportOutput {
  if (shouldRetune(tuningFile, spec.id)) {
    console.log(`${spec.id}: tuning hyper-parameters on pre-test data`);
    tuningFile[spec.id] = {
      tunedAt: NOW.toISOString(),
      params: tuneBinary(spec.matches, spec.validationStart, spec.testStart, spec.symmetric),
    };
  }
  const params = tuningFile[spec.id].params as BinParams;
  const wf = walkForwardBinary(spec.matches, params, { symmetric: spec.symmetric, predictFrom: spec.validationStart });
  const report: BinReport = buildBinaryReport(wf.predictions, spec.testStart, spec.symmetric);
  const models = toMetrics(report.models);
  const champion = pickChampion(models, ["elo", "logistic", "ensemble"]);
  const name = (id: string) => spec.names[id] ?? id;
  const events: EventRecord[] = [];
  const byId = new Map(spec.matches.map((m) => [m.id, m]));
  const resultsById: SportOutput["resultsById"] = new Map();
  for (const m of spec.matches) {
    resultsById.set(m.id, {
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      outcome: m.homeScore > m.awayScore ? 0 : 1,
      closeProbs: null,
    });
  }
  const cutoff = recentCutoff();
  const pair = (p: number) => [p, 1 - p];
  for (const p of wf.predictions) {
    if (p.date < cutoff) continue;
    const m = byId.get(p.id);
    const chosen = p.probs[champion as keyof typeof p.probs];
    if (!m || chosen === undefined) continue;
    const modelProbs: Record<string, number[]> = {};
    for (const k of BIN_MODEL_KEYS) if (p.probs[k] !== undefined) modelProbs[k] = pair(p.probs[k] as number);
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
  const horizon = NOW.getTime() + EVENT_HORIZON_DAYS * DAY;
  for (const f of spec.fixtures) {
    if (Date.parse(f.ts) > horizon) continue;
    const pred = predictFixture(wf, f);
    const modelProbs: Record<string, number[]> = {};
    for (const k of BIN_MODEL_KEYS) modelProbs[k] = pair(pred.probs[k]);
    events.push({
      id: f.id,
      sport: spec.sport,
      competitionId: f.comp,
      season: f.season,
      startUtc: f.ts,
      home: name(f.home),
      away: name(f.away),
      status: "upcoming",
      probs: pair(pred.probs[champion as keyof typeof pred.probs]),
      modelProbs,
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
  const engine = wf.engine as unknown as {
    elo: Map<string, number>;
    state: Map<string, { lastDay: number | null; games: number }>;
  };
  const active = NOW.getTime() - 120 * DAY;
  for (const [key, rating] of engine.elo) {
    const st = engine.state.get(key);
    if (!st || st.lastDay === null || st.lastDay * DAY < active) continue;
    const [comp, id] = [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];
    ratings.push({ id: key, name: name(id), competitionId: comp, rating, games: st.games });
  }
  ratings.sort((a, b) => b.rating - a.rating);

  const dates = spec.matches.map((m) => m.date);
  return {
    events,
    report: {
      id: spec.id,
      sport: spec.sport,
      testStart: report.testStart,
      testEnd: report.testEnd,
      nMatches: report.nMatches,
      trainMatches: spec.matches.filter((m) => m.date < spec.testStart).length,
      tuning: params,
      eloParams: { ...params },
      champion,
      hasMarketBenchmark: false,
      models,
      vsBaseline: report.vsBaseline,
      byCompetition: report.byComp.map((c) => ({
        id: c.comp,
        n: c.n,
        logLoss: c.logLoss as Record<string, number>,
        accuracy: c.accuracy as Record<string, number>,
      })),
    },
    ratings: ratings.slice(0, 150),
    source: {
      ...spec.source,
      rows: spec.matches.length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      upcoming: spec.fixtures.length,
    },
    resultsById,
  };
}

/* -------------------------------------------------------------------- ledger */

function entryHash(e: Omit<LedgerEntry, "hash" | "settlement">): string {
  const canonical = JSON.stringify({
    seq: e.seq,
    eventId: e.eventId,
    startUtc: e.startUtc,
    lockedAtUtc: e.lockedAtUtc,
    model: e.model,
    probs: e.probs,
    marketProbs: e.marketProbs,
    prevHash: e.prevHash,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function verifyLedger(entries: LedgerEntry[]): boolean {
  let prev = "GENESIS";
  for (const e of entries) {
    if (e.prevHash !== prev || entryHash(e) !== e.hash) return false;
    prev = e.hash;
  }
  return true;
}

function updateLedger(entries: LedgerEntry[], outputs: SportOutput[]): { ledger: LedgerEntry[]; added: number; settled: number } {
  if (!verifyLedger(entries)) throw new Error("ledger hash chain is broken; refusing to modify it");
  const ledger = [...entries];
  const known = new Set(ledger.map((e) => e.eventId));
  const lockUntil = NOW.getTime() + LOCK_HORIZON_DAYS * DAY;
  let added = 0;
  for (const out of outputs) {
    for (const ev of out.events) {
      if (ev.status !== "upcoming" || known.has(ev.id)) continue;
      const start = Date.parse(ev.startUtc);
      if (start <= NOW.getTime() || start > lockUntil) continue;
      const base = {
        seq: ledger.length + 1,
        eventId: ev.id,
        sport: ev.sport,
        competitionId: ev.competitionId,
        home: ev.home,
        away: ev.away,
        startUtc: ev.startUtc,
        lockedAtUtc: NOW.toISOString(),
        model: out.report.champion,
        probs: ev.probs.map((p) => round(p, 5)),
        marketProbs: ev.market ? ev.market.probs.map((p) => round(p, 5)) : null,
        prevHash: ledger.length > 0 ? ledger[ledger.length - 1].hash : "GENESIS",
      };
      ledger.push({ ...base, hash: entryHash(base) });
      known.add(ev.id);
      added++;
    }
  }
  const results = new Map<string, SportOutput["resultsById"] extends Map<string, infer V> ? V : never>();
  for (const out of outputs) for (const [id, r] of out.resultsById) results.set(id, r);
  let settled = 0;
  for (const e of ledger) {
    if (e.settlement) continue;
    const r = results.get(e.eventId);
    if (!r) continue;
    const p = Math.max(1e-6, e.probs[r.outcome]);
    const brier = e.probs.reduce((s, q, k) => s + (q - (k === r.outcome ? 1 : 0)) ** 2, 0);
    const pick = e.probs.indexOf(Math.max(...e.probs));
    e.settlement = {
      settledAtUtc: NOW.toISOString(),
      homeScore: r.homeScore,
      awayScore: r.awayScore,
      outcome: r.outcome,
      logLoss: -Math.log(p),
      brier,
      marketLogLoss: e.marketProbs ? -Math.log(Math.max(1e-6, e.marketProbs[r.outcome])) : null,
      clv: e.marketProbs && r.closeProbs ? r.closeProbs[pick] - e.marketProbs[pick] : null,
    };
    settled++;
  }
  return { ledger, added, settled };
}

/* ---------------------------------------------------------------------- main */

async function main() {
  const started = Date.now();
  const tuningFile = await readJson<TuningFile>(path.join(DATA, "tuning.json"), {});

  console.log("loading data from free public sources");
  const [football, nba, euro, tennis] = await Promise.all([
    runFootball(tuningFile),
    loadNba(NOW),
    loadEuroleague(NOW),
    loadTennis(NOW),
  ]);

  const basketball = (id: string, src: BasketballSource, sourceInfo: BinarySpec["source"]): SportOutput =>
    runBinary(
      {
        id,
        sport: "basketball",
        symmetric: false,
        validationStart: "2021-10-01",
        testStart: "2023-10-01",
        matches: src.matches,
        fixtures: src.fixtures,
        names: src.teamNames,
        source: sourceInfo,
      },
      tuningFile,
    );
  const nbaOut = basketball("nba", nba, {
    id: "espn-nba",
    name: "ESPN public NBA schedule API",
    url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba",
    sport: "basketball",
    fetchedAt: nba.fetchedAt,
  });
  const euroOut = basketball("euroleague", euro, {
    id: "euroleague-api",
    name: "Euroleague Basketball official API (EuroLeague + EuroCup)",
    url: "https://api-live.euroleague.net/swagger/index.html",
    sport: "basketball",
    fetchedAt: euro.fetchedAt,
  });
  const names: Record<string, string> = {};
  const tennisOut = runBinary(
    {
      id: "tennis",
      sport: "tennis",
      symmetric: true,
      validationStart: "2022-06-01",
      testStart: "2024-01-01",
      matches: tennis.matches,
      fixtures: tennis.fixtures,
      names: { ...names, ...tennis.playerNames },
      tournaments: tennis.tournaments,
      source: {
        id: "espn-tennis",
        name: "ESPN public ATP/WTA scoreboard API",
        url: "https://site.api.espn.com/apis/site/v2/sports/tennis",
        sport: "tennis",
        fetchedAt: tennis.fetchedAt,
      },
    },
    tuningFile,
  );

  const outputs = [football, nbaOut, euroOut, tennisOut];
  const events = outputs.flatMap((o) => o.events).sort((a, b) => a.startUtc.localeCompare(b.startUtc));
  const ledgerPath = path.join(DATA, "ledger.json");
  const previous = await readJson<LedgerEntry[]>(ledgerPath, []);
  const { ledger, added, settled } = updateLedger(previous, outputs);

  await writeJson(path.join(DATA, "tuning.json"), tuningFile);
  await writeJson(path.join(ARTIFACTS, "events.json"), events);
  await writeJson(
    path.join(ARTIFACTS, "reports.json"),
    outputs.map((o) => o.report),
  );
  await writeJson(
    path.join(ARTIFACTS, "ratings.json"),
    Object.fromEntries(outputs.map((o) => [o.report.id, o.ratings])),
  );
  const meta: MetaFile = {
    generatedAt: NOW.toISOString(),
    sources: outputs.map((o) => o.source),
    notes: [],
  };
  await writeJson(path.join(ARTIFACTS, "meta.json"), meta);
  await writeJson(ledgerPath, ledger);

  console.log(
    `done in ${((Date.now() - started) / 1000).toFixed(0)}s: events=${events.length} ledger=${ledger.length} (+${added}, settled ${settled})`,
  );
  for (const o of outputs) {
    const champ = o.report.models.find((m) => m.key === o.report.champion);
    console.log(
      `${o.report.id.padEnd(11)} test n=${o.report.nMatches} champion=${o.report.champion} logLoss=${champ?.logLoss.toFixed(4)} acc=${champ?.accuracy.toFixed(3)} upcoming=${o.events.filter((e) => e.status === "upcoming").length}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
