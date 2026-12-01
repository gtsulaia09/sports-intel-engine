import { NextResponse } from "next/server";
import { isUsingRemotePostgres } from "@/lib/db";
import { getProviderStatusList } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  const providers = getProviderStatusList();
  return NextResponse.json(
    {
      status: "ok",
      databaseMode: isUsingRemotePostgres() ? "postgres" : "pglite_local_fallback",
      providersLiveCount: providers.filter((p) => p.mode === "live_keyed").length,
      providersTotalCount: providers.length,
      timestampUtc: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
