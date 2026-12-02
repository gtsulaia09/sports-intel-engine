# Data sources

Every source is free and needs no API key. Nothing is generated or simulated: if a source is unreachable, the pipeline fails rather than inventing rows.

| Source | Sport | Used for | Notes |
| --- | --- | --- | --- |
| football-data.co.uk season CSVs and `fixtures.csv` | Football, 13 leagues (E0, SP1, D1, I1, F1, E1, SP2, D2, I2, F2, N1, P1, B1) | Results, closing and opening odds, upcoming fixtures | Pinnacle or average closing odds are the benchmark. The fixtures feed covers about a week. |
| ESPN public team schedule API | NBA, 2019 to now | Results and upcoming games | Per-team schedule endpoints, regular season and playoffs. |
| EuroLeague official API v2 | EuroLeague and EuroCup, 2018 to now | Results and upcoming games | |
| ESPN public tennis scoreboard | ATP and WTA singles, 2021 to now | Results and upcoming matches | Qualifying excluded. Coverage includes lower-tier events and is uneven. |

## Known gaps

- No free historical odds exist for NBA, EuroLeague or tennis, so those models are compared with a base-rate baseline only.
- No free, reliable injury or lineup feed; the event page has a what-if rating panel for manual adjustment.
- Sources that were checked and are not reachable from the pipeline: Jeff Sackmann tennis data, tennis-data.co.uk, clubelo.com, stats.nba.com.

## Refreshing

```bash
cd frontend
npm install
npm run data:refresh
```

Downloads are cached in `frontend/.cache/pipeline` (git-ignored). `.github/workflows/refresh-data.yml` runs the same command every six hours and commits `frontend/data`.
