# Football match-event markets

Walk-forward results on the untouched test window (2023-08-01 → 2026-11-30), 13 leagues. Generated from `frontend/data/artifacts/markets.json` (the numbers on the Match events page). Every forecast used only earlier matches; count-model settings and pick thresholds were chosen on data before the test window (2020-08-01 – 2023-08-01).

## Line ladders (bookmaker-style over/under and handicap lines)

*Main line* = per match, the line whose forecast is closest to 50/50 (how bookmakers choose their main line). *All lines* pools every line of the ladder. Δ is the average per-match log-loss difference vs the league base rate (negative = better).

| Market | Lines | Test n | Main-line hit rate (base) | All-lines log loss (base) | Δ vs base [95% CI] | Strong picks: hit (share of matches) | All picks: hit (share) | Avg. abs. error of expected total (league avg.) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Goals — total | 0.5 … 8.5 | 15809 | 55.7% (52.9%) | 0.3142 (0.3218) | -0.0076 [-0.0087; -0.0064] | 70.7% (10.3%) | 61.9% (52.7%) | — |
| Goals — home team | 0.5 … 4.5 | 15809 | 60.1% (56.7%) | 0.3875 (0.4181) | -0.0306 [-0.0331; -0.0279] | 74.2% (49.4%) | 69.3% (71.6%) | — |
| Goals — away team | 0.5 … 4.5 | 15809 | 60.5% (59.1%) | 0.3515 (0.3749) | -0.0234 [-0.0256; -0.0212] | 74.2% (66.6%) | 73.2% (69.2%) | — |
| Goals — handicap (home) | -3.5 … 3.5 | 15809 | 56.9% (53.5%) | 0.3336 (0.3715) | -0.0379 [-0.0403; -0.0353] | 74.7% (57.9%) | 70.1% (78.7%) | — |
| 1st-half goals — total | 0.5 … 3.5 | 15807 | 62.6% (62.6%) | 0.4369 (0.4429) | -0.0060 [-0.0073; -0.0048] | 74.9% (30.0%) | 72.2% (36.5%) | — |
| 1st-half goals — home team | 0.5 … 2.5 | 15807 | 57.9% (52.7%) | 0.3991 (0.4173) | -0.0182 [-0.0205; -0.0161] | 74.9% (12.3%) | 64.7% (49.8%) | — |
| 1st-half goals — away team | 0.5 … 2.5 | 15807 | 60.3% (58.6%) | 0.3583 (0.3708) | -0.0125 [-0.0144; -0.0105] | 72.9% (9.3%) | 63.3% (43.2%) | — |
| 2nd-half goals — total | 0.5 … 3.5 | 15807 | 57.1% (55.4%) | 0.4759 (0.4819) | -0.0060 [-0.0074; -0.0046] | 73.2% (10.7%) | 62.1% (36.4%) | — |
| Corners — total | 4.5 … 15.5 | 15807 | 53.0% (51.7%) | 0.4580 (0.4621) | -0.0042 [-0.0051; -0.0030] | — | 64.0% (16.1%) | 2.67 (2.69) |
| Corners — home team | 1.5 … 10.5 | 15807 | 53.5% (51.6%) | 0.4532 (0.4725) | -0.0193 [-0.0213; -0.0173] | 74.2% (18.7%) | 63.4% (69.8%) | — |
| Corners — away team | 1.5 … 10.5 | 15807 | 53.9% (52.4%) | 0.4116 (0.4279) | -0.0163 [-0.0182; -0.0145] | 71.9% (17.3%) | 63.9% (52.7%) | — |
| Corners — handicap (home) | -4.5 … 4.5 | 15807 | 52.3% (50.9%) | 0.5296 (0.5614) | -0.0318 [-0.0345; -0.0290] | 74.7% (39.0%) | 65.8% (77.7%) | — |
| Cards (yellow + red) — total | 0.5 … 8.5 | 15807 | 54.8% (51.9%) | 0.4102 (0.4194) | -0.0092 [-0.0106; -0.0078] | 73.3% (8.5%) | 65.1% (46.8%) | 1.74 (1.76) |
| Cards (yellow + red) — home team | 0.5 … 5.5 | 15807 | 57.6% (55.6%) | 0.3920 (0.4008) | -0.0088 [-0.0100; -0.0075] | 73.8% (15.1%) | 65.8% (46.4%) | — |
| Cards (yellow + red) — away team | 0.5 … 5.5 | 15807 | 57.0% (55.4%) | 0.4111 (0.4189) | -0.0078 [-0.0092; -0.0064] | 73.4% (27.9%) | 67.4% (51.5%) | — |
| Cards (yellow + red) — handicap (home) | -2.5 … 2.5 | 15807 | 55.8% (54.4%) | 0.4749 (0.4827) | -0.0077 [-0.0091; -0.0064] | 76.4% (14.6%) | 63.2% (49.3%) | — |
| Fouls — total | 15.5 … 32.5 | 15807 | 51.8% (50.2%) | 0.4446 (0.4847) | -0.0401 [-0.0431; -0.0371] | 74.4% (38.8%) | 68.2% (85.4%) | 4.15 (4.47) |
| Fouls — home team | 6.5 … 17.5 | 15807 | 53.2% (50.4%) | 0.4539 (0.4918) | -0.0379 [-0.0406; -0.0348] | 74.7% (23.1%) | 66.9% (81.0%) | — |
| Fouls — away team | 6.5 … 17.5 | 15807 | 53.0% (50.4%) | 0.4623 (0.4980) | -0.0357 [-0.0385; -0.0330] | 75.2% (15.5%) | 67.0% (73.5%) | — |
| Shots on target — total | 4.5 … 16.5 | 15807 | 53.2% (51.3%) | 0.4003 (0.4135) | -0.0132 [-0.0148; -0.0115] | 74.4% (7.4%) | 63.2% (55.2%) | 2.47 (2.51) |
| Shots on target — home team | 1.5 … 9.5 | 15807 | 54.1% (51.8%) | 0.4200 (0.4549) | -0.0348 [-0.0374; -0.0320] | 73.8% (37.5%) | 66.9% (77.8%) | — |
| Shots on target — away team | 1.5 … 9.5 | 15807 | 55.2% (52.3%) | 0.3924 (0.4207) | -0.0283 [-0.0310; -0.0260] | 75.1% (22.0%) | 65.2% (72.6%) | — |
| Shots — total | 16.5 … 38.5 | 15807 | 52.3% (50.3%) | 0.4153 (0.4404) | -0.0251 [-0.0272; -0.0228] | 72.2% (7.5%) | 64.5% (62.0%) | 4.55 (4.71) |
| Shots — home team | 6.5 … 22.5 | 15807 | 51.5% (50.3%) | 0.4418 (0.4966) | -0.0548 [-0.0580; -0.0509] | 74.5% (42.6%) | 67.1% (84.9%) | — |
| Shots — away team | 6.5 … 22.5 | 15807 | 51.8% (50.9%) | 0.4033 (0.4448) | -0.0415 [-0.0447; -0.0383] | 75.4% (35.2%) | 66.2% (81.4%) | — |

