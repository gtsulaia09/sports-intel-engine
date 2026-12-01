# Source Repository Research Analysis (All 13 Repositories)

> **Scope & Verification Standard:** Every finding below comes from direct inspection of repository metadata, documentation, source code, experiment logs, and evaluation scripts across all 13 specified source repositories. Claims are explicitly separated into **verified from source**, **reported by author**, and **unvalidated/defective**. No repository was skipped or substituted.

---

## Summary Table

| # | Repository | Sports Covered | License (API / File) | Primary Value to New Platform | Key Negative Findings / Risks |
|---:|---|---|---|---|---|
| 1 | `tcharos/AI-Powered-Sports-Predictions` | Football, NBA, National Teams, EuroLeague | `MIT` | `ModelSpec` swappable estimator seam; empirical proof that regularized Logistic/Ridge beats XGBoost on small EuroLeague corpora (~4k games) | Fragile Playwright Flashscore scraping; detached NBA UI |
| 2 | `edmundped/football_predictor` | Football (18 leagues), NBA, EuroLeague | None (`null`) | Simple goal-weighted Elo + Dixon-Coles baseline; ESPN/EuroLeague XML feed structure | Fixed `rho = -0.10`; no injury features; no walk-forward calibration ledger |
| 3 | `ashok9847/sports-analytics-prediction-engine` | Football, NBA, Cricket, F1, MLB | None (`null`; README claims MIT) | Retrosheet MLB gamelog ingestion (`1871-2025`) + Pythagorean expectation concept; multi-sport UI taxonomy | `app.py` uses `random.randint` H2H fallbacks & heuristics; `PROJECT_SUMMARY.md` accuracy (`93.8%` NBA / `93.2%` F1) comes from synthetic datasets |
| 4 | `thedatadoktor/prediict` | Football (Top 5 leagues) | None (`null`; README claims MIT) | GitHub Actions daily scheduling workflow pattern | **Severe code bugs & leakage:** `_calculate_team_form` omits away branch; `_create_context_features` leaks full-dataset `home_advantage` and cross-team `form_momentum`; backtester uses hardcoded odds (`2.20/3.30/3.00`) |
| 5 | `GeorgiosLymperis/football-predictor` | Football (6 European leagues) | `MIT` | Per-league walk-forward RPS model selection across PyMC Bayesian Poisson/NegBin, Elo+XGBoost, LogReg, MLP, Ensemble; MLflow `champion` alias | Narrow 6-league scope; SQLite-only logging |
| 6 | `JanoTheDev/football-prediction-engine` | Football (238 competitions, 303k matches) | `MIT` (with disclaimer) | Mutation-based `tests/test_leakage.py`; read-only `FeatureBuilder`; 35 market heads + MLE Dixon-Coles; Next.js 15 + FastAPI split | Proved **selection-conditional miscalibration** (`0.0082` overall ECE vs `0.0785` on `+EV` longshots) yields `-5.29%` odds-free ROI; single odds snapshot prevents true CLV |
| 7 | `Kevinbeltran123/sports-forecasting-platform` | Football (Top 5 leagues + World Cup) | `MIT` | Production Python 3.12 architecture (`uv`, Ruff, strict `mypy`, async `httpx`+`tenacity`, Polars/Parquet + Postgres); hand-rolled nested OOF stacking; SHA-256 `lock.json`; ~2,750 tests | Documented World Cup 2026 `below-gate` calibration failure (ECE `0.1074`); diagonal inflation, beta calibration & squad market value failed to improve baseline |
| 8 | `yukunai/football-predictor` | Football (Tier 1/2/3 leagues + World Cup) | None (`null`) | Tiered league coverage + conservative safety shrinkage for thin/uncalibrated leagues; `data/quality.py` audit rules; `TeamNameResolver`; Redis/RQ async dedup & odds tick rollup | Player tables exist in DB but are unused in production model; no injury modeling |
| 9 | `Arjeytayor/SportsPredictionBot` | Football (15 leagues validated); NBA/Volleyball/MMA (unvalidated) | None (`null`) | Pinnacle open (`PSH/D/A`) vs close (`PSCH/D/A`) CLV study with positive control (`+5.14%` ROI); adverse-selection proof in value betting (`-12.88%` DC value ROI) | Every football model had negative CLV (`-0.39%` to `-0.97%`); basketball (`75`-line sigmoid), volleyball, and MMA have zero validation/data |
| 10 | `filippos34/nba-forecast` | NBA | None (`null`) | Timestamped `T-60` official NBA injury PDF parser (`-0.0044` pooled Brier, 95% CI `[-0.0075, -0.0012]`); paired-bootstrap CI adoption gate; Normal margin derivation; `public_guard.py` | Rejected timezone travel, Kalman variance, playoff K, preseason roster prior; market closing line (`0.1948`) still beats model (`0.2033`, blend weight `0.0`) |
| 11 | `galcesana/nba-predict` | NBA | None (`null`; educational) | 12-season M1 player-value + projected-availability + lineup enrichment (`CatBoost`/`LightGBM` + GRU + XGB + Elo -> `0.6152` log loss / `0.2133` Brier); Context Store (DuckDB/Parquet); slice gates | News sentiment uses deterministic keyword scoring (`src/nlp/extract_sentiment.py`), proving live LLM calls are unnecessary; blind Platt scaling **worsened** ECE (`0.0417 -> 0.0646`) |
| 12 | `coenensam/tennis-match-predictor` | Tennis (ATP + WTA, 801k matches) | `MIT` (Sackmann data `CC BY-NC-SA 4.0`) | Surface-adjusted Elo with adaptive shrinkage + idle decay; 18 leak-free serve/return/SOS features; Shin de-vig bisection; encompassing regression (`b_model = -0.141` vs Pinnacle) | Model loses to tour-level Pinnacle close (`b_model < 0`), indicating market efficiency at ATP/WTA main tour level |
| 13 | `ardagurkan9/tennis-match-predictor` | Tennis (ATP only) | None (`null`) | Tournament-tier Elo K-factors (`G=40..D=20`); 20-match rolling serve/return; 14-day load; **two-perspective symmetric inference** + `symmetry_gap` guard; expanding-window ablation; LightGBM lead (`0.5853` val log loss) | ATP-only (no WTA); no injury/withdrawal data; `2025` split was inspected during tuning (retrospective) |

