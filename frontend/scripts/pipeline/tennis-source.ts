import type { BinFixture, BinMatch } from "../../src/lib/ml/binary";
import { fetchJson, mapLimit } from "./http";

export interface TennisSource {
  matches: BinMatch[];
  fixtures: BinFixture[];
  playerNames: Record<string, string>;
  tournaments: Record<string, string>;
  fetchedAt: string;
  /** Share of weekly scoreboard windows that downloaded successfully. */
  coverage: number;
  failedWindows: string[];
}

interface Competitor {
  order?: number;
  winner?: boolean;
  linescores?: Array<{ value?: number }>;
  athlete?: { displayName?: string };
  id?: string;
}
interface TCompetition {
  id: string;
  date: string;
  status?: { type?: { completed?: boolean; state?: string; name?: string } };
  competitors?: Competitor[];
  venue?: { fullName?: string };
}
interface TGrouping {
  grouping?: { slug?: string; displayName?: string };
  competitions?: TCompetition[];
}
interface TEvent {
  id: string;
  name: string;
  groupings?: TGrouping[];
}

const CLAY = /roland garros|french open|monte[- ]carlo|madrid|rome|italian open|internazionali bnl|barcelona|hamburg|bastad|båstad|gstaad|umag|kitzb|estoril|marrakech|hassan ii|houston|clay court|munich|geneva|lyon|bucharest|tiriac|buenos aires|argentina open|cordoba|córdoba|rio open|santiago|chile open|bogot|colsanitas|parma|emilia-romagna|palermo|strasbourg|rabat|lalla meryem|lausanne|charleston|portoroz|iasi|bellinzona|gijon|belgrade|serbia open|marbella|andalucia|sardinia|sardegna|hungarian grand prix|nordea open|clay/i;
const GRASS = /wimbledon|halle|queen'?s|cinch|hsbc championships|eastbourne|\bs-hertogenbosch|libema|libéma|mallorca|newport|hall of fame open|nottingham|birmingham|berlin|bad homburg|surbiton|ilkley|boss open|mercedes cup|terra wortmann|noventi|grass/i;

/**
 * Venue city (lower case) -> months in which that venue's tour event is played on clay or grass. ESPN gives
 * no surface field, and many sponsor names ("BMW Open", "Nordea Open", "Internazionali BNL d'Italia") do
 * not mention the city, so the venue and calendar month are checked first and the name regex is a fallback.
 */
const CLAY_VENUES: Record<string, number[]> = {
  paris: [5, 6, 7, 8],
  rome: [4, 5, 6, 7],
  madrid: [4, 5],
  hamburg: [5, 7, 8],
  båstad: [7],
  bastad: [7],
  stuttgart: [4],
  charleston: [3, 4],
  parma: [5, 6, 9],
  santiago: [2, 3],
  colina: [11],
  strasbourg: [5],
  umag: [7],
  palermo: [7],
  gstaad: [7],
  "monte-carlo": [4],
  "monte carlo": [4],
  barcelona: [4],
  "rio de janeiro": [2],
  houston: [3, 4],
  marrakech: [3, 4],
  rabat: [5],
  bogota: [3, 4],
  bogotá: [3, 4],
  belgrade: [4, 5, 7],
  munich: [4],
  "saint-malo": [4, 5],
  "saint malo": [4, 5],
  kitzbuhel: [7],
  kitzbühel: [7],
  iasi: [7],
  geneva: [5],
  budapest: [7],
  istanbul: [4, 5],
  estoril: [3, 4, 7],
  cordoba: [1, 2],
  córdoba: [1, 2],
  lausanne: [7],
  makarska: [5, 6],
  "buenos aires": [2, 11],
  bucharest: [3, 4, 9],
  oeiras: [4],
  "la bisbal d'empordà": [3, 4, 6],
  marbella: [3],
  rouen: [4],
  cagliari: [4],
  reus: [5],
  lleida: [4],
  vic: [4],
  bol: [6],
  "banja luka": [4],
  "grodzisk mazowiecki": [8],
  contrexeville: [7],
  contrexéville: [7],
  grado: [6],
  brescia: [6],
  montevideo: [11, 12],
  "santa cruz": [10],
  tucumán: [11],
  sopo: [11],
  quito: [11, 12],
  lisboa: [10],
  valencia: [9],
  tolentino: [9],
  "caldas da rainha": [9],
  cali: [1, 10, 11],
  curitiba: [10],
  "san sebastian": [9],
  rende: [9],
  "san luis potosí": [3],
};
const GRASS_VENUES: Record<string, number[]> = {
  london: [6, 7],
  eastbourne: [6],
  nottingham: [6],
  birmingham: [5, 6],
  ilkley: [6],
  "'s-hertogenbosch": [6],
  halle: [6],
  berlin: [6],
  "bad homburg": [6],
  mallorca: [6],
  stuttgart: [6],
  newport: [7],
  gaiba: [6],
};

export function surfaceOf(name: string, venue?: string, month?: number): "clay" | "grass" | "hard" {
  const city = (venue ?? "").split(",")[0].trim().toLowerCase();
  if (city && month) {
    if (GRASS_VENUES[city]?.includes(month)) return "grass";
    if (CLAY_VENUES[city]?.includes(month)) return "clay";
    if (GRASS_VENUES[city] || CLAY_VENUES[city]) return "hard";
  }
  if (GRASS.test(name)) return "grass";
  if (CLAY.test(name)) return "clay";
  return "hard";
}

const SLAM = /australian open|roland garros|french open|wimbledon|us open/i;

