import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { round } from "../../src/lib/ml/metrics";
import type { LedgerEntry, MetaFile } from "../../src/lib/data/types";
import { ledgerEntryHash, verifyLedger } from "../../src/lib/data/ledger-verify";
import { fetchFailures } from "./http";
import { loadAllSources } from "./sources";
import { DAY, runBinary, runFootball, type RunContext, type SportOutput, type TuningFile } from "./sports";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data");
const ARTIFACTS = path.join(DATA, "artifacts");
const NOW = new Date();
const RETUNE = process.argv.includes("--retune");
const LOCK_HORIZON_DAYS = 7;
/** Below this share of downloaded tennis windows the refresh fails instead of publishing stale ratings. */
const MIN_TENNIS_COVERAGE = 0.97;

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

/* -------------------------------------------------------------------- ledger */

function updateLedger(entries: LedgerEntry[], outputs: SportOutput[]): { ledger: LedgerEntry[]; added: number; settled: number } {
  if (!verifyLedger(entries).ok) throw new Error("ledger hash chain is broken; refusing to modify it");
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
      ledger.push({ ...base, hash: ledgerEntryHash(base) });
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
  const ctx: RunContext = { now: NOW, retune: RETUNE, tuningFile };

  console.log("loading data from free public sources");
  const sources = await loadAllSources(NOW);
  if (sources.tennis.coverage < MIN_TENNIS_COVERAGE) {
    throw new Error(
      `tennis: only ${(sources.tennis.coverage * 100).toFixed(1)}% of scoreboard windows downloaded (failed: ${sources.tennis.failedWindows.slice(0, 8).join(", ")}…); refusing to publish stale ratings`,
    );
  }
  const notes: string[] = [];
  if (sources.tennis.failedWindows.length > 0) notes.push(`tennis: ${sources.tennis.failedWindows.length} scoreboard windows missing`);
  for (const [host, n] of fetchFailures) notes.push(`${host}: ${n} failed requests`);

  const football = runFootball(sources.football, ctx);
  const binaries = sources.specs.map((spec) => runBinary(spec, ctx));
  const outputs = [football, ...binaries];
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
  if (football.markets) await writeJson(path.join(ARTIFACTS, "markets.json"), football.markets);
  await writeJson(
    path.join(ARTIFACTS, "ratings.json"),
    Object.fromEntries(outputs.map((o) => [o.report.id, o.ratings])),
  );
  const meta: MetaFile = {
    generatedAt: NOW.toISOString(),
    sources: outputs.map((o) => o.source),
    notes,
  };
  await writeJson(path.join(ARTIFACTS, "meta.json"), meta);
  await writeJson(ledgerPath, ledger);

  console.log(
    `done in ${((Date.now() - started) / 1000).toFixed(0)}s: events=${events.length} ledger=${ledger.length} (+${added}, settled ${settled}) nbaOdds+${sources.nbaOddsFetched}`,
  );
  for (const o of outputs) {
    const champ = o.report.models.find((m) => m.key === o.report.champion);
    const t = o.report.tiers.test;
    console.log(
      `${o.report.id.padEnd(11)} test n=${o.report.nMatches} champion=${o.report.champion} logLoss=${champ?.logLoss.toFixed(4)} acc=${champ?.accuracy.toFixed(3)} strong=${t.strong.hitRate.toFixed(3)}@${t.strong.coverage.toFixed(2)} picks=${t.picks.hitRate.toFixed(3)}@${t.picks.coverage.toFixed(2)} upcoming=${o.events.filter((e) => e.status === "upcoming").length}`,
    );
  }
  for (const l of football.markets?.ladders ?? []) {
    console.log(
      `  ${l.id.padEnd(22)} lines logLoss=${l.all.logLoss.toFixed(4)} (base ${l.all.baseLogLoss.toFixed(4)}) main-line hit=${(l.main.hitRate * 100).toFixed(1)}% (base ${(l.main.baseHitRate * 100).toFixed(1)}%) strong=${(l.tiers.test.strong.hitRate * 100).toFixed(1)}%@${(l.tiers.test.strong.coverage * 100).toFixed(0)}%`,
    );
  }
  for (const sg of football.markets?.singles ?? []) {
    console.log(
      `  ${sg.id.padEnd(22)} logLoss=${sg.summary.logLoss.toFixed(4)} (base ${sg.summary.baseLogLoss.toFixed(4)}) hit=${(sg.summary.hitRate * 100).toFixed(1)}% (base ${(sg.summary.baseHitRate * 100).toFixed(1)}%)`,
    );
  }
  if (notes.length) console.log("notes:", notes.join("; "));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