---

## Detailed Repository Findings

### 1. `tcharos/AI-Powered-Sports-Predictions`
- **Verified Implementation:** Python monorepo covering Football (`1X2`, `O/U 2.5` Poisson regression, experimental `draw`), NBA (`ml_project/nba/`), National Teams (`ml_project/national_teams/` via `eloratings.net`), and EuroLeague/EuroCup (`ml_project/euroleague/` via `euroleague-api`).
- **Key Architectural Solution (`ml_project/model_registry.py`):** Defines `ModelSpec(name, market, task, factory, uses_categorical)` so training, calibration, and serving never hardcode `xgboost` directly. Supports `xgboost`, `logreg`, `rf`, and `poisson_glm` via uniform `predict_proba` / Poisson `predict` contracts and `model_meta_<market>.json` sidecars.
- **Empirical Finding (`ml_project/euroleague/euroleague_models.py`):** On 3,630 out-of-fold EuroLeague/EuroCup games (~4k corpus), default XGBoost (depth 5, 200 trees) overfit (`0.2258` calibrated Brier vs `0.2184` Elo-only logistic). Switching to a 6-feature regularized `LogisticRegression` (`elo_diff`, `pm10_diff`, `venue_win_diff`, 7-day-capped `rest_diff`, `b2b_diff`, `is_eurocup`) achieved `0.2165` Brier (and `0.2172` uncalibrated), while Ridge Regression beat XGBoost on totals (`MAE 13.52` vs `14.03`).
- **Weaknesses:** Relies heavily on Playwright scraping of Flashscore (`flashscore_scraper/`), which is fragile and ToS-sensitive; legacy Flask UI does not cleanly unify NBA/EuroLeague.

### 2. `edmundped/football_predictor`
- **Verified Implementation:** Compact Python pipeline (`run.py`, `src/`) generating a static HTML report (`docs/index.html`) for 18 football leagues (`football-data.co.uk`), NBA (`ESPN` public scoreboard JSON), and EuroLeague (`EuroLeague live XML API`).
- **Models:** Football uses goal-weighted Elo blended with a fixed Dixon-Coles (`rho = -0.10`) Poisson grid; Basketball uses recent-margin Elo + Normal win/spread/total approximation.
- **Limitations:** No player availability/injuries, no time-varying `rho` MLE, no probability calibration verification, and accumulator slip generation (`SAFE`, `VALUE`, `ONE_CEDI_DREAM`) without statistical edge proof.

