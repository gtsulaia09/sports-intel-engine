import { getEvents } from "@/lib/data/store";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const url = new URL(request.url);
  const sport = url.searchParams.get("sport");
  const status = url.searchParams.get("status") ?? "upcoming";
  const competition = url.searchParams.get("competition");
  const events = getEvents().filter(
    (e) =>
      (status === "all" || e.status === status) &&
      (!sport || e.sport === sport) &&
      (!competition || e.competitionId === competition),
  );
  return Response.json({ count: events.length, events }, { headers: { "cache-control": "public, max-age=300" } });
}
