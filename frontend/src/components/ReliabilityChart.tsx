import { Card } from "@/components/ui";
import type { ReliabilityBin } from "@/lib/data/types";

export interface ReliabilitySeries {
  label: string;
  color: string;
  bins: ReliabilityBin[];
}

export function ReliabilityChart({
  title,
  caption,
  xLabel,
  yLabel,
  series,
}: {
  title: string;
  caption: string;
  xLabel: string;
  yLabel: string;
  series: ReliabilitySeries[];
}) {
  const width = 420;
  const height = 280;
  const pad = 40;
  const px = (v: number) => pad + v * (width - 2 * pad);
  const py = (v: number) => height - pad - v * (height - 2 * pad);
  return (
    <Card>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="mb-2 text-xs text-slate-400">{caption}</p>
      <div className="mb-2 flex flex-wrap gap-3 text-[11px]">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5 text-slate-300">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-xl overflow-visible" role="img" aria-label={title}>
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick}>
            <line x1={pad} y1={py(tick)} x2={width - pad} y2={py(tick)} stroke="#1e293b" />
            <text x={pad - 8} y={py(tick) + 3} textAnchor="end" className="fill-slate-500 text-[10px]">
              {tick * 100}%
            </text>
            <text x={px(tick)} y={height - pad + 14} textAnchor="middle" className="fill-slate-500 text-[10px]">
              {tick * 100}%
            </text>
          </g>
        ))}
        <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(1)} stroke="#475569" strokeDasharray="4 4" strokeWidth={1.5} />
        {series.map((s) => {
          const pts = s.bins.filter((b) => b.n > 0);
          const d = pts.map((b, i) => `${i === 0 ? "M" : "L"} ${px(b.meanPredicted).toFixed(1)} ${py(b.observedFrequency).toFixed(1)}`).join(" ");
          const maxN = Math.max(1, ...pts.map((b) => b.n));
          return (
            <g key={s.label}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} opacity={0.9} />
              {pts.map((b) => (
                <circle key={b.lo} cx={px(b.meanPredicted)} cy={py(b.observedFrequency)} r={2.5 + 4 * Math.sqrt(b.n / maxN)} fill={s.color} fillOpacity={0.55} />
              ))}
            </g>
          );
        })}
        <text x={width / 2} y={height - 6} textAnchor="middle" className="fill-slate-500 text-[10px]">
          {xLabel}
        </text>
        <text x={10} y={height / 2} textAnchor="middle" transform={`rotate(-90 10 ${height / 2})`} className="fill-slate-500 text-[10px]">
          {yLabel}
        </text>
      </svg>
    </Card>
  );
}
