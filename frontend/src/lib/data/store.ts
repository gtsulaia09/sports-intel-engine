import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { EventRecord, LedgerEntry, MarketsFile, MetaFile, RatingRow, SportReport } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

interface CacheEntry {
  mtimeMs: number;
  value: unknown;
}

const cache = new Map<string, CacheEntry>();

function load<T>(relative: string, fallback: T): T {
  const file = path.join(DATA_DIR, relative);
  let mtimeMs = -1;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return fallback;
  }
  const hit = cache.get(relative);
  if (hit && hit.mtimeMs === mtimeMs) return hit.value as T;
  try {
    const value = JSON.parse(readFileSync(file, "utf8")) as T;
    cache.set(relative, { mtimeMs, value });
    return value;
  } catch {
    return (hit?.value as T | undefined) ?? fallback;
  }
}

export function clearDataCache(): void {
  cache.clear();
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
