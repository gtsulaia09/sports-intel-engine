# Model Methodology — Per-Sport Baselines, Features, Calibration & Uncertainty

## 1. Universal Modeling Rules (From 13-Repo Empirical Findings)
1. **Strict Feature Mode Separation:** Every sport trains and compares two independent branches:
   - `odds_free`: Pure sport/team/player/context features (proves true sporting signal and detects model-vs-market disagreement).
   - `market_aware`: Combines sporting features + de-vigged opening market odds (tests whether combining internal signal with early prices reduces error).
2. **Calibration Competition (Including `none`):** Every candidate model evaluates `none`, `Platt`, `Isotonic`, and `Beta` calibration on chronological validation splits, choosing the winner by validation Log Loss / Brier / ECE. Forced Platt scaling is banned (`galcesana/nba-predict` proved it can double tree-model ECE).
3. **Adoption Gate:** No new feature group or model family becomes champion unless paired-bootstrap 95% CIs (`2,000` resamples) show non-inferior or improved Brier/RPS/Log Loss over the current baseline, plus clean `test_leakage.py` mutation tests.
4. **Uncertainty & Refusal Signals:** Predictions never hide low-sample or brittle conditions. Every prediction emits `sample_depth`, `model_disagreement_std`, `symmetry_gap` (tennis), `quality_status`, and `calibration_tier` (`calibrated | caution | experimental`).

---

## 2. Sport-by-Sport Specifications

### A. Football / Soccer (`backend/app/sports/football/`)
- **Markets:** `1X2`, `Double Chance`, `Draw No Bet`, `BTTS`, `Over/Under 1.5 / 2.5 / 3.5`, `Top Exact Scores`.
- **Candidate Engines:**
  1. **Elo + Pi-Ratings Baseline:** Goal-difference weighted Elo & dual home/away Pi-ratings updated strictly chronologically.
  2. **Dixon-Coles MLE (`L-BFGS-B`):** Time-decayed (`xi` per-day exponential decay anchored to `as_of`), optional capped Elo prior adjustment, `0.35` xG target blend when Tier 1 xG exists, and MLE-fitted `rho`.
  3. **Tabular GBDT / Stacking (`XGBoost`, `LightGBM`, `CatBoost`, `HistGBM` -> nested OOF `LogReg`):** Rolling multi-window attack/defense/shots/xG/rest/congestion differentials.
  4. **Bayesian Poisson / NegBin (PyMC, offline worker):** Tier 1 challenger providing posterior uncertainty intervals.
- **Tiered Safety Shrinkage:**
  - Tier 1 (Top leagues + ClubElo + xG): Full champion model.
  - Tier 2 (Results + ClubElo): Light calibration/prior smoothing.
  - Tier 3 (Thin/uncalibrated leagues): Shrinkage toward league base rates + `caution` badge.

### B. Basketball — NBA (`backend/app/sports/basketball/nba/`)
- **Markets:** `Moneyline`, `Point Spread`, `Total Points`, derived `Normal` spread/margin cross-check.
- **Core Pipeline:**
  1. **Canonical Tip-Off Elo:** Season carryover + home-court adjustment + back-to-back penalty.
  2. **`T-60` Official Injury Availability Layer:** `availability_impact = P(plays | T-60 status) * smoothed_minutes * blended(GameScore, RPM)` (160-game halflife, 500-min shrinkage). Only `T-60`-frozen PDF/official snapshots are permitted in training/backtesting.
  3. **Candidate Models:** Regularized `LogReg`, `XGBoost`, `LightGBM`, `CatBoost` (+ gated GRU/MLP challenger).
  4. **Spread Derivation & Consistency Check:** `margin ~ N(sigma * Phi^-1(p_home), sigma)`; flag if standalone spread model deviates from ML-derived spread by `> 1.0` point.
  5. **Excluded by Default:** Timezone travel, Kalman variance, playoff K-override, and preseason roster priors remain disabled unless a future CI-gated experiment reverses their rejection.

### C. Basketball — EuroLeague (`backend/app/sports/basketball/euroleague/`)
- **Markets:** `Moneyline`, `Point Spread`, `Total Points`.
- **Primary Model (Small-Sample Optimized):**
  - Regularized `LogisticRegression` on 6 strictly pre-match matchup differentials: `elo_diff`, `pm10_diff`, `venue_win_diff`, 7-day-capped `rest_diff`, `b2b_diff`, and `is_eurocup`.
  - **Totals:** `Ridge` regression on rolling pace/offense/defense differentials.
  - **Challengers:** Tree models (`XGBoost`, `LightGBM`) remain gated challengers—never promoted unless they beat regularized linear baselines out-of-fold.

### D. Tennis — ATP & WTA (`backend/app/sports/tennis/atp/` & `wta/`)
- **Strict Separation:** ATP and WTA maintain separate Elo pools, rolling feature stores, trained models, and calibration curves (accounting for BO5 Grand Slam rules on ATP vs. BO3 on WTA and distinct serve/break-point baselines).
- **Feature Engineering:**
  - Overall Elo + Surface Elo (`Hard`, `Clay`, `Grass`) with **adaptive surface shrinkage** (`w_surface = n_surface / (n_surface + k_shrink)`) and **idle-time decay** toward `1500` without mutating ratings during inference.
  - Tournament-category K-factors (`Grand Slam=40`, `Masters/Finals=32`, `ATP500/250 / WTA1000/500=24`, `Challenger/Davis/BJK=20`).
  - 20-match rolling serve (`1stWon%`, `2ndWon%`, `ace%`, `df%`), return (`rpw%`, `bp_conv%`), 14-day matches/minutes load, overall & surface H2H, and strength-of-schedule.
- **Two-Perspective Symmetric Inference:**
  - Run model on `(A vs B)` and `(B vs A)` -> return `P(A wins) = (P(A,B) + 1 - P(B,A)) / 2`.
  - Record `symmetry_gap = |P(A,B) - (1 - P(B,A))|`; surface a low-confidence diagnostic when `symmetry_gap > 0.10` or ranked-opponent match count `< 10`.
