# Accuracy audit: before vs after

Frozen snapshot: matches before 2026-12-01. Strict chronological walk-forward; parameters tuned only on data before each test window.
"Before" = models at commit b643bfa. "After" = this branch. Brier is the multi-outcome sum (0 best, 2 worst).

| Sport | Version | Model | Test n | Hit rate | High-conf. hit rate (coverage) | Top-25% hit rate | Log loss | Brier |
|---|---|---|---:|---:|---:|---:|---:|---:|
| football | before | ensemble | 15809 | 49.8% | 71.0% (18.1%, p≥0.6) | 67.0% | 1.0098 | 0.6046 |
| football | after | blend | 15808 | 51.3% | 70.5% (22.9%, p≥0.6) | 69.5% | 0.9921 | 0.5927 |
| nba | before | logistic | 4247 | 66.9% | 80.4% (34.9%, p≥0.7) | 82.8% | 0.6057 | 0.4184 |
| nba | after | blend | 4244 | 68.4% | 80.8% (40.0%, p≥0.7) | 84.1% | 0.5918 | 0.4067 |
| euroleague | before | logistic | 1917 | 65.6% | 76.5% (36.6%, p≥0.7) | 80.8% | 0.6156 | 0.4278 |
| euroleague | after | ensemble | 1917 | 65.4% | 76.1% (36.6%, p≥0.7) | 79.7% | 0.6174 | 0.4292 |
| tennis | before | ensemble | 42426 | 63.3% | 78.1% (26.3%, p≥0.7) | 78.4% | 0.6315 | 0.4425 |
| tennis | before (old model, corrected data) | ensemble | 29281 | 63.8% | 78.3% (26.7%, p≥0.7) | 78.9% | 0.6295 | 0.4404 |
| tennis | after | ensemble | 29281 | 65.0% | 78.0% (30.6%, p≥0.7) | 79.8% | 0.6224 | 0.4339 |

## Confidence tiers (after): thresholds chosen before the test window, scored on it

| Sport | Strong threshold | Strong hit rate (coverage) | Lean threshold | All picks hit rate (coverage) | Toss-ups (no pick) |
|---|---:|---:|---:|---:|---:|
| football | 0.582 | 69.1% (26.3%) | 0.435 | 57.1% (65.3%) | 34.7% |
| nba | 0.758 | 83.1% (26.8%) | 0.565 | 71.8% (78.5%) | 21.5% |
| euroleague | 0.714 | 77.5% (32.8%) | 0.588 | 70.9% (70.7%) | 29.3% |
| tennis | 0.705 | 78.3% (29.3%) | 0.577 | 69.6% (69.9%) | 30.1% |
