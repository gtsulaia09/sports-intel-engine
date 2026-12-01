# Sports Intelligence Platform

A multi-sport sports analytics, calibrated probability forecasting, and market-efficiency research platform covering **Football / Soccer**, **NBA**, **EuroLeague**, **ATP Tennis**, and **WTA Tennis**, with an extensible `SportPlugin` architecture.

> **Disclaimer:** This software is an analytical and statistical research platform. It does not guarantee future results or provide financial or wagering advice.

---

## Architecture Overview (Vercel-Native Split)

- **Web Frontend (`frontend/`):** Next.js 15, TypeScript, Tailwind CSS, shadcn/ui, and Recharts deployed on **Vercel**.
- **Backend API (`backend/`):** Python 3.12 FastAPI deployed as **Vercel Serverless Functions** (`/api/*` via `vercel.json`), backed by Managed PostgreSQL (Neon/Supabase) and Upstash Redis.
- **Heavy ML & Backtest Worker (`ml/`):** Offline/scheduled Python pipelines (`XGBoost`, `LightGBM`, `CatBoost`, `PyMC`, walk-forward backtests, MLflow registration) executed via GitHub Actions or Docker worker, persisting compact models, evaluations, and SHA-256 locked pre-kickoff predictions to PostgreSQL.

## Documentation

- [`docs/REPOSITORY_ANALYSIS.md`](docs/REPOSITORY_ANALYSIS.md) — Empirical research across all 13 reference repositories.
- [`docs/INTEGRATION_MATRIX.md`](docs/INTEGRATION_MATRIX.md) — Adopt / Improve / Rewrite / Reject decisions per module and algorithm.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System boundaries, Vercel serverless split, and pre-kickoff freeze workflow.
- [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md) — PostgreSQL schema, canonical identity resolution, and immutable triggers.
- [`docs/MODEL_METHODOLOGY.md`](docs/MODEL_METHODOLOGY.md) — Sport-specific baselines, `T-60` NBA injury layer, EuroLeague linear models, ATP/WTA surface Elo & symmetric inference.
- [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) — Free-first data providers, optional keyed APIs, and `DataQualityAuditor` rules.
- [`docs/EVALUATION_PROTOCOL.md`](docs/EVALUATION_PROTOCOL.md) — Walk-forward validation, Shin/3-way de-vig, Pinnacle CLV, encompassing regressions, and positive controls.
- [`docs/SECURITY_ARCHITECTURE.md`](docs/SECURITY_ARCHITECTURE.md) — Argon2id/HttpOnly auth, RBAC, rate limits, cron verification, and secret hygiene.

## Environment Setup

1. Copy `.env.example` to `.env` and fill in database, Redis, and secret keys (optional provider keys default to free public sources/local fallback when omitted).
2. Configure the same environment variables in **Vercel Project Settings** for backend & frontend deployment.
