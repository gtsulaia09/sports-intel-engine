-- 001_init.sql: Sports Intelligence Platform core relational schema
CREATE TABLE IF NOT EXISTS sports (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'experimental', 'unavailable')),
  primary_metric TEXT NOT NULL,
  coverage_summary TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitions (
  id TEXT PRIMARY KEY,
  sport_id TEXT NOT NULL REFERENCES sports(id),
  name TEXT NOT NULL,
  tier INTEGER NOT NULL CHECK (tier IN (1, 2, 3)),
  surface TEXT,
  quality_score INTEGER NOT NULL,
  quality_status TEXT NOT NULL CHECK (quality_status IN ('healthy', 'degraded', 'stale', 'blocked'))
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  sport_id TEXT NOT NULL REFERENCES sports(id),
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  home_name TEXT NOT NULL,
  away_name TEXT NOT NULL,
  scheduled_start_utc TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'finished', 'postponed')),
  surface TEXT,
  venue_context TEXT,
  home_elo REAL NOT NULL,
  away_elo REAL NOT NULL,
  market_open_json JSONB NOT NULL,
  market_close_json JSONB,
  sport_features_json JSONB NOT NULL,
  result_json JSONB
);

CREATE TABLE IF NOT EXISTS model_registry (
  id TEXT PRIMARY KEY,
  sport_id TEXT NOT NULL REFERENCES sports(id),
  competition_scope TEXT NOT NULL,
  model_family TEXT NOT NULL,
  feature_mode TEXT NOT NULL CHECK (feature_mode IN ('odds_free', 'market_aware')),
  calibrator_name TEXT NOT NULL CHECK (calibrator_name IN ('none', 'platt', 'isotonic', 'beta')),
  version_tag TEXT NOT NULL,
  brier_score REAL NOT NULL,
  log_loss REAL NOT NULL,
  rps_score REAL,
  ece_overall REAL NOT NULL,
  ece_ev_subset REAL NOT NULL,
  bootstrap_ci_json JSONB NOT NULL,
  is_champion BOOLEAN NOT NULL DEFAULT FALSE,
  trained_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS immutable_predictions (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  model_id TEXT NOT NULL REFERENCES model_registry(id),
  feature_mode TEXT NOT NULL CHECK (feature_mode IN ('odds_free', 'market_aware')),
  market_key TEXT NOT NULL,
  predicted_probs_json JSONB NOT NULL,
  devig_market_probs_json JSONB NOT NULL,
  uncertainty_json JSONB NOT NULL,
  feature_snapshot_sha256 TEXT NOT NULL,
  record_sha256 TEXT NOT NULL,
  locked_at_utc TIMESTAMPTZ NOT NULL,
  scheduled_start_utc TIMESTAMPTZ NOT NULL,
  locked_by TEXT NOT NULL,
  CHECK (locked_at_utc <= scheduled_start_utc)
);

CREATE OR REPLACE FUNCTION prevent_immutable_prediction_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'immutable_predictions records cannot be updated or deleted after lock';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_predictions_lock ON immutable_predictions;
CREATE TRIGGER trg_immutable_predictions_lock
BEFORE UPDATE OR DELETE ON immutable_predictions
FOR EACH ROW EXECUTE FUNCTION prevent_immutable_prediction_mutation();

CREATE TABLE IF NOT EXISTS prediction_evaluations (
  prediction_id TEXT PRIMARY KEY REFERENCES immutable_predictions(id),
  outcome_label TEXT NOT NULL,
  brier_score REAL NOT NULL,
  log_loss REAL NOT NULL,
  rps_score REAL,
  clv_delta REAL NOT NULL,
  edge_at_lock REAL NOT NULL,
  settled_at_utc TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS alias_review_queue (
  id TEXT PRIMARY KEY,
  provider_name TEXT NOT NULL,
  sport_id TEXT NOT NULL REFERENCES sports(id),
  raw_name TEXT NOT NULL,
  suggested_canonical TEXT NOT NULL,
  similarity_score REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by TEXT,
  updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_sub TEXT NOT NULL,
  actor_label TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details_json JSONB NOT NULL,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_sport_start ON events (sport_id, scheduled_start_utc);
CREATE INDEX IF NOT EXISTS idx_immutable_event ON immutable_predictions (event_id, locked_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_alias_status ON alias_review_queue (status, sport_id);
