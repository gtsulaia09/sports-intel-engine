# Football match-event markets

Walk-forward results on the untouched test window (2023-08-01 → 2026-11-30), 13 leagues. Generated from `frontend/data/artifacts/markets.json` (the same numbers as the Match events page). Every forecast used only earlier matches; count-model settings and pick thresholds were chosen on data before the test window (2020-08-01 – 2023-08-01).

| Market | Test n | Hit rate (base rate) | Log loss (base rate) | Δ log loss vs base [95% CI] | Brier (base) | Strong picks: hit rate (share of matches) | All picks: hit rate (share) | Avg. abs. error of expected total (league average) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Total goals O/U 1.5 | 15809 | 76.0% (76.0%) | 0.5373 (0.5475) | -0.0102 [-0.0122; -0.0080] | 0.3552 (0.3624) | 82.7% (23.4%) | 82.7% (23.4%) | — |
| Total goals O/U 2.5 | 15809 | 58.0% (53.8%) | 0.6735 (0.6893) | -0.0158 [-0.0185; -0.0132] | 0.4807 (0.4962) | 72.7% (3.7%) | 64.8% (28.7%) | — |
| Total goals O/U 3.5 | 15809 | 69.8% (69.6%) | 0.5953 (0.6096) | -0.0144 [-0.0171; -0.0118] | 0.4070 (0.4189) | 73.6% (20.7%) | 73.6% (20.7%) | — |
| Both teams to score | 15809 | 55.4% (54.1%) | 0.6832 (0.6894) | -0.0061 [-0.0079; -0.0044] | 0.4902 (0.4963) | — | 62.3% (10.4%) | — |
| Half-time / full-time (9 outcomes) | 15807 | 31.1% (25.8%) | 1.8794 (1.9687) | -0.0893 [-0.0961; -0.0831] | 0.8065 (0.8390) | — | — | — |
| Corners O/U 8.5 | 15807 | 62.5% (62.5%) | 0.6530 (0.6586) | -0.0056 [-0.0073; -0.0039] | 0.4608 (0.4660) | — | 68.6% (13.9%) | 2.67 (2.69) |
| Corners O/U 9.5 | 15807 | 55.6% (53.1%) | 0.6851 (0.6908) | -0.0058 [-0.0074; -0.0041] | 0.4919 (0.4977) | — | 61.9% (6.0%) | — |
| Corners O/U 10.5 | 15807 | 60.5% (60.2%) | 0.6632 (0.6692) | -0.0060 [-0.0076; -0.0042] | 0.4706 (0.4763) | 71.6% (2.1%) | 64.3% (22.3%) | — |
| Corners O/U 11.5 | 15807 | 70.7% (70.7%) | 0.5968 (0.6025) | -0.0057 [-0.0073; -0.0040] | 0.4076 (0.4123) | 78.3% (15.6%) | 78.3% (15.6%) | — |
| Yellow cards O/U 2.5 | 15807 | 76.7% (76.7%) | 0.5254 (0.5350) | -0.0097 [-0.0119; -0.0072] | 0.3449 (0.3517) | 77.0% (16.7%) | 77.0% (16.7%) | 1.64 (1.66) |
| Yellow cards O/U 3.5 | 15807 | 62.2% (58.8%) | 0.6491 (0.6648) | -0.0157 [-0.0187; -0.0129] | 0.4575 (0.4722) | 74.4% (5.9%) | 61.7% (29.5%) | — |
| Yellow cards O/U 4.5 | 15807 | 62.8% (61.0%) | 0.6455 (0.6615) | -0.0160 [-0.0189; -0.0132] | 0.4540 (0.4690) | 68.6% (19.3%) | 63.1% (31.5%) | — |
| Yellow cards O/U 5.5 | 15807 | 75.7% (75.6%) | 0.5293 (0.5424) | -0.0131 [-0.0155; -0.0106] | 0.3491 (0.3590) | 74.5% (27.1%) | 74.2% (27.5%) | — |
| Shots O/U 20.5 | 15807 | 79.5% (79.4%) | 0.4832 (0.5100) | -0.0268 [-0.0303; -0.0235] | 0.3102 (0.3296) | 83.1% (52.5%) | 83.1% (52.5%) | 4.55 (4.71) |
| Shots O/U 23.5 | 15807 | 64.4% (57.7%) | 0.6315 (0.6682) | -0.0366 [-0.0406; -0.0330] | 0.4413 (0.4757) | 76.7% (26.7%) | 67.6% (62.2%) | — |
| Shots O/U 26.5 | 15807 | 62.7% (59.4%) | 0.6426 (0.6817) | -0.0391 [-0.0430; -0.0351] | 0.4518 (0.4870) | 71.0% (20.0%) | 64.6% (35.2%) | — |
| Shots on target O/U 6.5 | 15807 | 74.7% (74.7%) | 0.5468 (0.5617) | -0.0150 [-0.0178; -0.0125] | 0.3640 (0.3754) | 79.1% (33.2%) | 79.0% (33.3%) | 2.46 (2.51) |
| Shots on target O/U 8.5 | 15807 | 58.6% (54.9%) | 0.6706 (0.6905) | -0.0199 [-0.0231; -0.0166] | 0.4779 (0.4972) | 73.5% (1.7%) | 62.1% (39.5%) | — |
| Shots on target O/U 10.5 | 15807 | 72.5% (72.4%) | 0.5665 (0.5870) | -0.0206 [-0.0238; -0.0173] | 0.3815 (0.3974) | 76.2% (22.0%) | 76.2% (22.0%) | — |
| Fouls O/U 19.5 | 15807 | 78.6% (78.0%) | 0.4657 (0.5004) | -0.0348 [-0.0393; -0.0305] | 0.3022 (0.3250) | 77.4% (17.4%) | 77.4% (17.4%) | 4.15 (4.47) |
| Fouls O/U 22.5 | 15807 | 68.2% (62.4%) | 0.5912 (0.6401) | -0.0488 [-0.0539; -0.0440] | 0.4065 (0.4475) | 71.1% (37.7%) | 69.2% (42.6%) | — |
| Fouls O/U 25.5 | 15807 | 69.2% (63.8%) | 0.5888 (0.6414) | -0.0525 [-0.0575; -0.0474] | 0.4031 (0.4494) | 74.3% (53.7%) | 72.2% (59.1%) | — |
| Red card shown | 15807 | 82.9% (82.9%) | 0.4524 (0.4541) | -0.0017 [-0.0027; -0.0007] | 0.2807 (0.2818) | — | — | — |

