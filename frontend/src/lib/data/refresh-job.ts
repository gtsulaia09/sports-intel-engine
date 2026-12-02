import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import path from "node:path";
import { clearDataCache, getMeta } from "./store";

export type RefreshState = "idle" | "running" | "queued" | "failed";

export interface RefreshStatus {
  state: RefreshState;
  generatedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  mode: "local" | "github" | "reload" | null;
  canRebuild: boolean;
}

interface Job {
  state: Exclude<RefreshState, "idle">;
  mode: "local" | "github";
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
}

const GLOBAL_KEY = "__sportsIntelRefreshJob";

function slot(): { job: Job | null } {
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: { job: Job | null } };
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = { job: null };
  return g[GLOBAL_KEY];
}

function githubToken(): string | undefined {
  const token = process.env.DATA_REFRESH_GITHUB_TOKEN || process.env.GITHUB_DISPATCH_TOKEN;
  return token?.trim() || undefined;
}

function canRunLocal(): boolean {
  return !process.env.VERCEL;
}

function canRebuild(): boolean {
  return canRunLocal() || Boolean(githubToken());
}

export function refreshStatus(): RefreshStatus {
  const job = slot().job;
  const generatedAt = getMeta().generatedAt || null;
  if (!job) {
    return {
      state: "idle",
      generatedAt,
      startedAt: null,
      finishedAt: null,
      error: null,
      mode: null,
      canRebuild: canRebuild(),
    };
  }
  return {
    state: job.state,
    generatedAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error,
    mode: job.mode,
    canRebuild: canRebuild(),
  };
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function requestRefresh(request: Request): Promise<RefreshStatus> {
  if (!sameOrigin(request)) {
    return {
      ...refreshStatus(),
      state: "failed",
      error: "Refresh is only available from this site.",
      mode: null,
    };
  }

  const current = slot().job;
  if (current?.state === "running") return refreshStatus();

  if (canRunLocal()) return startLocal();
  const token = githubToken();
  if (token) return startGithub(token);

  clearDataCache();
  return { ...refreshStatus(), mode: "reload" };
}

function startLocal(): RefreshStatus {
  const startedAt = new Date().toISOString();
  const logDir = path.join(process.cwd(), ".cache");
  mkdirSync(logDir, { recursive: true });
  const log = createWriteStream(path.join(logDir, "refresh.log"), { flags: "w" });
  log.on("error", () => {});
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const child = spawn(npm, ["run", "data:refresh"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("error", () => {});
  child.stderr?.on("error", () => {});
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);

  const job: Job = { state: "running", mode: "local", startedAt, finishedAt: null, error: null };
  slot().job = job;

  let settled = false;
  const finish = (code: number | null, error?: string) => {
    if (settled) return;
    settled = true;
    clearDataCache();
    job.finishedAt = new Date().toISOString();
    if (error || code !== 0) {
      job.state = "failed";
      job.error = error ?? `Data refresh exited with code ${code ?? "unknown"}. See frontend/.cache/refresh.log.`;
    } else {
      slot().job = null;
    }
    log.end();
  };

  child.on("error", (err) => finish(null, err.message));
  child.on("close", (code) => finish(code));
  return refreshStatus();
}

async function startGithub(token: string): Promise<RefreshStatus> {
  const repo = process.env.GITHUB_REPOSITORY || "gtsulaia09/sports-intel-engine";
  const ref = process.env.DATA_REFRESH_REF || "main";
  const startedAt = new Date().toISOString();
  let response: Response;
  try {
    response = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/refresh-data.yml/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "sports-intel-engine",
      },
      body: JSON.stringify({ ref }),
    });
  } catch (err) {
    slot().job = {
      state: "failed",
      mode: "github",
      startedAt,
      finishedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : "Could not reach GitHub.",
    };
    return refreshStatus();
  }

  if (!response.ok) {
    const text = await response.text();
    slot().job = {
      state: "failed",
      mode: "github",
      startedAt,
      finishedAt: new Date().toISOString(),
      error: `GitHub ${response.status}: ${text.slice(0, 180)}`,
    };
    return refreshStatus();
  }

  slot().job = { state: "queued", mode: "github", startedAt, finishedAt: new Date().toISOString(), error: null };
  return refreshStatus();
}
