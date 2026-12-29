# Khandani Foods — Admin Panel (`/admin`)

React + TypeScript + Vite admin console with dark mode, Recharts analytics, bulk courier booking, printable invoices/labels, inventory adjustments, and role-gated settings.

## Quick Start

```bash
npm install
npm run dev
```

Runs on `http://localhost:5174`.

## Environment Variables

Copy `.env.example` to `.env`:

```env
VITE_API_BASE_URL=http://localhost:8080/api/v1
VITE_USE_MOCKS=true
```

When the Rust (Axum) backend is ready, set `VITE_USE_MOCKS=false` and point `VITE_API_BASE_URL` to your API host.

## Mock Login Accounts

- **Owner** (full access incl. Settings): `owner@khandanifood.com` / any password (4+ chars)
- **Staff** (Settings locked): `staff@khandanifood.com` / any password (4+ chars)

## Build & Deploy (Static CDN)

```bash
npm run typecheck
npm run build
```

Upload `dist/` to Cloudflare Pages, Vercel, Netlify, or Nginx with SPA fallback (`index.html`).

## Keyboard Shortcuts

- `/` — Focus global order search bar
