import { spawn, type ChildProcess } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { clearDataCache, getMeta } from "./store";

export type RefreshState = "idle" | "running" | "queued" | "failed";

export interface RefreshStatus {
  state: RefreshState;
  generatedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  mode: "local" | "github" | null;
  canRebuild: boolean;
  workflowUrl: string | null;
}

interface Job {
  state: Exclude<RefreshState, "idle">;
  mode: "local" | "github";
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  workflowUrl: string | null;
}

const GLOBAL_KEY = "__sportsIntelRefreshJob";
const GITHUB_DISPATCH_GRACE_MS = 30_000;

function slot(): { job: Job | null } {
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: { job: Job | null } };
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = { job: null };
  return g[GLOBAL_KEY];
}

function githubToken(): string | undefined {
  const token = process.env.DATA_REFRESH_GITHUB_TOKEN || process.env.GITHUB_DISPATCH_TOKEN;
  return token?.trim() || undefined;
}

function githubRepo(): string {
  return process.env.GITHUB_REPOSITORY || "gtsulaia09/sports-intel-engine";
}

function workflowPageUrl(): string {
  return `https://github.com/${githubRepo()}/actions/workflows/refresh-data.yml`;
}

function canRunLocal(): boolean {
  return !process.env.VERCEL;
}

function canRebuild(): boolean {
  return canRunLocal() || Boolean(githubToken());
}

interface GithubWorkflowRun {
  status?: string;
  conclusion?: string | null;
  html_url?: string;
  created_at?: string;
  updated_at?: string;
}

async function fetchActiveGithubRun(): Promise<{
  state: "queued" | "running";
  startedAt: string | null;
  workflowUrl: string;
} | null> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "sports-intel-engine",
  };
  const token = githubToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(
      `https://api.github.com/repos/${githubRepo()}/actions/workflows/refresh-data.yml/runs?per_page=1`,
      {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { workflow_runs?: GithubWorkflowRun[] };
    const latest = data.workflow_runs?.[0];
    if (!latest?.status) return null;
    const url = latest.html_url || workflowPageUrl();
    if (latest.status === "in_progress") {
      return { state: "running", startedAt: latest.created_at ?? null, workflowUrl: url };
    }
    if (
      latest.status === "queued" ||
      latest.status === "waiting" ||
      latest.status === "requested" ||
      latest.status === "pending"
    ) {
      return { state: "queued", startedAt: latest.created_at ?? null, workflowUrl: url };
    }
    return null;
  } catch {
    return null;
  }
}

function localStatus(): RefreshStatus {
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
      workflowUrl: canRunLocal() ? null : workflowPageUrl(),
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
    workflowUrl: job.workflowUrl,
  };
}

export async function refreshStatus(): Promise<RefreshStatus> {
  if (canRunLocal()) return localStatus();

  const generatedAt = getMeta().generatedAt || null;
  const job = slot().job;
  if (job?.state === "failed") return localStatus();

  const activeRun = await fetchActiveGithubRun();
  if (activeRun) {
    return {
      state: activeRun.state,
      generatedAt,
      startedAt: activeRun.startedAt,
      finishedAt: null,
      error: null,
      mode: "github",
      canRebuild: canRebuild(),
      workflowUrl: activeRun.workflowUrl,
    };
  }

  if (job?.mode === "github" && job.state === "queued") {
    const elapsed = Date.now() - Date.parse(job.startedAt);
    if (!Number.isNaN(elapsed) && elapsed < GITHUB_DISPATCH_GRACE_MS) {
      return localStatus();
    }
    slot().job = null;
  }

  return localStatus();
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
      ...(await refreshStatus()),
      state: "failed",
      error: "Refresh is only available from this site.",
      mode: null,
    };
  }

  const current = await refreshStatus();
  if (current.state === "running" || current.state === "queued") return current;

  if (canRunLocal()) return startLocal();
  const token = githubToken();
  if (token) return startGithub(token);

  return {
    state: "failed",
    generatedAt: getMeta().generatedAt || null,
    startedAt: null,
    finishedAt: new Date().toISOString(),
    error:
      "DATA_REFRESH_GITHUB_TOKEN is not set on Vercel. Add a GitHub token with Actions (write) permission in Vercel Environment Variables and redeploy, or run the refresh-data workflow in GitHub Actions.",
    mode: null,
    canRebuild: false,
    workflowUrl: workflowPageUrl(),
  };
}

function spawnPipeline(): ChildProcess {
  const tsxCli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
  if (existsSync(tsxCli)) {
    return spawn(process.execPath, [tsxCli, "scripts/pipeline/run.ts"], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
  }
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  return spawn(npm, ["run", "data:refresh"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
}

function startLocal(): RefreshStatus {
  const startedAt = new Date().toISOString();
  const logDir = path.join(process.cwd(), ".cache");
  mkdirSync(logDir, { recursive: true });
  const log = createWriteStream(path.join(logDir, "refresh.log"), { flags: "w" });
  log.on("error", () => {});

  let child: ChildProcess;
  try {
    child = spawnPipeline();
  } catch (err) {
    log.end();
    slot().job = {
      state: "failed",
      mode: "local",
      startedAt,
      finishedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : "Could not start data refresh.",
      workflowUrl: null,
    };
    return localStatus();
  }

  child.stdout?.on("error", () => {});
  child.stderr?.on("error", () => {});
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);

  const job: Job = {
    state: "running",
    mode: "local",
    startedAt,
    finishedAt: null,
    error: null,
    workflowUrl: null,
  };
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
  return localStatus();
}

async function startGithub(token: string): Promise<RefreshStatus> {
  const repo = githubRepo();
  const ref = process.env.DATA_REFRESH_REF || "main";
  const url = workflowPageUrl();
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
      workflowUrl: url,
    };
    return localStatus();
  }

  if (!response.ok) {
    const text = await response.text();
    slot().job = {
      state: "failed",
      mode: "github",
      startedAt,
      finishedAt: new Date().toISOString(),
      error: `GitHub ${response.status}: ${text.slice(0, 180)}`,
      workflowUrl: url,
    };
    return localStatus();
  }

  slot().job = {
    state: "queued",
    mode: "github",
    startedAt,
    finishedAt: null,
    error: null,
    workflowUrl: url,
  };
  return localStatus();
}