### 3. `ashok9847/sports-analytics-prediction-engine`
- **Verified Reality Check:** Direct inspection of `app.py` and `PROJECT_SUMMARY.md` reveals two disconnected layers:
  1. `app.py` is a Flask dashboard computing heuristic win-rate strengths (`team_strength`, `bball_strength`, `cric_strength`), using `random.randint(...)` to fabricate H2H counts when historical H2H is zero, and combining a hardcoded logistic curve (`1 / (1 + 10**(-(diff + 7.5)/40))`) 60/40 with H2H.
  2. `PROJECT_SUMMARY.md` reports `93.84%` NBA and `93.16%` F1 accuracy from `src/data/*.py`, which generates **synthetic datasets** (`generate_football_data(N=1000)`).
- **Reusable Concept Only:** Retrosheet MLB gamelog ingestion (`1871–2025`) and multi-year Pythagorean expectation (`RS^2 / (RS^2 + RA^2)`), useful as an optional future baseball plugin. **All modeling and reported accuracy claims are rejected.**

### 4. `thedatadoktor/prediict`
- **Reported Claims:** Advertises `51.54%` accuracy across Europe's Top 5 leagues using a `0.55 XGBoost + 0.45 LightGBM` ensemble, Kelly Criterion, and GitHub Actions daily publishing.
- **Verified Code Defects (Critical):**
  1. In `src/features/engineer.py` (`_calculate_team_form`), the loop checks `if is_home:` with **no `else:` block**—meaning away matches add `0` to points/goals/wins while still adding to `total_weight`.
  2. `_create_context_features` computes `home_advantage` across the **entire DataFrame** (`df[df["home_team"] == team]`), leaking future results into historical training rows, and computes `home_form_momentum` using `df.iloc[idx-2:idx]` across adjacent rows regardless of team identity.
  3. `src/evaluation/backtester.py` (`simulate_betting`) ignores real bookmaker odds and hardcodes `average_odds = {"H": 2.20, "D": 3.30, "A": 3.00}`.
- **Decision:** Reject feature engineering, model weights, and backtester completely. Only reference the GitHub Actions scheduled refresh pattern.

### 5. `GeorgiosLymperis/football-predictor`
- **Verified Implementation:** Covers 6 European leagues (`greek`, `premier_league`, `la_liga`, `bundesliga`, `serie_a`, `ligue_1`) from `football-data.co.uk` (`2010–2027`).
- **Models & Selection:** Compares 5 candidate families per league—Bayesian Poisson / Negative Binomial Dixon-Coles (PyMC), Elo+XGBoost, Logistic Regression, single-hidden-layer MLP, and an unweighted ensemble—selecting the per-league `champion` in MLflow via **walk-forward Ranked Probability Score (RPS)**.
- **Strengths:** Clean separation between MLflow experimentation/promotion and lean inference artifacts (`models/<league>/<model>/`), plus FastAPI serving and scheduled Elo/retrain workflows.

### 6. `JanoTheDev/football-prediction-engine`
- **Verified Implementation:** 303,624 matches (`1872–2026`, 238 competitions from `football-data.co.uk`, international results, and ESPN for corners/cards), training 35 `HistGradientBoostingClassifier` market heads plus MLE Dixon-Coles (`rho = -0.0313`), served via FastAPI (`ml/service.py`) to a Next.js 15 / Drizzle / PostgreSQL / NextAuth web app (`web/`).
- **Engineering Gold Standard:** Mutation-based `tests/test_leakage.py` (412 total tests) that mutates future rows/post-match fields and asserts zero feature change; read-only `FeatureBuilder`; strict chronological `TimeSeriesSplit` calibration.
- **Negative Result Lesson:** Odds-free model achieved `-5.29%` ROI (`95% CI [-12.65%, +2.62%]`). Diagnosed **selection-conditional miscalibration**: aggregate ECE was `0.0082`, but ECE on placed `+EV` bets spiked to `0.0785` because `+EV` filtering systematically selected model-overrated longshots. Also warns that single odds snapshots cannot measure true CLV.

