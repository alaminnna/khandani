use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use crate::services::delivery::{calculate_delivery_quote, estimate_variant_weight_kg, DeliveryZoneId};
use crate::state::{AppState, CachedPacket};

const BOOTSTRAP_CACHE_TTL: Duration = Duration::from_secs(15);
const PUBLIC_PACKET_CACHE_CONTROL: &str =
    "public, max-age=0, s-maxage=5, must-revalidate";

fn compute_etag(body: &Value) -> String {
    let bytes = serde_json::to_vec(body).unwrap_or_default();
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("W/\"{hash:016x}\"")
}

fn respond_with_etag(req_headers: &HeaderMap, etag: &str, body: Value) -> Response {
    if let Some(inm) = req_headers.get(header::IF_NONE_MATCH).and_then(|v| v.to_str().ok()) {
        if inm.trim() == etag || inm.split(',').any(|p| p.trim() == etag) {
            let mut res = StatusCode::NOT_MODIFIED.into_response();
            if let Ok(hv) = HeaderValue::from_str(etag) {
                res.headers_mut().insert(header::ETAG, hv);
            }
            res.headers_mut().insert(
                header::CACHE_CONTROL,
                HeaderValue::from_static(PUBLIC_PACKET_CACHE_CONTROL),
            );
            return res;
        }
    }
    let mut res = (StatusCode::OK, Json(body)).into_response();
    if let Ok(hv) = HeaderValue::from_str(etag) {
        res.headers_mut().insert(header::ETAG, hv);
    }
    res.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(PUBLIC_PACKET_CACHE_CONTROL),
    );
    res
}

async fn load_or_build_bootstrap(state: &AppState) -> (String, Value) {
    {
        let guard = state.bootstrap_cache.read().await;
        if let Some(cached) = guard.as_ref() {
            if cached.built_at.elapsed() < BOOTSTRAP_CACHE_TTL {
                return (cached.etag.clone(), cached.body.clone());
            }
        }
    }

    let (Json(settings), Json(categories), Json(products_wrap), Json(hero_slides)) = tokio::join!(
        get_settings(State(state.clone())),
        get_categories(State(state.clone())),
        get_products(State(state.clone())),
        get_hero_slides(State(state.clone())),
    );

    let products = products_wrap
        .get("items")
        .cloned()
        .unwrap_or_else(|| json!([]));

    let body = json!({
        "settings": settings,
        "categories": categories,
        "hero_slides": hero_slides,
        "products": products,
    });
    let etag = compute_etag(&body);

    {
        let mut guard = state.bootstrap_cache.write().await;
        *guard = Some(CachedPacket {
            built_at: Instant::now(),
            etag: etag.clone(),
            body: body.clone(),
        });
    }

    (etag, body)
}

