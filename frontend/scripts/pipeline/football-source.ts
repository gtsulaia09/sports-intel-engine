import { FB_LEAGUES, type FbFixture, type FbMatch, type FbStats } from "../../src/lib/ml/football";
import { fetchText, mapLimit, parseCsv, slug } from "./http";

export const FOOTBALL_LEAGUES = Object.keys(FB_LEAGUES).map((code) => ({ code, tier: FB_LEAGUES[code].tier }));

function seasonCodes(now: Date): string[] {
  const y = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const codes: string[] = [];
  for (let s = 2018; s <= y; s++) codes.push(`${String(s).slice(2)}${String(s + 1).slice(2)}`);
  return codes;
}

function seasonLabel(code: string): string {
  return `20${code.slice(0, 2)}/${code.slice(2)}`;
}

function parseDate(raw: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(raw);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

function odds(row: Record<string, string>, sets: string[][]): number[] | null {
  for (const cols of sets) {
    const vals = cols.map((c) => Number(row[c]));
    if (vals.every((v) => Number.isFinite(v) && v > 1)) return vals;
  }
  return null;
}

/**
 * Closing benchmark: the market average closing line, present for every season from 2019/20 on. Pinnacle
 * columns disappeared from the files during 2025/26, so preferring them (as before) silently switched the
 * benchmark to a single soft bookmaker for recent matches.
 */
const CLOSE_SETS = [
  ["AvgCH", "AvgCD", "AvgCA"],
  ["PSCH", "PSCD", "PSCA"],
  ["B365CH", "B365CD", "B365CA"],
];
/**
 * Pre-match odds that are already published before kick-off. fixtures.csv carries the same "Avg" columns
 * for upcoming games, so the backtest feeds the model exactly the kind of number production sees.
 */
const PRE_SETS = [
  ["AvgH", "AvgD", "AvgA"],
  ["BbAvH", "BbAvD", "BbAvA"],
  ["B365H", "B365D", "B365A"],
  ["PSH", "PSD", "PSA"],
];

/** Over/under 2.5 goals: pre-match average (2018/19 files use the Betbrain average) and closing average. */
const OU_PRE_SETS = [
  ["Avg>2.5", "Avg<2.5"],
  ["BbAv>2.5", "BbAv<2.5"],
  ["B365>2.5", "B365<2.5"],
];
const OU_CLOSE_SETS = [
  ["AvgC>2.5", "AvgC<2.5"],
  ["PC>2.5", "PC<2.5"],
  ["B365C>2.5", "B365C<2.5"],
];

function pairOf(row: Record<string, string>, h: string, a: string): [number, number] | null {
  if (row[h] === undefined || row[a] === undefined || row[h] === "" || row[a] === "") return null;
  const x = Number(row[h]);
  const y = Number(row[a]);
  return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 ? [x, y] : null;
}

/** Real match statistics from the season CSV; null unless every column is present for the row. */
function statsOf(row: Record<string, string>): FbStats | null {
  const shots = pairOf(row, "HS", "AS");
  const shotsOnTarget = pairOf(row, "HST", "AST");
  const corners = pairOf(row, "HC", "AC");
  const fouls = pairOf(row, "HF", "AF");
  const yellows = pairOf(row, "HY", "AY");
  const reds = pairOf(row, "HR", "AR");
  if (!shots || !shotsOnTarget || !corners || !fouls || !yellows || !reds) return null;
  return { shots, shotsOnTarget, corners, fouls, yellows, reds };
}

export interface FootballSource {
  matches: FbMatch[];
  fixtures: FbFixture[];
  fetchedAt: string;
  files: number;
}

export async function loadFootball(now = new Date()): Promise<FootballSource> {
  const seasons = seasonCodes(now);
  const current = seasons[seasons.length - 1];
  const jobs = FOOTBALL_LEAGUES.flatMap((l) => seasons.map((s) => ({ league: l.code, season: s })));
  const matches: FbMatch[] = [];
  let files = 0;
  await mapLimit(jobs, 6, async (job) => {
    const url = `https://www.football-data.co.uk/mmz4281/${job.season}/${job.league}.csv`;
    let text: string;
    try {
      text = await fetchText(url, { maxAgeMs: job.season === current ? 3 * 3600_000 : Infinity });
    } catch {
      return;
    }
    files++;
    for (const row of parseCsv(text)) {
      const date = parseDate(row.Date ?? "");
      const hg = Number(row.FTHG);
      const ag = Number(row.FTAG);
      if (!date || !row.HomeTeam || !row.AwayTeam || row.FTHG === "" || row.FTAG === "") continue;
      if (!Number.isFinite(hg) || !Number.isFinite(ag)) continue;
      matches.push({
        id: `fb_${job.league}_${date.replaceAll("-", "")}_${slug(row.HomeTeam)}_${slug(row.AwayTeam)}`,
        date,
        time: row.Time || "00:00",
        league: job.league,
        season: seasonLabel(job.season),
        home: row.HomeTeam,
        away: row.AwayTeam,
        hg,
        ag,
        oddsClose: odds(row, CLOSE_SETS),
        oddsPre: odds(row, PRE_SETS),
        stats: statsOf(row),
        ht: pairOf(row, "HTHG", "HTAG"),
        referee: row.Referee ? row.Referee.trim() : null,
        ouPre: odds(row, OU_PRE_SETS),
        ouClose: odds(row, OU_CLOSE_SETS),
      });
    }
  });

  const fixtures: FbFixture[] = [];
  try {
    const text = await fetchText("https://www.football-data.co.uk/fixtures.csv", { maxAgeMs: 30 * 60_000 });
    const known = new Set(FOOTBALL_LEAGUES.map((l) => l.code as string));
    for (const row of parseCsv(text)) {
      const date = parseDate(row.Date ?? "");
      if (!date || !known.has(row.Div) || !row.HomeTeam || !row.AwayTeam) continue;
      fixtures.push({
        id: `fb_${row.Div}_${date.replaceAll("-", "")}_${slug(row.HomeTeam)}_${slug(row.AwayTeam)}`,
        date,
        time: row.Time || "00:00",
        league: row.Div,
        home: row.HomeTeam,
        away: row.AwayTeam,
        odds: odds(row, PRE_SETS),
        ouOdds: odds(row, OU_PRE_SETS),
        referee: row.Referee ? row.Referee.trim() : null,
      });
    }
  } catch {
    /* fixtures are optional; the backtest still runs */
  }

  matches.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return { matches, fixtures, fetchedAt: now.toISOString(), files };
}
