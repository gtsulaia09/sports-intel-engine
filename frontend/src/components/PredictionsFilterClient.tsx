"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, Search } from "lucide-react";
import type { EventWithMeta } from "@/lib/queries";
import { fairOdds, pct, sportLabel } from "@/lib/utils";
import { Badge, Card } from "./ui";

export function PredictionsFilterClient({ events }: { events: EventWithMeta[] }) {
  const [sport, setSport] = useState("all");
  const [featureMode, setFeatureMode] = useState<"odds_free" | "market_aware">("odds_free");
  const [statusFilter, setStatusFilter] = useState<"all" | "scheduled" | "finished">("scheduled");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    return events.filter((e) => {
      if (sport !== "all" && e.sport_id !== sport) return false;
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${e.home_name} ${e.away_name} ${e.competition_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, sport, statusFilter, query]);

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search team, player, or league..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          value={sport}
          onChange={(e) => setSport(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-200"
        >
          <option value="all">All Sports</option>
          <option value="football">Football / Soccer</option>
          <option value="nba">NBA</option>
          <option value="euroleague">EuroLeague</option>
          <option value="atp">ATP Tennis</option>
          <option value="wta">WTA Tennis</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "all" | "scheduled" | "finished")}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-200"
        >
          <option value="scheduled">Upcoming Slate</option>
          <option value="finished">Settled Fixtures</option>
          <option value="all">All Events</option>
        </select>

        <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setFeatureMode("odds_free")}
            className={`rounded-md px-2.5 py-1 font-medium ${
              featureMode === "odds_free" ? "bg-sky-500 text-slate-950" : "text-slate-300"
            }`}
          >
            Odds-Free
          </button>
          <button
            type="button"
            onClick={() => setFeatureMode("market_aware")}
            className={`rounded-md px-2.5 py-1 font-medium ${
              featureMode === "market_aware" ? "bg-sky-500 text-slate-950" : "text-slate-300"
            }`}
          >
            Market-Aware
          </button>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="py-12 text-center text-sm text-slate-400">
          No fixtures match your current sport or search filter.
        </Card>
      ) : (
        <div className="grid gap-4">
          {filtered.map((ev) => {
            const f = ev.sport_features_json as Record<string, unknown>;
            const comp = (f.computed ?? {}) as Record<string, number>;
            const mkt = (f.market_aware_probs ?? {}) as Record<string, number>;
            const pHome =
              featureMode === "market_aware" && mkt.home !== undefined
                ? mkt.home
                : Number(comp.pHome ?? comp.pSymmetricA ?? 0.5);
            const pAway =
              featureMode === "market_aware" && mkt.away !== undefined
                ? mkt.away
                : Number(comp.pAway ?? comp.pSymmetricB ?? 0.5);
            const delta = pHome - ev.devig_open.home;

            return (
              <Card key={ev.id} className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info">{sportLabel(ev.sport_id)}</Badge>
                    <span className="text-xs text-slate-400">{ev.competition_name}</span>
                    <Badge variant={ev.quality_status === "healthy" ? "success" : "warning"}>
                      Quality {ev.quality_score}/100
                    </Badge>
                    {ev.lock_id && (
                      <Badge variant="success">
                        <Lock className="h-3 w-3" /> SHA-256 Locked
                      </Badge>
                    )}
                  </div>
                  <div className="text-base font-semibold text-white">
                    {ev.home_name} <span className="text-slate-500">vs</span> {ev.away_name}
                  </div>
                  <div className="text-xs text-slate-400">
                    {ev.venue_context} · Scheduled {new Date(ev.scheduled_start_utc).toUTCString()}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right">
                    <div className="text-xs text-slate-400">Model ({featureMode})</div>
                    <div className="text-sm font-semibold text-white">
                      {pct(pHome)} {ev.sport_id === "football" ? `/ ${pct(comp.pDraw)} ` : ""}/ {pct(pAway)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Open De-Vig: {pct(ev.devig_open.home)} · Fair {fairOdds(pHome)}
                    </div>
                  </div>
                  <Badge variant={Math.abs(delta) > 0.025 ? "warning" : "muted"}>
                    Edge {delta >= 0 ? "+" : ""}
                    {pct(delta)}
                  </Badge>
                  <Link
                    href={`/events/${ev.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    Inspect <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