## Specials

| Market | Test n | Hit rate (base) | Log loss (base) | Δ vs base [95% CI] | Strong picks: hit (share) | All picks: hit (share) |
|---|---:|---:|---:|---:|---:|---:|
| Both teams to score | 15809 | 55.2% (54.1%) | 0.6834 (0.6894) | -0.0060 [-0.0077; -0.0042] | — | 63.2% (11.4%) |
| Total goals odd/even | 15809 | 50.4% (51.0%) | 0.6932 (0.6929) | +0.0004 [-0.0000; +0.0008] | — | — |
| Home wins to nil | 15809 | 76.7% (76.7%) | 0.5105 (0.5431) | -0.0326 [-0.0364; -0.0290] | 86.1% (36.2%) | 86.1% (36.2%) |
| Away wins to nil | 15809 | 84.5% (84.4%) | 0.4022 (0.4318) | -0.0296 [-0.0334; -0.0263] | 92.5% (31.9%) | 92.5% (31.9%) |
| 1st-half result | 15807 | 45.6% (41.0%) | 1.0383 (1.0793) | -0.0410 [-0.0455; -0.0366] | — | 63.3% (5.6%) |
| 2nd-half result | 15807 | 44.2% (37.6%) | 1.0464 (1.0907) | -0.0443 [-0.0488; -0.0398] | — | 65.0% (6.1%) |
| Both teams score in 1st half | 15807 | 79.9% (79.9%) | 0.4980 (0.5010) | -0.0030 [-0.0044; -0.0014] | 85.3% (1.8%) | 85.3% (1.8%) |
| Half-time / full-time (9 outcomes) | 15807 | 31.2% (25.8%) | 1.8799 (1.9687) | -0.0888 [-0.0950; -0.0828] | — | — |
| 3-way handicap home −2 | 15809 | 78.4% (78.2%) | 0.6177 (0.6720) | -0.0542 [-0.0590; -0.0493] | 88.1% (39.4%) | 88.1% (39.4%) |
| 3-way handicap home −1 | 15809 | 59.5% (56.7%) | 0.9079 (0.9825) | -0.0746 [-0.0803; -0.0690] | 75.8% (32.7%) | 69.8% (51.1%) |
| 3-way handicap home +1 | 15809 | 70.3% (69.7%) | 0.7554 (0.8202) | -0.0648 [-0.0703; -0.0597] | 81.2% (44.2%) | 81.2% (44.2%) |
| 3-way handicap home +2 | 15809 | 86.7% (86.7%) | 0.4375 (0.4784) | -0.0409 [-0.0454; -0.0368] | 94.4% (32.8%) | 94.4% (32.8%) |
| Most corners | 15807 | 58.1% (54.3%) | 0.8861 (0.9260) | -0.0399 [-0.0445; -0.0357] | 73.8% (18.8%) | 65.6% (50.6%) |
| Corners 3-way handicap home −1 | 15807 | 55.4% (45.6%) | 0.9036 (0.9441) | -0.0404 [-0.0448; -0.0361] | 73.1% (11.2%) | 64.9% (36.5%) |
| Corners 3-way handicap home +1 | 15807 | 65.4% (64.0%) | 0.8097 (0.8480) | -0.0382 [-0.0426; -0.0343] | 74.7% (42.8%) | 72.4% (47.8%) |
| Corners odd/even | 15807 | 50.2% (50.8%) | 0.6932 (0.6929) | +0.0003 [-0.0000; +0.0006] | — | — |
| Corners range 0–8 / 9–11 / 12+ | 15807 | 39.7% (38.0%) | 1.0825 (1.0903) | -0.0078 [-0.0098; -0.0059] | — | 63.8% (2.6%) |
| Most cards | 15807 | 46.3% (45.1%) | 1.0469 (1.0604) | -0.0136 [-0.0162; -0.0111] | — | — |
| Red card in the match | 15807 | 82.9% (82.9%) | 0.4523 (0.4541) | -0.0018 [-0.0029; -0.0007] | 81.5% (5.2%) | 81.5% (5.2%) |
| Home team red card | 15807 | 91.6% (91.6%) | 0.2852 (0.2871) | -0.0019 [-0.0030; -0.0009] | — | — |
| Away team red card | 15807 | 90.0% (90.0%) | 0.3212 (0.3226) | -0.0014 [-0.0024; -0.0004] | — | — |
| Most fouls | 15807 | 57.3% (49.0%) | 0.8650 (0.9086) | -0.0436 [-0.0478; -0.0390] | 75.0% (11.4%) | 67.1% (38.4%) |
| Most shots on target | 15807 | 60.4% (54.1%) | 0.8763 (0.9494) | -0.0731 [-0.0784; -0.0675] | 74.3% (33.7%) | 66.0% (68.0%) |
| Most shots | 15807 | 66.5% (60.1%) | 0.7355 (0.8193) | -0.0838 [-0.0898; -0.0779] | 75.6% (56.6%) | 71.0% (70.6%) |