pub async fn get_bootstrap(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Response {
    let (etag, body) = load_or_build_bootstrap(&state).await;
    respond_with_etag(&headers, &etag, body)
}

pub async fn get_product_packet(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> Response {
    let (_, mut bootstrap) = load_or_build_bootstrap(&state).await;
    let mut products = bootstrap
        .get("products")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    let mut found = products
        .iter()
        .find(|p| p.get("slug").and_then(Value::as_str) == Some(slug.as_str()))
        .cloned();

    if found.is_none() {
        // Cache may have been built just before this product was created; rebuild once from DB
        state.invalidate_bootstrap_cache().await;
        (_, bootstrap) = load_or_build_bootstrap(&state).await;
        products = bootstrap
            .get("products")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        found = products
            .iter()
            .find(|p| p.get("slug").and_then(Value::as_str) == Some(slug.as_str()))
            .cloned();
    }

    let Some(product) = found else {
        return (
            StatusCode::NOT_FOUND,
            Json(ApiErrorBody {
                error: ApiErrorInner {
                    code: "NOT_FOUND",
                    message: "Product not found".to_string(),
                },
            }),
        )
            .into_response();
    };

    let pid = product.get("id").and_then(Value::as_str).unwrap_or("");
    let related: Vec<Value> = products
        .into_iter()
        .filter(|p| p.get("id").and_then(Value::as_str) != Some(pid))
        .take(4)
        .collect();

    let (review_count, avg_rating): (i64, Option<f64>) = if let Some(pool) = &state.pool {
        sqlx::query_as(
            "SELECT COUNT(*), AVG(CAST(rating AS DOUBLE)) FROM reviews WHERE product_id = ? AND status = 'approved'",
        )
        .bind(pid)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .unwrap_or((0, None))
    } else {
        (0, None)
    };

    let body = json!({
        "product": product,
        "related": related,
        "reviews_summary": {
            "count": review_count,
            "average": avg_rating.unwrap_or(0.0),
        }
    });
    let etag = compute_etag(&body);
    respond_with_etag(&headers, &etag, body)
}

pub async fn get_product_reviews(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> Response {
    let Some(pool) = &state.pool else {
        return (
            StatusCode::OK,
            Json(json!({ "items": [], "summary": { "count": 0, "average": 0.0, "distribution": { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 } } })),
        )
            .into_response();
    };

    let pid_opt: Option<(String,)> = sqlx::query_as("SELECT id FROM products WHERE slug = ? LIMIT 1")
        .bind(&slug)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();
    let Some((pid,)) = pid_opt else {
        return (
            StatusCode::NOT_FOUND,
            Json(ApiErrorBody {
                error: ApiErrorInner { code: "NOT_FOUND", message: "Product not found".to_string() },
            }),
        )
            .into_response();
    };

    let rows = sqlx::query_as::<_, (String, String, String, i8, String, Option<String>, String)>(
        "SELECT id, author_name, phone, rating, body, admin_reply, CAST(created_at AS CHAR) \
         FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY created_at DESC LIMIT 100",
    )
    .bind(&pid)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let mut dist = [0i64; 6];
    let mut sum = 0i64;
    let mut verified_count = 0i64;
    let mut items: Vec<Value> = Vec::with_capacity(rows.len());
    for (id, author_name, phone, rating, body, admin_reply, created_at) in rows {
        let r = rating.clamp(1, 5) as usize;
        dist[r] += 1;
        sum += r as i64;
        let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
        let phone_tail = if digits.len() >= 11 {
            digits[digits.len() - 11..].to_string()
        } else {
            digits
        };
        let verified = if phone_tail.len() == 11 {
            sqlx::query_as::<_, (i64,)>(
                "SELECT COUNT(*) FROM orders o \
                 JOIN order_items oi ON oi.order_id = o.id \
                 JOIN product_variants pv ON pv.id = oi.variant_id \
                 WHERE RIGHT(REPLACE(REPLACE(REPLACE(o.phone, ' ', ''), '-', ''), '+', ''), 11) = ? \
                   AND LOWER(o.status) = 'delivered' \
                   AND pv.product_id = ? \
                 LIMIT 1",
            )
            .bind(&phone_tail)
            .bind(&pid)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten()
            .map(|(c,)| c > 0)
            .unwrap_or(false)
        } else {
            false
        };
        if verified {
            verified_count += 1;
        }
        items.push(json!({
            "id": id,
            "author_name": author_name,
            "rating": r,
            "body": body,
            "admin_reply": admin_reply,
            "verified_buyer": verified,
            "created_at": created_at.replace(' ', "T") + "Z",
        }));
    }

    let count = items.len() as i64;
    let average = if count > 0 { (sum as f64 / count as f64 * 10.0).round() / 10.0 } else { 0.0 };

    (
        StatusCode::OK,
        Json(json!({
            "items": items,
            "summary": {
                "count": count,
                "verified_count": verified_count,
                "average": average,
                "distribution": {
                    "1": dist[1], "2": dist[2], "3": dist[3], "4": dist[4], "5": dist[5]
                }
            }
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
pub struct SubmitReviewRequest {
    pub author_name: String,
    pub phone: Option<String>,
    pub rating: i8,
    pub body: String,
    pub website: Option<String>, // honeypot spam field
}

pub async fn submit_product_review(
    State(state): State<AppState>,
    Path(slug): Path<String>,
    Json(req): Json<SubmitReviewRequest>,
) -> Response {
    if req.website.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
        return (StatusCode::OK, Json(json!({ "submitted": true, "status": "pending" }))).into_response();
    }

    let name = req.author_name.trim();
    let body_text = req.body.trim();
    let phone = req.phone.as_deref().unwrap_or("").trim();

    if name.chars().count() < 2 || name.chars().count() > 60 {
        return (
            StatusCode::BAD_REQUEST,
            Json(ApiErrorBody { error: ApiErrorInner { code: "INVALID_NAME", message: "Please enter a valid name (2–60 chars).".to_string() } }),
        )
            .into_response();
    }
    if req.rating < 1 || req.rating > 5 {
        return (
            StatusCode::BAD_REQUEST,
            Json(ApiErrorBody { error: ApiErrorInner { code: "INVALID_RATING", message: "Rating must be between 1 and 5.".to_string() } }),
        )
            .into_response();
    }
    if body_text.chars().count() < 5 || body_text.chars().count() > 1000 {
        return (
            StatusCode::BAD_REQUEST,
            Json(ApiErrorBody { error: ApiErrorInner { code: "INVALID_BODY", message: "Review must be 5–1000 characters.".to_string() } }),
        )
            .into_response();
    }

    let Some(pool) = &state.pool else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ApiErrorBody { error: ApiErrorInner { code: "DB_UNAVAILABLE", message: "Database unavailable".to_string() } }),
        )
            .into_response();
    };

    let pid_opt: Option<(String,)> = sqlx::query_as("SELECT id FROM products WHERE slug = ? LIMIT 1")
        .bind(&slug)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();
    let Some((pid,)) = pid_opt else {
        return (
            StatusCode::NOT_FOUND,
            Json(ApiErrorBody { error: ApiErrorInner { code: "NOT_FOUND", message: "Product not found".to_string() } }),
        )
            .into_response();
    };

    let id = format!("rev-{}", &uuid::Uuid::new_v4().to_string()[..8]);
    let res = sqlx::query(
        "INSERT INTO reviews (id, product_id, author_name, phone, rating, body, status) VALUES (?, ?, ?, ?, ?, ?, 'pending')",
    )
    .bind(&id)
    .bind(&pid)
    .bind(name)
    .bind(phone)
    .bind(req.rating)
    .bind(body_text)
    .execute(pool)
    .await;

    if let Err(e) = res {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }),
        )
            .into_response();
    }

    (
        StatusCode::CREATED,
        Json(json!({
            "submitted": true,
            "id": id,
            "status": "pending",
            "message": "আপনার রিভিউটি জমা হয়েছে! যাচাইয়ের পর প্রকাশিত হবে।"
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
pub struct QuoteRequest {
    pub zone: DeliveryZoneId,
    pub raw_weight_kg: f64,
    pub subtotal_bdt: i64,
}

#[derive(Serialize)]
pub struct ApiErrorBody {
    pub error: ApiErrorInner,
}

#[derive(Serialize)]
pub struct ApiErrorInner {
    pub code: &'static str,
    pub message: String,
}

pub async fn get_settings(State(state): State<AppState>) -> Json<Value> {
    let raw: Value = if let Some(pool) = state.pool.as_ref() {
        sqlx::query_as::<_, (String,)>(
            "SELECT CAST(value_json AS CHAR) FROM settings WHERE `key` = 'integrations_secrets' LIMIT 1",
        )
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .and_then(|(s,)| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| json!({}))
    } else {
        json!({})
    };

    let meta_pixel_id = raw
        .pointer("/analytics/meta_pixel_id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let meta_pixel_enabled = raw
        .pointer("/analytics/meta_pixel_enabled")
        .and_then(Value::as_bool)
        .unwrap_or(false)
        && !meta_pixel_id.is_empty();

    let ga4_id = raw
        .pointer("/analytics/ga4_measurement_id")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("G-CY0C2YLGVD")
        .to_string();
    let ga4_enabled = raw
        .pointer("/analytics/ga4_enabled")
        .and_then(Value::as_bool)
        .unwrap_or(true);

    let gtm_id = raw
        .pointer("/analytics/gtm_container_id")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("GTM-KMHWLN56")
        .to_string();
    let gtm_enabled = raw
        .pointer("/analytics/gtm_enabled")
        .and_then(Value::as_bool)
        .unwrap_or(true);

    let gsc_verification = raw
        .pointer("/analytics/gsc_verification")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();

    let site_name = raw
        .pointer("/store/site_name")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Khandani Food")
        .to_string();
    let site_name_bn = raw
        .pointer("/store/site_name_bn")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("খানদানী ফুড")
        .to_string();

    Json(json!({
        "site_name": site_name,
        "site_name_bn": site_name_bn,
        "site_id": state.config.site_id,
        "logo": "/images/khandani-logo.png",
        "favicon": "/images/khandani-logo.png",
        "support_phone": "+880 18 9631 5082",
        "support_email": state.config.mail_from,
        "whatsapp_number": "8801896315082",
        "address": "Dhaka, Bangladesh",
        "address_bn": "ঢাকা, বাংলাদেশ",
        "facebook": "https://www.facebook.com/food.khandani",
        "api_servers": state.config.server_urls,
        "delivery_charge_inside_dhaka_bdt": 70,
        "delivery_charge_outside_dhaka_bdt": 125,
        "free_delivery_threshold_bdt": 3000,
        "free_delivery_max_weight_kg": 5,
        "delivery_eta_text": "ঢাকার ভিতরে ২৪ ঘণ্টা, ঢাকার পাশের এলাকায় ২৪–৪৮ ঘণ্টা, বাইরে ৪৮–৭২ ঘণ্টা",
        "call_button_enabled": true,
        "hero_autoplay_sec": 5,
        "maintenance_mode": false,
        "ga4_enabled": ga4_enabled,
        "ga4_measurement_id": ga4_id,
        "gtm_enabled": gtm_enabled,
        "google_tag_manager_id": gtm_id,
        "meta_pixel_enabled": meta_pixel_enabled,
        "meta_pixel_id": meta_pixel_id,
        "gsc_verification": gsc_verification,
        "promo_bar": {
            "enabled": true,
            "text_bn": "সারা দেশে ক্যাশ অন ডেলিভারি — ঢাকার ভিতরে ২৪ ঘণ্টায় ডেলিভারি!",
            "text_en": "Cash on Delivery nationwide — 24h delivery inside Dhaka!",
            "link": "/products",
            "bg_color": "#0B2E1F"
        },
        "seo_title_bn": "Khandani Food BD | খানদানী ফুড — খাঁটি ঘানি সরিষার তেল",
        "seo_title_en": "Khandani Food BD | Pure Cold-Pressed Mustard Oil | khandanifood.bd",
        "seo_description_bn": "Khandani Food BD (khandanifood.bd) — খানদানী ফুড। ঐতিহ্যবাহী কাঠের ঘানিতে ভাঙা খাঁটি সরিষার তেল (1L/2L/5L), আসল ঝাঁজ ও ঘ্রাণ, সারা দেশে ক্যাশ অন ডেলিভারি।",
        "seo_description_en": "Khandani Food BD (khandanifood.bd) — pure traditional cold-pressed mustard oil (1L/2L/5L) with Cash on Delivery across Bangladesh.",
        "canonical_domain": "https://khandanifood.bd"
    }))
}

pub async fn get_delivery_settings() -> Json<Value> {
    Json(json!({
        "packaging_weight_kg": 0.1,
        "cod_fee_pct": 1,
        "free_delivery_threshold_bdt": 3000,
        "free_delivery_max_weight_kg": 5,
        "max_weight_per_parcel_kg": 10,
        "zones": {
            "inside_dhaka": {
                "id": "inside_dhaka",
                "label_en": "Inside Dhaka City",
                "label_bn": "ঢাকার ভিতরে",
                "eta_bn": "২৪ ঘণ্টা",
                "eta_en": "24 hours",
                "slabs": [
                    { "max_kg": 0.5, "customer_charge": 70, "courier_cost": 65 },
                    { "max_kg": 1, "customer_charge": 85, "courier_cost": 75 },
                    { "max_kg": 2, "customer_charge": 105, "courier_cost": 95 },
                    { "max_kg": 3, "customer_charge": 125, "courier_cost": 115 },
                    { "max_kg": 5, "customer_charge": 170, "courier_cost": 155 }
                ],
                "extra_per_kg_customer": 25,
                "extra_per_kg_courier": 20
            },
            "dhaka_suburb": {
                "id": "dhaka_suburb",
                "label_en": "Dhaka Suburb",
                "label_bn": "ঢাকা সাব-আর্ব",
                "eta_bn": "২৪–৪৮ ঘণ্টা",
                "eta_en": "24–48 hours",
                "slabs": [
                    { "max_kg": 0.5, "customer_charge": 115, "courier_cost": 105 },
                    { "max_kg": 1, "customer_charge": 115, "courier_cost": 105 },
                    { "max_kg": 2, "customer_charge": 135, "courier_cost": 125 },
                    { "max_kg": 3, "customer_charge": 155, "courier_cost": 145 },
                    { "max_kg": 5, "customer_charge": 200, "courier_cost": 185 }
                ],
                "extra_per_kg_customer": 25,
                "extra_per_kg_courier": 20
            },
            "outside_dhaka": {
                "id": "outside_dhaka",
                "label_en": "Outside Dhaka",
                "label_bn": "ঢাকার বাইরে",
                "eta_bn": "৪৮–৭২ ঘণ্টা",
                "eta_en": "48–72 hours",
                "slabs": [
                    { "max_kg": 0.5, "customer_charge": 125, "courier_cost": 115 },
                    { "max_kg": 1, "customer_charge": 145, "courier_cost": 135 },
                    { "max_kg": 2, "customer_charge": 165, "courier_cost": 155 },
                    { "max_kg": 3, "customer_charge": 185, "courier_cost": 175 },
                    { "max_kg": 5, "customer_charge": 230, "courier_cost": 215 }
                ],
                "extra_per_kg_customer": 25,
                "extra_per_kg_courier": 20
            }
        }
    }))
}

pub async fn get_categories(State(state): State<AppState>) -> Json<Value> {
    if let Some(pool) = &state.pool {
        if let Ok(rows) = sqlx::query_as::<_, (String, String, String, String, Option<String>, i32, bool)>(
            "SELECT id, name, name_bn, slug, image, sort, show_on_website FROM categories WHERE show_on_website = TRUE ORDER BY sort ASC",
        )
        .fetch_all(pool)
        .await
        {
            let list: Vec<Value> = rows
                .into_iter()
                .map(|(id, name, name_bn, slug, image, sort, show_on_website)| {
                    json!({ "id": id, "name": name, "name_bn": name_bn, "slug": slug, "image": image, "sort": sort, "show_on_website": show_on_website })
                })
                .collect();
            return Json(json!(list));
        }
    }
    Json(json!([]))
}

#[derive(sqlx::FromRow)]
struct PublicProductRow {
    id: String,
    name: String,
    name_bn: String,
    slug: String,
    sku: String,
    cat_name: Option<String>,
    cat_slug: Option<String>,
    description_en: String,
    description_bn: String,
    base_price_bdt: i32,
    compare_at_price_bdt: Option<i32>,
    unit: String,
    featured: bool,
    new_arrival: bool,
    status: String,
    images_raw: String,
    seo_title: Option<String>,
    seo_description: Option<String>,
}

pub async fn get_products(State(state): State<AppState>) -> Json<Value> {
    if let Some(pool) = &state.pool {
        let prods = sqlx::query_as::<_, PublicProductRow>(
            "SELECT p.id, p.name, p.name_bn, p.slug, p.sku, c.name AS cat_name, c.slug AS cat_slug, \
             p.description_en, p.description_bn, p.base_price_bdt, p.compare_at_price_bdt, \
             p.unit, p.featured, p.new_arrival, p.status, CAST(p.images_json AS CHAR) AS images_raw, \
             p.seo_title, p.seo_description \
             FROM products p LEFT JOIN categories c ON c.id = p.category_id \
             WHERE p.status = 'Active' ORDER BY p.created_at DESC",
        )
        .fetch_all(pool)
        .await;

        let vars = sqlx::query_as::<_, (String, String, String, i32, Option<i32>, i32, String, Option<String>, f64)>(
            "SELECT id, product_id, size, price_bdt, compare_at_bdt, stock, sku, image, CAST(weight_kg AS DOUBLE) FROM product_variants ORDER BY price_bdt ASC",
        )
        .fetch_all(pool)
        .await
        .unwrap_or_default();

        if let Ok(rows) = prods {
            let list: Vec<Value> = rows
                .into_iter()
                .map(|r| {
                    let images: Value = serde_json::from_str(&r.images_raw).unwrap_or_else(|_| json!([]));
                    let p_vars: Vec<Value> = vars
                        .iter()
                        .filter(|v| v.1 == r.id)
                        .map(|(vid, pid, size, price, comp, stock, vsku, img, w_kg)| {
                            let effective_weight = if *w_kg > 0.0 {
                                *w_kg
                            } else {
                                estimate_variant_weight_kg(size)
                            };
                            json!({
                                "id": vid, "product_id": pid, "size": size,
                                "price_bdt": price, "compare_at_bdt": comp,
                                "stock": stock, "sku": vsku, "image": img,
                                "weight_kg": effective_weight
                            })
                        })
                        .collect();
                    json!({
                        "id": r.id, "name": r.name, "name_bn": r.name_bn, "slug": r.slug, "sku": r.sku,
                        "category": r.cat_name.unwrap_or_default(),
                        "category_slug": r.cat_slug.unwrap_or_default(),
                        "description_en": r.description_en, "description_bn": r.description_bn,
                        "base_price_bdt": r.base_price_bdt, "compare_at_price_bdt": r.compare_at_price_bdt,
                        "unit": r.unit, "featured": r.featured, "new_arrival": r.new_arrival,
                        "status": r.status, "images": images, "variants": p_vars,
                        "seo_title": r.seo_title.unwrap_or_default(),
                        "seo_description": r.seo_description.unwrap_or_default(),
                        "created_at": "2026-12-29T00:00:00Z"
                    })
                })
                .collect();
            return Json(json!({ "items": list, "total": list.len() }));
        }
    }
    Json(json!({ "items": [], "total": 0 }))
}

pub async fn get_page_by_slug(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<ApiErrorBody>)> {
    if let Some(pool) = &state.pool {
        if let Ok(Some((p_slug, title_bn, title_en, body_bn, body_en))) = sqlx::query_as::<_, (String, String, String, String, String)>(
            "SELECT slug, title_bn, title_en, body_bn, body_en FROM pages WHERE slug = ? LIMIT 1",
        )
        .bind(&slug)
        .fetch_optional(pool)
        .await
        {
            return Ok(Json(json!({ "slug": p_slug, "title_bn": title_bn, "title_en": title_en, "body_bn": body_bn, "body_en": body_en })));
        }
    }
    Err((
        StatusCode::NOT_FOUND,
        Json(ApiErrorBody {
            error: ApiErrorInner { code: "NOT_FOUND", message: "Page not found".to_string() },
        }),
    ))
}

pub async fn get_product_by_slug(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<ApiErrorBody>)> {
    if let Some(pool) = &state.pool {
        if let Ok(Some((id, name, name_bn, p_slug, sku, base_price_bdt))) = sqlx::query_as::<_, (String, String, String, String, String, i32)>(
            "SELECT id, name, name_bn, slug, sku, base_price_bdt FROM products WHERE slug = ? AND status = 'Active' LIMIT 1",
        )
        .bind(&slug)
        .fetch_optional(pool)
        .await
        {
            return Ok(Json(json!({
                "product": { "id": id, "name": name, "name_bn": name_bn, "slug": p_slug, "sku": sku, "base_price_bdt": base_price_bdt },
                "related": []
            })));
        }
    }
    Err((
        StatusCode::NOT_FOUND,
        Json(ApiErrorBody {
            error: ApiErrorInner {
                code: "NOT_FOUND",
                message: "Product not found".to_string(),
            },
        }),
    ))
}

pub async fn get_hero_slides(State(state): State<AppState>) -> Json<Value> {
    if let Some(pool) = &state.pool {
        if let Ok(rows) = sqlx::query_as::<_, (String, Option<String>, Option<String>, String, String, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, String, i32, bool)>(
            "SELECT id, badge_en, badge_bn, title_en, title_bn, subtitle_en, subtitle_bn, button_text_en, button_text_bn, button_link, image, sort_order, active FROM hero_slides WHERE active = TRUE ORDER BY sort_order ASC",
        )
        .fetch_all(pool)
        .await
        {
            let list: Vec<Value> = rows
                .into_iter()
                .map(|(id, badge_en, badge_bn, title_en, title_bn, sub_en, sub_bn, btn_en, btn_bn, btn_link, image, order, active)| {
                    json!({
                        "id": id, "badge_en": badge_en, "badge_bn": badge_bn,
                        "title_en": title_en, "title_bn": title_bn,
                        "subtitle_en": sub_en.unwrap_or_default(), "subtitle_bn": sub_bn.unwrap_or_default(),
                        "button_text_en": btn_en.unwrap_or_default(), "button_text_bn": btn_bn.unwrap_or_default(),
                        "button_link": btn_link.unwrap_or_else(|| "/products".to_string()),
                        "image": image, "order": order, "active": active
                    })
                })
                .collect();
            return Json(json!(list));
        }
    }
    Json(json!([]))
}

pub async fn quote_delivery(Json(req): Json<QuoteRequest>) -> Json<Value> {
    let q = calculate_delivery_quote(
        req.zone,
        req.raw_weight_kg,
        req.subtotal_bdt,
        0.1,
        3000,
        5.0,
        1.0,
    );
    Json(serde_json::to_value(q).unwrap_or(json!({})))
}

#[derive(Deserialize)]
pub struct CouponValidateRequest {
    pub code: String,
    pub subtotal: i64,
}

pub async fn validate_coupon(
    State(state): State<AppState>,
    Json(req): Json<CouponValidateRequest>,
) -> Json<Value> {
    let code = req.code.trim().to_uppercase();
    if let Some(pool) = &state.pool {
        if let Ok(Some((ctype, value, min_order, max_cap, active, used, limit))) =
            sqlx::query_as::<_, (String, i32, i32, Option<i32>, bool, i32, i32)>(
                "SELECT type, value, min_order_bdt, max_discount_bdt, active, used_count, usage_limit \
                 FROM coupons WHERE code = ? AND expiry_date >= CURDATE() LIMIT 1",
            )
            .bind(&code)
            .fetch_optional(pool)
            .await
        {
            if !active || used >= limit {
                return Json(json!({ "valid": false, "code": code, "discount_bdt": 0, "message": "কুপনটি সক্রিয় নেই বা সীমা শেষ।" }));
            }
            if req.subtotal < min_order as i64 {
                return Json(json!({ "valid": false, "code": code, "discount_bdt": 0, "message": format!("ন্যূনতম অর্ডার ৳{min_order} প্রয়োজন।") }));
            }
            let raw = if ctype == "percent" {
                (req.subtotal * value as i64) / 100
            } else {
                value as i64
            };
            let capped = max_cap.map(|c| raw.min(c as i64)).unwrap_or(raw).min(req.subtotal);
            return Json(json!({ "valid": true, "code": code, "discount_bdt": capped, "message": format!("৳{capped} ছাড় প্রয়োগ হয়েছে!") }));
        }
    }
    Json(json!({ "valid": false, "code": code, "discount_bdt": 0, "message": "ভুল কুপন কোড বা মেয়াদ শেষ।" }))
}

#[derive(Deserialize)]
pub struct OrderItemInput {
    pub variant_id: String,
    pub qty: i32,
}

#[derive(Deserialize)]
pub struct CreateOrderInput {
    pub customer_name: String,
    pub phone: String,
    pub address: String,
    pub area: String,
    pub items: Vec<OrderItemInput>,
    pub idempotency_key: Option<String>,
    pub coupon_code: Option<String>,
}

pub async fn create_order(
    State(state): State<AppState>,
    Json(input): Json<CreateOrderInput>,
) -> Result<Json<Value>, (StatusCode, Json<ApiErrorBody>)> {
    if input.customer_name.trim().is_empty() || input.phone.trim().len() < 11 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(ApiErrorBody {
                error: ApiErrorInner {
                    code: "INVALID_INPUT",
                    message: "Name and valid 11-digit phone number are required.".to_string(),
                },
            }),
        ));
    }
    if input.items.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(ApiErrorBody {
                error: ApiErrorInner {
                    code: "EMPTY_ITEMS",
                    message: "Order must contain at least one item.".to_string(),
                },
            }),
        ));
    }

    let Some(pool) = &state.pool else {
        return Err((
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ApiErrorBody {
                error: ApiErrorInner {
                    code: "DB_NOT_CONNECTED",
                    message: "Database pool is not connected yet. Set DATABASE_URL to enable transactions.".to_string(),
                },
            }),
        ));
    };

    let idem_key = input
        .idempotency_key
        .clone()
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    let mut tx = pool.begin().await.map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ApiErrorBody {
                error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() },
            }),
        )
    })?;

    // Idempotent replay protection
    if let Ok(Some((order_number, delivery_charge, total))) =
        sqlx::query_as::<_, (String, i32, i32)>("SELECT order_number, delivery_charge, total FROM orders WHERE idempotency_key = ?")
            .bind(&idem_key)
            .fetch_optional(&mut *tx)
            .await
    {
        let _ = tx.rollback().await;
        return Ok(Json(json!({
            "order_number": order_number,
            "delivery_charge": delivery_charge,
            "total": total,
            "status": "pending",
            "idempotent_replay": true
        })));
    }

    // Recompute subtotal & weight server-side + lock stock rows
    let mut subtotal: i64 = 0;
    let mut raw_weight: f64 = 0.0;
    let mut resolved_items: Vec<(String, String, String, String, i32, i64, f64)> = Vec::new();

    for it in &input.items {
        let row: Option<(String, String, String, i32, i32, f64)> = sqlx::query_as(
            "SELECT p.name, pv.size, pv.sku, pv.price_bdt, pv.stock, CAST(pv.weight_kg AS DOUBLE) \
             FROM product_variants pv \
             JOIN products p ON p.id = pv.product_id \
             WHERE pv.id = ? FOR UPDATE",
        )
        .bind(&it.variant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| {
            (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }))
        })?;

        let Some((product_name, size, sku, price, stock, w_kg)) = row else {
            let _ = tx.rollback().await;
            return Err((StatusCode::BAD_REQUEST, Json(ApiErrorBody { error: ApiErrorInner { code: "INVALID_VARIANT", message: format!("Variant {} not found", it.variant_id) } })));
        };
        if stock < it.qty || it.qty <= 0 {
            let _ = tx.rollback().await;
            return Err((StatusCode::CONFLICT, Json(ApiErrorBody { error: ApiErrorInner { code: "OUT_OF_STOCK", message: format!("Insufficient stock for {sku}") } })));
        }
        sqlx::query("UPDATE product_variants SET stock = stock - ? WHERE id = ?")
            .bind(it.qty)
            .bind(&it.variant_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| {
                (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }))
            })?;

        let effective_w_kg = if w_kg > 0.0 {
            w_kg
        } else {
            estimate_variant_weight_kg(&size)
        };
        subtotal += price as i64 * it.qty as i64;
        raw_weight += effective_w_kg * it.qty as f64;
        resolved_items.push((it.variant_id.clone(), product_name, size, sku, it.qty, price as i64, effective_w_kg));
    }

    let zone = if input.area == "inside_dhaka" {
        DeliveryZoneId::InsideDhaka
    } else if input.area == "dhaka_suburb" {
        DeliveryZoneId::DhakaSuburb
    } else {
        DeliveryZoneId::OutsideDhaka
    };

    let quote = calculate_delivery_quote(zone, raw_weight, subtotal, 0.1, 3000, 5.0, 1.0);
    let total = subtotal + quote.customer_charge;
    let order_id = uuid::Uuid::new_v4().to_string();
    let order_number = format!("KF-2026-{}", &order_id[..6].to_uppercase());
    let zone_str = if input.area == "inside_dhaka" { "inside_dhaka" } else if input.area == "dhaka_suburb" { "dhaka_suburb" } else { "outside_dhaka" };

    sqlx::query(
        "INSERT INTO orders (id, order_number, idempotency_key, customer_name, phone, address, area, zone_id, weight_kg, subtotal, discount_bdt, coupon_code, delivery_charge, courier_cost_estimate, cod_fee_estimate, net_margin, total, status) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 'pending')",
    )
    .bind(&order_id)
    .bind(&order_number)
    .bind(&idem_key)
    .bind(input.customer_name.trim())
    .bind(input.phone.trim())
    .bind(input.address.trim())
    .bind(&input.area)
    .bind(zone_str)
    .bind(quote.billable_weight_kg)
    .bind(subtotal as i32)
    .bind(&input.coupon_code)
    .bind(quote.customer_charge as i32)
    .bind(quote.courier_cost as i32)
    .bind(quote.cod_fee as i32)
    .bind(quote.net_margin as i32)
    .bind(total as i32)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
        (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }))
    })?;

    for (vid, product_name, size, sku, qty, unit_price, w_kg) in resolved_items {
        sqlx::query(
            "INSERT INTO order_items (id, order_id, variant_id, product_name, size, sku, qty, unit_price_bdt, line_total_bdt, weight_kg) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(uuid::Uuid::new_v4().to_string())
        .bind(&order_id)
        .bind(vid)
        .bind(product_name)
        .bind(size)
        .bind(sku)
        .bind(qty)
        .bind(unit_price as i32)
        .bind((unit_price * qty as i64) as i32)
        .bind(w_kg)
        .execute(&mut *tx)
        .await
        .map_err(|e| {
            (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }))
        })?;
    }

    // Queue SMS notification job atomically inside same transaction
    let _ = sqlx::query(
        "INSERT INTO jobs (id, job_type, payload_json, status) VALUES (?, 'sms_notify', ?, 'pending')",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(json!({ "order_number": order_number, "phone": input.phone }).to_string())
    .execute(&mut *tx)
    .await;

    tx.commit().await.map_err(|e| {
        (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }))
    })?;

    // Idempotent WhatsApp transactional outbox notification (order placed)
    {
        let wa_pool = pool.clone();
        let wa_cfg = state.config.clone();
        let wa_engine = state.wa_engine.clone();
        let wa_oid = order_id.clone();
        tokio::spawn(async move {
            crate::services::whatsapp::enqueue_and_dispatch_order_event(
                &wa_pool,
                &wa_cfg,
                &wa_engine,
                &wa_oid,
                "placed",
                "storefront",
            )
            .await;
        });
    }

    state.invalidate_bootstrap_cache().await;

    Ok(Json(json!({
        "order_number": order_number,
        "subtotal": subtotal,
        "delivery_charge": quote.customer_charge,
        "total": total,
        "status": "pending"
    })))
}

