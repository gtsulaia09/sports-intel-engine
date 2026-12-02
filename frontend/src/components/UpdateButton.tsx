"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type Phase = "idle" | "running" | "queued" | "failed";

interface RefreshStatus {
  state: Phase;
  error: string | null;
  canRebuild: boolean;
}

export function UpdateButton() {
  const { t } = useI18n();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [canRebuild, setCanRebuild] = useState(true);

  useEffect(() => {
    let stop = false;
    void fetch("/api/v1/refresh", { cache: "no-store" })
      .then((res) => res.json())
      .then((body: RefreshStatus) => {
        if (stop) return;
        setCanRebuild(body.canRebuild);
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
    if (phase !== "running") return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/v1/refresh", { cache: "no-store" });
        const body = (await res.json()) as RefreshStatus;
        if (stop) return;
        setCanRebuild(body.canRebuild);
        if (body.state === "running") return;
        if (body.state === "failed") {
          setPhase("failed");
          setError(body.error);
          return;
        }
        setPhase("idle");
        setError(null);
        router.refresh();
      } catch {
        if (stop) return;
        setPhase("failed");
        setError(null);
      }
    };
    const id = window.setInterval(() => void tick(), 2000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [phase, router]);

  useEffect(() => {
    if (phase !== "queued") return;
    const id = window.setTimeout(() => setPhase("idle"), 4000);
    return () => window.clearTimeout(id);
  }, [phase]);

  async function onClick() {
    if (phase === "running") return;
    setPhase("running");
    setError(null);
    try {
      const res = await fetch("/api/v1/refresh", { method: "POST" });
      const body = (await res.json()) as RefreshStatus;
      setCanRebuild(body.canRebuild);
      if (body.state === "failed") {
        setPhase("failed");
        setError(body.error);
        return;
      }
      if (body.state === "queued") {
        setPhase("queued");
        router.refresh();
        return;
      }
      if (body.state === "running") {
        setPhase("running");
        return;
      }
      setPhase("idle");
      router.refresh();
    } catch {
      setPhase("failed");
      setError(null);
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

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={phase === "running"}
      aria-live="polite"
      aria-busy={phase === "running"}
      aria-label={label}
      title={error ?? (canRebuild ? t("shell.updateHint") : t("shell.updateReloadHint"))}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 transition-colors hover:border-sky-500/40 hover:bg-slate-800 hover:text-white disabled:cursor-wait disabled:opacity-70",
        phase === "failed" && "border-rose-500/40 text-rose-300 hover:border-rose-400/60",
      )}
    >
      <RefreshCw className={cn("h-3.5 w-3.5", phase === "running" ? "animate-spin text-sky-300" : "text-slate-400")} aria-hidden />
      <span>{label}</span>
    </button>
  );
}
