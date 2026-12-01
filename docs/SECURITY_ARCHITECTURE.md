# Security Architecture & Threat Controls

## 1. Secrets & Environment Hygiene
- All credentials (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, optional provider API keys, GitHub Actions dispatch tokens) are loaded from environment variables via Pydantic `BaseSettings`.
- `.env.example` contains placeholder keys only. Secret scanning + `public_guard.py` CI checks block accidental commits of tokens, `.env` files, or local system paths.
- Client-side Next.js bundles (`NEXT_PUBLIC_*`) contain zero sensitive keys or internal worker credentials.

## 2. Authentication, RBAC & Session Security
- **Password Hashing:** `Argon2id` via `argon2-cffi` / `pwdlib`.
- **Session Transport:** Signed JWTs stored in `HttpOnly`, `Secure` (in production), `SameSite=Lax` cookies rather than `localStorage`.
- **Roles:**
  - `viewer`: Read-only access to dashboards, events, predictions, historical ledger, and analytics.
  - `analyst`: Access to model comparisons, calibration slices, and data quality inspection.
  - `admin`: Required for ingestion triggers, alias queue approvals, model champion promotion, and training/backtest dispatch.
- **Audit Logging:** Every `admin` mutation appends an immutable row to `audit_logs` (`actor_user_id`, `action`, `target_type`, `target_id`, `details_json`, `created_at_utc`).

## 3. API, Database & Serverless Hardening
- **Input Validation:** Strict Pydantic v2 request/query schemas; SQLAlchemy ORM parameterized queries only (zero string-interpolated SQL).
- **CORS & Security Headers:** Explicit `ALLOWED_ORIGINS` allowlist; `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and strict CSP headers configured in Next.js/Vercel.
- **Rate Limiting:** Redis/Upstash sliding-window rate limits on authentication routes (`/api/v1/auth/*`) and public prediction endpoints.
- **Immutability Enforcement:** Database-level trigger on `immutable_predictions` prevents tampering with historical pre-kickoff probabilities even by application-level bugs.
- **Cron & Webhook Verification:** Vercel Cron endpoints verify `Authorization: Bearer <CRON_SECRET>` so external callers cannot trigger ingestion or settlement endpoints.
