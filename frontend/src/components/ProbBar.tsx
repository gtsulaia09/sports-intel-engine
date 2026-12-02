import { cn } from "@/lib/utils";

const COLORS = ["bg-sky-500", "bg-slate-500", "bg-amber-500"];

export function ProbBar({ probs, className }: { probs: number[]; className?: string }) {
  const palette = probs.length === 2 ? [COLORS[0], COLORS[2]] : COLORS;
  return (
    <div className={cn("flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800", className)}>
      {probs.map((p, i) => (
        <div key={i} className={palette[i]} style={{ width: `${Math.max(0, p) * 100}%` }} />
      ))}
    </div>
  );
}
