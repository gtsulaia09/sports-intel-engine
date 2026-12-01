export interface ProviderStatus {
  id: string;
  name: string;
  sportScope: string;
  mode: "live_keyed" | "free_public_fallback";
  configured: boolean;
  envVarName: string | null;
  lastCheckedUtc: string;
  note: string;
}

/**
 * Server-only provider configuration status.
 * Reads optional API secrets from process.env and falls back cleanly to
 * free public/sample data when unset (never leaking secret values).
 */
export function getProviderStatusList(): ProviderStatus[] {
  const hasOddsKey = Boolean(process.env.ODDS_API_KEY?.trim());
  const hasFootballKey = Boolean(process.env.FOOTBALL_API_KEY?.trim());
  const now = new Date().toISOString();

  return [
    {
      id: "football_data_uk",
      name: "Football-Data.co.uk + ClubElo",
      sportScope: "Football / Soccer (Tier 1–3)",
      mode: "free_public_fallback",
      configured: true,
      envVarName: null,
      lastCheckedUtc: now,
      note: "Free historical CSVs (with Pinnacle PSH/D/A & PSCH/D/A) and ClubElo snapshots.",
    },
    {
      id: "api_football",
      name: "API-Football Live Enrichment",
      sportScope: "Football / Soccer",
      mode: hasFootballKey ? "live_keyed" : "free_public_fallback",
      configured: hasFootballKey,
      envVarName: "FOOTBALL_API_KEY",
      lastCheckedUtc: now,
      note: hasFootballKey
        ? "Live API key active on server."
        : "FOOTBALL_API_KEY unset — running on seeded Tier 1–3 sample corpus.",
    },
    {
      id: "the_odds_api",
      name: "The Odds API (Multi-Bookmaker Ticks)",
      sportScope: "Football, NBA, EuroLeague, ATP, WTA",
      mode: hasOddsKey ? "live_keyed" : "free_public_fallback",
      configured: hasOddsKey,
      envVarName: "ODDS_API_KEY",
      lastCheckedUtc: now,
      note: hasOddsKey
        ? "Live bookmaker tick feed enabled on server."
        : "ODDS_API_KEY unset — using sample opening/closing Pinnacle & sportsbook snapshots.",
    },
    {
      id: "nba_official_t60",
      name: "NBA Stats + Official T-60 Injury PDF Feed",
      sportScope: "NBA",
      mode: "free_public_fallback",
      configured: true,
      envVarName: null,
      lastCheckedUtc: now,
      note: "Public NBA stats & T-60 frozen injury report snapshots.",
    },
    {
      id: "euroleague_official",
      name: "EuroLeague Official XML/JSON Feed",
      sportScope: "EuroLeague & EuroCup",
      mode: "free_public_fallback",
      configured: true,
      envVarName: null,
      lastCheckedUtc: now,
      note: "Official box scores, rest days, and B2B schedule parser.",
    },
    {
      id: "sackmann_tennis",
      name: "Jeff Sackmann ATP/WTA + Tennis-Data",
      sportScope: "ATP & WTA (CC BY-NC-SA 4.0)",
      mode: "free_public_fallback",
      configured: true,
      envVarName: null,
      lastCheckedUtc: now,
      note: "Separate ATP and WTA surface Elo & match history feeds (non-commercial research attribution).",
    },
  ];
}
