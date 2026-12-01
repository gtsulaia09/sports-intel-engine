import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-sm backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Badge({
  variant = "default",
  className,
  children,
}: {
  variant?: "default" | "success" | "warning" | "danger" | "info" | "muted";
  className?: string;
  children: React.ReactNode;
}) {
  const styles: Record<string, string> = {
    default: "border-slate-700 bg-slate-800 text-slate-200",
    success: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
    warning: "border-amber-500/30 bg-amber-500/15 text-amber-300",
    danger: "border-rose-500/30 bg-rose-500/15 text-rose-300",
    info: "border-sky-500/30 bg-sky-500/15 text-sky-300",
    muted: "border-slate-800 bg-slate-900 text-slate-400",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger";
  size?: "sm" | "md";
}) {
  const v: Record<string, string> = {
    primary: "bg-sky-500 text-slate-950 hover:bg-sky-400 font-semibold",
    secondary: "bg-slate-800 text-slate-100 hover:bg-slate-700",
    outline: "border border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800/70",
    danger: "border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25",
  };
  const s: Record<string, string> = {
    sm: "h-8 px-3 text-xs",
    md: "h-9 px-4 text-sm",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        v[variant],
        s[size],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function MetricHint({ label, explanation }: { label: string; explanation: string }) {
  return (
    <span className="group relative inline-flex items-center gap-1 border-b border-dotted border-slate-600 cursor-help">
      <span>{label}</span>
      <span className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 hidden w-64 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs font-normal leading-relaxed text-slate-200 shadow-xl group-hover:block">
        {explanation}
      </span>
    </span>
  );
}
