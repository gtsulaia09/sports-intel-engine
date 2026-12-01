import { CalibrationChart } from "@/components/CalibrationChart";
import { Badge, Card } from "@/components/ui";

export const dynamic = "force-dynamic";

const MARKET_BENCHMARKS = [
  {
    sport: "Football (15 Leagues)",
    modelRpsOrBrier: "0.2009 RPS (Fitted Ensemble)",
    pinnacleClose: "0.1981 RPS",
    clvSummary: "-0.39% to -0.97% CLV (Positive Control: +5.14% ROI)",
    status: "Market Close Leads",
  },
  {
    sport: "NBA (T-60 Frozen)",
    modelRpsOrBrier: "0.2033 Brier (T-60 Injury + Elo)",
    pinnacleClose: "0.1948 Brier",
    clvSummary: "Pooled -0.0044 Brier gain from T-60 PDFs (95% CI [-0.0075, -0.0012])",
    status: "Strong Injury Signal",
  },
  {
    sport: "EuroLeague / EuroCup",
    modelRpsOrBrier: "0.2165 Brier (6-Feat LogReg)",
    pinnacleClose: "0.2098 Brier",
    clvSummary: "Ridge totals MAE 13.52 pts; beats untuned XGBoost (0.2258)",
    status: "Linear Champion",
  },
  {
    sport: "ATP & WTA Tennis",
    modelRpsOrBrier: "0.5825 Log Loss (ATP) / 0.6041 (WTA)",
    pinnacleClose: "b_model = -0.141 encompassing",
    clvSummary: "Two-perspective symmetry_gap < 0.10 & Shin de-vigged",
    status: "Symmetric & Calibrated",
  },
];

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Market Efficiency &amp; Calibration Analytics
        </h1>
        <p className="text-sm text-slate-400">
          Honest benchmark comparisons against Pinnacle opening and closing lines using Shin 2-way and multiplicative 3-way de-vigging, selection-conditional ECE, and positive-control verification.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <CalibrationChart />

        <Card className="space-y-4">
          <h3 className="text-sm font-semibold text-white">
            Why We Track Encompassing Regression &amp; Positive Controls
          </h3>
          <div className="space-y-2.5 text-xs leading-relaxed text-slate-300">
            <p>
              <strong>1. Adverse Selection in Naive +EV Filtering:</strong> Aggregate ECE can look near-zero (<code>0.0082</code>) while ECE on filtered +EV longshots jumps to <code>0.0785</code>, producing negative betting ROI even on well-ranked models.
            </p>
            <p>
              <strong>2. Positive Control Sanity Check:</strong> Feeding de-vigged Pinnacle closing lines against opening odds yields <code>+5.14%</code> ROI across 687 value bets, verifying our de-vig &amp; evaluation pipeline detects real closing edge.
            </p>
            <p>
              <strong>3. Encompassing Test:</strong> Running <code>outcome ~ b_close * logit(close) + b_model * logit(model)</code> proves whether our model adds genuine incremental information beyond Pinnacle&apos;s closing price.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="success">Positive Control Verified (+5.14%)</Badge>
            <Badge variant="info">Shin Bisection Active</Badge>
            <Badge variant="warning">Selection-Conditional ECE Guard On</Badge>
          </div>
        </Card>
      </div>

      <Card className="overflow-x-auto">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Cross-Sport Walk-Forward Benchmark vs. Closing Market
        </h3>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-3">Sport Scope</th>
              <th className="py-2 pr-3">Platform Champion</th>
              <th className="py-2 pr-3">Closing Benchmark</th>
              <th className="py-2 pr-3">Empirical Finding</th>
              <th className="py-2 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {MARKET_BENCHMARKS.map((row) => (
              <tr key={row.sport}>
                <td className="py-3 pr-3 font-semibold text-white">{row.sport}</td>
                <td className="py-3 pr-3 text-sky-300">{row.modelRpsOrBrier}</td>
                <td className="py-3 pr-3 text-slate-300">{row.pinnacleClose}</td>
                <td className="py-3 pr-3 text-slate-400">{row.clvSummary}</td>
                <td className="py-3 text-right">
                  <Badge variant="default">{row.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
