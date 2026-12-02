## Summary

Audits every sport for why the app produced too many misses, fixes the root causes, and verifies the gains with strict chronological walk-forward backtests on one frozen data snapshot (matches before 2026-12-01). Full write-up: `docs/ACCURACY_AUDIT.md`.

### Root causes fixed

- **Tennis data**: ~48% of ESPN weekly scoreboard requests failed silently, so tennis history stopped at **2024-02-19**. Women's matches from combined events leaked into the ATP pool, walkovers counted as wins, and many clay/grass events were labelled hard court.
- **Basketball data**: EuroLeague Final Four (neutral arena) and the 2020 NBA bubble were treated as home games.
- **Football features**: promoted/relegated clubs restarted at a fixed rating and the Poisson model assumed they were league-average. The closing benchmark silently switched bookmaker when Pinnacle columns disappeared. The "market-aware" model was trained on closing odds, which a live forecast never has.
- **Calibration / ensembles**: fixed linear averages, no calibration layer; football Elo probabilities did not sum to one.
- **Low-edge picks**: every fixture showed its favourite as a pick, including 40/30/30 football matches and 55/45 games.

### What changed

- Robust fetching: timeouts, back-off, a coverage check that fails the refresh below 97%, and the download cache kept between scheduled runs (tennis responses pruned ~7×).
- Football: cross-division Elo transfer, Elo-informed Poisson prior, consistent market-average odds columns.
- Free pre-match odds as model inputs: football-data.co.uk averages and ESPN NBA opening lines (stored compactly in `frontend/data/sources/nba-odds.json`). Closing odds are only a benchmark.
- One calibrated log-linear stacking layer for every sport, refitted monthly on earlier out-of-sample forecasts only.
- Strong / lean / toss-up tiers, thresholds chosen before the test window; toss-ups get no pick and are not counted as misses. Shown on the dashboard, predictions list (new confidence filter), event page (verdict) and model page (tier table), in EN and RU.
- Tests (new): unit tests plus **no-leakage tests** that change a match's own and later results and require its forecast to stay identical. New CI workflow runs typecheck, lint, i18n, tests and build.

## Before / after (test windows, same matches, same metric code)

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

- "Before" = models at b643bfa. High-confidence uses the same fixed threshold before and after (football p ≥ 0.60, others p ≥ 0.70).
- Tennis "before" ran on the old contaminated data; the middle row scores the old model on the corrected data.
- EuroLeague is unchanged within noise. No free odds exist for it, and an extra margin-based rating tried during the audit did not help on validation data, so it was not shipped.
- Football and the NBA now essentially match the market they draw on; beating the closing market with free data is not claimed.

## Test plan

- [x] `npm run typecheck`
- [x] `npm run lint`
- [x] `npm run check:i18n` (270 keys, EN = RU)
- [x] `npm test` (8 tests, including walk-forward no-leakage checks)
- [x] `npm run build`
- [x] `npm run audit:accuracy` reproduces the table above
- [x] Checked dashboard, predictions, event and model pages in EN and RU

`frontend/data/ledger.json` is intentionally not touched; the scheduled refresh will start locking forecasts from the new champion models after merge.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
