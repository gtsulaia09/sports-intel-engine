import type { BinFixture, BinMatch } from "../../src/lib/ml/binary";
import { fetchJson, mapLimit } from "./http";

export interface TennisSource {
  matches: BinMatch[];
  fixtures: BinFixture[];
  playerNames: Record<string, string>;
  tournaments: Record<string, string>;
  fetchedAt: string;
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

const CLAY = /roland garros|french open|monte[- ]carlo|madrid|rome|italian open|barcelona|hamburg|bastad|båstad|gstaad|umag|kitzb|estoril|marrakech|houston|munich|geneva|lyon|bucharest|buenos aires|cordoba|córdoba|rio open|santiago|chile open|bogot|parma|palermo|strasbourg|rabat|prague|lausanne|charleston|portoroz|warsaw|iasi|bellinzona|gijon|belgrade|marbella|sardinia|clay/i;
const GRASS = /wimbledon|halle|queen'?s|eastbourne|\bs-hertogenbosch|libema|mallorca|newport|stuttgart|nottingham|birmingham|berlin|bad homburg|surbiton|ilkley|grass/i;

export function surfaceOf(name: string): "clay" | "grass" | "hard" {
  if (GRASS.test(name)) return "grass";
  if (CLAY.test(name)) return "clay";
  return "hard";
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
  await mapLimit(windows, 6, async (w) => {
    const url = `https://site.api.espn.com/apis/site/v2/sports/tennis/${w.tour}/scoreboard?dates=${w.from}-${w.to}`;
    try {
      const data = await fetchJson<{ events?: TEvent[] }>(url, { maxAgeMs: w.recent ? 2 * 3600_000 : Infinity });
      for (const e of data.events ?? []) {
        for (const g of e.groupings ?? []) {
          const slugName = `${g.grouping?.slug ?? ""} ${g.grouping?.displayName ?? ""}`.toLowerCase();
          if (!slugName.includes("singles") || slugName.includes("qualif")) continue;
          for (const c of g.competitions ?? []) {
            seen.set(`${w.tour}_${c.id}`, { comp: c, tour: w.tour, event: e.name, eventId: e.id });
          }
        }
      }
    } catch {
      /* gaps are reported by the pipeline, not fatal */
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
      surface: surfaceOf(event),
    };
    playerNames[base.home] = nameA;
    playerNames[base.away] = nameB;
    tournaments[base.id] = event;
    void eventId;
    const sum = (c: Competitor) => (c.linescores ?? []).reduce((s, l) => s + (l.value ?? 0), 0);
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
  return { matches, fixtures, playerNames, tournaments, fetchedAt: now.toISOString() };
}
