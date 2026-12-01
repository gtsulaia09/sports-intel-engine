import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireOperator } from "@/lib/auth";
import { sql } from "@/lib/db";
import { sha256Hex } from "@/lib/engines/calibration";
import { getEventById } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireOperator(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as {
    eventId?: string;
    featureMode?: "odds_free" | "market_aware";
  } | null;

  if (!body?.eventId) {
    return NextResponse.json({ error: "eventId is required" }, { status: 400 });
  }

  const event = await getEventById(body.eventId);
  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const now = new Date();
  const scheduled = new Date(event.scheduled_start_utc);
  if (now.getTime() > scheduled.getTime() || event.status === "finished") {
    return NextResponse.json(
      { error: "Cannot lock prediction after scheduled kickoff/tip-off" },
      { status: 409, headers: { "cache-control": "private, no-store" } },
    );
  }

  const featureMode = body.featureMode === "market_aware" ? "market_aware" : "odds_free";
  const models = await sql<{ id: string }>(
    `SELECT id FROM model_registry WHERE sport_id = $1 AND feature_mode = $2 ORDER BY is_champion DESC, brier_score ASC LIMIT 1`,
    [event.sport_id, featureMode],
  );
  const fallbackModels =
    models.length > 0
      ? models
      : await sql<{ id: string }>(
          `SELECT id FROM model_registry WHERE sport_id = $1 ORDER BY is_champion DESC LIMIT 1`,
          [event.sport_id],
        );
  if (fallbackModels.length === 0) {
    return NextResponse.json({ error: "No calibrated model registered for sport" }, { status: 400 });
  }

  const modelId = fallbackModels[0].id;
  const isFootball = event.sport_id === "football";
  const features = event.sport_features_json as Record<string, unknown>;
  const computed = (features.computed ?? {}) as Record<string, number>;
  const mktAware = (features.market_aware_probs ?? {}) as Record<string, number>;

  const predProbs: Record<string, number> =
    featureMode === "market_aware" && Object.keys(mktAware).length > 0
      ? mktAware
      : isFootball
        ? { home: computed.pHome, draw: computed.pDraw, away: computed.pAway }
        : {
            home: computed.pHome ?? computed.pSymmetricA,
            away: computed.pAway ?? computed.pSymmetricB,
          };

  const devigMap: Record<string, number> = isFootball
    ? {
        home: event.devig_open.home,
        draw: event.devig_open.draw ?? 0.25,
        away: event.devig_open.away,
      }
    : {
        home: event.devig_open.home,
        away: event.devig_open.away,
      };

  const lockedAt = now.toISOString();
  const featureHash = sha256Hex({ event_id: event.id, as_of: lockedAt, featureMode, features });
  const recordHash = sha256Hex({
    event_id: event.id,
    model_id: modelId,
    featureMode,
    predProbs,
    featureHash,
    lockedAt,
  });
  const id = `pred_${randomUUID().slice(0, 12)}`;

  await sql(
    `INSERT INTO immutable_predictions (
      id, event_id, model_id, feature_mode, market_key,
      predicted_probs_json, devig_market_probs_json, uncertainty_json,
      feature_snapshot_sha256, record_sha256, locked_at_utc, scheduled_start_utc, locked_by
    ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10,$11::timestamptz,$12::timestamptz,$13)`,
    [
      id,
      event.id,
      modelId,
      featureMode,
      isFootball ? "1x2" : "moneyline",
      JSON.stringify(predProbs),
      JSON.stringify(devigMap),
      JSON.stringify({
        calibration_tier: event.quality_status === "healthy" ? "calibrated" : "caution",
        quality_score: event.quality_score,
        symmetry_gap: computed.symmetryGap ?? null,
      }),
      featureHash,
      recordHash,
      lockedAt,
      event.scheduled_start_utc,
      identity.email || identity.name || identity.sub,
    ],
  );

  await sql(
    `INSERT INTO audit_logs (id, actor_sub, actor_label, action, target_type, target_id, details_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [
      `aud_${randomUUID().slice(0, 10)}`,
      identity.sub,
      identity.name || identity.email || "operator",
      "LOCK_IMMUTABLE_PREDICTION",
      "event",
      event.id,
      JSON.stringify({ prediction_id: id, featureMode, record_sha256: recordHash }),
    ],
  );

  return NextResponse.json(
    { id, eventId: event.id, recordSha256: recordHash, lockedAtUtc: lockedAt },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
