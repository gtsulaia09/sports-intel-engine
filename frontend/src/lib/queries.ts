import { sql } from "./db";
import { devigThreeWay, shinDevigTwoWay } from "./engines/calibration";
import { getProviderStatusList } from "./providers";

export interface SportSummaryRow {
  id: string;
  name: string;
  category: string;
  status: "active" | "experimental" | "unavailable";
  primary_metric: string;
  coverage_summary: string;
}

export interface CompetitionRow {
  id: string;
  sport_id: string;
  name: string;
  tier: number;
  surface: string | null;
  quality_score: number;
  quality_status: "healthy" | "degraded" | "stale" | "blocked";
}

export interface EventWithMeta {
  id: string;
  sport_id: string;
  sport_name: string;
  competition_id: string;
  competition_name: string;
  tier: number;
  quality_score: number;
  quality_status: string;
  home_name: string;
  away_name: string;
  scheduled_start_utc: string;
  status: "scheduled" | "finished" | "postponed";
  surface: string | null;
  venue_context: string | null;
  home_elo: number;
  away_elo: number;
  market_open_json: Record<string, number | string>;
  market_close_json: Record<string, number | string> | null;
  sport_features_json: Record<string, unknown>;
  result_json: Record<string, unknown> | null;
  devig_open: { home: number; draw?: number; away: number; overround: number };
  lock_id: string | null;
  locked_at_utc: string | null;
  record_sha256: string | null;
}

export interface ModelRow {
  id: string;
  sport_id: string;
  competition_scope: string;
  model_family: string;
  feature_mode: "odds_free" | "market_aware";
  calibrator_name: "none" | "platt" | "isotonic" | "beta";
  version_tag: string;
  brier_score: number;
  log_loss: number;
  rps_score: number | null;
  ece_overall: number;
  ece_ev_subset: number;
  bootstrap_ci_json: Record<string, unknown>;
  is_champion: boolean;
  trained_at_utc: string;
}

export interface LedgerRow {
  id: string;
  event_id: string;
  home_name: string;
  away_name: string;
  sport_id: string;
  competition_name: string;
  model_family: string;
  version_tag: string;
  feature_mode: string;
  market_key: string;
  predicted_probs_json: Record<string, number>;
  devig_market_probs_json: Record<string, number>;
  uncertainty_json: Record<string, unknown>;
  feature_snapshot_sha256: string;
  record_sha256: string;
  locked_at_utc: string;
  scheduled_start_utc: string;
  locked_by: string;
  outcome_label: string | null;
  brier_score: number | null;
  log_loss: number | null;
  rps_score: number | null;
  clv_delta: number | null;
  edge_at_lock: number | null;
  settled_at_utc: string | null;
}

function computeDevigOpen(sportId: string, mOpen: Record<string, number | string>) {
  if (sportId === "football") {
    const d = devigThreeWay(
      Number(mOpen.odds_home ?? 2.0),
      Number(mOpen.odds_draw ?? 3.4),
      Number(mOpen.odds_away ?? 3.6),
    );
    return {
      home: Number(d.pHome.toFixed(4)),
      draw: Number(d.pDraw.toFixed(4)),
      away: Number(d.pAway.toFixed(4)),
      overround: d.overround,
    };
  }
  const s = shinDevigTwoWay(Number(mOpen.odds_home ?? 1.9), Number(mOpen.odds_away ?? 1.9));
  return {
    home: Number(s.pA.toFixed(4)),
    away: Number(s.pB.toFixed(4)),
    overround: s.overround,
  };
}

export async function getSportsAndCompetitions() {
  const sports = await sql<SportSummaryRow>("SELECT * FROM sports ORDER BY CASE status WHEN 'active' THEN 1 WHEN 'experimental' THEN 2 ELSE 3 END, id");
  const competitions = await sql<CompetitionRow>("SELECT * FROM competitions ORDER BY tier ASC, quality_score DESC");
  return { sports, competitions };
}

