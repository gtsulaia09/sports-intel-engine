import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const CACHE_DIR = path.join(process.cwd(), ".cache", "pipeline");
const UA = "Mozilla/5.0 (compatible; sports-intel-pipeline/1.0; +https://github.com/gtsulaia09/sports-intel-engine)";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface FetchOptions {
  /** Cached copies younger than this are reused. Use Infinity for immutable history. */
  maxAgeMs?: number;
  retries?: number;
  /** Per-request timeout. Without it a stalled socket hangs the whole pipeline. */
  timeoutMs?: number;
  /** Set to false for responses that are persisted elsewhere (e.g. compact odds files). */
  cache?: boolean;
  /** Applied to a fresh download before it is cached and returned (used to drop unused fields). */
  transform?: (text: string) => string;
}

/** Failed fetches per host, so loaders can report coverage instead of silently shipping gaps. */
export const fetchFailures = new Map<string, number>();

export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  const maxAge = opts.maxAgeMs ?? 6 * 3600_000;
  const file = path.join(CACHE_DIR, createHash("sha1").update(url).digest("hex"));
  let stale: string | null = null;
  const useCache = opts.cache !== false;
  if (useCache) {
    try {
      const s = await stat(file);
      const text = await readFile(file, "utf8");
      if (Date.now() - s.mtimeMs < maxAge) return text;
      stale = text;
    } catch {
      /* cache miss */
    }
  }
  let lastErr: unknown;
  const retries = opts.retries ?? 4;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "*/*" },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000),
      });
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * 2 ** attempt);
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const raw = await res.text();
      const text = opts.transform ? opts.transform(raw) : raw;
      if (useCache) {
        await mkdir(CACHE_DIR, { recursive: true });
        await writeFile(file, text);
      }
      return text;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await sleep(800 * 2 ** attempt);
    }
  }
  const host = new URL(url).host;
  fetchFailures.set(host, (fetchFailures.get(host) ?? 0) + 1);
  // A stale copy of a page beats a hole in the history.
  if (stale !== null) return stale;
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  return JSON.parse(await fetchText(url, opts)) as T;
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const o: Record<string, string> = {};
    header.forEach((h, i) => {
      o[h] = (r[i] ?? "").trim();
    });
    return o;
  });
}

export function slug(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
