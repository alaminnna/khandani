# Khandani Foods — Storefront (`/user`) → Admin Panel (`/admin`) Master Specification (`SPEC.md`)

**Status:** Draft — awaiting Operator approval before any implementation code is written.  
**Audit Date:** 2026-12-30  
**Scope:** Real current codebase at `d:\almoo\project\khandanifood\user` (Next.js 15 App Router) and `d:\almoo\project\khandanifood\admin` (React + Vite SPA).  
**Backend Target:** Single Rust (Axum) API (`/api/v1`) serving both frontends.  
**Real Data Baseline:** `khandani-export.zip` (29 real images incl. logo, 5 categories, Premium Dates w/ 6 variants, Khandani Mustard Oil w/ 3 variants, archived Khandani Honey, 1 hero slide, Dhaka/outside base rates).

---

## 1. Current State Summary (Verified from Codebase)

### Already Present in `/admin` (Mock-backed)
- `DashboardPage.tsx` (`/`) — KPIs, charts, pending alerts
- `OrdersPage.tsx` (`/orders`) — list, detail, bulk confirm, invoice/label, cancel, notes, blacklist
- `ProductsPage.tsx` (`/products`) — CRUD, variants w/ per-variant image picker, SEO fields
- `CategoriesPage.tsx` (`/categories`) — CRUD, order, show/hide
- `InventoryPage.tsx` (`/inventory`) — stock adjustment w/ thumbnails & history
- `MediaPage.tsx` (`/media`) — 29 real files, multi-upload w/ progress, alt text, `used_in[]`, bulk delete
- `HeroSlidesPage.tsx` (`/hero-slides`) — BN/EN CMS, alignment, overlay, live Phone/PC preview
- `CustomersPage.tsx` (`/customers`)
- `CourierPage.tsx` (`/courier`) — Steadfast/Pathao connection & status
- `DeliverySettingsPage.tsx` (`/delivery`) — zones, weight slabs, Steadfast cost table, COD %, margin calculator
- `ReportsPage.tsx` (`/reports`)
- `SettingsPage.tsx` (`/settings`) — 8 tabs: Analytics, Courier, SMS, Payments, Marketing (`CouponsManager`), SEO, Store, Users & Security (`UsersSecurityTab`, owner-only)

### Hardcoded / Disconnected / Missing Gaps Found in `/user`
1. **Site Footer (`SiteFooter.tsx` + `kiln-wordmark-footer.tsx`)**: eyebrow (`আমাদের ঐতিহ্য ও বিশুদ্ধতা`), motto (`খাঁটি স্বাদের / বিশ্বস্ত ঠিকানা`), wordmark (`khandani`), colors (`#FBF6EC` / `#0B2E1F` / `#D9A441`), fonts (`Kobiguru`, `TB Mainak Hatekhori`, `Palm Coffee`) and legal bar links are **hardcoded**.
2. **Header (`SiteHeader.tsx`)**: clean logo, PC nav, `বাং | EN` switch, cart badge. Top search & call button already removed per owner decision; floating Call button in `BottomNav.tsx` uses a **hardcoded phone number** (`tel:+8801896315082`) instead of reading `settings.support_phone`.
3. **Hero MorphSlider (`HeroMorph.tsx`)**: slide copy falls back to hardcoded strings; **autoplay delay** & **pause-on-hover** are not yet pulled from admin settings; `MorphSlider` secondary images aren't driven by an admin list.
4. **Home Sections (`HomeSectionsClient.tsx`)**: section headings (`বাছাইকৃত সংগ্রহ / আমাদের ক্যাটাগরি`, etc.), trust strip copy, and category fallback icons are hardcoded.
5. **Typography & Theme (`globals.css` + `layout.tsx`)**: **no Admin → Settings → Theme/Typography panel** exists yet. Colors (`#FBF6EC`, `#0B2E1F`, `#D9A441`, `#E3B341`) and fonts (`Hind Siliguri`, `Baloo Da 2`, `Kobiguru`, `TB Mainak Hatekhori`, `Palm Coffee`, `Space Mono`) are hardcoded in CSS/components.
6. **Language Switch (`langStore.ts`)**: `বাং | EN` toggle exists on storefront, but **admin panel lacks a BN/EN toggle** and there is no admin-editable UI string table (currently inline ternaries).
7. **Order Success / Thermal Receipt (`AnimatedReceiptPrinter.tsx` + `order/success/page.tsx`)**: receipt brand tagline, verified badge, and footer note are hardcoded; `sessionStorage` snapshot prints real order data, but there is no server `GET /orders/receipt/:order_number` fallback for refreshed tabs.
8. **Static Content Pages (`/about`, `/delivery-return`, `/contact`, `/privacy`)**: copy is **hardcoded** inside Next.js pages — no Admin CMS editor for static pages.
9. **Delivery Engine (`user/src/lib/delivery.ts` vs `admin/src/lib/delivery.ts`)**: **duplicated pure config** — admin edits to slabs/packaging/free-delivery threshold in `DeliverySettingsPage` are **not yet fetched by `/user`** (they still read local `DEFAULT_DELIVERY_CONFIG`!).
10. **Geo Auto-Location (`user/src/app/api/geo/ip/route.ts`)**: works async server-side with 800ms timeout; no admin toggle to enable/disable IP auto-detect or inspect geo lookup cache/stats.
11. **Coupons**: `CouponsManager` exists in admin Settings, but the owner **removed the coupon input from `/order`** for simplicity. Decide: remove/hide coupon UI in admin or keep as optional hidden feature.
12. **Preview Routes (`/preview/footer`, `/preview/hero`)**: dev-only design sandboxes — **must be removed or gated** before production deploy.
13. **Next.js ISR Revalidation**: `/api/revalidate` exists on `/user`, but `/admin` saves do not yet trigger a revalidation webhook call.
14. **Security**: `next@15.2.4` carries a known advisory (`CVE-2025-66478`) — upgrade before production launch.

