import { loadFootball } from "./football-source";
import { buildFootballReport, tuneFootball, walkForward } from "../../src/lib/ml/football";

async function main() {
const t0 = Date.now();
const src = await loadFootball();
console.log("matches", src.matches.length, "fixtures", src.fixtures.length, "files", src.files, "ms", Date.now() - t0);
const withClose = src.matches.filter((m) => m.oddsClose).length;
console.log("with close odds", withClose);
const t1 = Date.now();
const tuning = tuneFootball(src.matches, "2019-08-01", "2023-08-01");
console.log("tuning", JSON.stringify(tuning, (k, v) => v), Date.now() - t1);
const t2 = Date.now();
const wf = walkForward(src.matches, tuning, { predictFrom: "2019-08-01" });
console.log("wf", wf.predictions.length, Date.now() - t2, wf.ensembleWeight, wf.marketAlpha);
const rep = buildFootballReport(wf.predictions, "2023-08-01");
console.log(rep.nMatches);
for (const m of rep.models) console.log(m.key.padEnd(13), "ll", m.logLoss.toFixed(4), "rps", m.rps?.toFixed(4), "acc", m.accuracy.toFixed(3), "ece", m.ece.toFixed(4));
console.log(JSON.stringify(rep.vsMarket, null, 0));
console.log(JSON.stringify(rep.roi));

}
main().catch((e) => { console.error(e); process.exit(1); });
