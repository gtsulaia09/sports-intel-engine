"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, RefreshCw, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type Phase = "idle" | "running" | "queued" | "failed";

interface RefreshStatus {
  state: Phase;
  error: string | null;
  mode: "local" | "github" | null;
  canRebuild: boolean;
  workflowUrl: string | null;
}

export function UpdateButton() {
  const { t } = useI18n();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<"local" | "github" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canRebuild, setCanRebuild] = useState(true);
  const [workflowUrl, setWorkflowUrl] = useState<string | null>(null);
  const [showNotice, setShowNotice] = useState(false);

  useEffect(() => {
    let stop = false;
    void fetch("/api/v1/refresh", { cache: "no-store" })
      .then((res) => res.json())
      .then((body: RefreshStatus) => {
        if (stop) return;
        setCanRebuild(body.canRebuild);
        setMode(body.mode);
        setWorkflowUrl(body.workflowUrl);
        if (body.state === "running" || body.state === "queued" || body.state === "failed") {
          setPhase(body.state);
          setError(body.error);
        }
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, []);

  useEffect(() => {
    const active = phase === "running" || (phase === "queued" && mode === "github");
    if (!active) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/v1/refresh", { cache: "no-store" });
        const body = (await res.json()) as RefreshStatus;
        if (stop) return;
        setCanRebuild(body.canRebuild);
        setMode(body.mode);
        setWorkflowUrl(body.workflowUrl);
        if (body.state === "running" || body.state === "queued") {
          setPhase(body.state);
          return;
        }
        if (body.state === "failed") {
          setPhase("failed");
          setError(body.error);
          setShowNotice(true);
          return;
        }
        setPhase("idle");
        setError(null);
        setShowNotice(false);
        router.refresh();
      } catch {
        if (stop) return;
        setPhase("failed");
        setError(null);
      }
    };
    const intervalMs = mode === "github" ? 10_000 : 2000;
    const id = window.setInterval(() => void tick(), intervalMs);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [phase, mode, router]);

  async function onClick() {
    if (phase === "running" || phase === "queued") return;
    setPhase("running");
    setError(null);
    setShowNotice(false);
    try {
      const res = await fetch("/api/v1/refresh", { method: "POST" });
      const body = (await res.json()) as RefreshStatus;
      setCanRebuild(body.canRebuild);
      setMode(body.mode);
      setWorkflowUrl(body.workflowUrl);
      if (body.state === "failed") {
        setPhase("failed");
        setError(body.error);
        setShowNotice(true);
        return;
      }
      if (body.state === "queued") {
        setPhase("queued");
        setShowNotice(true);
        return;
      }
      if (body.state === "running") {
        setPhase("running");
        if (body.mode === "github") setShowNotice(true);
        return;
      }
      setPhase("idle");
      router.refresh();
    } catch {
      setPhase("failed");
      setError(null);
      setShowNotice(true);
    }
  }

  const label =
    phase === "running"
      ? t("shell.updating")
      : phase === "queued"
        ? t("shell.updateQueued")
        : phase === "failed"
          ? t("shell.updateFailed")
          : t("shell.update");

  const busy = phase === "running" || phase === "queued";
  const noticeText =
    phase === "failed"
      ? error
      : (phase === "queued" || phase === "running") && mode === "github"
        ? t("shell.updateGithubQueued")
        : null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={busy}
        aria-live="polite"
        aria-busy={busy}
        aria-label={label}
        title={error ?? (canRebuild ? t("shell.updateHint") : t("shell.updateReloadHint"))}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 transition-colors hover:border-sky-500/40 hover:bg-slate-800 hover:text-white disabled:cursor-wait disabled:opacity-70",
          phase === "failed" && "border-rose-500/40 text-rose-300 hover:border-rose-400/60",
        )}
      >
        <RefreshCw className={cn("h-3.5 w-3.5", busy ? "animate-spin text-sky-300" : "text-slate-400")} aria-hidden />
        <span>{label}</span>
      </button>

      {showNotice && noticeText && (
        <div
          role={phase === "failed" ? "alert" : "status"}
          className={cn(
            "absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border bg-slate-950/95 p-3 text-xs leading-relaxed shadow-xl backdrop-blur-md",
            phase === "failed"
              ? "border-rose-500/40 text-rose-200"
              : "border-sky-500/30 text-slate-200",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <p>{noticeText}</p>
            <button
              type="button"
              onClick={() => setShowNotice(false)}
              aria-label={t("shell.updateDismiss")}
              className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {workflowUrl && (
            <a
              href={workflowUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 font-medium text-sky-300 hover:text-sky-200 hover:underline"
            >
              <span>{t("shell.updateViewRun")}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
