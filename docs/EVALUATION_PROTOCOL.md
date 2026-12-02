# Evaluation protocol

1. **Chronological walk-forward.** Matches are processed in date order. A prediction for a match uses only
   matches played before it. Stacking pools and confidence thresholds are also fitted only on earlier
   forecasts. `frontend/tests/no-leakage.test.ts` checks this directly: changing a match's own result and every
   later result must leave its forecast bit-for-bit identical.
2. **Tuning on older data only.** Hyper-parameters are chosen by coordinate descent on a validation window that
   ends before the test window starts. Chosen values are stored in `frontend/data/tuning.json`.
3. **Untouched test windows.** Football from 2023-08-01, NBA and EuroLeague from 2023-10-01, tennis from
   2024-01-01.
4. **Odds timing.** Odds used as model inputs are always published before the start: football-data.co.uk
   pre-match averages and the NBA opening line. Closing odds are only a benchmark.
5. **Metrics.** Log loss, Brier score, ranked probability score (football), accuracy (hit rate), expected
   calibration error, reliability bins, and per-tier hit rate and coverage.
6. **Uncertainty.** Paired bootstrap confidence intervals on the difference in log loss against the baseline
   and the market benchmark. A model is only called better or worse when the interval excludes zero.
7. **Flat-stake ROI.** Reported for football at edge thresholds of 0.02, 0.05 and 0.10 against closing odds.
   It is a diagnostic, not a recommendation.
8. **Forward ledger.** Upcoming events starting within seven days are locked into an append-only, SHA-256
   hash-chained ledger (`frontend/data/ledger.json`) before kick-off. Settlement adds log loss, Brier score and
   closing-line value later.
9. **Before/after audits.** `scripts/audit/legacy-baseline.mts` scores the models of a base commit and
   `npm run audit:accuracy` scores the current ones, both on the same frozen snapshot (matches before
   `AUDIT_AS_OF`). See `docs/ACCURACY_AUDIT.md`.
