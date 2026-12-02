import { Badge } from "@/components/ui";
import type { PickTier } from "@/lib/data/types";

const VARIANT = { strong: "success", lean: "info", none: "muted" } as const;

/** Confidence tier of a forecast: strong pick, lean, or toss-up (no pick). */
export function PickBadge({ tier, label, detail }: { tier: PickTier; label: string; detail?: string }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Badge variant={VARIANT[tier]}>{label}</Badge>
      {detail && <span className="text-[11px] text-slate-400">{detail}</span>}
    </span>
  );
}
