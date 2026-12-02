import { readFileSync } from "node:fs";
import path from "node:path";
import type { EventRecord, LedgerEntry, MarketsFile, MetaFile, RatingRow, SportReport } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

const cache = new Map<string, unknown>();

function load<T>(relative: string, fallback: T): T {
  if (cache.has(relative)) return cache.get(relative) as T;
  let value: T = fallback;
  try {
    value = JSON.parse(readFileSync(path.join(DATA_DIR, relative), "utf8")) as T;
  } catch {
    value = fallback;
  }
  cache.set(relative, value);
  return value;
}

export function getEvents(): EventRecord[] {
  return load<EventRecord[]>("artifacts/events.json", []);
}

export function getEvent(id: string): EventRecord | undefined {
  return getEvents().find((e) => e.id === id);
}

export function getReports(): SportReport[] {
  return load<SportReport[]>("artifacts/reports.json", []);
}

export function getRatings(): Record<string, RatingRow[]> {
  return load<Record<string, RatingRow[]>>("artifacts/ratings.json", {});
}

export function getMeta(): MetaFile {
  return load<MetaFile>("artifacts/meta.json", { generatedAt: "", sources: [], notes: [] });
}

export function getLedger(): LedgerEntry[] {
  return load<LedgerEntry[]>("ledger.json", []);
}

export function getMarkets(): MarketsFile | null {
  return load<MarketsFile | null>("artifacts/markets.json", null);
}
