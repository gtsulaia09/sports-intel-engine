import { CheckCircle2, Lock } from "lucide-react";
import { Badge, Card, MetricHint } from "@/components/ui";
import { getLedger } from "@/lib/queries";
import { numFmt, pct, sportLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function LedgerPage() {
  const rows = await getLedger();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Immutable Pre-Kickoff Prediction Ledger
        </h1>
        <p className="text-sm text-slate-400">
          Every row is protected by a PostgreSQL <code>BEFORE UPDATE OR DELETE</code> trigger and a SHA-256 hash over pre-match features, probabilities, and lock timestamp (<code>locked_at_utc &le; scheduled_start_utc</code>).
        </p>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-3">Event &amp; Sport</th>
              <th className="py-2 pr-3">Locked Probs</th>
              <th className="py-2 pr-3">Lock Timestamp (UTC)</th>
              <th className="py-2 pr-3">SHA-256 Digest</th>
              <th className="py-2 pr-3">Settlement</th>
              <th className="py-2 pr-3">Brier / Log Loss</th>
              <th className="py-2 text-right">
                <MetricHint
                  label="CLV vs Close"
                  explanation="Closing Line Value: difference between Pinnacle de-vigged closing probability and opening probability at lock."
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rows.map((r) => {
              const p = r.predicted_probs_json;
              const isBeforeStart =
                new Date(r.locked_at_utc).getTime() <= new Date(r.scheduled_start_utc).getTime();

              return (
                <tr key={r.id}>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="info">{sportLabel(r.sport_id)}</Badge>
                      <span className="font-semibold text-white">
                        {r.home_name} vs {r.away_name}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {r.model_family} ({r.version_tag})
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-slate-200">
                    {pct(p.home)} {p.draw !== undefined ? `/ ${pct(p.draw)} ` : ""}/ {pct(p.away)}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-1 text-emerald-300">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      <span>{r.locked_at_utc.slice(0, 16).replace("T", " ")}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isBeforeStart ? "Verified pre-kickoff" : "Invalid timestamp"}
                    </div>
                  </td>
                  <td className="py-3 pr-3 font-mono text-[11px] text-sky-300">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3 w-3" />
                      {r.record_sha256.slice(0, 14)}...
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    {r.outcome_label ? (
                      <Badge variant="success">{r.outcome_label.toUpperCase()}</Badge>
                    ) : (
                      <Badge variant="warning">Pending Kickoff</Badge>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-slate-200">
                    {r.brier_score !== null ? (
                      <span>
                        {numFmt(r.brier_score, 4)} / {numFmt(r.log_loss, 4)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 text-right">
                    {r.clv_delta !== null ? (
                      <Badge variant={r.clv_delta >= 0 ? "success" : "muted"}>
                        {r.clv_delta >= 0 ? "+" : ""}
                        {pct(r.clv_delta)}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