---

## 2. Full Master Specification Table (`User UI → Admin Panel → API → DB`)

| # | User UI Element | Data / Setting It Needs | Admin Panel Control Required | API Endpoint (`/api/v1`) | DB Table / Fields | Priority |
|---|---|---|---|---|---|---|
| 1 | **Hero Slides (`HeroMorph` + `MorphSlider`)** | Image, badge BN/EN, headline BN/EN, subtext BN/EN, primary & secondary CTA text/link BN/EN, alignment, overlay opacity, active, sort, schedule, autoplay delay | Existing `HeroSlidesPage` + add **autoplay delay & pause-on-hover** controls + **extra MorphSlider image selector** | `GET /hero-slides`, `CRUD /admin/hero-slides`, `POST /admin/hero-slides/reorder`, `PATCH /admin/settings` | `hero_slides` (`id, badge_bn, badge_en, title_bn, title_en, subtitle_bn, subtitle_en, btn1_text_bn/en, btn1_link, btn2_text_bn/en, btn2_link, image, align, overlay_opacity, sort, active, start_at, end_at`) + `settings.hero_autoplay_sec` | **MUST** |
| 2 | **Promo / Announcement Bar & Popup Offer** | Enabled toggle, BN/EN text, link, bg color, schedule start/end; popup image/text/link/delay/once-per-session | Already in `Settings → Marketing`; ensure live `/settings` payload feeds `SiteHeader` & popup renderer | `GET /settings`, `PATCH /admin/settings/marketing` | `settings` (`promo_bar_json`, `popup_offer_json`) | **SHOULD** |
| 3 | **Header (`SiteHeader`)** | Logo, site name BN/EN, top nav category links (3), cart count | Existing `Settings → Store` + `CategoriesPage` (`show_on_website`, `sort`) | `GET /settings`, `GET /categories` | `settings` (`site_name, site_name_bn, logo`), `categories` (`show_on_website, sort`) | **MUST** |
| 4 | **Floating Call Button (`BottomNav`)** | Support phone (`tel:` link), show/hide toggle | Fix hardcoded phone in `BottomNav.tsx` → bind to `settings.support_phone` + add `call_button_enabled` toggle in `Settings → Marketing` | `GET /settings`, `PATCH /admin/settings/marketing` | `settings` (`support_phone, call_button_enabled, whatsapp_number, whatsapp_enabled`) | **MUST** |
| 5 | **Categories Grid & Filter (`HomeSectionsClient`, `ProductsToolbar`)** | Name BN/EN, slug, image (optional), sort order, `show_on_website`, SEO meta | Existing `CategoriesPage` — add optional **SEO meta title/description** fields | `GET /categories`, `CRUD /admin/categories` | `categories` (`id, name, name_bn, slug, image, sort, show_on_website, seo_title, seo_description`) | **MUST** |
| 6 | **Products Listing & Details (`/products`, `/products/[slug]`)** | Name/description BN/EN, slug, SKU, category, images, `image_alts`, featured/new/archived, variants (`size, price_bdt, compare_at_bdt, stock, sku, weight_kg, image`), SEO fields | Existing `ProductsPage` — confirm `weight_kg` field is required on every variant & synced to delivery engine | `GET /products`, `GET /products/:slug`, `CRUD /admin/products` | `products` + `product_variants` (`id, product_id, size, price_bdt, compare_at_bdt, stock, sku, weight_kg, image`) | **MUST** |
| 7 | **Media Library** | Real 29 exported images + uploads, URL, byte size, dimensions, alt text, `used_in[]` | Existing `MediaPage` (complete) | `GET/POST /admin/media`, `PATCH /admin/media/:id`, `DELETE /admin/media/:id`, `POST /admin/media/bulk-delete` | `media` (`id, filename, url, size_bytes, width, height, alt, created_at`) | **MUST** |
| 8 | **Delivery Zones, Weight Slabs & Geo (`SimpleOrderClient`)** | 8 divisions / 64 districts / 495+ upazilas (`bangladesh-geocode`), zone mapping, weight slabs per zone, packaging weight, free-delivery threshold, advance-charge rule, delivery ETA text BN/EN, IP auto-detect toggle | Existing `DeliverySettingsPage` — **wire `/user` to fetch live config from `GET /settings/delivery`** instead of hardcoded `DEFAULT_DELIVERY_CONFIG`! | `GET /settings/delivery`, `GET /geo/search`, `GET /geo/ip`, `PATCH /admin/delivery/settings` | `delivery_zones`, `delivery_slabs`, `geo_divisions`, `geo_districts`, `geo_upazilas`, `geo_postcodes`, `settings` (`packaging_weight_kg, free_delivery_threshold_bdt, ip_geo_enabled`) | **MUST** |
| 9 | **Checkout & Order Flow (`/order`, `SimpleOrderClient`)** | Customer name, phone, division/district/upazila, address, area, items, server-computed delivery charge/weight/total, COD, idempotency key | Orders appear in `OrdersPage` with `zone`, `weight_kg`, `customer_charge`, `courier_cost_estimate`, `cod_fee_estimate`, `margin`, `is_loss` warning | `POST /orders`, `GET /orders/track`, `GET /admin/orders`, `PATCH /admin/orders/:id`, `POST /admin/orders/:id/confirm`, `POST /admin/orders/bulk-confirm`, `POST /admin/orders/:id/cancel`, `GET /admin/orders/:id/invoice` | `orders`, `order_items`, `order_timeline`, `blacklist_phones` | **MUST** |
| 10 | **Order Receipt Printer (`AnimatedReceiptPrinter`)** | Order number, timestamp (`Asia/Dhaka`), customer, items, weight, delivery charge, total, optional server lookup for page refresh | Reuse invoice/order data; add editable **receipt tagline / thank-you line BN/EN** in Store Settings | `GET /orders/track`, `GET /settings` | `orders` + `settings` (`receipt_tagline_bn/en`) | **NICE** |
| 11 | **Site Footer (`SiteFooter` + `kiln-wordmark-footer`)** | Eyebrow BN/EN, motto BN/EN, brand wordmark (`khandani`), address BN/EN, phone, Facebook, colors (`deep/surface/ink`), legal links | **NEW:** `Settings → Theme & Footer` controls (motto BN/EN, eyebrow BN/EN, wordmark text, colors) — zero hardcoded copy/phone | `GET /settings`, `PATCH /admin/settings/theme` | `settings` (`footer_json`, `theme_json`) | **SHOULD** |
| 12 | **Theme & Typography** | Primary/accent/cream colors, heading font, body font, handwritten accent font (`Kobiguru`, `TB Mainak Hatekhori`, `Palm Coffee`, `Atma`, `Baloo Da 2`, `Hind Siliguri`) | **NEW:** `Settings → Theme & Typography` tab with live Bengali preview + CSS variable injection | `GET /settings`, `PATCH /admin/settings/typography` | `settings` (`theme_colors_json`, `typography_json`) | **SHOULD** |
| 13 | **Language Switch (`বাং \| EN`)** | Default language (`bn`), toggle visible on Phone/PC; admin panel BN/EN toggle; fallback to BN | **NEW:** Admin topbar `বাং \| EN` toggle + `default_lang` selector in `Settings → Store` (keep UI strings in versioned JSON translation files `bn.json` / `en.json` — no DB CMS bloat needed yet) | `GET /settings` | `settings` (`default_lang`) + static `i18n/{bn,en}.json` | **SHOULD** |
| 14 | **Courier Integrations & Margin** | Steadfast & Pathao masked keys, webhook URL/token, store selector, sandbox/live, default courier, cost tables, COD % | Existing `CourierPage` + `Settings → Courier` + `DeliverySettingsPage` (secrets **write-only, masked**) | `GET /admin/courier/status`, `POST /admin/courier/test`, `PATCH /admin/settings/courier` | `integration_secrets` (encrypted at rest), `courier_cost_tables` | **MUST** |
| 15 | **SMS Provider & Templates** | Generic HTTP SMS API URL, masked key, sender ID, templates (`confirmed/shipped/delivered/cancelled`) w/ placeholders & SMS count | Existing `Settings → SMS` | `PATCH /admin/settings/sms`, `POST /admin/integrations/test` | `settings` (`sms_templates_json`), `integration_secrets` | **SHOULD** |
| 16 | **Payments (COD / Manual bKash / Gateways)** | COD toggle, optional manual advance delivery-charge (bKash/Nagad + TxID), bKash PGW, Nagad, SSLCommerz (masked keys, sandbox/live) | Existing `Settings → Payments` (keep COD default; disable unused gateways by default) | `PATCH /admin/settings/payments` | `settings` (`payment_methods_json`), `integration_secrets` | **SHOULD** |
| 17 | **Analytics & Tracking** | GA4 (`G-CY0C2YLGVD`), GTM (`GTM-KMHWLN56`), Meta Pixel + CAPI (masked token), TikTok Pixel, GSC meta tag, Clarity/Hotjar, custom head/body scripts (owner-only), double-tracking warning | Existing `Settings → Analytics` + wire `AnalyticsScripts.tsx` to read consent + all IDs (no hardcoded IDs) | `GET /settings`, `PATCH /admin/settings/analytics` | `settings` (`analytics_json`), `integration_secrets` | **SHOULD** |
| 18 | **Marketing (Social Links, WhatsApp, Coupons)** | Facebook URL, WhatsApp number + toggle, Messenger toggle, Coupons CRUD | Existing `Settings → Marketing` (`CouponsManager`); note coupon input is currently **hidden** on `/order` — keep toggleable | `PATCH /admin/settings/marketing`, `CRUD /admin/coupons`, `POST /coupons/validate` | `coupons`, `settings` (`social_json`) | **NICE** |
| 19 | **SEO (Meta, OG, Favicon, robots, sitemap)** | Default title/desc BN/EN, OG image, favicon, canonical domain, `robots.txt` editor, sitemap URL | Existing `Settings → SEO` — wire `/robots.ts` & `/sitemap.ts` to read live backend settings | `GET /settings`, `PATCH /admin/settings/seo` | `settings` (`seo_json`) | **SHOULD** |
| 20 | **Static Pages (`/about`, `/delivery-return`, `/contact`, `/privacy`)** | Title BN/EN, body HTML/Markdown BN/EN, SEO title/desc | **NEW:** Simple `Pages` editor in admin (4 fixed pages only, Markdown/textarea + BN/EN tabs) | `GET /pages/:slug`, `GET/PATCH /admin/pages/:slug` | `static_pages` (`slug, title_bn, title_en, body_bn, body_en, seo_title, seo_description, updated_at`) | **SHOULD** |
| 21 | **Store Settings & Rules** | Name BN/EN, logo, favicon, phone, email, address BN/EN, maintenance mode + message, min order amount, max qty per item, note required | Existing `Settings → Store` — add **ISR Revalidate button** & enforce `maintenance_mode` banner/page on `/user` | `GET /settings`, `PATCH /admin/settings/store`, `POST /admin/revalidate` | `settings` (`store_json`, `maintenance_mode`, `order_rules_json`) | **MUST** |
| 22 | **Users, Roles, Permissions & Audit Log** | Owner vs Staff roles, module checkboxes, change password, session list, audit log viewer, webhook secret rotation | Existing `Settings → Users & Security` (owner-only) | `CRUD /admin/users`, `GET /admin/audit-log`, `POST /admin/auth/change-password` | `admin_users`, `admin_sessions`, `audit_logs` | **MUST** |
| 23 | **Customers & Inventory Alerts** | Order history, total spent, return rate, blacklist; stock adjust, low-stock threshold alerts | Existing `CustomersPage` & `InventoryPage` (complete) | `GET /admin/customers`, `GET/PATCH /admin/inventory` | `customers`, `inventory_logs` | **MUST** |
| 24 | **Dashboard & Margin Reports** | Today orders/sales, pending count, 7/30-day chart, top products, low stock, courier balances, **delivery margin profit/loss report** | Existing `DashboardPage` & `ReportsPage` | `GET /admin/dashboard`, `GET /admin/reports/*` | Aggregated SQL views over `orders`, `order_items` | **SHOULD** |

