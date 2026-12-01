# Integration Matrix — Adopt, Improve, Rewrite, or Reject

This matrix maps specific components, algorithms, data providers, and engineering practices from all **13 source repositories** to explicit clean-room implementation decisions for `sports-intelligence-platform`.

> **Licensing Policy:** Only `#1, #5, #6, #7, #12` carry explicit `MIT` license files/metadata; `#2, #8, #9, #10, #11, #13` lack formal license declarations; `#3` & `#4` conflict with metadata; Jeff Sackmann datasets (`#12/#13`) are `CC BY-NC-SA 4.0`. Consequently, **no source code is copy-pasted**: every module in `sports-intelligence-platform` is implemented clean-room using verified mathematical specifications and architectural patterns.

---

## 1. Platform Architecture & Engineering Matrix

| Component | Source Repo(s) | Decision | Target Implementation in New Platform |
|---|---|---|---|
| Typed Python 3.12 toolchain (`uv`, Ruff, strict `mypy`, Pydantic v2, Polars/Parquet + Postgres) | `#7 Kevinbeltran123` | **ADOPT & ADAPT** | Core backend standard in `backend/` with Alembic SQL migrations and Vercel-compatible API boundaries |
| Swappable `ModelSpec` registry contract | `#1 tcharos`, `#5 GeorgiosLymperis` | **ADOPT & IMPROVE** | Unified `(sport, competition_scope, market, family)` `SportEngine` + MLflow registry with validation-selected calibrators |
| Mutation-based temporal leakage test suite (`test_leakage.py`) | `#6 JanoTheDev`, `#13 ardagurkan9` | **ADOPT** | Mandatory CI gate for all 5 sports: corrupt future scores, post-match stats, and future odds; assert identical pre-match features |
| Pre-kickoff SHA-256 immutable prediction locks | `#7 Kevinbeltran123`, `#10 filippos34` | **ADOPT & IMPROVE** | PostgreSQL `immutable_predictions` ledger with `record_sha256` + `feature_snapshot_sha256`, DB update-block triggers |
| Data quality readiness gate & tiered shrinkage | `#8 yukunai` | **ADOPT & EXTEND** | Cross-sport `DataQualityAuditor` checking duplicates, cross-source conflicts, impossible stats, future dates, partial stats, and staleness |
| Canonical entity & alias resolver + scan queue | `#8 yukunai`, `#13 ardagurkan9` | **ADOPT & IMPROVE** | Unified `canonical_entities` + `provider_entity_mappings` + admin alias-review queue with confidence scoring |
| Async heavy ML vs. web serving separation | `#5`, `#6`, `#7`, `#8` + Vercel constraint | **REWRITE FOR VERCEL** | Vercel hosts Next.js 15 UI + FastAPI/serverless API gateway + Vercel Cron; heavy ML training, backtests & PyMC run in GitHub Actions / containerized worker writing artifacts & DB tables |
| Public privacy/compliance CI guard | `#10 filippos34` | **ADOPT** | CI check preventing leaked credentials, raw local paths, or restricted non-commercial data exports |
| Live LLM sentiment / narrative enrichment | `#9 Arjeytayor`, `#11 galcesana` | **REJECT (LLM) / OPTIONAL** | Use deterministic structured signals (`#11` keyword/injury signals); do not require paid LLM APIs for predictions |
| Synthetic data generators / hardcoded heuristic fallbacks | `#3 ashok9847` | **REJECT** | Never generate fake H2H or synthetic training data; display explicit `insufficient_data` / `experimental` states instead |
| Broken feature builder (`prediict`) | `#4 thedatadoktor` | **REJECT** | Do not reuse form/home-advantage/momentum logic or hardcoded-odds backtesting |

---

## 2. Sport-by-Sport Modeling & Feature Matrix

### Football / Soccer

