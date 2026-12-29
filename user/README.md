# Khandani Foods — Next.js Storefront (`/user`)

SEO-first customer storefront built with **Next.js App Router (TypeScript)**, Tailwind CSS, `next/image`, `next/font`, JSON-LD structured data, dynamic `sitemap.xml` & `robots.txt`, and the ultra-simple 1-page Order System (`/order`).

## Quick Start

```bash
npm install
npm run dev
```

Runs on `http://localhost:3000`.

## Environment Variables (`.env.local`)

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080/api/v1
NEXT_PUBLIC_USE_MOCKS=true
NEXT_PUBLIC_SITE_URL=https://khandanifood.com
REVALIDATE_SECRET=change-me-in-production
```

When the Rust (Axum) backend is ready, set `NEXT_PUBLIC_USE_MOCKS=false`.

## Rendering & ISR Revalidation

- **SSG/ISR (`revalidate = 60`)**: `/`, `/products`, `/category/[slug]`, `/products/[slug]` (`generateStaticParams`)
- **Static SSG**: `/about`, `/delivery-return`, `/contact`, `/privacy`
- **Dynamic Client**: `/order`, `/order/success`, `/cart`, `/track`
- **On-Demand Revalidation**: `POST /api/revalidate` with header `x-revalidate-secret: <REVALIDATE_SECRET>` and JSON `{ "tag": "products" }` or `{ "path": "/products/khandani-mustard-oil" }`.

## SEO Endpoints

- `GET /sitemap.xml` — generated dynamically from API products, categories & static pages
- `GET /robots.txt` — allows storefront, disallows `/order`, `/cart`, `/track`, `/api/`

## Deploy

- **Vercel**: Connect repo, set root directory to `user/`, add env vars.
- **Node Server**: `npm run build && npm run start` (note: upgrade `next` to the latest patched 15.x release before production).
