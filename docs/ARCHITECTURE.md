# Architecture Blueprint — Sports Intelligence Platform (Vercel-Native Split)

## 1. Architectural Principle: Serverless Serving + Asynchronous ML Compute

The platform uses **Vercel** for its public web frontend and HTTP API backend while respecting serverless execution limits (request timeouts, ephemeral storage, and Python deployment bundle size caps):

1. **Vercel Web & API Layer (Always-On, Low-Latency)**
   - **Frontend:** Next.js 15 (App Router, TypeScript, Tailwind CSS, shadcn/ui, Recharts) deployed on Vercel.
   - **Backend API:** FastAPI (Python 3.12) deployed as Vercel Serverless Functions (under `backend/api/index.py` / `vercel.json` routing `/api/*` -> FastAPI, with Next.js serving UI routes), backed by **Managed PostgreSQL** (Neon / Supabase) and **Upstash Redis** (HTTP/TLS REST-compatible cache & rate limiter).
   - **Lightweight Scheduling:** Vercel Cron triggers lightweight endpoints (e.g., fixture refresh, live odds snapshot polling, post-match result settlement, prediction freeze verification before kickoff, and triggering remote ML jobs).
   - **Why no heavy training on Vercel:** Fitting PyMC Bayesian models, training XGBoost/LightGBM/CatBoost ensembles, or running 300k-match walk-forward backtests exceeds serverless memory, package-size (~250 MB unzipped), and timeout bounds.

2. **ML Compute & Batch Pipeline Layer (GitHub Actions / Containerized Worker)**
   - Runs full Python ML stack (`xgboost`, `lightgbm`, `catboost`, `scikit-learn`, `pymc`, `polars`, `mlflow`) on scheduled or admin-dispatched workflows (via GitHub Actions `workflow_dispatch` / cron or an optional Docker/Cloud worker).
   - **Responsibilities:**
     - Historical corpus ingestion & Parquet caching.
     - Feature engineering, ablation experiments, walk-forward backtesting, and validation calibration selection.
     - Champion/challenger comparison & MLflow artifact registration (storing artifacts in S3/R2/Vercel Blob + metadata in PostgreSQL).
     - Pre-match batch inference & lightweight model artifact export (e.g., compact ONNX / linear JSON / Dixon-Coles parameter tables) so the Vercel FastAPI backend can also compute real-time on-demand single-match updates or read frozen pre-kickoff predictions in `<50 ms`.

---

## 2. Domain Boundaries & Repository Structure

```text
sports-intelligence-platform/
├── backend/
│   ├── api/
│   │   └── index.py                  # Vercel Serverless ASGI entrypoint (wraps app.main:app)
│   ├── app/
│   │   ├── main.py                   # FastAPI application factory, CORS, security headers, rate limits
│   │   ├── core/                     # Settings (Pydantic BaseSettings), structured logging, security
│   │   ├── database/                 # SQLAlchemy 2 async engine, models, repositories
│   │   ├── authentication/           # Argon2id hashing, HttpOnly JWT/session cookies, RBAC dependencies
│   │   ├── data_providers/           # Isolated async httpx+tenacity adapters (free-first + optional keyed)
│   │   ├── sports/
│   │   │   ├── shared/               # SportPlugin protocol, Elo base, calibration, quality checks
│   │   │   ├── football/             # Dixon-Coles, Pi-ratings, GBDT/stacking, Tier 1-3 shrinkage
│   │   │   ├── basketball/
│   │   │   │   ├── nba/              # Tip-off Elo, T-60 injury availability, Normal margin/spread
│   │   │   │   └── euroleague/       # 6-feature Logistic + Ridge total + EuroLeague adapters
│   │   │   └── tennis/
│   │   │       ├── shared/           # Surface Elo + adaptive shrinkage + idle decay + symmetric wrapper
│   │   │       ├── atp/              # ATP tour config, K-factors, BO3/BO5 markets
│   │   │       └── wta/              # WTA tour config, independent training & calibration
│   │   ├── prediction/               # Pre-kickoff freeze service, SHA-256 locks, uncertainty metadata
│   │   ├── training/                 # Champion/challenger orchestrator, MLflow bridge, remote job dispatch
│   │   ├── evaluation/               # Walk-forward CV, Shin/3-way de-vig, CLV, encompassing test, bootstrap CIs
│   │   ├── monitoring/               # DataQualityAuditor, provider health, selection-conditional ECE drift
│   │   └── services/                 # Result settlement, alias resolution, audit logs
│   ├── migrations/                   # Alembic PostgreSQL migrations
│   └── tests/                        # Unit, API, DB, leakage-mutation, positive-control CLV, security tests
├── frontend/                         # Next.js 15 + TypeScript + Tailwind + shadcn/ui + Recharts
│   └── src/
│       ├── app/                      # 8 pages: Dashboard, Sports Explorer, Event Detail, Predictions,
│       │                             # Model Performance, Historical Ledger, Analytics, Admin
│       ├── components/               # Reusable design system + plain-English metric tooltips
│       └── lib/                      # Typed API client, auth session helpers, formatters
├── ml/                               # Heavy training, backtest, ablation & artifact pipelines (worker/GHA)
├── docs/                             # Research, architecture, DB design, methodology, evaluation, security
├── vercel.json                       # Vercel monorepo routing (/api/* -> backend, /* -> frontend) & crons
├── docker-compose.yml                # Full local reproduction (Postgres, Redis, FastAPI, Worker, Next.js)
├── .env.example                      # Safe placeholder secrets template
└── .github/workflows/                # CI (Ruff, mypy, pytest, Next build, security scans) + ML pipelines
```

---

## 3. Data & Request Flows

### Pre-Match Prediction Flow (Zero-Leakage & Immutable)
1. **Scheduled Ingestion:** Provider adapters fetch upcoming fixtures, odds snapshots (`captured_at_utc`), and NBA `T-60` official injury reports into PostgreSQL.
2. **Quality Gate:** `DataQualityAuditor` computes per-event/league quality status (`healthy | degraded | stale | blocked`).
3. **Pre-Kickoff Freeze (`scheduled_start_utc - window`):**
   - Feature builder runs strictly with `as_of = freeze_ts` (`<= scheduled_start_utc`).
   - Champion model produces probabilities + selected calibrator output + uncertainty metadata (model agreement, sample depth, symmetry gap, quality warnings).
   - Written once to `immutable_predictions` with `feature_snapshot_sha256` and `record_sha256`. DB trigger rejects post-creation edits to probabilities or timestamps.
4. **Post-Event Settlement:** After event completion, results and closing odds are matched, verified, and written to `prediction_evaluations` (never mutating `immutable_predictions`).

### Vercel Request & Security Boundary
- Browser communicates only with the Vercel domain (`https://<app>.vercel.app`).
- `/api/v1/admin/*` endpoints require `admin` RBAC role + verified session/CSRF + audit log entry.
- Heavy admin triggers (`POST /api/v1/admin/jobs/train`, `.../backtest`) enqueue a `job_runs` row in PostgreSQL and optionally dispatch a GitHub Actions `workflow_dispatch` (or external worker webhook) with signed HMAC/token verification—returning `202 Accepted` immediately so the web UI never blocks or times out.
- Secrets (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, optional `FOOTBALL_API_KEY`, `ODDS_API_KEY`, `GITHUB_DISPATCH_TOKEN`) live strictly in Vercel Environment Variables / GitHub Secrets—never exposed to the client bundle or committed to Git.
