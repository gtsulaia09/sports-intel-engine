import { createHash } from "node:crypto";
import type { LedgerEntry } from "./types";

export function ledgerEntryHash(e: Omit<LedgerEntry, "hash" | "settlement">): string {
  const canonical = JSON.stringify({
    seq: e.seq,
    eventId: e.eventId,
    startUtc: e.startUtc,
    lockedAtUtc: e.lockedAtUtc,
    model: e.model,
    probs: e.probs,
    marketProbs: e.marketProbs,
    prevHash: e.prevHash,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function verifyLedger(entries: LedgerEntry[]): { ok: boolean; brokenAt: number | null } {
  let prev = "GENESIS";
  for (const e of entries) {
    if (e.prevHash !== prev || ledgerEntryHash(e) !== e.hash || Date.parse(e.lockedAtUtc) > Date.parse(e.startUtc)) {
      return { ok: false, brokenAt: e.seq };
    }
    prev = e.hash;
  }
  return { ok: true, brokenAt: null };
}