| Algorithm / Feature | Source Repo(s) | Decision | Notes & Validation Gate |
|---|---|---|---|
| Dixon-Coles bivariate Poisson (`L-BFGS-B`, `as_of` decay, xG target blend, Elo prior cap) | `#5`, `#6`, `#7`, `#8`, `#9` | **ADOPT & IMPROVE** | Primary goal-grid engine for 1X2, Double Chance, BTTS, O/U, Exact Score; fit `rho` via MLE per competition |
| Leakage-safe internal Elo + Pi-ratings | `#2`, `#8`, `#9` | **ADOPT** | Always compute chronologically before match result updates; use Pi-ratings as features & baseline |
| GBDT multi-family (XGBoost, LightGBM, CatBoost, `HistGBM`) + Logistic/MLP | `#1`, `#5`, `#6`, `#7` | **ADOPT** | Train separately for `odds_free` vs. `market_aware` modes; run per-group feature ablations |
| Nested out-of-fold Logistic stacking | `#7 Kevinbeltran123` | **ADOPT** | Promote ensemble per `(competition, market)` only if walk-forward RPS/Log Loss CI beats best single model |
| PyMC Bayesian Poisson / Negative Binomial | `#5 GeorgiosLymperis` | **IMPROVE (OFFLINE)** | Run in scheduled ML worker for Tier 1 leagues as challenger/calibration reference |
| Tier 3 conservative safety shrinkage | `#8 yukunai` | **ADOPT** | Automatically dampens extreme probabilities when recent sample depth or calibration score is low |
| Diagonal-inflated Poisson / Squad market value | `#7 Kevinbeltran123` | **REJECT (DEFAULT)** | Empirically failed to improve World Cup calibration (`below-gate`); keep disabled unless challenger proves gain |
| Fixed `rho = -0.10` / Playwright Flashscore | `#1`, `#2` | **REJECT** | Fit `rho` via MLE; prefer structured public/licensed APIs over brittle browser scraping |

### Basketball — NBA

| Algorithm / Feature | Source Repo(s) | Decision | Notes & Validation Gate |
|---|---|---|---|
| Canonical tip-off-ordered Elo (carryover + home court + B2B) | `#10 filippos34`, `#11 galcesana` | **ADOPT** | Core baseline & strength feature |
| `T-60` Official Injury Report Player Availability layer (`P(plays\|status) * minutes * player_value`) | `#10 filippos34` | **ADOPT** | Only basketball feature proven via paired-bootstrap CI (`-0.0044` Brier) using timestamped pre-tip reports |
| Enriched CatBoost / LightGBM + GRU/MLP sequence & tabular fusion | `#11 galcesana` | **IMPROVE & GATE** | Include `CatBoost` + `LightGBM` + `XGBoost` + `LogReg`; only promote neural/GRU fusion if paired-bootstrap CI beats tabular+availability |
| Derived Normal margin `N(sigma * Phi^-1(p), sigma)` + standalone spread/total check | `#10 filippos34` | **ADOPT** | Flag games where derived vs. standalone margin gap exceeds threshold (`1.0` pt) |
| Timezone travel, Kalman variance, playoff K-tuning, preseason roster prior | `#10 filippos34` | **REJECT (DEFAULT)** | All rejected in `filippos34/reports/experiments.md` after failing bootstrap CI gates |
| 75-line hardcoded basketball sigmoid | `#9 Arjeytayor` | **REJECT** | Unvalidated heuristic |

### Basketball — EuroLeague

| Algorithm / Feature | Source Repo(s) | Decision | Notes & Validation Gate |
|---|---|---|---|
| Regularized Logistic Regression on 6 matchup diffs (`elo_diff`, `pm10_diff`, `venue_win_diff`, 7d-capped `rest_diff`, `b2b_diff`, `is_eurocup`) + Ridge totals | `#1 tcharos` | **ADOPT AS PRIMARY** | Empirically outperformed XGBoost on ~4k-game EuroLeague/EuroCup corpus (`0.2165` vs `0.2258` Brier) |
| GBDTs (XGBoost / LightGBM) | `#1 tcharos` | **CHALLENGER ONLY** | Keep gated behind paired-bootstrap CI validation; never transfer NBA parameters directly |
| `euroleague-api` + official XML/JSON adapters | `#1`, `#2` | **ADOPT** | Dedicated EuroLeague ingestion & canonical club mapping |