---

## 3. Gap Analysis — Clear Prioritized Answer

### MUST ADD (User UI breaks, shows stale data, or cannot be operated without it)
1. **Live Delivery Engine Wiring (`GET /settings/delivery`)** — **Effort: M**
   - *Controls:* `/order` weight-based charges, packaging weight, free-delivery threshold, zone mapping.
   - *If skipped:* Editing slabs in Admin `/delivery` has **zero effect** on `/user` (storefront keeps charging hardcoded `DEFAULT_DELIVERY_CONFIG`).
2. **Dynamic Phone Binding + Toggle (`BottomNav` Call button)** — **Effort: S**
   - *Controls:* Floating Call button on phone (`tel:` link) & footer phone.
   - *If skipped:* Changing phone in Admin leaves the old hardcoded number `+880 18 9631 5082` live.
3. **Hero Autoplay Settings + Schedule Check** — **Effort: S**
   - *Controls:* `MorphSlider` autoplay delay, pause-on-hover, start/end slide scheduling.
   - *If skipped:* Multiple slides rotate on hardcoded timing regardless of admin preference.
4. **ISR Revalidation Hook (`/admin` → `/user/api/revalidate`)** — **Effort: S**
   - *Controls:* Instant live storefront updates after saving product/category/hero/settings changes.
   - *If skipped:* Storefront serves stale cached pages until manual redeploy or TTL expiry.
