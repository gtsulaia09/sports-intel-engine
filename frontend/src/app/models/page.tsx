import { ModelPromoteButton } from "@/components/ModelPromoteButton";
import { Badge, Card, MetricHint } from "@/components/ui";
import { getModels } from "@/lib/queries";
import { numFmt, sportLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

const REJECTED_EXPERIMENTS = [
  {
    sport: "NBA",
    hypothesis: "Timezone Travel, Kalman Variance, Playoff K & Preseason Roster Prior",
    evidence: "Failed paired-bootstrap 95% CI gates in filippos34/reports/experiments.md",
  },
  {
    sport: "NBA",
    hypothesis: "Forced Platt Scaling on CatBoost / LightGBM",
    evidence: "Worsened ECE from 0.0417 to 0.0646 (galcesana showdown); calibrator 'none' competes equally.",
  },
  {
    sport: "EuroLeague",
    hypothesis: "Untuned Deep XGBoost on ~4k EuroLeague/EuroCup Corpus",
    evidence: "Overfit (0.2258 Brier) vs 6-feature Logistic (0.2165 Brier) & Ridge totals (MAE 13.52).",
  },
  {
    sport: "Football",
    hypothesis: "Diagonal-Inflated Poisson + Squad Market Value (Tournament)",
    evidence: "Failed World Cup calibration gate (ECE 0.1074 in Kevinbeltran123).",
  },
];

export default async function ModelsPage() {
  const models = await getModels();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Model Performance &amp; Validation Registry
        </h1>
        <p className="text-sm text-slate-400">
          Models are ranked strictly on chronological walk-forward proper scoring rules (RPS, Brier, Log Loss) with validation-selected calibration (including <code>none</code>).
        </p>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-3">Sport</th>
              <th className="py-2 pr-3">Model Family</th>
              <th className="py-2 pr-3">Mode</th>
              <th className="py-2 pr-3">Calibrator</th>
              <th className="py-2 pr-3">Brier</th>
              <th className="py-2 pr-3">Log Loss</th>
              <th className="py-2 pr-3">
                <MetricHint
                  label="ECE (All / +EV)"
                  explanation="Expected Calibration Error across all matches vs. the +EV selected subset to catch longshot tail miscalibration."
                />
              </th>
              <th className="py-2 text-right">Champion</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {models.map((m) => (
              <tr key={m.id}>
                <td className="py-3 pr-3">
                  <Badge variant="info">{sportLabel(m.sport_id)}</Badge>
                </td>
                <td className="py-3 pr-3">
                  <div className="font-semibold text-white">{m.model_family}</div>
                  <div className="text-[11px] text-slate-400">
                    {m.competition_scope} · {m.version_tag}
                  </div>
                </td>
                <td className="py-3 pr-3">
                  <Badge variant={m.feature_mode === "odds_free" ? "default" : "muted"}>
                    {m.feature_mode}
                  </Badge>
                </td>
                <td className="py-3 pr-3 font-mono text-sky-300">{m.calibrator_name}</td>
                <td className="py-3 pr-3 font-semibold text-white">{numFmt(m.brier_score, 4)}</td>
                <td className="py-3 pr-3 text-slate-200">{numFmt(m.log_loss, 4)}</td>
                <td className="py-3 pr-3">
                  <span className="text-slate-200">{numFmt(m.ece_overall, 4)}</span>{" "}
                  <span className="text-amber-300">/ {numFmt(m.ece_ev_subset, 4)}</span>
                </td>
                <td className="py-3 text-right">
                  <ModelPromoteButton modelId={m.id} isChampion={m.is_champion} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-white">
          Empirical Rejection Log (Features Blocked by CI / Calibration Gates)
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {REJECTED_EXPERIMENTS.map((r) => (
            <div key={r.hypothesis} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold text-white">{r.hypothesis}</span>
                <Badge variant="danger">{r.sport} Rejected</Badge>
              </div>
              <p className="text-slate-400">{r.evidence}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