/** Keeps only the fields the loader reads, so cached weekly scoreboards are ~10x smaller. */
export function pruneScoreboard(text: string): string {
  const data = JSON.parse(text) as { events?: Array<TEvent & { groupings?: TGrouping[] }> };
  const events = (data.events ?? []).map((e) => ({
    id: e.id,
    name: e.name,
    groupings: (e.groupings ?? [])
      .filter((g) => /singles/.test(g.grouping?.slug ?? ""))
      .map((g) => ({
        grouping: { slug: g.grouping?.slug, displayName: g.grouping?.displayName },
        competitions: (g.competitions ?? []).map((c) => ({
          id: c.id,
          date: c.date,
          status: { type: { completed: c.status?.type?.completed, state: c.status?.type?.state, name: c.status?.type?.name } },
          venue: c.venue ? { fullName: c.venue.fullName } : undefined,
          competitors: (c.competitors ?? []).map((x) => ({
            id: x.id,
            order: x.order,
            winner: x.winner,
            linescores: (x.linescores ?? []).map((l) => ({ value: l.value })),
            athlete: { displayName: x.athlete?.displayName },
          })),
        })),
      })),
  }));
  return JSON.stringify({ events });
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10).replaceAll("-", "");
}

export async function loadTennis(now = new Date()): Promise<TennisSource> {
  const start = Date.UTC(2021, 0, 1);
  const end = now.getTime() + 14 * 86_400_000;
  const windows: Array<{ tour: "atp" | "wta"; from: string; to: string; recent: boolean }> = [];
  for (let t = start; t < end; t += 7 * 86_400_000) {
    const from = ymd(new Date(t));
    const to = ymd(new Date(Math.min(t + 6 * 86_400_000, end)));
    const recent = t > now.getTime() - 30 * 86_400_000;
    for (const tour of ["atp", "wta"] as const) windows.push({ tour, from, to, recent });
  }
  const seen = new Map<string, { comp: TCompetition; tour: string; event: string; eventId: string }>();
  const failedWindows: string[] = [];
  // ESPN throttles bursts; a modest concurrency plus retries keeps every window instead of silently
  // dropping half the history (which is what happened before: data stopped in February 2024).
  await mapLimit(windows, 3, async (w) => {
    const url = `https://site.api.espn.com/apis/site/v2/sports/tennis/${w.tour}/scoreboard?dates=${w.from}-${w.to}`;
    try {
      const data = await fetchJson<{ events?: TEvent[] }>(url, {
        maxAgeMs: w.recent ? 2 * 3600_000 : Infinity,
        retries: 6,
        transform: pruneScoreboard,
      });
      // Combined ATP/WTA events are listed on both tours' scoreboards with both draws attached; keep only
      // this tour's singles draw so women's matches never enter the men's rating pool (and vice versa).
      const draw = w.tour === "atp" ? "mens-singles" : "womens-singles";
      for (const e of data.events ?? []) {
        for (const g of e.groupings ?? []) {
          if (g.grouping?.slug !== draw) continue;
          for (const c of g.competitions ?? []) {
            seen.set(`${w.tour}_${c.id}`, { comp: c, tour: w.tour, event: e.name, eventId: e.id });
          }
        }
      }
    } catch {
      failedWindows.push(`${w.tour}:${w.from}`);
    }
  });

  const matches: BinMatch[] = [];
  const fixtures: BinFixture[] = [];
  const playerNames: Record<string, string> = {};
  const tournaments: Record<string, string> = {};
  for (const [key, { comp, tour, event, eventId }] of seen) {
    const cs = comp.competitors ?? [];
    if (cs.length !== 2) continue;
    const [a, b] = [...cs].sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
    const nameA = a.athlete?.displayName;
    const nameB = b.athlete?.displayName;
    if (!a.id || !b.id || !nameA || !nameB || /^(tbd|bye)/i.test(nameA) || /^(tbd|bye)/i.test(nameB)) continue;
    const ts = new Date(comp.date).toISOString();
    const year = Number(ts.slice(0, 4));
    const base = {
      id: `tn_${key}`,
      date: ts.slice(0, 10),
      ts,
      comp: tour.toUpperCase(),
      season: String(year),
      home: `${tour}-${a.id}`,
      away: `${tour}-${b.id}`,
      neutral: true,
      surface: surfaceOf(event, comp.venue?.fullName, Number(ts.slice(5, 7))),
      // Men's Grand Slam singles are best of five sets, which favours the stronger player.
      bestOf5: tour === "atp" && SLAM.test(event),
    };
    playerNames[base.home] = nameA;
    playerNames[base.away] = nameB;
    tournaments[base.id] = event;
    void eventId;
    const sum = (c: Competitor) => (c.linescores ?? []).reduce((s, l) => s + (l.value ?? 0), 0);
    const status = comp.status?.type?.name ?? "";
    // A walkover is not a played match: it carries no information about skill and must not move ratings.
    if (status === "STATUS_WALKOVER" || status === "STATUS_CANCELED" || status === "STATUS_ABANDONED") continue;
    if (comp.status?.type?.completed && (a.winner || b.winner) && !(a.winner && b.winner)) {
      const ga = sum(a);
      const gb = sum(b);
      const margin = Math.max(1, Math.abs(ga - gb));
      matches.push({ ...base, homeScore: a.winner ? margin : 0, awayScore: a.winner ? 0 : margin });
    } else if (comp.status?.type?.state === "pre" && Date.parse(ts) > now.getTime()) {
      fixtures.push(base);
    }
  }
  matches.sort((x, y) => x.ts.localeCompare(y.ts));
  fixtures.sort((x, y) => x.ts.localeCompare(y.ts));
  failedWindows.sort();
  return {
    matches,
    fixtures,
    playerNames,
    tournaments,
    fetchedAt: now.toISOString(),
    coverage: windows.length > 0 ? 1 - failedWindows.length / windows.length : 0,
    failedWindows,
  };
}