export async function getEvents(sportFilter?: string): Promise<EventWithMeta[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT e.*, s.name AS sport_name, c.name AS competition_name, c.tier, c.quality_score, c.quality_status,
            ip.id AS lock_id, ip.locked_at_utc, ip.record_sha256
     FROM events e
     JOIN sports s ON s.id = e.sport_id
     JOIN competitions c ON c.id = e.competition_id
     LEFT JOIN LATERAL (
       SELECT id, locked_at_utc, record_sha256
       FROM immutable_predictions
       WHERE event_id = e.id
       ORDER BY locked_at_utc DESC
       LIMIT 1
     ) ip ON TRUE
     WHERE ($1::text IS NULL OR e.sport_id = $1)
     ORDER BY CASE WHEN e.status = 'scheduled' THEN 0 ELSE 1 END, e.scheduled_start_utc ASC`,
    [sportFilter && sportFilter !== "all" ? sportFilter : null],
  );

  return rows.map((r) => {
    const mOpen = r.market_open_json as Record<string, number | string>;
    return {
      ...(r as unknown as Omit<EventWithMeta, "devig_open">),
      scheduled_start_utc: new Date(String(r.scheduled_start_utc)).toISOString(),
      locked_at_utc: r.locked_at_utc ? new Date(String(r.locked_at_utc)).toISOString() : null,
      devig_open: computeDevigOpen(String(r.sport_id), mOpen),
    };
  });
}

export async function getEventById(id: string): Promise<EventWithMeta | null> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT e.*, s.name AS sport_name, c.name AS competition_name, c.tier, c.quality_score, c.quality_status,
            ip.id AS lock_id, ip.locked_at_utc, ip.record_sha256
     FROM events e
     JOIN sports s ON s.id = e.sport_id
     JOIN competitions c ON c.id = e.competition_id
     LEFT JOIN LATERAL (
       SELECT id, locked_at_utc, record_sha256
       FROM immutable_predictions
       WHERE event_id = e.id
       ORDER BY locked_at_utc DESC
       LIMIT 1
     ) ip ON TRUE
     WHERE e.id = $1`,
    [id],
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    ...(r as unknown as Omit<EventWithMeta, "devig_open">),
    scheduled_start_utc: new Date(String(r.scheduled_start_utc)).toISOString(),
    locked_at_utc: r.locked_at_utc ? new Date(String(r.locked_at_utc)).toISOString() : null,
    devig_open: computeDevigOpen(String(r.sport_id), r.market_open_json as Record<string, number | string>),
  };
}

export async function getModels(sportFilter?: string): Promise<ModelRow[]> {
  return sql<ModelRow>(
    `SELECT * FROM model_registry
     WHERE ($1::text IS NULL OR sport_id = $1)
     ORDER BY sport_id, is_champion DESC, brier_score ASC`,
    [sportFilter && sportFilter !== "all" ? sportFilter : null],
  );
}

export async function getLedger(sportFilter?: string): Promise<LedgerRow[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT ip.*, e.home_name, e.away_name, e.sport_id, c.name AS competition_name,
            mr.model_family, mr.version_tag,
            pe.outcome_label, pe.brier_score, pe.log_loss, pe.rps_score, pe.clv_delta, pe.edge_at_lock, pe.settled_at_utc
     FROM immutable_predictions ip
     JOIN events e ON e.id = ip.event_id
     JOIN competitions c ON c.id = e.competition_id
     JOIN model_registry mr ON mr.id = ip.model_id
     LEFT JOIN prediction_evaluations pe ON pe.prediction_id = ip.id
     WHERE ($1::text IS NULL OR e.sport_id = $1)
     ORDER BY ip.locked_at_utc DESC`,
    [sportFilter && sportFilter !== "all" ? sportFilter : null],
  );
  return rows.map((r) => ({
    ...(r as unknown as LedgerRow),
    locked_at_utc: new Date(String(r.locked_at_utc)).toISOString(),
    scheduled_start_utc: new Date(String(r.scheduled_start_utc)).toISOString(),
    settled_at_utc: r.settled_at_utc ? new Date(String(r.settled_at_utc)).toISOString() : null,
  }));
}

export async function getAdminBundle() {
  const aliases = await sql<Record<string, unknown>>(
    "SELECT * FROM alias_review_queue ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, updated_at_utc DESC",
  );
  const audits = await sql<Record<string, unknown>>(
    "SELECT * FROM audit_logs ORDER BY created_at_utc DESC LIMIT 25",
  );
  const competitions = await sql<CompetitionRow>("SELECT * FROM competitions ORDER BY quality_score ASC");
  const providers = getProviderStatusList();
  return { aliases, audits, competitions, providers };
}
