import { loadEuroleague, loadNba } from "./basketball-source";
import { loadFootball, type FootballSource } from "./football-source";
import { loadNbaOdds, pregameOdds } from "./nba-odds";
import { loadTennis, type TennisSource } from "./tennis-source";
import type { BinarySpec } from "./sports";

export interface AllSources {
  football: FootballSource;
  specs: BinarySpec[];
  tennis: TennisSource;
  nbaOddsFetched: number;
}

/** Downloads (or reads from cache) every free source and turns the two-outcome sports into run specs. */
export async function loadAllSources(now: Date): Promise<AllSources> {
  const [football, nba, euro, tennis] = await Promise.all([loadFootball(now), loadNba(now), loadEuroleague(now), loadTennis(now)]);
  const soon = now.getTime() + 3 * 86_400_000;
  const { lines, fetched } = await loadNbaOdds(
    nba.matches.map((m) => m.id.slice(4)),
    nba.fixtures.filter((f) => Date.parse(f.ts) <= soon).map((f) => f.id.slice(4)),
  );
  const nbaMatches = nba.matches.map((m) => ({ ...m, odds: pregameOdds(lines.get(m.id.slice(4))) }));
  const nbaFixtures = nba.fixtures.map((f) => ({ ...f, odds: pregameOdds(lines.get(f.id.slice(4)), true) }));

  const specs: BinarySpec[] = [
    {
      id: "nba",
      sport: "basketball",
      symmetric: false,
      surfaces: false,
      hasMarket: true,
      validationStart: "2021-10-01",
      tierFrom: "2022-01-01",
      testStart: "2023-10-01",
      matches: nbaMatches,
      fixtures: nbaFixtures,
      names: nba.teamNames,
      source: {
        id: "espn-nba",
        name: "ESPN public NBA schedule and odds API",
        url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba",
        sport: "basketball",
        fetchedAt: nba.fetchedAt,
      },
    },
    {
      id: "euroleague",
      sport: "basketball",
      symmetric: false,
      surfaces: false,
      hasMarket: false,
      validationStart: "2021-10-01",
      tierFrom: "2022-01-01",
      testStart: "2023-10-01",
      matches: euro.matches,
      fixtures: euro.fixtures,
      names: euro.teamNames,
      source: {
        id: "euroleague-api",
        name: "Euroleague Basketball official API (EuroLeague + EuroCup)",
        url: "https://api-live.euroleague.net/swagger/index.html",
        sport: "basketball",
        fetchedAt: euro.fetchedAt,
      },
    },
    {
      id: "tennis",
      sport: "tennis",
      symmetric: true,
      surfaces: true,
      hasMarket: false,
      validationStart: "2022-06-01",
      tierFrom: "2022-09-01",
      testStart: "2024-01-01",
      matches: tennis.matches,
      fixtures: tennis.fixtures,
      names: tennis.playerNames,
      tournaments: tennis.tournaments,
      source: {
        id: "espn-tennis",
        name: "ESPN public ATP/WTA scoreboard API",
        url: "https://site.api.espn.com/apis/site/v2/sports/tennis",
        sport: "tennis",
        fetchedAt: tennis.fetchedAt,
      },
    },
  ];
  return { football, specs, tennis, nbaOddsFetched: fetched };
}
