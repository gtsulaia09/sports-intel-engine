# Database Design — PostgreSQL Schema & Immutability Guarantees

## 1. Core Design Principles
1. **Strict Temporal Separation:** Every fixture, rating snapshot, injury snapshot, odds tick, and prediction stores UTC timestamps (`TIMESTAMPTZ`), with explicit `captured_at_utc` / `as_of_utc` fields so training and backtesting can never query future information.
2. **Canonical Identity Layer:** Teams and players are normalized across disparate providers (`football-data.co.uk`, `clubelo`, `nba_api`, `euroleague-api`, `sackmann`, `tennis-data.co.uk`, `the-odds-api`) via `canonical_entities`, `provider_entity_mappings`, and `alias_review_queue`.
3. **Immutable Pre-Event Ledger:** Once a prediction row is inserted into `immutable_predictions`, a PostgreSQL `BEFORE UPDATE OR DELETE` trigger rejects any modification to probabilities, inputs hash, model version, or lock timestamp. Settlement results live in a separate `prediction_evaluations` table.

---

## 2. Core Tables

### Reference & Entity Resolution
- `sports` (`id`, `slug` e.g. `football`, `nba`, `euroleague`, `atp`, `wta`, `name`, `status` [`active|experimental|unavailable`])
- `competitions` (`id`, `sport_id`, `slug`, `name`, `country_or_tour`, `tier` [`1|2|3`], `surface_type` nullable)
- `seasons` (`id`, `competition_id`, `label`, `start_date`, `end_date`)
- `canonical_entities` (`id`, `sport_id`, `entity_type` [`team|player`], `canonical_name`, `country_code`, `metadata_json`, `created_at`)
- `provider_entity_mappings` (`id`, `provider_name`, `external_id_or_name`, `entity_id`, `confidence`, `verified_by`, `created_at`) — unique on `(provider_name, external_id_or_name, sport_id)`
- `alias_review_queue` (`id`, `provider_name`, `sport_id`, `raw_name`, `suggested_entity_id`, `similarity_score`, `status` [`pending|approved|rejected`], `reviewed_by`, `created_at`)

### Events, Lineups & Market Snapshots
- `events` (`id`, `sport_id`, `competition_id`, `season_id`, `home_entity_id`, `away_entity_id`, `scheduled_start_utc`, `status` [`scheduled|live|finished|postponed|cancelled`], `venue`, `surface`, `tournament_category`, `best_of_sets`, `neutral_site`, `created_at`, `updated_at`)
- `event_results` (`event_id` PK/FK, `home_score`, `away_score`, `winner_side` [`home|away|draw|void`], `set_scores_json`, `home_xg`, `away_xg`, `box_stats_json`, `settled_at_utc`, `source_provider`)
- `injury_snapshots` (`id`, `event_id`, `entity_id`, `player_name`, `report_timestamp_utc`, `freeze_window_tag` [`T-60|T-15|latest`], `status` [`OUT|DOUBTFUL|QUESTIONABLE|PROBABLE|AVAILABLE`], `play_prob`, `expected_minutes`, `player_value_score`, `source_url`)
- `odds_snapshots` (`id`, `event_id`, `provider`, `bookmaker`, `market_key` [`1x2|moneyline|spread|total|btts`], `line_value`, `odds_home`, `odds_draw`, `odds_away`, `implied_home_devig`, `implied_draw_devig`, `implied_away_devig`, `overround`, `snapshot_kind` [`open|tick|close`], `captured_at_utc`)

### Ratings, Models, Immutable Predictions & Evaluations
- `elo_rating_history` (`id`, `sport_id`, `entity_id`, `event_id`, `surface`, `rating_before`, `rating_after`, `as_of_utc`)
- `model_registry` (`id`, `sport_id`, `competition_scope`, `market_key`, `model_family`, `feature_mode` [`odds_free|market_aware`], `calibrator_name` [`none|platt|isotonic|beta`], `version_tag`, `artifact_uri`, `metrics_json`, `is_champion`, `status` [`candidate|champion|archived|rejected`], `trained_at_utc`)
- `immutable_predictions` (`id`, `event_id`, `model_id`, `market_key`, `feature_mode`, `predicted_probs_json`, `raw_probs_json`, `fair_odds_json`, `derived_margin_json`, `uncertainty_json`, `feature_snapshot_sha256`, `record_sha256`, `locked_at_utc`, `scheduled_start_utc`)
  - **Constraint:** `CHECK (locked_at_utc <= scheduled_start_utc)`
  - **Trigger:** `prevent_immutable_prediction_mutation` blocks `UPDATE` and `DELETE`.
- `prediction_evaluations` (`prediction_id` PK/FK, `settled_at_utc`, `outcome_label`, `brier_score`, `log_loss`, `rps_score`, `closing_bookmaker`, `closing_devig_probs_json`, `clv_delta`, `edge_at_lock`, `ev_selected`, `simulated_pnl_unit`)

### Quality, Auth, Jobs & Audit
- `data_quality_reports` (`id`, `sport_id`, `competition_id`, `score_0_100`, `status` [`healthy|degraded|stale|blocked`], `checks_json`, `evaluated_at_utc`)
- `users` (`id`, `email`, `password_hash`, `role` [`viewer|analyst|admin`], `is_active`, `created_at`)
- `job_runs` (`id`, `job_type`, `sport_id`, `status` [`queued|running|succeeded|failed`], `triggered_by`, `external_run_url`, `summary_json`, `started_at_utc`, `finished_at_utc`)
- `audit_logs` (`id`, `actor_user_id`, `action`, `target_type`, `target_id`, `details_json`, `ip_hash`, `created_at_utc`)