**Market benchmark (O/U 2.5):** on 15809 test matches with closing odds, the forecast scored log loss 0.6735 vs 0.6712 for the de-vigged closing line. The goal forecasts lean on pre-match odds, so they track the market; they do not beat it.

Notes:

- *Hit rate* = how often the more likely side happened; the base rate always picks the side that is more common in that league (walk-forward). For lopsided lines (over 1.5 goals, red cards) the hit rate barely moves and the gain shows up in log loss and Brier.
- *Picks*: a line is a pick only when its probability beats the league's usual rate for that side by at least 5 points **and** clears that line's own threshold (targets: strong 75%, lean 65%, chosen before the test window). `—` means no forecast qualified. Test hit rates can land below the target; they are reported as measured.
- Red cards are only marginally better than the base rate: they are rare and mostly unpredictable from free data, so they never become picks.

## Data sources per market

| Market | football-data.co.uk columns | Benchmark |
|---|---|---|
| Goals O/U | `FTHG`, `FTAG`, `AvgH/D/A`, `Avg>2.5`, `Avg<2.5` | `AvgC>2.5`, `AvgC<2.5` |
| Both teams to score | `FTHG`, `FTAG`, `AvgH/D/A`, `Avg>2.5`, `Avg<2.5` | — |
| Half-time / full-time | `HTHG`, `HTAG`, `FTHG`, `FTAG`, `AvgH/D/A`, `Avg>2.5`, `Avg<2.5` | — |
| Corners | `HC`, `AC` | — |
| Yellow cards | `HY`, `AY`, `Referee` | — |
| Red cards | `HR`, `AR`, `HY`, `AY` | — |
| Shots | `HS`, `AS` | — |
| Shots on target | `HST`, `AST` | — |
| Fouls | `HF`, `AF` | — |
| Throw-ins | not published by any free source we could verify | not forecast |

`Referee` is only filled for the English leagues (E0, E1), so the referee effect applies there only. All 13 leagues have every other column for every season since 2018/19 (a handful of rows without statistics are skipped).

Count-model settings (time decay `xi` per day, ridge `reg`), tuned on pre-test data: corners xi=0.004 reg=150, yellows xi=0.007 reg=60, shots xi=0.012 reg=60, shotsOnTarget xi=0.004 reg=60, fouls xi=0.007 reg=60.
