import type { Interval } from "./types";

export type Verdict = "better" | "worse" | "same";

/** Log-loss differences: negative means the model is better than the reference. */
export function verdictOf(interval: Interval | undefined): Verdict {
  if (!interval) return "same";
  if (interval.hi < 0) return "better";
  if (interval.lo > 0) return "worse";
  return "same";
}
