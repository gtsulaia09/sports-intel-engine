"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Cpu, Database, Flag, Layers, Lock, Menu, ShieldCheck, Trophy, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages/en";
import { cn } from "@/lib/utils";
import { Badge } from "./ui";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { UpdateButton } from "./UpdateButton";

const NAV: Array<{ href: string; key: MessageKey; icon: React.ComponentType<{ className?: string }> }> = [
  { href: "/", key: "nav.dashboard", icon: Activity },
  { href: "/predictions", key: "nav.predictions", icon: Layers },
  { href: "/markets", key: "nav.markets", icon: Flag },
  { href: "/ratings", key: "nav.ratings", icon: Trophy },
  { href: "/models", key: "nav.models", icon: Cpu },
  { href: "/ledger", key: "nav.ledger", icon: Lock },
  { href: "/data", key: "nav.data", icon: Database },
];

export function AppShell({ updatedLabel, children }: { updatedLabel: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  const links = (onClick?: () => void) =>
    NAV.map((item) => {
      const Icon = item.icon;
      const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onClick}
          className={cn(
            "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
            active
              ? "border-sky-500/30 bg-sky-500/15 text-sky-300"
              : "border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-100",
          )}
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{t(item.key)}</span>
        </Link>
      );
    });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(!open)}
              className="rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-900 lg:hidden"
              aria-label={t("nav.toggle")}
            >
              {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-400/30 bg-sky-500/20 text-sm font-bold text-sky-300">
                SI
              </div>
              <div className="leading-tight">
                <div className="text-sm font-semibold tracking-tight text-white">{t("app.name")}</div>
                <div className="hidden text-[11px] text-slate-400 sm:block">{t("app.tagline")}</div>
              </div>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Badge variant="success" className="hidden md:inline-flex">
                <Database className="h-3 w-3" />
                {updatedLabel}
              </Badge>
              <UpdateButton />
            </div>
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-56 shrink-0 lg:block">
          <nav className="sticky top-20 space-y-1">
            {links()}
            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs text-slate-400">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {t("shell.standard.title")}
              </div>
              <p className="leading-relaxed">{t("shell.standard.body")}</p>
            </div>
          </nav>
        </aside>

        {open && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)}>
            <div className="h-full w-64 border-r border-slate-800 bg-slate-950 p-4" onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between">
                <span className="font-semibold text-white">{t("nav.menu")}</span>
                <button type="button" onClick={() => setOpen(false)} className="rounded-md p-1 text-slate-400 hover:text-white" aria-label={t("nav.close")}>
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="space-y-1">{links(() => setOpen(false))}</nav>
            </div>
          </div>
        )}

        <main className="min-w-0 flex-1 space-y-6">
          {children}
          <footer className="border-t border-slate-800/80 pb-8 pt-5 text-xs leading-relaxed text-slate-500">
            <p>
              <strong className="text-slate-400">{t("footer.disclaimer.title")}</strong> {t("footer.disclaimer.body")}
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
