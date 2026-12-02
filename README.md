# Sports Intelligence

Honest, backtested win probabilities for football (13 leagues), NBA, EuroLeague/EuroCup and ATP/WTA tennis. The interface is available in English and Russian, with a language switch in the header.

Everything runs on free public data with no API keys, no database and no paid services.

## What it does

- **Dashboard and Predictions**: upcoming matches with model probabilities, filterable by sport and competition.
- **Event page**: all models side by side, context (ratings, rest, form), and a what-if panel to shift ratings manually.
- **Model performance**: walk-forward backtests with confidence intervals, calibration charts, per-season and per-competition results. Football is compared with de-vigged Pinnacle closing odds; other sports with a base-rate baseline.
- **Ratings**: current Elo tables.
- **Forward ledger**: upcoming forecasts are locked into a hash-chained, append-only log before kick-off and settled afterwards.
- **Data and method**: sources, method and known limits.

The football models beat the base-rate baseline but still lose to the closing market. The app reports that plainly; it is a research tool, not betting advice.

## Run locally

```bash
cd frontend
npm install
npm run dev -- -p 4287
```

Open http://localhost:4287. Forecasts are read from the JSON artifacts in `frontend/data/`, which are committed.

## Refresh the data

```bash
cd frontend
npm run data:refresh   # download, backtest, predict, extend the ledger
npm run data:retune    # also re-tune hyperparameters (slower)
npm run typecheck && npm run lint && npm run check:i18n
```

`.github/workflows/refresh-data.yml` does the refresh every six hours and commits the result.

## Deploy

Import the repository on Vercel with **Root Directory** set to `frontend`. No environment variables are needed. Data updates arrive as commits from the scheduled workflow.

## Layout

- `frontend/src/app`: pages and `/api/v1/health`, `/api/v1/predictions`.
- `frontend/src/lib/ml`: Elo, Dixon-Coles, logistic, metrics, de-vigging.
- `frontend/src/lib/i18n`: English and Russian messages, formatters, switcher support.
- `frontend/scripts/pipeline`: free-source loaders and the artifact runner.
- `frontend/data`: tuning, ledger and generated artifacts.
- `docs`: data sources, evaluation protocol, methodology.
