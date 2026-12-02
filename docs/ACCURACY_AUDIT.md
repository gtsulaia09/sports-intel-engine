# Accuracy audit (December 2026)

Why the app produced too many misses, what was changed, and what it bought, measured with strict
chronological walk-forward backtests on one frozen data snapshot (matches before 2026-12-01).

## Root causes

| # | Area | Problem | Fix |
| --- | --- | --- | --- |
| 1 | Tennis data | ~48% of ESPN weekly scoreboard requests failed silently (rate limits, no retry); history stopped at **2024-02-19**, so tennis forecasts used ratings almost three years old. | Retries with back-off, 45 s timeout, lower concurrency, coverage check that fails the refresh below 97%, download cache kept between scheduled runs. |
| 2 | Tennis data | Combined ATP/WTA events list both draws on both tours, so women's matches were also rated in the men's pool. | Keep only the tour's own singles draw. |
| 3 | Tennis data | Walkovers counted as wins; "Internazionali BNL d'Italia", "BMW Open", "Nordea Open" and others were labelled hard court. | Drop walkovers; classify surfaces by venue city + month, then name. |
| 4 | Basketball data | EuroLeague Final Four (neutral arena) and the 2020 NBA bubble were treated as home games. | Mark them neutral. |
| 5 | Football data | The closing benchmark preferred Pinnacle, whose columns vanished during 2025/26, silently switching to a single soft bookmaker. | Use the market-average closing line throughout. |
| 6 | Football features | Promoted and relegated clubs restarted at a fixed rating and were treated as league-average by the Poisson model. | Carry part of the rating across divisions; Elo-based prior for Poisson strengths. |
| 7 | Feature gap | Free pre-match odds (football-data.co.uk averages, ESPN NBA lines) were ignored for live forecasts; in football the "market-aware" model was trained on **closing** odds that are not available at forecast time. | Use only odds published before the start (football pre-match averages, NBA opening line) as inputs. |
| 8 | Calibration / ensemble | Ensembles were fixed-shape linear averages; football Elo probabilities did not sum to one. | Calibrated log-linear stack refitted monthly on earlier out-of-sample forecasts; normalised Elo. |
| 9 | Low-edge picks | Every fixture showed its favourite as a pick, including 40/30/30 football matches and 55/45 games. | Strong / lean / toss-up tiers with thresholds chosen before the test window; toss-ups get no pick and are not counted as misses. |

## Results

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

Notes:

- "High-conf." uses the same fixed threshold before and after (football top probability ≥ 0.60, others ≥ 0.70).
  "Top-25%" compares the most confident quarter of forecasts, which needs no threshold.
- Tennis "before" ran on the old, contaminated data (duplicated women's matches, walkovers), hence the larger
  n. The middle row scores the old model on the corrected data, isolating the model improvement.
- EuroLeague is unchanged within noise (the log-loss difference is inside the bootstrap interval). No free
  odds feed exists for it, and an extra margin-based rating tried during the audit did not help on validation
  data, so it was not shipped. Calibration error improved (2.4% → 2.1%).
- Football and the NBA now essentially match the market they draw on: the blend is within 0.002 log loss of
  the closing line in football and indistinguishable from the opening line in the NBA. Beating the market
  with free data was not achieved and is not claimed.

## Reproduce

```bash
cd frontend
mkdir -p /tmp/legacy && git archive b643bfa frontend/src/lib frontend/scripts | tar -x -C /tmp/legacy
git show b643bfa:frontend/data/tuning.json > /tmp/legacy/frontend-data-tuning.json
LEGACY=/tmp/legacy/frontend npx tsx scripts/audit/legacy-baseline.mts   # before
npm run audit:accuracy                                                   # after + comparison table
```
