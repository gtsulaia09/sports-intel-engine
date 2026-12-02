import type { BinFixture, BinMatch } from "../../src/lib/ml/binary";
import { fetchJson, mapLimit } from "./http";

export interface BasketballSource {
  matches: BinMatch[];
  fixtures: BinFixture[];
  teamNames: Record<string, string>;
  fetchedAt: string;
}

interface EspnCompetitor {
  homeAway: "home" | "away";
  score?: { value?: number } | string;
  team: { id: string; displayName: string; abbreviation: string };
}
interface EspnEvent {
  id: string;
  date: string;
  competitions: Array<{
    neutralSite?: boolean;
    status?: { type?: { completed?: boolean; state?: string } };
    competitors: EspnCompetitor[];
  }>;
}

function scoreOf(c: EspnCompetitor): number | null {
  const s = c.score;
  const v = typeof s === "object" && s ? s.value : Number(s);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function seasonLabel(endYear: number): string {
  return `${endYear - 1}/${String(endYear % 100).padStart(2, "0")}`;
}

/**
 * The 2020 restart was played without home crowds inside the Orlando "bubble"; ESPN does not flag those
 * games as neutral, which taught the model a home edge that did not exist.
 */
const BUBBLE = { from: "2020-07-22", to: "2020-10-12" };

/** US evening tip-offs land on the next UTC day, so game days are taken in US Eastern-ish time. */
function gameDay(ts: string): string {
  return new Date(Date.parse(ts) - 6 * 3600_000).toISOString().slice(0, 10);
}

export async function loadNba(now = new Date()): Promise<BasketballSource> {
  const teamsRes = await fetchJson<{ sports: Array<{ leagues: Array<{ teams: Array<{ team: { id: string } }> }> }> }>(
    "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams?limit=40",
    { maxAgeMs: 24 * 3600_000 },
  );
  const teamIds = teamsRes.sports[0].leagues[0].teams.map((t) => t.team.id);
  const currentEnd = now.getUTCMonth() >= 8 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  const jobs: Array<{ team: string; season: number; type: number }> = [];
  for (const team of teamIds) {
    for (let season = 2019; season <= currentEnd; season++) {
      for (const type of [2, 3]) jobs.push({ team, season, type });
    }
  }
  const byId = new Map<string, EspnEvent>();
  await mapLimit(jobs, 8, async (job) => {
    const url = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${job.team}/schedule?season=${job.season}&seasontype=${job.type}`;
    try {
      const data = await fetchJson<{ events?: EspnEvent[] }>(url, { maxAgeMs: job.season === currentEnd ? 3 * 3600_000 : Infinity });
      for (const e of data.events ?? []) byId.set(e.id, { ...e, season: job.season } as EspnEvent & { season: number });
    } catch {
      /* a missing season for a team is not fatal */
    }
  });

  const matches: BinMatch[] = [];
  const fixtures: BinFixture[] = [];
  const teamNames: Record<string, string> = {};
  for (const e of byId.values() as Iterable<EspnEvent & { season: number }>) {
    const comp = e.competitions[0];
    const home = comp.competitors.find((c) => c.homeAway === "home");
    const away = comp.competitors.find((c) => c.homeAway === "away");
    if (!home || !away) continue;
    teamNames[`nba-${home.team.id}`] = home.team.displayName;
    teamNames[`nba-${away.team.id}`] = away.team.displayName;
    const base = {
      id: `nba_${e.id}`,
      date: gameDay(e.date),
      ts: new Date(e.date).toISOString(),
      comp: "NBA",
      season: seasonLabel(e.season),
      home: `nba-${home.team.id}`,
      away: `nba-${away.team.id}`,
      neutral: comp.neutralSite === true || (gameDay(e.date) >= BUBBLE.from && gameDay(e.date) <= BUBBLE.to),
    };
    const hs = scoreOf(home);
    const as = scoreOf(away);
    if (comp.status?.type?.completed && hs !== null && as !== null && hs !== as) {
      matches.push({ ...base, homeScore: hs, awayScore: as });
    } else if (comp.status?.type?.state === "pre" && Date.parse(e.date) > now.getTime()) {
      fixtures.push(base);
    }
  }
  matches.sort((a, b) => a.ts.localeCompare(b.ts));
  fixtures.sort((a, b) => a.ts.localeCompare(b.ts));
  return { matches, fixtures, teamNames, fetchedAt: now.toISOString() };
}

/* ------------------------------------------------------------ EuroLeague */

interface ElClub {
  code: string;
  name: string;
  abbreviatedName?: string;
}
interface ElGame {
  identifier: string;
  played: boolean;
  utcDate: string;
  isNeutralVenue?: boolean;
  phaseType?: { code?: string };
  local: { club: ElClub; score: number };
  road: { club: ElClub; score: number };
  season: { year: number };
}

export const EUROLEAGUE_COMPS = [
  { code: "E", id: "EUROLEAGUE", name: "EuroLeague" },
  { code: "U", id: "EUROCUP", name: "EuroCup" },
] as const;

export async function loadEuroleague(now = new Date()): Promise<BasketballSource> {
  const currentStart = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const jobs: Array<{ code: string; id: string; year: number }> = [];
  for (const c of EUROLEAGUE_COMPS) for (let y = 2018; y <= currentStart; y++) jobs.push({ code: c.code, id: c.id, year: y });
  const matches: BinMatch[] = [];
  const fixtures: BinFixture[] = [];
  const teamNames: Record<string, string> = {};
  await mapLimit(jobs, 4, async (job) => {
    const url = `https://api-live.euroleague.net/v2/competitions/${job.code}/seasons/${job.code}${job.year}/games`;
    let games: ElGame[];
    try {
      games = (await fetchJson<{ data: ElGame[] }>(url, { maxAgeMs: job.year === currentStart ? 3 * 3600_000 : Infinity })).data;
    } catch {
      return;
    }
    for (const g of games) {
      const ts = new Date(g.utcDate).toISOString();
      const base = {
        id: `el_${g.identifier}`,
        date: ts.slice(0, 10),
        ts,
        comp: job.id,
        season: `${job.year}/${String((job.year + 1) % 100).padStart(2, "0")}`,
        home: `${job.id.toLowerCase()}-${g.local.club.code}`,
        away: `${job.id.toLowerCase()}-${g.road.club.code}`,
        // Final Four games are played at a pre-chosen neutral arena, but the API rarely sets isNeutralVenue.
        neutral: g.isNeutralVenue === true || g.phaseType?.code === "FF",
      };
      teamNames[base.home] = g.local.club.name;
      teamNames[base.away] = g.road.club.name;
      if (g.played && g.local.score !== g.road.score && g.local.score > 0) {
        matches.push({ ...base, homeScore: g.local.score, awayScore: g.road.score });
      } else if (!g.played && Date.parse(ts) > now.getTime()) {
        fixtures.push(base);
      }
    }
  });
  matches.sort((a, b) => a.ts.localeCompare(b.ts));
  fixtures.sort((a, b) => a.ts.localeCompare(b.ts));
  return { matches, fixtures, teamNames, fetchedAt: now.toISOString() };
}
