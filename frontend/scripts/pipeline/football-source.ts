import type { FbFixture, FbMatch } from "../../src/lib/ml/football";
import { fetchText, mapLimit, parseCsv, slug } from "./http";

export const FOOTBALL_LEAGUES = [
  { code: "E0", tier: 1 },
  { code: "SP1", tier: 1 },
  { code: "D1", tier: 1 },
  { code: "I1", tier: 1 },
  { code: "F1", tier: 1 },
  { code: "E1", tier: 2 },
  { code: "SP2", tier: 2 },
  { code: "D2", tier: 2 },
  { code: "I2", tier: 2 },
  { code: "F2", tier: 2 },
  { code: "N1", tier: 2 },
  { code: "P1", tier: 2 },
  { code: "B1", tier: 2 },
] as const;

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

const CLOSE_SETS = [
  ["PSCH", "PSCD", "PSCA"],
  ["PPCH", "PPCD", "PPCA"],
  ["AvgCH", "AvgCD", "AvgCA"],
  ["B365CH", "B365CD", "B365CA"],
];
const OPEN_SETS = [
  ["PSH", "PSD", "PSA"],
  ["PPH", "PPD", "PPA"],
  ["AvgH", "AvgD", "AvgA"],
  ["B365H", "B365D", "B365A"],
];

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
        oddsOpen: odds(row, OPEN_SETS),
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
        odds: odds(row, OPEN_SETS),
      });
    }
  } catch {
    /* fixtures are optional; the backtest still runs */
  }

  matches.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return { matches, fixtures, fetchedAt: now.toISOString(), files };
}