#[derive(serde::Deserialize)]
pub struct TrackQuery {
    pub q: Option<String>,
    pub order_number: Option<String>,
    pub phone: Option<String>,
}

fn mask_name(raw: &str) -> String {
    let trimmed = raw.trim();
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 2 {
        return format!("{}***", chars.first().copied().unwrap_or('*'));
    }
    let keep = chars.len().min(3);
    let prefix: String = chars[..keep].iter().collect();
    format!("{prefix}***")
}

fn zone_meta(area: &str) -> (&'static str, &'static str, &'static str, &'static str) {
    match area {
        "inside_dhaka" => ("ঢাকার ভিতরে", "Inside Dhaka", "২৪ ঘণ্টা", "24 hours"),
        "dhaka_suburb" => ("ঢাকার পাশের এলাকা", "Dhaka Suburb", "২৪–৪৮ ঘণ্টা", "24–48 hours"),
        _ => ("ঢাকার বাইরে", "Outside Dhaka", "৪৮–৭২ ঘণ্টা", "48–72 hours"),
    }
}

pub async fn track_order(
    axum::extract::Query(params): axum::extract::Query<TrackQuery>,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<ApiErrorBody>)> {
    let pool = match state.pool.as_ref() {
        Some(p) => p,
        None => {
            return Err((
                StatusCode::SERVICE_UNAVAILABLE,
                Json(ApiErrorBody {
                    error: ApiErrorInner {
                        code: "DB_UNAVAILABLE",
                        message: "Database unavailable".into(),
                    },
                }),
            ))
        }
    };

    let raw_query = params
        .q
        .as_deref()
        .or(params.order_number.as_deref())
        .or(params.phone.as_deref())
        .unwrap_or("")
        .trim();

    if raw_query.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(ApiErrorBody {
                error: ApiErrorInner {
                    code: "INVALID_INPUT",
                    message: "অর্ডার নম্বর অথবা মোবাইল নম্বর দিন।".into(),
                },
            }),
        ));
    }

    let digits: String = raw_query.chars().filter(|c| c.is_ascii_digit()).collect();
    let looks_like_phone = !raw_query.to_uppercase().starts_with("KF-") && digits.len() >= 10 && digits.len() <= 13;

    type OrderRow = (String, String, String, String, String, String, i32, i32, i32, Option<String>, Option<String>, String);
    let rows: Vec<OrderRow> = if looks_like_phone {
        let local_phone = if digits.starts_with("880") && digits.len() == 13 {
            format!("0{}", &digits[3..])
        } else {
            digits.clone()
        };
        sqlx::query_as::<_, OrderRow>(
            "SELECT id, order_number, customer_name, status, payment_status, area, subtotal, delivery_charge, total, courier, tracking_code, CAST(created_at AS CHAR) \
             FROM orders WHERE phone = ? OR phone = ? ORDER BY created_at DESC LIMIT 10",
        )
        .bind(&local_phone)
        .bind(&digits)
        .fetch_all(pool)
        .await
        .map_err(|e| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }),
            )
        })?
    } else {
        let order_no = raw_query.to_uppercase();
        sqlx::query_as::<_, OrderRow>(
            "SELECT id, order_number, customer_name, status, payment_status, area, subtotal, delivery_charge, total, courier, tracking_code, CAST(created_at AS CHAR) \
             FROM orders WHERE UPPER(order_number) = ? ORDER BY created_at DESC LIMIT 1",
        )
        .bind(&order_no)
        .fetch_all(pool)
        .await
        .map_err(|e| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ApiErrorBody { error: ApiErrorInner { code: "DB_ERROR", message: e.to_string() } }),
            )
        })?
    };

    if rows.is_empty() {
        return Err((
            StatusCode::NOT_FOUND,
            Json(ApiErrorBody {
                error: ApiErrorInner {
                    code: "NOT_FOUND",
                    message: "এই নম্বরে অর্ডার পাওয়া যায়নি, নম্বরটা আবার দেখুন".into(),
                },
            }),
        ));
    }

    let mut orders_out: Vec<Value> = Vec::with_capacity(rows.len());
    for (order_id, order_number, customer_name, status, payment_status, area, subtotal, delivery_charge, total, courier, tracking_code, created_at) in rows {
        let items_rows = sqlx::query_as::<_, (String, String, i32, i32)>(
            "SELECT product_name, size, qty, unit_price_bdt FROM order_items WHERE order_id = ?",
        )
        .bind(&order_id)
        .fetch_all(pool)
        .await
        .unwrap_or_default();

        let items: Vec<Value> = items_rows
            .into_iter()
            .map(|(product_name, size, qty, unit_price_bdt)| {
                json!({
                    "product_name": product_name,
                    "size": size,
                    "qty": qty,
                    "unit_price_bdt": unit_price_bdt
                })
            })
            .collect();

        let (zone_bn, zone_en, eta_bn, eta_en) = zone_meta(&area);
        let iso_created = created_at.replace(' ', "T") + "Z";
        orders_out.push(json!({
            "order_number": order_number,
            "masked_name": mask_name(&customer_name),
            "status": status,
            "payment_status": payment_status,
            "area": area,
            "zone_label_bn": zone_bn,
            "zone_label_en": zone_en,
            "eta_bn": eta_bn,
            "eta_en": eta_en,
            "subtotal": subtotal,
            "delivery_charge": delivery_charge,
            "total": total,
            "courier": courier,
            "tracking_code": tracking_code,
            "created_at": iso_created,
            "items": items
        }));
    }

    let first = orders_out[0].clone();
    Ok(Json(json!({
        "orders": orders_out,
        "order_number": first["order_number"],
        "status": first["status"],
        "payment_status": first["payment_status"],
        "area": first["area"],
        "total": first["total"],
        "delivery_charge": first["delivery_charge"],
        "courier": first["courier"],
        "tracking_code": first["tracking_code"],
        "created_at": first["created_at"],
        "items": first["items"]
    })))
}

