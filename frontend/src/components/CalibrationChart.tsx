import React from "react";
import { Card } from "./ui";

const OVERALL_POINTS = [
  { x: 0.1, y: 0.104 },
  { x: 0.25, y: 0.244 },
  { x: 0.4, y: 0.396 },
  { x: 0.55, y: 0.558 },
  { x: 0.7, y: 0.692 },
  { x: 0.85, y: 0.841 },
];

const EV_SUBSET_POINTS = [
  { x: 0.1, y: 0.052 },
  { x: 0.25, y: 0.175 },
  { x: 0.4, y: 0.325 },
  { x: 0.55, y: 0.495 },
  { x: 0.7, y: 0.652 },
  { x: 0.85, y: 0.82 },
];

export function CalibrationChart() {
  const width = 420;
  const height = 250;
  const pad = 34;
  const px = (v: number) => pad + v * (width - 2 * pad);
  const py = (v: number) => height - pad - v * (height - 2 * pad);

  const toPath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"} ${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join(" ");

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Reliability Diagram: Overall vs. Selection-Conditional (+EV) ECE
          </h3>
          <p className="text-xs text-slate-400">
            Demonstrates why filtering on +EV longshots causes adverse selection when calibration degrades in the tails.
          </p>
        </div>
        <div className="flex gap-3 text-[11px]">
          <span className="flex items-center gap-1.5 text-sky-300">
            <span className="h-2 w-2 rounded-full bg-sky-400" /> Overall (ECE 0.0082)
          </span>
          <span className="flex items-center gap-1.5 text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> +EV Subset (ECE 0.0415–0.0785)
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-xl overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick}>
            <line
              x1={pad}
              y1={py(tick)}
              x2={width - pad}
              y2={py(tick)}
              stroke="#1e293b"
              strokeWidth={1}
            />
            <text x={pad - 8} y={py(tick) + 3} textAnchor="end" className="fill-slate-500 text-[10px]">
              {(tick * 100).toFixed(0)}%
            </text>
            <text x={px(tick)} y={height - pad + 14} textAnchor="middle" className="fill-slate-500 text-[10px]">
              {(tick * 100).toFixed(0)}%
            </text>
          </g>
        ))}

        {/* Perfect calibration diagonal */}
        <line
          x1={px(0)}
          y1={py(0)}
          x2={px(1)}
          y2={py(1)}
          stroke="#475569"
          strokeDasharray="4 4"
          strokeWidth={1.5}
        />

        <path d={toPath(OVERALL_POINTS)} fill="none" stroke="#38bdf8" strokeWidth={2.5} />
        <path d={toPath(EV_SUBSET_POINTS)} fill="none" stroke="#fbbf24" strokeWidth={2.5} />

        {OVERALL_POINTS.map((p) => (
          <circle key={`o-${p.x}`} cx={px(p.x)} cy={py(p.y)} r={3.5} fill="#38bdf8" />
        ))}
        {EV_SUBSET_POINTS.map((p) => (
          <circle key={`e-${p.x}`} cx={px(p.x)} cy={py(p.y)} r={3.5} fill="#fbbf24" />
        ))}
      </svg>
    </Card>
  );
}
