# Khandani WhatsApp Engine — Zero-Env Architecture

## Owner Instructions (Zero Manual Env Vars)
The backend **auto-generates and persists** its WhatsApp runtime secrets (`engine_secret`, `session_key`) in the `wa_runtime_config` database table on first boot and defaults to the internal engine address `http://127.0.0.1:8089`.

- **No Render dashboard env edits required** (`WA_ENGINE_URL`, `WA_ENGINE_SECRET`, `WA_SESSION_KEY` are strictly optional overrides).
- **No secret copying or pasting**.
- Owner only opens **Admin → WhatsApp → Connection**, scans the QR code (or enters pairing code), and can rotate the engine secret anytime with the owner-only **Rotate Secret** button.

## Honest Platform Reality (Render Free Tier)
- `khandani-backend` owns the DB schema, encrypted session envelope, templates, idempotent queue, rate limiter, warm-up rules, opt-out suppressions, auto-reply bot, risk score, and all `/api/v1/admin/whatsapp/*` endpoints.
- **No message is ever faked as `sent`**: while the `oxidezap/whatsapp-rust` worker process is offline/starting, all outbound messages stay honestly `queued` in `wa_messages` and retry automatically (max 3 attempts with backoff) once connected.
- **Why the worker isn't statically linked into Render Free Tier yet**: Render's free web service provides 512 MB RAM and sleeps after ~15 min of inactivity. Linking `oxidezap/whatsapp-rust` (Rust 1.94+, Diesel + SQLite + Tokio WebSocket + Signal crypto) inside the main API binary risks OOM during build/runtime and drops the persistent WhatsApp Web connection on sleep.

## One-Click Repo Deployment Options
1. **Oracle Cloud Always Free ARM VM ($0/mo, always-on, stable IP)** or **Hetzner / Contabo / DigitalOcean small VPS (~$3–5/mo in Singapore)**: run the standalone `oxidezap/whatsapp-rust` bridge reading `wa_runtime_config` from the same database so zero secrets are copied manually.
2. **Same-host sidecar**: bind the engine on `127.0.0.1:8089` — `khandani-backend` already connects to `http://127.0.0.1:8089` automatically with zero env vars.

## Internal Engine HTTP Contract (`X-WA-Engine-Secret` from `wa_runtime_config`)
- `POST /session/qr` → `{ "qr_data": "<base64 or raw qr>" }`
- `POST /session/pairing-code` `{ "phone_number": "8801..." }` → `{ "pairing_code": "XXXX-XXXX" }`
- `POST /session/reconnect` `{ "state": "<decrypted snapshot or null>" }` → `{ "ok": true }`
- `POST /session/logout` → `{ "ok": true }`
- `POST /send` `{ "id", "to", "type", "body", "media_url" }` → `{ "wa_message_id": "..." }`
- Webhook back to backend: `POST /api/v1/whatsapp/engine/webhook` with events `session`, `ack`, `inbound`.
