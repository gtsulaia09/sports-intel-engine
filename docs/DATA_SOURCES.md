# Data Sources, Provider Adapters & Quality Gates

## 1. Free-First Provider Strategy (Zero-Secret Local & Demo Capability)

Every ingestion adapter lives behind a typed `DataProvider` interface in `backend/app/data_providers/` using async `httpx` + `tenacity` exponential backoff, rate limiting, and explicit provenance logging.

| Sport | Primary Free / Public Sources | Optional Keyed Enrichment | License / Usage Notes |
|---|---|---|---|
| **Football / Soccer** | `football-data.co.uk` (CSVs w/ results + Pinnacle open/close `PSH/D/A`, `PSCH/D/A`), `ClubElo` API, `OpenLigaDB` / public fixture feeds | `API-Football` (`FOOTBALL_API_KEY`), `The Odds API` (`ODDS_API_KEY`), `Understat` xG | Free CSVs power complete backtests without paid keys |
| **NBA** | `nba_api` (NBA Stats endpoints), official NBA Injury Report PDFs (`ak-static.cms.nba.com`), ESPN public scoreboard JSON | `The Odds API` (`ODDS_API_KEY`), `BallDontLie` | Injury PDFs archived with exact UTC fetch timestamp for `T-60` freezes |
| **EuroLeague** | `euroleague-api` Python package + official EuroLeague Live XML/JSON feeds | `The Odds API` (`ODDS_API_KEY`) | Official box scores, schedules, and standings |
| **Tennis (ATP & WTA)** | Jeff Sackmann `tennis_atp` & `tennis_wta` GitHub datasets + `tennis-data.co.uk` historical match odds | Live tour schedule / `The Odds API` (`ODDS_API_KEY`) | **Important:** Sackmann data is `CC BY-NC-SA 4.0` (attribute clearly; non-commercial terms apply to bundled raw data) |

---

## 2. Canonical Normalization & Alias Resolution

1. **Deterministic Normalization:** Unicode NFKC normalization, lowercase stripping, FC/CF/BC token handling, and surname+initial+date-window matching for tennis (`ardagurkan9` pattern).
2. **Alias Review Queue (`alias_review_queue`):** Unmatched provider names never silently fail or get guessed with random fallbacks. Unresolved records enter the Admin Alias Queue with top fuzzy candidates for 1-click confirmation.

---

## 3. Data Quality Auditor (`DataQualityAuditor`)

Before predictions are marked `healthy`, each competition & event passes automated readiness checks (`0–100` score):
1. **Freshness Check:** Flags stale fixtures, missing recent results, or missing `T-60` NBA injury snapshots.
2. **Duplicate & Identity Integrity:** Detects duplicate fixture keys or self-vs-self team/player rows.
3. **Cross-Source & Score Consistency:** Detects winner-vs-score mismatches, negative/impossible scores, and conflicting scores across providers.
4. **Temporal Integrity:** Rejects any finished result with `scheduled_start_utc > now_utc` or odds snapshot with `captured_at_utc > scheduled_start_utc` from pre-match training splits.
5. **Partial Feature Coverage:** Flags incomplete xG or serve-stat availability, triggering Tier 2/3 safety shrinkage automatically rather than imputing bogus constants.
