"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  Globe,
  Layers,
  Lock,
  Menu,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "./ui";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: Activity },
  { href: "/sports", label: "Sports Explorer", icon: Globe },
  { href: "/predictions", label: "Predictions", icon: Layers },
  { href: "/models", label: "Model Performance", icon: Cpu },
  { href: "/ledger", label: "Immutable Ledger", icon: Lock },
  { href: "/analytics", label: "Market Analytics", icon: BarChart3 },
  { href: "/admin", label: "Admin Console", icon: ShieldCheck },
];

export interface ViewerDisplay {
  verified: boolean;
  name: string;
  email: string;
  roleLabel: string;
  simulated: boolean;
}

export function AppShell({
  viewer,
  providersLiveCount,
  databaseMode,
  children,
}: {
  viewer: ViewerDisplay;
  providersLiveCount: number;
  databaseMode: "postgres" | "pglite_local_fallback";
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Status Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-900 lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/20 border border-sky-400/30 text-sky-300 font-bold text-sm">
                SI
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight text-white">
                  Sports Intelligence
                </div>
                <div className="text-[11px] text-slate-400">
                  Calibrated Multi-Sport Forecasting & CLV Lab
                </div>
              </div>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={providersLiveCount > 0 ? "success" : "warning"}>
              <Database className="h-3 w-3" />
              {providersLiveCount > 0
                ? `${providersLiveCount} Live Feed Active`
                : "Sample / Free Corpus Mode"}
            </Badge>
            <Badge variant="muted" className="hidden sm:inline-flex">
              DB: {databaseMode === "postgres" ? "Managed Postgres" : "Local PGlite"}
            </Badge>
            {viewer.verified ? (
              <Badge variant={viewer.simulated ? "info" : "success"}>
                {viewer.name || viewer.email || "Signed In"} · {viewer.roleLabel}
                {viewer.simulated ? " (Dev Preview)" : ""}
              </Badge>
            ) : (
              <Badge variant="danger">Signed Out</Badge>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
        {/* Desktop Sidebar */}
        <aside className="hidden w-56 shrink-0 lg:block">
          <nav className="sticky top-20 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                      : "text-slate-400 hover:bg-slate-900 hover:text-slate-100",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs text-slate-400">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-200">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                Zero-Leakage Standard
              </div>
              <p className="leading-relaxed">
                All predictions separate <code className="text-sky-300">odds_free</code> from{" "}
                <code className="text-sky-300">market_aware</code> and verify{" "}
                <code className="text-emerald-300">locked_at &le; kickoff</code>.
              </p>
            </div>
          </nav>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm lg:hidden">
            <div className="h-full w-64 border-r border-slate-800 bg-slate-950 p-4">
              <div className="mb-4 flex items-center justify-between">
                <span className="font-semibold text-white">Navigation</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium",
                        active
                          ? "bg-sky-500/15 text-sky-300"
                          : "text-slate-300 hover:bg-slate-900",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="min-w-0 flex-1 space-y-6">
          {providersLiveCount === 0 && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <strong>Sample &amp; Public Corpus Baseline:</strong> External keyed APIs (
              <code>ODDS_API_KEY</code>, <code>FOOTBALL_API_KEY</code>) are not configured, so
              schedules, injuries, and Pinnacle open/close benchmarks run on deterministic seeded
              multi-sport sample data. Interactive quant calculators and immutable SHA-256 database
              locks execute live.
            </div>
          )}

          {children}

          <footer className="border-t border-slate-800/80 pt-5 pb-8 text-xs text-slate-500">
            <p>
              <strong>Analytical Disclaimer:</strong> Sports Intelligence is a statistical forecasting
              and market-efficiency evaluation platform. Probabilities, calibration curves, and CLV
              metrics are empirical research outputs—not financial or wagering advice.
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
