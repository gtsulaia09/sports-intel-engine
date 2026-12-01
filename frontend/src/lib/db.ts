import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import {
  buildSeedEvents,
  SEED_ALIASES,
  SEED_COMPETITIONS,
  SEED_MODELS,
  SEED_SPORTS,
} from "./seed-data";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let localDbPromise: Promise<PGlite> | undefined;
let seedPromise: Promise<void> | undefined;

async function runSql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }
  localDbPromise ??= startLocalPglite().catch((err: unknown) => {
    localDbPromise = undefined;
    throw err;
  });
  const db = await localDbPromise;
  return (await db.query<T>(text, params)).rows;
}

async function startLocalPglite(): Promise<PGlite> {
  const db = new PGlite();
  const migrationsDir = path.join(process.cwd(), "migrations");
  const files = (await readdir(migrationsDir).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(path.join(migrationsDir, file), "utf8"));
  }
  return db;
}

async function ensureSeeded(): Promise<void> {
  seedPromise ??= (async () => {
    const existing = await runSql<{ count: string }>("SELECT COUNT(*)::text AS count FROM sports");
    if (Number(existing[0]?.count ?? 0) > 0) return;

    for (const s of SEED_SPORTS) {
      await runSql(
        `INSERT INTO sports (id, name, category, status, primary_metric, coverage_summary)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
        [s.id, s.name, s.category, s.status, s.primary_metric, s.coverage_summary],
      );
    }

    for (const c of SEED_COMPETITIONS) {
      await runSql(
        `INSERT INTO competitions (id, sport_id, name, tier, surface, quality_score, quality_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
        [c.id, c.sport_id, c.name, c.tier, c.surface, c.quality_score, c.quality_status],
      );
    }

    for (const m of SEED_MODELS) {
      await runSql(
        `INSERT INTO model_registry (
          id, sport_id, competition_scope, model_family, feature_mode, calibrator_name,
          version_tag, brier_score, log_loss, rps_score, ece_overall, ece_ev_subset,
          bootstrap_ci_json, is_champion
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)
        ON CONFLICT (id) DO NOTHING`,
        [
          m.id,
          m.sport_id,
          m.competition_scope,
          m.model_family,
          m.feature_mode,
          m.calibrator_name,
          m.version_tag,
          m.brier_score,
          m.log_loss,
          m.rps_score,
          m.ece_overall,
          m.ece_ev_subset,
          JSON.stringify(m.bootstrap_ci_json),
          m.is_champion,
        ],
      );
    }

    const { events, lockedPredictions } = buildSeedEvents();
    for (const ev of events) {
      await runSql(
        `INSERT INTO events (
          id, sport_id, competition_id, home_name, away_name, scheduled_start_utc,
          status, surface, venue_context, home_elo, away_elo,
          market_open_json, market_close_json, sport_features_json, result_json
        ) VALUES ($1,$2,$3,$4,$5,$6::timestamptz,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb)
        ON CONFLICT (id) DO NOTHING`,
        [
          ev.id,
          ev.sport_id,
          ev.competition_id,
          ev.home_name,
          ev.away_name,
          ev.scheduled_start_utc,
          ev.status,
          ev.surface,
          ev.venue_context,
          ev.home_elo,
          ev.away_elo,
          JSON.stringify(ev.market_open_json),
          ev.market_close_json ? JSON.stringify(ev.market_close_json) : null,
          JSON.stringify(ev.sport_features_json),
          ev.result_json ? JSON.stringify(ev.result_json) : null,
        ],
      );
    }

    for (const p of lockedPredictions) {
      await runSql(
        `INSERT INTO immutable_predictions (
          id, event_id, model_id, feature_mode, market_key,
          predicted_probs_json, devig_market_probs_json, uncertainty_json,
          feature_snapshot_sha256, record_sha256, locked_at_utc, scheduled_start_utc, locked_by
        ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10,$11::timestamptz,$12::timestamptz,$13)
        ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.event_id,
          p.model_id,
          p.feature_mode,
          p.market_key,
          JSON.stringify(p.predicted_probs_json),
          JSON.stringify(p.devig_market_probs_json),
          JSON.stringify(p.uncertainty_json),
          p.feature_snapshot_sha256,
          p.record_sha256,
          p.locked_at_utc,
          p.scheduled_start_utc,
          p.locked_by,
        ],
      );
      if (p.evaluation) {
        const e = p.evaluation;
        await runSql(
          `INSERT INTO prediction_evaluations (
            prediction_id, outcome_label, brier_score, log_loss, rps_score,
            clv_delta, edge_at_lock, settled_at_utc
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz)
          ON CONFLICT (prediction_id) DO NOTHING`,
          [
            e.prediction_id,
            e.outcome_label,
            e.brier_score,
            e.log_loss,
            e.rps_score,
            e.clv_delta,
            e.edge_at_lock,
            e.settled_at_utc,
          ],
        );
      }
    }

    for (const a of SEED_ALIASES) {
      await runSql(
        `INSERT INTO alias_review_queue (
          id, provider_name, sport_id, raw_name, suggested_canonical, similarity_score, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [a.id, a.provider_name, a.sport_id, a.raw_name, a.suggested_canonical, a.similarity_score, a.status],
      );
    }

    await runSql(
      `INSERT INTO audit_logs (id, actor_sub, actor_label, action, target_type, target_id, details_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT (id) DO NOTHING`,
      [
        "aud_init_001",
        "system",
        "Platform Bootstrap",
        "SEED_BASELINE_CORPUS",
        "platform",
        "v1",
        JSON.stringify({ sports: 5, models: SEED_MODELS.length, note: "Walk-forward validated initial slate" }),
      ],
    );
  })().catch((err) => {
    seedPromise = undefined;
    throw err;
  });

  await seedPromise;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ensureSeeded();
  return runSql<T>(text, params);
}

export function isUsingRemotePostgres(): boolean {
  return databaseUrl !== "";
}
