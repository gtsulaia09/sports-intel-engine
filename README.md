# Sports Intelligence

Honest, backtested win probabilities for football (13 leagues), NBA, EuroLeague/EuroCup and ATP/WTA tennis. The interface is available in English and Russian, with a language switch in the header.

Everything runs on free public data with no API keys, no database and no paid services.

## What it does

- **Dashboard and Predictions**: upcoming matches with model probabilities and a graded pick (strong pick, lean, or toss-up with no pick), filterable by sport, competition and confidence.
- **Event page**: all models side by side, context (ratings, rest, form), and a what-if panel to shift ratings manually.
- **Model performance**: walk-forward backtests with confidence intervals, calibration charts, per-season and per-competition results, and how often each confidence tier was right on the untouched test window. Football is compared with de-vigged average closing odds, the NBA with the de-vigged opening line, EuroLeague and tennis with a base-rate baseline.
- **Ratings**: current Elo tables.
- **Forward ledger**: upcoming forecasts are locked into a hash-chained, append-only log before kick-off and settled afterwards.
- **Data and method**: sources, method and known limits.

Where free odds exist (football, NBA) the published forecast is a calibrated blend of the statistical models and the pre-match odds; it essentially matches the market rather than beating it. The app reports that plainly; it is a research tool, not betting advice. See `docs/ACCURACY_AUDIT.md` for the latest before/after audit.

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
npm run typecheck && npm run lint && npm run check:i18n && npm test
npm run audit:accuracy # before/after accuracy table on a frozen snapshot
```

`.github/workflows/refresh-data.yml` does the refresh every six hours and commits the result.

## Deploy

Import the repository on Vercel with **Root Directory** set to `frontend`. No environment variables are needed. Data updates arrive as commits from the scheduled workflow.

## Layout

- `frontend/src/app`: pages and `/api/v1/health`, `/api/v1/predictions`.
- `frontend/src/lib/ml`: Elo, Dixon-Coles, logistic, calibrated stacking, confidence tiers, metrics, de-vigging.
- `frontend/tests`: unit tests, including walk-forward no-leakage checks.
- `frontend/src/lib/i18n`: English and Russian messages, formatters, switcher support.
- `frontend/scripts/pipeline`: free-source loaders and the artifact runner.
- `frontend/data`: tuning, ledger and generated artifacts.
- `docs`: data sources, evaluation protocol, methodology.
