import { getEvents, getLedger, getMeta } from "@/lib/data/store";
import { verifyLedger } from "@/lib/data/ledger-verify";

export const dynamic = "force-dynamic";

export function GET() {
  const meta = getMeta();
  const ledger = getLedger();
  return Response.json({
    status: "ok",
    dataGeneratedAt: meta.generatedAt || null,
    events: getEvents().length,
    ledgerEntries: ledger.length,
    ledgerChainValid: verifyLedger(ledger).ok,
    sources: meta.sources.map((s) => ({ id: s.id, rows: s.rows, lastDate: s.lastDate, fetchedAt: s.fetchedAt })),
  });
}
