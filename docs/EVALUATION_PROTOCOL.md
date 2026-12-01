# Evaluation Protocol & Market Efficiency Standards

## 1. Walk-Forward Validation Rules
- **Chronological Ordering Only:** Random k-fold CV is strictly forbidden for match outcomes. All training uses expanding or rolling chronological windows ordered by `scheduled_start_utc`.
- **Leakage CI Gate (`tests/test_leakage.py`):** Every sport's feature builder must pass mutation tests that scramble future match outcomes, post-match box scores/xG/serve stats, and closing odds, asserting bit-for-bit identical pre-match features.

## 2. Primary Statistical Metrics
- **Log Loss (Cross-Entropy):** Primary proper scoring rule for binary & multi-class probability accuracy.
- **Brier Score:** Mean squared probability error across outcomes.
- **Ranked Probability Score (RPS):** Required for ordinal multi-outcome football (`1X2`) evaluation.
- **Expected Calibration Error (ECE) & Reliability Curves:** Reported both **overall** and **selection-conditional** (computed specifically on predictions flagged with positive apparent edge `+EV` to catch longshot miscalibration per `JanoTheDev`).
- **MAE / RMSE:** Secondary continuous metrics for NBA/EuroLeague totals and spreads.

## 3. Market Benchmarking & De-Vigging
- **2-Way De-Vig (NBA, EuroLeague, ATP, WTA):** **Shin bisection solver** stripping bookmaker overround while respecting favorite-longshot bias.
- **3-Way De-Vig (Football `1X2`):** Multiplicative & power-method de-vig against Pinnacle opening (`PSH/D/A`) and closing (`PSCH/D/A`) odds.
- **Closing Line Value (CLV):** Tracked explicitly as `p_implied_close_devig - p_implied_at_lock` and market price drift, reported alongside **encompassing regression** (`outcome ~ b_close * logit(p_close) + b_model * logit(p_model)`).
- **Positive Control Test:** CI runs an automated sanity check feeding de-vigged closing probabilities against opening odds, verifying the backtester detects positive ROI/CLV when true edge exists (`Arjeytayor` methodology).
- **Statistical Significance:** Every performance delta reports **2,000-resample paired bootstrap 95% confidence intervals** (`[low, high]`). Simulated ROI is always secondary and clearly labeled as a diagnostic simulation, never financial advice.
