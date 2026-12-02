# Data sources

Every source is free and needs no API key. Nothing is generated or simulated: if a source is unreachable,
the pipeline fails (or, for tennis, refuses to publish when more than 3% of the history is missing) rather
than inventing rows or silently shipping stale ratings.

| Source | Sport | Used for | Notes |
| --- | --- | --- | --- |
| football-data.co.uk season CSVs and `fixtures.csv` | Football, 13 leagues (E0, SP1, D1, I1, F1, E1, SP2, D2, I2, F2, N1, P1, B1) | Results, pre-match odds (model input), closing odds (benchmark), upcoming fixtures | Pre-match: market average `AvgH/D/A` (2018/19: `BbAv*`). Closing benchmark: market average `AvgCH/D/A`. Pinnacle columns disappeared during 2025/26, so they are no longer preferred. |
| football-data.co.uk season CSVs (statistics) | Football, same 13 leagues | Match-event markets | `HS/AS` shots, `HST/AST` shots on target, `HC/AC` corners, `HF/AF` fouls, `HY/AY` yellow cards, `HR/AR` red cards, `HTHG/HTAG` half-time score, `Referee` (English leagues only). Over/under 2.5 odds: pre-match `Avg>2.5/Avg<2.5` (model input), closing `AvgC>2.5/AvgC<2.5` (benchmark). |
| ESPN public team schedule API | NBA, 2018/19 to now | Results and upcoming games | Regular season and playoffs. Games in the 2020 Orlando bubble are treated as neutral. |
| ESPN public core odds API | NBA, 2018/19 to now | Pre-game moneylines | One request per game; finished games are stored in `frontend/data/sources/nba-odds.json` so they are downloaded once. Opening lines exist from 2023/24 and are what the backtest uses. "Live odds" books are ignored. |
| EuroLeague official API v2 | EuroLeague and EuroCup, 2018 to now | Results and upcoming games | Final Four games (phase `FF`) are neutral-venue. |
| ESPN public tennis scoreboard | ATP and WTA singles, 2021 to now | Results and upcoming matches | Only the tour's own singles draw is kept (combined events list both draws on both tours). Walkovers are excluded. Surfaces come from venue city + month, then the tournament name. Qualifying rounds are included. |

## Known gaps

- No free source publishes offsides, throw-ins, goal kicks, half-time corners/cards/fouls, event timing or
  player statistics for these leagues, so bookmaker markets built on them are not forecast. Nothing is
  estimated from proxies. "Cards" markets count yellow + red cards (`HY+HR`, `AY+AR`).
- No free historical odds were found for EuroLeague or tennis, so those models are compared with a base-rate
  baseline only.
- No free, reliable injury or lineup feed; the event page has a what-if rating panel for manual adjustment.

## Refreshing

```bash
cd frontend
npm install
npm run data:refresh
```

Downloads are cached in `frontend/.cache/pipeline` (git-ignored; the scheduled workflow keeps it in the
Actions cache). `.github/workflows/refresh-data.yml` runs the same command every six hours and commits
`frontend/data`.
