"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Card } from "@/components/ui";
import { ProbBar } from "@/components/ProbBar";
import { useI18n } from "@/lib/i18n/client";
import { formatPct, formatSigned } from "@/lib/i18n/format";
import type { SportId } from "@/lib/data/types";

const LN10_400 = Math.LN10 / 400;
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

interface Props {
  sport: SportId;
  home: string;
  away: string;
  ratingHome: number;
  ratingAway: number;
  eloProbs: number[];
  eloParams: Record<string, number>;
  labels: string[];
}

/** Re-prices the Elo component only; the Poisson and logistic parts need full re-fits and are not simulated. */
export function WhatIfPanel({ sport, home, away, ratingHome, ratingAway, eloProbs, eloParams, labels }: Props) {
  const { t, locale } = useI18n();
  const [dh, setDh] = useState(0);
  const [da, setDa] = useState(0);

  const diff = ratingHome + dh - (ratingAway + da);
  let probs: number[];
  if (sport === "football") {
    const d = (diff + eloParams.hfa) * LN10_400 * eloParams.scale;
    const ph = sigmoid(d - eloParams.draw);
    const pa = sigmoid(-d - eloParams.draw);
    probs = [ph, Math.max(0.02, 1 - ph - pa), pa];
    const sum = probs[0] + probs[1] + probs[2];
    probs = probs.map((p) => p / sum);
  } else {
    const p0 = Math.min(0.99, Math.max(0.01, eloProbs[0]));
    const effectiveHfa = Math.log(p0 / (1 - p0)) / LN10_400 - (ratingHome - ratingAway);
    const p = sigmoid((diff + effectiveHfa) * LN10_400);
    probs = [p, 1 - p];
  }

  const slider = (value: number, set: (v: number) => void, label: string) => (
    <label className="block">
      <div className="mb-1 flex justify-between text-xs text-slate-400">
        <span>{label}</span>
        <span className="tabular-nums text-slate-200">{formatSigned(value, locale, 0)}</span>
      </div>
      <input
        type="range"
        min={-200}
        max={200}
        step={10}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        className="w-full accent-sky-500"
      />
    </label>
  );

  return (
    <Card>
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-base font-semibold text-white">{t("whatif.title")}</h3>
        <button
          type="button"
          onClick={() => {
            setDh(0);
            setDa(0);
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
        >
          <RotateCcw className="h-3 w-3" /> {t("action.reset")}
        </button>
      </div>
      <p className="mb-4 text-sm text-slate-400">{t("whatif.body")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {slider(dh, setDh, t("whatif.adjust", { team: home }))}
        {slider(da, setDa, t("whatif.adjust", { team: away }))}
      </div>
      <div className="mt-5">
        <ProbBar probs={probs} />
        <div className="mt-2 grid gap-1 text-sm" style={{ gridTemplateColumns: `repeat(${probs.length}, minmax(0, 1fr))` }}>
          {probs.map((p, i) => (
            <div key={i} className="tabular-nums">
              <div className="text-xs text-slate-500">{labels[i]}</div>
              <span className="font-semibold text-white">{formatPct(p, locale)}</span>{" "}
              <span className="text-xs text-slate-500">
                ({formatSigned((p - eloProbs[i]) * 100, locale, 1)} {t("unit.pp")})
              </span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
