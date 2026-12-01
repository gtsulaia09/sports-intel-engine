import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireOperator } from "@/lib/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireOperator(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    decision?: "approved" | "rejected";
  } | null;

  if (!body?.id || (body.decision !== "approved" && body.decision !== "rejected")) {
    return NextResponse.json({ error: "Invalid alias review request" }, { status: 400 });
  }

  const updated = await sql<{ id: string; raw_name: string; suggested_canonical: string }>(
    `UPDATE alias_review_queue
     SET status = $1, reviewed_by = $2, updated_at_utc = NOW()
     WHERE id = $3
     RETURNING id, raw_name, suggested_canonical`,
    [body.decision, identity.name || identity.email || identity.sub, body.id],
  );

  if (updated.length === 0) {
    return NextResponse.json({ error: "Alias record not found" }, { status: 404 });
  }

  await sql(
    `INSERT INTO audit_logs (id, actor_sub, actor_label, action, target_type, target_id, details_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [
      `aud_${randomUUID().slice(0, 10)}`,
      identity.sub,
      identity.name || identity.email || "operator",
      body.decision === "approved" ? "APPROVE_ALIAS" : "REJECT_ALIAS",
      "alias_review_queue",
      body.id,
      JSON.stringify(updated[0]),
    ],
  );

  return NextResponse.json(
    { ok: true, status: body.decision, id: body.id },
    { headers: { "cache-control": "private, no-store" } },
  );
}
