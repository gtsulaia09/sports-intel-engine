import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireOperator } from "@/lib/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireOperator(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as { modelId?: string } | null;
  if (!body?.modelId) {
    return NextResponse.json({ error: "modelId is required" }, { status: 400 });
  }

  const rows = await sql<{ id: string; sport_id: string; model_family: string }>(
    "SELECT id, sport_id, model_family FROM model_registry WHERE id = $1",
    [body.modelId],
  );
  if (rows.length === 0) {
    return NextResponse.json({ error: "Model not found" }, { status: 404 });
  }

  const target = rows[0];
  await sql("UPDATE model_registry SET is_champion = FALSE WHERE sport_id = $1", [target.sport_id]);
  await sql("UPDATE model_registry SET is_champion = TRUE WHERE id = $1", [target.id]);

  await sql(
    `INSERT INTO audit_logs (id, actor_sub, actor_label, action, target_type, target_id, details_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [
      `aud_${randomUUID().slice(0, 10)}`,
      identity.sub,
      identity.name || identity.email || "operator",
      "PROMOTE_CHAMPION_MODEL",
      "model_registry",
      target.id,
      JSON.stringify({ sport_id: target.sport_id, model_family: target.model_family }),
    ],
  );

  return NextResponse.json(
    { ok: true, modelId: target.id, sportId: target.sport_id },
    { headers: { "cache-control": "private, no-store" } },
  );
}
