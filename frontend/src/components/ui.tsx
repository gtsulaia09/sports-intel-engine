import React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-sm backdrop-blur-sm", className)}>
      {children}
    </div>
  );
}

const BADGE: Record<string, string> = {
  default: "border-slate-700 bg-slate-800 text-slate-200",
  success: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  warning: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  danger: "border-rose-500/30 bg-rose-500/15 text-rose-300",
  info: "border-sky-500/30 bg-sky-500/15 text-sky-300",
  muted: "border-slate-800 bg-slate-900 text-slate-400",
};

export function Badge({
  variant = "default",
  className,
  children,
}: {
  variant?: keyof typeof BADGE;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium", BADGE[variant], className)}>
      {children}
    </span>
  );
}

export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-400">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "bad" | "neutral" }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div
        className={cn(
          "mt-1.5 text-2xl font-semibold tabular-nums",
          tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : "text-white",
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </Card>
  );
}

export function Hint({ label, explanation }: { label: string; explanation: string }) {
  return (
    <span className="group relative inline-flex cursor-help items-center gap-1 border-b border-dotted border-slate-600">
      <span>{label}</span>
      <span className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 hidden w-64 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-200 shadow-xl group-hover:block">
        {explanation}
      </span>
    </span>
  );
}

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[560px] text-left text-sm">{children}</table>
    </div>
  );
}

export const th = "px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400";
export const td = "px-3 py-2.5 align-middle";
export const tr = "border-t border-slate-800/80 hover:bg-slate-800/30";