5. **Owner vs Staff Route/Action Enforcement** — **Effort: M**
   - *Controls:* Hiding secrets, settings, audit logs, and destructive actions from `staff` role across every admin module (not just `SettingsPage`).
   - *If skipped:* Security leak once staff accounts are created.

### SHOULD ADD (High business impact: brand control, SEO, maintenance, operations)
1. **Admin → Settings → Theme & Typography + Footer Tab** — **Effort: M**
   - *Controls:* Footer motto/eyebrow/wordmark BN/EN, brand colors (cream/forest/gold), heading/body/handwritten font pairing from self-hosted collection (`Hind Siliguri`, `Baloo Da 2`, `Kobiguru`, `TB Mainak Hatekhori`, `Palm Coffee`, `Atma`).
   - *If skipped:* Any font/color/footer copy tweak requires code edits + redeploy.
2. **Admin Static Pages Editor (4 pages: About, Delivery & Return, Contact, Privacy)** — **Effort: S**
   - *Controls:* Copy on `/about`, `/delivery-return`, `/contact`, `/privacy`.
   - *If skipped:* Policy updates (delivery charge changes, return rules) require a developer.
3. **Storefront Maintenance Mode Screen** — **Effort: S**
   - *Controls:* `settings.maintenance_mode` + custom Bengali/English message on `/user` while `/admin` stays accessible.
   - *If skipped:* Toggle exists in admin with no visible effect on `/user`.
