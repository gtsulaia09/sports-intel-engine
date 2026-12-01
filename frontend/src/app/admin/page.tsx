import { headers } from "next/headers";
import { AdminQueueClient } from "@/components/AdminQueueClient";
import { Badge, Card } from "@/components/ui";
import { getViewerFromHeaders } from "@/lib/auth";
import { getAdminBundle } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const identity = await getViewerFromHeaders(await headers());

  if (!identity.verified) {
    return (
      <Card className="py-12 text-center">
        <h1 className="text-lg font-semibold text-white">Sign-In Required</h1>
        <p className="mt-1 text-sm text-slate-400">
          Operator controls require an authenticated private or team session.
        </p>
      </Card>
    );
  }

  const { aliases, audits, competitions, providers } = await getAdminBundle();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Operations &amp; Data Quality Admin Console
        </h1>
        <p className="text-sm text-slate-400">
          Manage unresolved provider entity aliases, monitor competition quality gates, inspect provider key status, and review the immutable audit log.
        </p>
      </div>

      {/* Provider Status */}
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-white">Data Provider Health &amp; Secret Status</h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {providers.map((p) => (
            <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{p.name}</span>
                <Badge variant={p.mode === "live_keyed" ? "success" : "warning"}>
                  {p.mode === "live_keyed" ? "Live Key" : "Fallback / Free"}
                </Badge>
              </div>
              <div className="text-slate-400">{p.sportScope}</div>
              <div className="text-[11px] text-slate-500">{p.note}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Alias Review Queue */}
      <Card className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-white">
            Canonical Entity Alias Resolution Queue
          </h2>
          <p className="text-xs text-slate-400">
            Unmatched team or player names from external providers are staged here instead of silently falling back to heuristics.
          </p>
        </div>
        <AdminQueueClient aliases={aliases as unknown as Parameters<typeof AdminQueueClient>[0]["aliases"]} />
      </Card>

      {/* Competition Quality Gates */}
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-white">DataQualityAuditor Readiness Scores</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {competitions.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
            >
              <div>
                <div className="font-semibold text-white">{c.name}</div>
                <div className="text-slate-500">Tier {c.tier}</div>
              </div>
              <Badge variant={c.quality_status === "healthy" ? "success" : "warning"}>
                {c.quality_score}/100 · {c.quality_status}
              </Badge>
            </div>
          ))}
        </div>
      </Card>

      {/* Audit Log */}
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-white">Operator Audit Trail</h2>
        <div className="space-y-2 text-xs">
          {audits.map((a) => (
            <div
              key={String(a.id)}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2"
            >
              <div>
                <Badge variant="info">{String(a.action)}</Badge>{" "}
                <span className="ml-2 font-medium text-white">{String(a.target_type)}:{String(a.target_id)}</span>{" "}
                <span className="text-slate-400">by {String(a.actor_label)}</span>
              </div>
              <span className="text-slate-500">
                {new Date(String(a.created_at_utc)).toISOString().slice(0, 19).replace("T", " ")} UTC
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