**Market benchmark (O/U 2.5):** on 15809 test matches with closing odds, the forecast scored log loss 0.6736 vs 0.6712 for the de-vigged closing line. Goal forecasts lean on pre-match odds, so they track the market; they do not beat it.

Notes:

- *Picks*: per ladder or special, only the line/outcome that beats the league's usual rate for that side by at least 5 points can be a pick, graded with that market's own thresholds (targets: strong 75%, lean 65%) chosen before the test window. Test hit rates can land below the target and are reported as measured.
- Odd/even and red cards are essentially unpredictable from free data (no better than the base rate), so they never become picks.
- Data definitions are football-data.co.uk's. A bookmaker may settle on another provider's statistics (shots on target in particular can be counted differently), so its main line can sit a little away from this model's expectation.

## Data sources per market

| Markets | football-data.co.uk columns | Benchmark |
|---|---|---|
| Goals | `FTHG`, `FTAG`, `AvgH/D/A`, `Avg>2.5`, `Avg<2.5` | `AvgC>2.5`, `AvgC<2.5` |
| Halves | `HTHG`, `HTAG`, `FTHG`, `FTAG`, `AvgH/D/A`, `Avg>2.5`, `Avg<2.5` | — |
| Handicap | `FTHG`, `FTAG`, `AvgH/D/A`, `Avg>2.5`, `Avg<2.5` | — |
| Corners | `HC`, `AC` | — |
| Cards | `HY`, `AY`, `HR`, `AR`, `Referee` | — |
| Fouls | `HF`, `AF` | — |
| Shots on target | `HST`, `AST` | — |
| Shots | `HS`, `AS` | — |

**Not forecast (no free data column):** Offsides, Throw-ins, Goal kicks, 1st/2nd-half corners, cards and fouls, First/last corner, card or goal, Goal timing, Player markets.

`Referee` is only filled for the English leagues (E0, E1), so the referee effect applies there only.

Count-model settings (time decay `xi` per day, ridge `reg`), tuned on pre-test data: corners xi=0.004 reg=60, cards xi=0.004 reg=60, fouls xi=0.007 reg=60, shotsOnTarget xi=0.004 reg=20, shots xi=0.007 reg=60.
