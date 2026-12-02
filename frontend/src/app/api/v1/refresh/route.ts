import { refreshStatus, requestRefresh } from "@/lib/data/refresh-job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await refreshStatus());
}

export async function POST(request: Request) {
  const status = await requestRefresh(request);
  const code = status.state === "failed" ? 500 : status.state === "running" || status.state === "queued" ? 202 : 200;
  return Response.json(status, { status: code });
}