### 7. `Kevinbeltran123/sports-forecasting-platform`
- **Verified Implementation:** Python 3.12, `uv`, Ruff, strict `mypy`, Pydantic v2, async `httpx` + `tenacity` adapters (`API-Football`, `The Odds API`, `Sportmonks`, `Understat`, `StatsBomb`), Polars/PyArrow Parquet + PostgreSQL/Supabase migrations, ~2,750 pytest tests.
- **ML Architecture:** Hand-rolled **nested out-of-fold stacking** (`XGBoost + CatBoost + LightGBM -> Logistic Regression`) for Top-5 domestic leagues; tournament goal models (Elo-logistic, independent/bivariate/diagonal-inflated Poisson, Dixon-Coles) producing SHA-256 pre-kickoff `lock.json` manifests.
- **Negative Result Lesson:** World Cup 2026 lock explicitly recorded `calibration_status: "below-gate"` (`1X2` Brier `0.2156`, ECE `0.1074`). Diagonal-inflated Poisson, beta calibration, squad market value, and hierarchical pooling showed no significant gain over simpler baselines.

### 8. `yukunai/football-predictor`
- **Verified Implementation:** FastAPI + Typer CLI + Redis/RQ worker + SQLite + APScheduler.
- **Reusable Engineering Solutions:**
  1. **Tiered League Policy + Safety Shrinkage:** Tier 1 (results + ClubElo + optional xG), Tier 2 (results + ClubElo), Tier 3 (results-only). Applies conservative shrinkage toward priors when history is thin, xG is absent, data is stale, or calibration is weak.
  2. **Model-Readiness Data Quality Gate (`data/quality.py`):** Scores leagues (0–100) checking 2-year depth, freshness, duplicate identities, cross-source score conflicts, impossible/negative scores, result-vs-score mismatches, same-team rows, future-dated results, and partial xG.
  3. **`TeamNameResolver` & Alias Candidate Scanning:** Canonicalizes names at ingestion (`config/team_aliases.yaml`) and surfaces unmatched backfill aliases for human review.
  4. **Dixon-Coles (`models/dixon_coles.py`):** Clean `L-BFGS-B` MLE with `as_of` anchored exponential time-decay, `xg_blend_weight=0.35`, and capped Elo prior correction.
  5. **High-Frequency Odds Caching:** Redis latest-tick cache + hourly tick rollup + async dedup worker.

### 9. `Arjeytayor/SportsPredictionBot`
- **Verified Implementation:** 15 European leagues (29,438 matches from `football-data.co.uk`) walked forward across Poisson-Elo, Pi-ratings, Dixon-Coles (refit every 10 matches, `as_of`-anchored decay), and XGBoost, scored out-of-sample (`>= 2025-08-16`) on a common 5,837-match intersection and 1,125-match ensemble holdout against Pinnacle **opening (`PSH/D/A`)** and **closing (`PSCH/D/A`)** odds.
- **Key Measurement Takeaways (`METHODOLOGY.md`):**
  - Margin-free Pinnacle close scored **0.1981 RPS** vs. best fitted linear ensemble **0.2009**, XGBoost **0.2032**, Dixon-Coles **0.2065**, Pi-ratings **0.2119**, Poisson-Elo **0.2176**.
  - **Adverse selection proof:** Value betting (`p_model > (1+edge)/odds`) worsened every model (`-3.38%` to `-12.88%` ROI), and all 4 models posted negative CLV (`-0.39%` to `-0.97%`, worse than the `-0.768%` blind-favorite baseline).
  - **Positive Control:** Feeding the de-vigged closing line against the opening line returned `+5.14%` ROI over 687 value bets, proving the measurement harness correctly detects real edges.
  - **Unvalidated Modules:** `model_basketball.py` (`75`-line hardcoded sigmoid over last-10 point diff), volleyball, and MMA have no backtests or artifacts.

