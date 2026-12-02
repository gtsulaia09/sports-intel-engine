/**
 * "After" numbers for the accuracy audit. Runs the production pipeline functions (the same code that writes
 * the artifacts) on a frozen snapshot: only matches before AUDIT_AS_OF, tuned parameters from
 * data/tuning.json (tuned on pre-test data only). Compares with data/audit/accuracy-before.json.
 *
 *   npx tsx scripts/audit/accuracy.mts
 */
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadAllSources } from "../pipeline/sources";
import { runBinary, runFootball, type RunContext, type SportOutput, type TuningFile } from "../pipeline/sports";
import { AUDIT_AS_OF, HIGH_CONFIDENCE, auditMetrics, type AuditMetrics } from "./metrics";

const DATA = path.join(process.cwd(), "data");
const tuningFile = JSON.parse(readFileSync(path.join(DATA, "tuning.json"), "utf8")) as TuningFile;
const now = new Date(`${AUDIT_AS_OF}T00:00:00Z`);
const ctx: RunContext = { now, asOf: AUDIT_AS_OF, retune: false, tuningFile };

const sources = await loadAllSources(now);
const outputs: SportOutput[] = [runFootball(sources.football, ctx), ...sources.specs.map((s) => runBinary(s, ctx))];

interface SportAudit extends AuditMetrics {
  model: string;
  tiers: SportOutput["report"]["tiers"];
}
const after: Record<string, SportAudit> = {};
for (const o of outputs) {
  const id = o.report.id;
  after[id] = { model: o.report.champion, ...auditMetrics(o.auditRows, HIGH_CONFIDENCE[id]), tiers: o.report.tiers };
}
const before = JSON.parse(readFileSync(path.join(DATA, "audit", "accuracy-before.json"), "utf8")) as {
  sports: Record<string, AuditMetrics & { model: string }>;
  baseCommit: string;
};

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const f4 = (x: number) => x.toFixed(4);
const lines: string[] = [
  `# Accuracy audit: before vs after`,
  ``,
  `Frozen snapshot: matches before ${AUDIT_AS_OF}. Strict chronological walk-forward; parameters tuned only on data before each test window.`,
  `"Before" = models at commit ${before.baseCommit}. "After" = this branch. Brier is the multi-outcome sum (0 best, 2 worst).`,
  ``,
  `| Sport | Version | Model | Test n | Hit rate | High-conf. hit rate (coverage) | Top-25% hit rate | Log loss | Brier |`,
  `|---|---|---|---:|---:|---:|---:|---:|---:|`,
];
for (const id of ["football", "nba", "euroleague", "tennis"]) {
  const b = before.sports[id];
  const a = after[id];
  const rows: Array<[string, (AuditMetrics & { model: string }) | undefined]> = [["before", b]];
  if (id === "tennis") rows.push(["before (old model, corrected data)", before.sports.tennis_legacy_model_fixed_data]);
  rows.push(["after", a]);
  for (const [label, m] of rows) {
    if (!m) continue;
    lines.push(
      `| ${id} | ${label} | ${m.model} | ${m.n} | ${pct(m.hitRate)} | ${pct(m.highConfidence.hitRate)} (${pct(m.highConfidence.coverage)}, p≥${m.highConfidence.threshold}) | ${pct(m.topQuartile.hitRate)} | ${f4(m.logLoss)} | ${f4(m.brier)} |`,
    );
  }
}
lines.push(``, `## Confidence tiers (after): thresholds chosen before the test window, scored on it`, ``);
lines.push(`| Sport | Strong threshold | Strong hit rate (coverage) | Lean threshold | All picks hit rate (coverage) | Toss-ups (no pick) |`);
lines.push(`|---|---:|---:|---:|---:|---:|`);
for (const id of ["football", "nba", "euroleague", "tennis"]) {
  const t = after[id].tiers;
  lines.push(
    `| ${id} | ${t.thresholds.strong} | ${pct(t.test.strong.hitRate)} (${pct(t.test.strong.coverage)}) | ${t.thresholds.lean} | ${pct(t.test.picks.hitRate)} (${pct(t.test.picks.coverage)}) | ${pct(t.test.none.coverage)} |`,
  );
}
const md = `${lines.join("\n")}\n`;
console.log(md);
await mkdir(path.join(DATA, "audit"), { recursive: true });
await writeFile(path.join(DATA, "audit", "accuracy-after.json"), `${JSON.stringify({ asOf: AUDIT_AS_OF, generatedAt: new Date().toISOString(), sports: after }, null, 2)}\n`);
await writeFile(path.join(DATA, "audit", "accuracy-comparison.md"), md);
