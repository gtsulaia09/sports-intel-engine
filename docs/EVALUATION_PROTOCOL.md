# Evaluation protocol

1. **Chronological walk-forward.** Matches are processed in date order. A prediction for a match uses only matches played before it.
2. **Tuning on older data only.** Hyperparameters are chosen by coordinate descent on a validation window that ends before the test window starts. Chosen values are stored in `frontend/data/tuning.json`.
3. **Untouched test windows.** Football from 2023-08-01, NBA and EuroLeague from 2023-10-01, tennis from 2024-01-01.
4. **Metrics.** Log loss, Brier score, ranked probability score (football), accuracy, expected calibration error and reliability bins.
5. **Uncertainty.** Paired bootstrap confidence intervals on the difference in log loss against the baseline and, for football, against the de-vigged closing market (Shin method). A model is only called better or worse when the interval excludes zero.
6. **Flat-stake ROI.** Reported for football at edge thresholds of 0.02, 0.05 and 0.10 against closing odds. It is a diagnostic, not a recommendation.
7. **Forward ledger.** Upcoming events starting within seven days are locked into an append-only, SHA-256 hash-chained ledger (`frontend/data/ledger.json`) before kick-off. Settlement adds log loss, Brier score and closing-line value later. `verifyLedger` checks the chain and that every entry was locked before the start time.
