# Model methodology

## Football (1X2)

- **Elo** with a home-advantage term and an ordered-logit mapping from rating difference to home, draw and away probabilities.
- **Dixon-Coles Poisson** with time-decayed attack and defence strengths and the low-score correction.
- **Ensemble**: linear pool of the two, with weights re-fitted monthly on past data.
- **Market-aware**: log-pool of the ensemble with the de-vigged opening line. The fitted market weight can collapse to the market itself; the Models page reports this.
- **Benchmark**: Shin de-vigged closing odds.

## Basketball and tennis (binary)

- **Elo** with a margin-of-victory multiplier, home advantage, season carry-over and an early-season K boost. Tennis uses a symmetric mode (no home advantage) and a per-surface Elo.
- **Logistic regression** on Elo difference, surface Elo difference, rest days, back-to-back flag and recent form.
- **Ensemble** of Elo and logistic.

## Not modelled

Injuries, lineups, travel, weather, motivation and in-play information. Team and player names are shown as published by the sources and are not translated.