4. **Admin Panel `বাং | EN` Language Toggle + `default_lang` Setting** — **Effort: M**
   - *Controls:* Language preference for staff in admin + storefront default language.
   - *If skipped:* Admin stays English-only.
5. **Live `robots.ts` & `sitemap.ts` Sync from Settings** — **Effort: S**
   - *Controls:* SEO crawl rules and canonical URLs configured in `Settings → SEO`.
   - *If skipped:* Admin SEO `robots.txt` edits never affect the live site.
6. **Consent Banner for Tracking (`AnalyticsScripts.tsx`)** — **Effort: S**
   - *Controls:* Fires GA4/GTM/Meta Pixel only after consent (when enabled in settings) + deduplicated `event_id` for CAPI.
   - *If skipped:* Non-compliant / un-deduplicated browser vs server events.

### NICE TO HAVE (Later / Optional)
1. **Receipt Tagline & Thank-You Message in Store Settings** — **Effort: S** (personalizes `AnimatedReceiptPrinter` header/footer line).
2. **Server-backed Receipt Lookup** — **Effort: S** (lets customers view full itemized receipt even after clearing `sessionStorage` / refreshing `/order/success`).
3. **Home Section Headings Editor** — **Effort: S** (edit `"আমাদের ক্যাটাগরি"`, `"সেরা পণ্য"` from admin instead of static BN/EN files).
4. **IP Geo Lookup Toggle & Cache Stats** — **Effort: S** (turn `/api/geo/ip` on/off from Delivery Settings).