/// Public Steadfast Courier webhook handler (2xx <5s, maps delivery status safely).
pub async fn webhook_steadfast(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<ApiErrorBody>)> {
    let Some(pool) = state.pool.as_ref() else {
        return Ok(Json(json!({ "ok": true, "ignored": "db_unavailable" })));
    };

    let invoice = payload
        .get("invoice")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let consignment_id = payload
        .get("consignment_id")
        .map(|v| v.to_string().trim_matches('"').to_string())
        .unwrap_or_default();
    let tracking_code = payload
        .get("tracking_code")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let raw_status = payload
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_lowercase();

    let mapped_status = match raw_status.as_str() {
        "delivered" | "partial_delivered" | "delivered_approval_pending" => Some("delivered"),
        "cancelled" | "cancelled_approval_pending" => Some("cancelled"),
        "hold" | "pending" | "in_review" => Some("shipped"),
        _ => None,
    };

    if !invoice.is_empty() || !consignment_id.is_empty() {
        if let Some(st) = mapped_status {
            let _ = sqlx::query(
                "UPDATE orders SET status = ?, courier = COALESCE(courier, 'steadfast'), \
                 tracking_code = COALESCE(NULLIF(?, ''), tracking_code), \
                 consignment_id = COALESCE(NULLIF(?, ''), consignment_id) \
                 WHERE UPPER(order_number) = UPPER(?) OR consignment_id = ?",
            )
            .bind(st)
            .bind(tracking_code)
            .bind(&consignment_id)
            .bind(invoice)
            .bind(&consignment_id)
            .execute(pool)
            .await;
        }
    }

    Ok(Json(json!({ "ok": true, "status": "received" })))
}