### Tennis — ATP & WTA (Separate Engines)

| Algorithm / Feature | Source Repo(s) | Decision | Notes & Validation Gate |
|---|---|---|---|
| Surface-adjusted Elo with adaptive shrinkage + idle-time decay + tour-tier K-factors | `#12 coenensam`, `#13 ardagurkan9` | **ADOPT & COMBINE** | Separate ATP and WTA Elo trackers; adaptive surface shrinkage prevents 1500-prior distortion on unplayed surfaces |
| 20-match rolling serve/return/BP stats + 14d workload + overall/surface H2H + SOS | `#12`, `#13` | **ADOPT** | Strictly computed prior to match date; separate feature distributions for ATP vs. WTA (BO3 vs. BO5 handling) |
| Two-perspective symmetric prediction + `symmetry_gap` diagnostic | `#13 ardagurkan9` | **ADOPT** | Average `(P(A,B) + 1 - P(B,A))/2`; surface `symmetry_gap > 0.10` or sparse history warnings |
| LightGBM / XGBoost / LogReg comparison per tour | `#12`, `#13` | **ADOPT** | Train & evaluate ATP and WTA independently; track both `odds_free` and `market_aware` variants |
| Set / Game totals & handicaps | — | **EXPERIMENTAL / GATED** | Expose only on matches/tours with verified historical set/game score distributions & calibrated models |

### Additional Extensible Sports (Post-MVP Plugins)

| Sport | Source Repo(s) | Decision | Plan |
|---|---|---|---|
| Baseball (MLB) | `#3 ashok9847` | **OPTIONAL PLUGIN** | Clean `SportPlugin` slot using real Retrosheet gamelogs + Pythagorean/Elo + pitcher/rest features (rejecting `#3` heuristics) |
| Volleyball / MMA / Cricket / F1 | `#3`, `#9` | **DEFERRED PLUGINS** | Architecture supports adding via `SportPlugin`, marked `unavailable` until real historical data & walk-forward backtests exist |

---

## 3. Evaluation, Calibration & Market Efficiency Matrix

| Practice | Source Repo(s) | Decision | Implementation Rule |
|---|---|---|---|
| Proper scoring rules (RPS, Brier, Log Loss, ECE) as primary rankers | `#5`, `#6`, `#7`, `#9`, `#10`, `#11`, `#12` | **ADOPT** | Never rank or promote models by Accuracy alone |
| Validation-selected calibration (`none`, `Platt`, `Isotonic`, `Beta`) | `#1`, `#6`, `#7`, `#11` | **ADOPT & IMPROVE** | Include `none` (raw) as a candidate (`#11` showed Platt can worsen tree models); choose on validation split, never test set |
| Selection-conditional ECE monitoring (on `+EV` / high-edge subset) | `#6 JanoTheDev` | **ADOPT** | Alert whenever `+EV` subset ECE diverges from aggregate ECE to prevent longshot adverse selection |
| Shin de-vig (2-way) & multiplicative/power de-vig (3-way) | `#9`, `#12`, `#13` | **ADOPT** | Strip overround before forecasting comparisons; keep vig for realistic betting ROI simulations |
| Pinnacle Open vs. Close CLV + Encompassing Regression (`b_model`) + Positive Control test | `#9 Arjeytayor`, `#12 coenensam` | **ADOPT** | Mandatory evaluation suite; positive control must pass in CI |
| Paired-bootstrap 95% CIs (`2,000` resamples) & multiplicity checks | `#9`, `#10` | **ADOPT** | Required before promoting any model or claiming significance on any single league/sport cell |
