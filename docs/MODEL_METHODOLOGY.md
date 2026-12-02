# Model methodology

Every model is replayed match by match in time order. A forecast only ever sees matches that finished
before it; hyper-parameters are tuned on data that ends before the test window.

## Football (1X2)

- **Elo** with home advantage, a goal-margin multiplier and an ordered mapping to home/draw/away.
  Ratings regress towards the mean each season. **Promoted and relegated clubs carry part of their
  rating across divisions** (with a promotion penalty and a relegation bonus); clubs new to the data start
  below average. Before this, every club entering a division started at the same fixed rating.
- **Dixon–Coles Poisson** per division with time-decayed attack and defence strengths and the low-score
  correction. Strengths are ridge-shrunk towards an **Elo-based prior** instead of towards "average", so a
  promoted club with few matches in the division is not assumed to be mid-table.
- **Ensemble**: calibrated log-linear stack of Elo and Poisson (no odds).
- **Pre-match market**: the average pre-match odds that football-data.co.uk publishes before each round
  (Friday for weekend games, Tuesday for midweek), de-vigged with Shin's method. `fixtures.csv` carries the
  same columns for upcoming games, so the backtest uses exactly the information a live forecast has.
- **Blend (published forecast)**: calibrated stack of Elo, Poisson and the pre-match market. Falls back to
  the ensemble when a fixture has no odds.
- **Benchmark**: de-vigged average closing odds (never a model input).

## Basketball (NBA, EuroLeague, EuroCup) and tennis (ATP, WTA)

- **Elo** with a margin-of-victory multiplier, home advantage (none at neutral venues: EuroLeague Final
  Four, the 2020 NBA bubble, neutral-site games), season carry-over, an early-career K boost and a
  below-average start for unknown sides. Tennis blends the overall rating with a **surface rating**.
- **Logistic regression** on Elo difference, surface Elo difference, rest days, back-to-backs, recent
  margin, recent wins, experience (log games played) and, for men's Grand Slams, a best-of-five term.
- **Ensemble**: calibrated stack of Elo and logistic (published forecast for EuroLeague and tennis).
- **NBA market**: ESPN's free betting lines. The backtest uses the **opening** line (published from
  2023/24, i.e. the whole test window); live forecasts use the current line, which is never older.
- **NBA blend (published forecast)**: calibrated stack of Elo, logistic and the market line.

## Calibrated stacking

All ensembles use one log-linear pool: `p_k ∝ exp(b_k + Σ_j w_j log q_jk)`. The weights say how much each
input is trusted, their sum acts as a temperature (fixing over- or under-confidence) and the per-outcome
biases fix systematic errors such as under-predicted draws. The pool is refitted monthly on roughly the
last three seasons of *earlier, out-of-sample* component forecasts and never on the match it predicts.

## Confidence tiers

A forecast is only called a pick when its top probability clears a threshold chosen on forecasts made
before the test window:

| Sport | Strong pick target | Lean target |
| --- | --- | --- |
| Football (three outcomes) | 70% hit rate | 58% |
| NBA, EuroLeague, tennis | 80% | 70% |

Everything below the lean threshold is shown as a toss-up with no pick. The Models page reports each
tier's hit rate and coverage on the untouched test window.

## Football match events

Laid out like a bookmaker's market list and evaluated with the same walk-forward as 1X2 (test window from
2023-08-01); see the Match events page and `docs/MATCH_EVENTS.md`.

- **Full line ladders.** Every statistic is priced at every line a bookmaker typically lists, for the match
  total, each team and the handicap: goals 0.5–8.5 (teams 0.5–4.5, handicap −3.5…+3.5), 1st/2nd-half goals,
  corners 4.5–15.5, cards (yellow + red) 0.5–8.5, fouls 15.5–32.5, shots on target 4.5–16.5, shots 16.5–38.5.
  Each match has full probability distributions, so the probability and fair odds of any of these lines can
  be compared with a bookmaker's price for the same line.
- **Goals**: two Dixon–Coles score grids per match, one from the statistical goal model and one from goal rates
  implied by the pre-match 1X2 and over/under 2.5 odds. Halves split each team's goals with the league's
  walk-forward first-half share. Specials: both teams to score (full match and 1st half), odd/even, win to nil,
  1st- and 2nd-half result, HT/FT, 3-way handicaps (±1, ±2); double chance and draw no bet come from the 1X2
  forecast.
- **Corners, cards, fouls, shots on target, shots**: per-league, time-decayed for/against strengths per team
  (decay and shrinkage tuned per statistic before the test window), negative-binomial distributions for each
  team and the total (dispersion estimated walk-forward), and a referee multiplier for cards where the source
  names referees. Specials: most corners/cards/fouls/shots/shots on target, corner 3-way handicap, corners
  odd/even and range, red card (match and each team).
- **Calibration**: one calibrated stack per ladder or special combines the model with the league base rate
  (and, for goals, the odds-implied grid), refitted monthly on earlier forecasts.
- **Picks**: per ladder or special, only the line/outcome that beats the league base rate for that side by at
  least 5 points can be a pick, graded with that market's own thresholds (targets 75% / 65%) chosen before the
  test window.
- **Not modelled** (no free data column): offsides, throw-ins, goal kicks, half-specific corners/cards/fouls,
  first/last events, goal timing, player markets.

## Not modelled

Injuries, lineups, travel, weather, motivation and in-play information (the market prices some of these
in for football and the NBA). Team and player names are shown as published by the sources.
