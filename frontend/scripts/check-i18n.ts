import { readFileSync } from "node:fs";
import path from "node:path";
import { en } from "../src/lib/i18n/messages/en";
import { ru } from "../src/lib/i18n/messages/ru";

const data = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), "data", file), "utf8"));
const events = data("artifacts/events.json") as Array<{ competitionId: string; sport: string; modelProbs: Record<string, number[]> }>;
const reports = data("artifacts/reports.json") as Array<{ id: string; models: Array<{ key: string }> }>;

const required = new Set<string>();
for (const e of events) {
  required.add(`comp.${e.competitionId}`);
  required.add(`sport.${e.sport}`);
}
for (const r of reports) {
  required.add(`report.${r.id}`);
  for (const m of r.models) required.add(`model.${m.key}`).add(`modeldesc.${m.key}`);
}
for (const s of ["hard", "clay", "grass"]) required.add(`surface.${s}`);
try {
  const markets = data("artifacts/markets.json") as {
    ladderDefs: Array<{ stat: string; side: string }>;
    singleDefs: Array<{ id: string; group: string; outcomes: string[] }>;
    unavailable: string[];
    sources: Record<string, unknown>;
  };
  for (const l of markets.ladderDefs) required.add(`stat.${l.stat}`).add(`ladder.${l.side === "home" || l.side === "away" ? "team" : l.side}`);
  for (const s of markets.singleDefs) {
    required.add(`group.${s.group}`);
    required.add(/\.h3@/.test(s.id) ? (s.id.startsWith("goals") ? "single.h3" : "single.corners.h3") : `single.${s.id}`);
    for (const o of s.outcomes) required.add(`mo.${o}`);
  }
  for (const g of Object.keys(markets.sources)) required.add(`group.${g}`);
  for (const u of markets.unavailable) required.add(`unavailable.${u}`);
} catch {
  /* markets.json is optional until the pipeline has produced it */
}

let failed = false;
for (const dict of [
  { name: "en", keys: Object.keys(en) },
  { name: "ru", keys: Object.keys(ru) },
]) {
  const have = new Set(dict.keys);
  for (const key of required) {
    if (!have.has(key)) {
      console.error(`[${dict.name}] missing ${key}`);
      failed = true;
    }
  }
}
const same = Object.keys(en).filter((k) => !(k in ru));
if (same.length) {
  console.error("ru is missing:", same.join(", "));
  failed = true;
}
if (failed) process.exit(1);
console.log(`i18n ok: ${Object.keys(en).length} keys in en and ru`);
