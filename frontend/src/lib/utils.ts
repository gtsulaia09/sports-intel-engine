import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

export function numFmt(v: number | null | undefined, digits = 4): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toFixed(digits);
}

export function fairOdds(p: number | null | undefined): string {
  if (!p || p <= 0.001) return "—";
  return (1 / p).toFixed(2);
}

export function sportLabel(sportId: string): string {
  const map: Record<string, string> = {
    football: "Football",
    nba: "NBA",
    euroleague: "EuroLeague",
    atp: "ATP Tennis",
    wta: "WTA Tennis",
    mlb: "MLB (Plugin)",
    volleyball_mma: "Volleyball / MMA",
  };
  return map[sportId] ?? sportId.toUpperCase();
}
