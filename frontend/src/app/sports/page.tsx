import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import { getModels, getSportsAndCompetitions } from "@/lib/queries";
import { numFmt, sportLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function SportsExplorerPage() {
  const [{ sports, competitions }, models] = await Promise.all([
    getSportsAndCompetitions(),
    getModels(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Sports &amp; Plugin Explorer</h1>
        <p className="text-sm text-slate-400">
          Modular <code>SportPlugin</code> architecture separating Football, NBA, EuroLeague, ATP, and WTA engines—plus explicit unvalidated plugin gating.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {sports.map((s) => {
          const sportComps = competitions.filter((c) => c.sport_id === s.id);
          const champ = models.find((m) => m.sport_id === s.id && m.is_champion);
          return (
            <Card key={s.id} className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">{s.name}</h2>
                  <div className="text-xs text-slate-400">{s.category}</div>
                </div>
                <Badge
                  variant={
                    s.status === "active"
                      ? "success"
                      : s.status === "experimental"
                        ? "warning"
                        : "muted"
                  }
                >
                  {s.status.toUpperCase()}
                </Badge>
              </div>

              <p className="text-xs leading-relaxed text-slate-300">{s.coverage_summary}</p>

              {champ && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sky-300">{champ.model_family}</span>
                    <span className="text-slate-400">Brier {numFmt(champ.brier_score, 4)}</span>
                  </div>
                </div>
              )}

              {sportComps.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Competition Readiness
                  </div>
                  {sportComps.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-md bg-slate-950/50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="text-slate-200">
                        {c.name} <span className="text-slate-500">(Tier {c.tier})</span>
                      </span>
                      <Badge variant={c.quality_status === "healthy" ? "success" : "warning"}>
                        {c.quality_score}/100 · {c.quality_status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {s.status === "active" && (
                <div className="pt-1">
                  <Link
                    href="/predictions"
                    className="text-xs font-medium text-sky-400 hover:underline"
                  >
                    Open {sportLabel(s.id)} predictions &rarr;
                  </Link>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