/// Public browser->server Meta CAPI event forwarder (event_id deduplication, zero raw PII).
pub async fn forward_capi_event(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Json<Value> {
    let Some(pool) = state.pool.as_ref() else {
        return Json(json!({ "ok": false, "skipped": "db_unavailable" }));
    };

    let row: Option<(String,)> = sqlx::query_as(
        "SELECT CAST(value_json AS CHAR) FROM settings WHERE `key` = 'integrations_secrets' LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    let raw: Value = row
        .and_then(|(s,)| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| json!({}));

    let enabled = raw
        .pointer("/analytics/meta_capi_enabled")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let pixel_id = raw
        .pointer("/analytics/meta_pixel_id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let token = raw
        .pointer("/analytics/meta_capi_token")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let test_code = raw
        .pointer("/analytics/meta_capi_test_code")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();

    if !enabled || pixel_id.is_empty() || token.is_empty() {
        return Json(json!({ "ok": true, "forwarded": false }));
    }

    let event_name = payload.get("event_name").and_then(Value::as_str).unwrap_or("");
    let event_id = payload.get("event_id").and_then(Value::as_str).unwrap_or("");
    if event_name.is_empty() || event_id.is_empty() {
        return Json(json!({ "ok": false, "error": "missing_event_fields" }));
    }

    let mut custom_data = serde_json::Map::new();
    custom_data.insert("currency".into(), json!("BDT"));
    if let Some(v) = payload.get("value") {
        custom_data.insert("value".into(), v.clone());
    }
    if let Some(ids) = payload.get("content_ids") {
        custom_data.insert("content_ids".into(), ids.clone());
        custom_data.insert("content_type".into(), json!("product"));
    }
    if let Some(oid) = payload.get("order_id") {
        custom_data.insert("order_id".into(), oid.clone());
    }

    let mut body = json!({
        "data": [{
            "event_name": event_name,
            "event_time": chrono::Utc::now().timestamp(),
            "event_id": event_id,
            "action_source": "website",
            "event_source_url": payload.get("page_url").and_then(Value::as_str).unwrap_or("https://khandanifood.bd"),
            "custom_data": Value::Object(custom_data)
        }]
    });
    if !test_code.is_empty() {
        body["test_event_code"] = json!(test_code);
    }

    let url = format!("https://graph.facebook.com/v20.0/{pixel_id}/events?access_token={token}");
    let client = state.http_client.clone();
    tokio::spawn(async move {
        let _ = client
            .post(&url)
            .json(&body)
            .timeout(std::time::Duration::from_secs(6))
            .send()
            .await;
    });

    Json(json!({ "ok": true, "forwarded": true, "event_id": event_id }))
}

/// Public cached proxy for Backblaze B2 `allPrivate` bucket images.
/// Caches B2 auth token in memory for 12 hours and returns 1-year immutable Cache-Control
/// so browsers / Cloudflare Edge cache aggressively with ZERO repeat B2 egress.
pub async fn get_media_proxy(
    axum::extract::Path(filename): axum::extract::Path<String>,
    State(state): State<AppState>,
) -> axum::response::Response {
    use axum::http::header;
    use axum::response::IntoResponse;

    let clean = filename.trim();
    if clean.is_empty()
        || clean.contains("..")
        || clean.contains('/')
        || clean.contains('\\')
        || clean.starts_with('.')
    {
        return (StatusCode::BAD_REQUEST, "Invalid filename").into_response();
    }

    // 12-hour in-memory B2 auth token cache
    let auth = {
        let cached = state.b2_auth_cache.read().await;
        if let Some((a, ts)) = cached.as_ref() {
            if ts.elapsed().as_secs() < 12 * 3600 {
                Some(a.clone())
            } else {
                None
            }
        } else {
            None
        }
    };

    let auth = match auth {
        Some(a) => a,
        None => match crate::services::media::b2_authorize(
            &state.http_client,
            &state.config.b2_key_id,
            &state.config.b2_application_key,
            &state.config.b2_bucket_id,
        )
        .await
        {
            Ok(fresh) => {
                let mut w = state.b2_auth_cache.write().await;
                *w = Some((fresh.clone(), std::time::Instant::now()));
                fresh
            }
            Err(e) => {
                return (StatusCode::BAD_GATEWAY, format!("B2 auth error: {e}")).into_response();
            }
        },
    };

    let remote_path = format!("images/{clean}");
    match crate::services::media::b2_download_private(
        &state.http_client,
        &auth,
        &state.config.b2_bucket,
        &remote_path,
    )
    .await
    {
        Ok((bytes, content_type, etag)) => {
            let mut builder = axum::http::Response::builder()
                .status(StatusCode::OK)
                .header(header::CONTENT_TYPE, content_type)
                .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                .header(
                    header::CACHE_CONTROL,
                    "public, max-age=31536000, immutable",
                );
            if let Some(tag) = etag {
                builder = builder.header(header::ETAG, tag);
            }
            builder
                .body(axum::body::Body::from(bytes))
                .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
        }
        Err((404, msg)) => (StatusCode::NOT_FOUND, msg).into_response(),
        Err((_, msg)) => (StatusCode::BAD_GATEWAY, msg).into_response(),
    }
}