---

## 4. What to REMOVE / Simplify in `/user` Instead of Building Admin For It
1. **Dev Preview Routes (`/preview/footer`, `/preview/hero`)** — Remove or gate behind `NODE_ENV !== 'production'` before launch. Never build admin controls for them.
2. **Coupons UI on `/order`** — Owner intentionally simplified `/order` and removed the coupon box. **Keep `CouponsManager` disabled/hidden or remove from Phase 1 backend** unless you want coupons back later.
3. **Duplicate `DEFAULT_DELIVERY_CONFIG` copies** — Replace hardcoded copies in `/user/src/lib/delivery.ts` with one API-fetched config (`GET /settings/delivery`) plus safe fallback.
4. **DB-driven UI Translation CMS** — Do **not** build a bloated admin table for 300+ micro-labels (`"বাছুন"`, `"লোড হচ্ছে"`). Keep static `i18n/bn.json` + `i18n/en.json` in repo; let admin edit only **business content** (hero, products, categories, footer motto, policies, SMS templates).
5. **Fake/Unused Features** — Keep reviews, ratings, FAQ blocks, newsletter signup, and combo builders **excluded** (zero dead admin tables).

---

## 5. Proposed Final Admin Sidebar Structure (Grouped Cleanly)

- **Operations**
  - `Dashboard` (`/`)
  - `Orders` (`/orders`) — pending badge
  - `Customers` (`/customers`)
- **Catalog**
  - `Products` (`/products`)
  - `Categories` (`/categories`)
  - `Inventory` (`/inventory`)
  - `Media Library` (`/media`)
- **Storefront**
  - `Hero Slides` (`/hero-slides`)
  - `Pages` (`/pages`) *(NEW — About, Delivery/Return, Contact, Privacy)*
- **Logistics & Finance**
  - `Delivery Slabs` (`/delivery`)
  - `Courier` (`/courier`)
  - `Reports` (`/reports`)
- **System** *(Owner only)*
  - `Settings` (`/settings`) — Tabs: `Store`, `Theme & Footer` *(NEW)*, `Analytics`, `Courier`, `SMS`, `Payments`, `Marketing`, `SEO`, `Users & Security`

---

## 6. Recommended Implementation Order (Phases)

- **Phase 1 — Connect Live Data & Remove Hardcoded Gaps (Must-Haves)**
  - Wire `/user` to live `GET /settings/delivery`, `settings.support_phone` in `BottomNav`, `hero_autoplay_sec`, maintenance mode screen, and `POST /admin/revalidate` on admin save.
  - Lock staff vs owner permissions across all admin routes.
- **Phase 2 — Brand Control & Content Completeness (Should-Haves)**
  - Add `Settings → Theme & Footer` tab (colors, self-hosted fonts, footer motto/eyebrow/wordmark BN/EN).
  - Add `Pages` editor (`/about`, `/delivery-return`, `/contact`, `/privacy`).
  - Connect `robots.ts` & `sitemap.ts` to live SEO settings; add consent banner toggle for analytics.
- **Phase 3 — Cleanup & Production Hardening**
  - Remove/gate `/preview/footer` and `/preview/hero`.
  - Upgrade `next@15.2.4` (patch `CVE-2025-66478`).
  - Decide on Coupons (`keep hidden` vs `re-enable`).
  - Connect real Rust (Axum) backend by flipping `VITE_USE_MOCKS=false` & `NEXT_PUBLIC_USE_MOCKS=false`.
- **Phase 4 — Nice-to-Haves (Post-Launch)**
  - Server-backed receipt lookup, customizable receipt tagline, admin BN/EN toggle, IP geo stats.

---

**Next Step:** Reply with **"Approved"** (or any changes to phases/priorities/coupons) and I will start **Phase 1** immediately.