### 10. `filippos34/nba-forecast`
- **Verified Implementation:** Canonical tip-off-ordered Elo + official NBA injury report PDFs (polled every 15 min, frozen at `T-60` min) + ESPN API.
- **Validated Player Availability Formula:** `P(plays | T-60 status) * smoothed_minutes * blended(GameScore, RPM)` with 160-game halflife and 500-minute shrinkage. Pooled 2024–26 walk-forward Brier improved by `-0.0044` (`95% CI [-0.0075, -0.0012]`, 2,000 paired bootstrap resamples; fit strictly on 2021–24).
- **Disciplined Experimentation (`reports/experiments.md`):** Explicitly adopted `03c/03e` (strict availability) and `04/08` (`margin ~ N(sigma * Phi^-1(p), sigma)`, `sigma = 13.604` for spread derivation with `max_gap_pts = 1.0` cross-check), while rejecting timezone travel, Kalman rating variance, playoff K-tuning, and preseason roster priors that failed bootstrap CI gates.
- **Honest Benchmark & Privacy Guard:** Closing sportsbook line (`0.1948` Brier) beat the model (`0.2033`), getting `0.0` blend weight. Includes CI `public_guard.py` hygiene checks.

### 11. `galcesana/nba-predict`
- **Verified Implementation:** 12 seasons (`15,412` NBA games including `983` playoffs) from `nba_api`, anonymous team indices (`0–29`) to prevent memorization, GRU sequence + XGBoost + Elo + M1 player-value/projected-availability/lineup features (`CatBoost` + `LightGBM`) fused into `nextgen_full_value_tuned_v2` (`0.6159` log loss, `0.2133` Brier on `production_stack_showdown`), backed by a DuckDB + Parquet prospective Context Store and FastAPI + Streamlit.
- **Critical Lessons:**
  1. **No Expensive LLM Dependency Needed:** `src/nlp/extract_sentiment.py` runs a **deterministic keyword-scoring fallback**; structured game/injury/lineup features already drive the predictive gain (`enriched_no_confidence / catboost` `0.6172` vs `legacy / catboost` `0.6236`).
  2. **Never Force Platt Scaling Blindly:** On `production_stack_showdown.md`, Platt-calibrated variants (`*_platt`) **worsened** log loss (`0.6165 -> 0.6268`) and doubled ECE (`0.0417 -> 0.0646`) on CatBoost/LightGBM. Calibrators must compete against `none` (uncalibrated) on held-out validation splits.

### 12. `coenensam/tennis-match-predictor`
- **Verified Implementation:** 801k ATP + WTA matches (`2000–2026`) from Jeff Sackmann (`CC BY-NC-SA 4.0`).
- **Mathematical Contributions:**
  - Surface-adjusted Elo with **adaptive shrinkage** (weighting surface Elo down when surface sample count is small) + **idle-time decay** toward `1500` during player layoffs (computed without mutating global state).
  - 18 leak-free features (`XGBoost` `0.5825` log loss / `68.4%` acc vs. Surface Elo `0.5979` / `67.1%` acc on 132k test matches).
  - **Shin de-vig** bisection solver (`src/tennis_predictor/clv.py`) + **encompassing regression** (`outcome ~ b_close*logit(close) + b_model*logit(model)`) demonstrating `b_model = -0.141` against Pinnacle tour-level closing odds (`2,409` matched 2025–26 matches).
  - Low-confidence warning flag when ranked-opponent history is thin rather than hard-filtering predictions.

### 13. `ardagurkan9/tennis-match-predictor`
- **Verified Implementation:** ATP matches (`2000–2025`: `2000–2014` feature warmup, `2015–2023` train, `2024` validation, `2025` retrospective benchmark), combined with `tennis-data.co.uk` odds (`87.96%` match rate via audited surname+initial+date-window matcher).
- **Mathematical Contributions:**
  - Tournament-category Elo K-factors (`Grand Slam=40, Masters/Finals=32, ATP500/250=24, Davis Cup=20`), 20-match rolling serve/return/break-point features, and 14-day workload fatigue.
  - **Two-perspective symmetric prediction:** Evaluates both `(A vs B)` and `(B vs A)` rows and outputs `P(A>B) = (P(A,B) + 1 - P(B,A)) / 2`, surfacing `symmetry_gap` as a confidence diagnostic when `> 0.10`.
  - Expanding-window CV (`2020–2024`) ablation proved `Full LightGBM` (`0.6838` acc, `0.1994` Brier) outperforms both `Market-only LightGBM` (`0.6578`) and `Tennis-only LightGBM` (`0.6614`).
- **Limitations:** ATP-only (no WTA), lacks withdrawal/injury modeling, and `2025` metrics are retrospective due to iterative inspection.
