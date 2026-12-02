import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fetchJson, mapLimit } from "./http";

/**
 * Free NBA betting lines from ESPN's public core API (one request per game). Lines for finished games never
 * change, so they are stored compactly in data/sources/nba-odds.json and only new games are downloaded.
 *
 * - `open*` is the opening moneyline (ESPN publishes it from 2023/24 on). It is known well before tip-off,
 *   so the backtest uses it whenever it exists: production forecasts always see a line at least that old.
 * - `close*` is the last line before tip-off. It is only used where no opening line exists (older seasons),
 *   and only to estimate blend weights, never as a test-window input.
 */
export interface NbaLine {
  provider: string;
  openHome: number | null;
  openAway: number | null;
  closeHome: number | null;
  closeAway: number | null;
  spread: number | null;
}

interface CoreOddsItem {
  provider?: { name?: string };
  spread?: number;
  homeTeamOdds?: { moneyLine?: number; open?: { moneyLine?: { decimal?: number } } };
  awayTeamOdds?: { moneyLine?: number; open?: { moneyLine?: { decimal?: number } } };
}

const FILE = path.join(process.cwd(), "data", "sources", "nba-odds.json");

export function americanToDecimal(a: number | null | undefined): number | null {
  if (a === null || a === undefined || !Number.isFinite(a) || a === 0) return null;
  return a > 0 ? 1 + a / 100 : 1 + 100 / -a;
}

function parseLine(items: CoreOddsItem[]): NbaLine | null {
  // Prefer a book that publishes both moneylines; keep the API's provider order otherwise.
  const full = items.find((i) => i.homeTeamOdds?.moneyLine !== undefined && i.awayTeamOdds?.moneyLine !== undefined);
  const item = full ?? items[0];
  if (!item) return null;
  const dec = (v: number | undefined) => (v !== undefined && Number.isFinite(v) && v > 1 ? v : null);
  return {
    provider: item.provider?.name ?? "unknown",
    openHome: dec(item.homeTeamOdds?.open?.moneyLine?.decimal),
    openAway: dec(item.awayTeamOdds?.open?.moneyLine?.decimal),
    closeHome: americanToDecimal(item.homeTeamOdds?.moneyLine),
    closeAway: americanToDecimal(item.awayTeamOdds?.moneyLine),
    spread: typeof item.spread === "number" && Number.isFinite(item.spread) ? item.spread : null,
  };
}

const coreUrl = (id: string) => `https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/${id}/competitions/${id}/odds`;

/**
 * Returns lines keyed by ESPN event id (without the `nba_` prefix). Finished games are cached in the
 * repository; upcoming games are fetched fresh (short cache) and are not persisted.
 */
export async function loadNbaOdds(finishedIds: string[], upcomingIds: string[]): Promise<{ lines: Map<string, NbaLine>; fetched: number }> {
  let stored: Record<string, NbaLine | null> = {};
  try {
    stored = JSON.parse(await readFile(FILE, "utf8")) as Record<string, NbaLine | null>;
  } catch {
    stored = {};
  }
  const missing = finishedIds.filter((id) => !(id in stored));
  let fetched = 0;
  await mapLimit(missing, 6, async (id) => {
    try {
      // Not cached raw: the parsed line is stored in data/sources/nba-odds.json instead.
      const data = await fetchJson<{ items?: CoreOddsItem[] }>(coreUrl(id), { maxAgeMs: 0, retries: 5, cache: false });
      stored[id] = parseLine(data.items ?? []);
      fetched++;
    } catch {
      /* left missing; retried on the next run */
    }
  });
  const lines = new Map<string, NbaLine>();
  for (const [id, line] of Object.entries(stored)) if (line) lines.set(id, line);
  await mapLimit(upcomingIds, 6, async (id) => {
    try {
      const data = await fetchJson<{ items?: CoreOddsItem[] }>(coreUrl(id), { maxAgeMs: 0, retries: 2, cache: false });
      const line = parseLine(data.items ?? []);
      if (line) lines.set(id, line);
    } catch {
      /* upcoming lines are optional */
    }
  });
  if (fetched > 0) {
    await mkdir(path.dirname(FILE), { recursive: true });
    const sorted = Object.fromEntries(Object.entries(stored).sort((a, b) => a[0].localeCompare(b[0])));
    await writeFile(FILE, `${JSON.stringify(sorted)}\n`);
  }
  return { lines, fetched };
}

/**
 * Decimal odds [home, away] that were known before tip-off. Finished games use the opening line whenever
 * ESPN has one (2023/24 onwards); older games fall back to the last pre-game line. In-play ("Live Odds")
 * books are ignored because their numbers can be taken after the start.
 */
export function pregameOdds(line: NbaLine | undefined, upcoming = false): number[] | null {
  if (!line || /live/i.test(line.provider)) return null;
  const open = line.openHome && line.openAway ? [line.openHome, line.openAway] : null;
  const close = line.closeHome && line.closeAway ? [line.closeHome, line.closeAway] : null;
  return upcoming ? (close ?? open) : (open ?? close);
}
