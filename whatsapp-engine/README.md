# Khandani WhatsApp Engine (`oxidezap/whatsapp-rust` Bridge)

This directory documents the **separate Rust worker service** that runs
[`oxidezap/whatsapp-rust`](https://github.com/oxidezap/whatsapp-rust) and talks
to `khandani-backend` over a signed HTTP bridge. Keeping it as a separate
process protects the main Render free-tier storefront/admin API from memory
spikes, crashes, and long compile times.

## Environment Variables

Set these on **both** `khandani-backend` (Render) and the engine worker:

| Variable | Description |
| --- | --- |
| `WA_ENGINE_URL` | Base URL of the running `whatsapp-rust` bridge (e.g. `https://wa-engine.example.com`). When empty, `khandani-backend` safely **queues** messages and never fakes a `sent` status. |
| `WA_ENGINE_SECRET` | Shared secret sent in `X-WA-Engine-Secret` header on every dispatch & webhook call. |
| `WA_SESSION_KEY` | Secret key used to seal/encrypt session blobs stored in `wa_sessions.encrypted_state` (falls back to `JWT_SECRET` if unset). |
| `KHANDANI_WEBHOOK_URL` | `https://khandani.onrender.com/api/v1/whatsapp/engine/webhook` |

## Engine HTTP Contract

### Backend → Engine (`X-WA-Engine-Secret`)
- `POST /session/qr` → `{ "qr_data": "<base64 or raw qr string>" }`
- `POST /session/pairing-code` `{ "phone_number": "8801..." }` → `{ "pairing_code": "XXXX-XXXX" }`
- `POST /session/reconnect` `{ "state": "<decrypted snapshot or null>" }` → `{ "ok": true }`
- `POST /session/logout` → `{ "ok": true }`
- `POST /send` `{ "id", "to", "type", "body", "media_url" }` → `{ "wa_message_id": "..." }`

### Engine → Backend (`POST /api/v1/whatsapp/engine/webhook`)
- `{ "event": "session", "status": "connected", "phone_number": "...", "display_name": "...", "device_name": "...", "battery_pct": 85, "encrypted_state_plain": "..." }`
- `{ "event": "ack", "message_id": "...", "wa_message_id": "...", "ack_status": "delivered" | "read" }`
- `{ "event": "inbound", "from": "8801...", "body": "...", "msg_type": "text", "wa_message_id": "..." }`

## Render Free Tier Sleep & Recovery Notes
- Free-tier services sleep after ~15 min of inactivity.
- **No order message is lost**: `khandani-backend` persists every outbound message in `wa_messages` with `idempotency_key = order:{id}:{event}`.
- When the engine wakes/reconnects, it calls the webhook with `status: "connected"`, and queued messages can be retried from **WhatsApp → Message Log / Queue** (max 3 attempts with exponential backoff).
- For guaranteed instant 24/7 two-way auto-reply without sleep delays, host the engine worker on an always-on low-cost VPS or paid Render instance in the same region (Singapore) so the WhatsApp Web IP stays stable.

## Anti-Ban Operating Rules
1. Use a **dedicated business number** (never a personal number).
2. Keep **Warm-up Mode ON** for new numbers (Day 1–2: 20/day → Day 3–5: 40/day → Day 6–10: 80/day → Day 11–14: 140/day).
3. Message only customers who ordered or contacted you first — **no cold blasts or purchased lists**.
4. Honor `STOP` / `বন্ধ` opt-outs immediately via `wa_suppressions`.
5. Keep device online, charged, and in a stable IP region (no VPN hopping, no frequent logout/login).
6. Unofficial WhatsApp Web clients carry inherent Meta ToS risk — monitor the **Safety / Health** tab daily.
