# Khandani Foods — Backend (`/backend`, Rust Axum)

Stateless Rust Axum API serving both `/user` (Next.js) and `/admin` (Vite React SPA).

## Key Design Decisions
- **Multi-Instance Ready (1 to 4 URLs)**: Configure `API_SERVER_URLS` with 1 primary URL on free tier (or up to 4 comma-separated URLs later — **zero code changes**).
- **Render Free-Tier First**: Ships with `render.yaml` targeting **1 primary free-tier instance** (`DB_MAX_CONNECTIONS=5`) to stay within Render's **750 free workspace hours/month**.
- **TiDB Cloud Serverless**: 5 sequential MySQL-compatible migrations in `migrations/` covering catalog, `bangladesh-geocode` tables, margin-safe delivery slabs (`free_delivery_max_weight_kg: 5`), orders (UNIQUE `idempotency_key`), coupons, reviews, CMS pages, audit log, and jobs queue.
- **WebSocket Monitoring**: `GET /ws/monitor` streams live `instance_id`, `uptime_sec`, `active_ws`, and TiDB `SELECT 1` latency every 5s.
- **Margin-Safe Delivery Engine**: `src/services/delivery.rs` mirrors `/user` and `/admin` `delivery.ts` with unit tests (`cargo test`).

## Quick Start (Local)
1. Copy `.env.example` → `.env` and fill `DATABASE_URL` + `JWT_SECRET`.
2. Run SQL migrations in `migrations/0001..0005.sql` against TiDB Cloud or local MySQL.
3. Run unit tests: `cargo test`
4. Start server: `cargo run` → check `http://localhost:8080/health`.

## Scaling from 1 → 4 Instances
1. Clone `khandani-api-1` on Render with `INSTANCE_ID=api-2`, `api-3`, `api-4`.
2. Add their URLs (comma-separated) to `API_SERVER_URLS`.
3. Storefront automatically pings `/health` on open, picks lowest `(RTT + db_latency_ms)`, applies hysteresis (`>30%` and `>50ms`), and pins the instance mid-checkout.
