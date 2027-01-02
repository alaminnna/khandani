use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::MySqlPool;
use uuid::Uuid;
use crate::state::AppState;

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub email: String,
    pub role: String,
    pub exp: usize,
    #[serde(default)]
    pub tv: Option<i32>,
}

pub fn verify_token(headers: &HeaderMap, jwt_secret: &str) -> Result<Claims, (StatusCode, Json<Value>)> {
    let auth = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .ok_or_else(|| {
            (
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": { "code": "UNAUTHORIZED", "message": "Missing bearer token" } })),
            )
        })?;

    jsonwebtoken::decode::<Claims>(
        auth,
        &jsonwebtoken::DecodingKey::from_secret(jwt_secret.as_bytes()),
        &jsonwebtoken::Validation::default(),
    )
    .map(|d| d.claims)
    .map_err(|_| {
        (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": { "code": "INVALID_TOKEN", "message": "Invalid or expired token" } })),
        )
    })
}

pub fn require_owner(headers: &HeaderMap, jwt_secret: &str) -> Result<Claims, (StatusCode, Json<Value>)> {
    let claims = verify_token(headers, jwt_secret)?;
    if claims.role != "owner" {
        return Err((
            StatusCode::FORBIDDEN,
            Json(json!({ "error": { "code": "FORBIDDEN", "message": "Owner permission required" } })),
        ));
    }
    Ok(claims)
}

fn require_pool(state: &AppState) -> Result<&MySqlPool, (StatusCode, Json<Value>)> {
    state.pool.as_ref().ok_or_else(|| {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": { "code": "DB_UNAVAILABLE", "message": "Database not connected" } })),
        )
    })
}

fn client_ip(headers: &HeaderMap) -> String {
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next().map(str::trim).filter(|s| !s.is_empty()) {
            return first.to_string();
        }
    }
    if let Some(xri) = headers.get("x-real-ip").and_then(|v| v.to_str().ok()) {
        let s = xri.trim();
        if !s.is_empty() {
            return s.to_string();
        }
    }
    "-".to_string()
}

async fn write_audit(pool: &MySqlPool, claims: &Claims, action: &str, resource: &str, diff: Value) {
    let _ = sqlx::query(
        "INSERT INTO audit_log (id, actor_id, actor_email, action, resource, diff_json) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(&claims.sub)
    .bind(&claims.email)
    .bind(action)
    .bind(resource)
    .bind(diff.to_string())
    .execute(pool)
    .await;
}

fn db_err(e: impl std::fmt::Display) -> (StatusCode, Json<Value>) {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "error": { "code": "DB_ERROR", "message": e.to_string() } })),
    )
}

/// URL-safe slug: lowercase ASCII, collapse any non-alphanumeric run into a single hyphen, trim edges.
fn slugify(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_hyphen = true; // trim leading hyphen
    for ch in input.trim().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_hyphen = false;
        } else if !prev_hyphen {
            out.push('-');
            prev_hyphen = true;
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    out
}

/// Fire-and-forget Next.js on-demand revalidation so storefront reflects create/update/archive immediately.
fn spawn_next_revalidate(state: &AppState, paths: Vec<String>, tags: Vec<String>) {
    let url = state.config.next_revalidate_url.trim().to_string();
    let secret = state.config.next_revalidate_secret.trim().to_string();
    if url.is_empty() || secret.is_empty() {
        return;
    }
    let client = state.http_client.clone();
    tokio::spawn(async move {
        for tag in tags {
            match client
                .post(&url)
                .header("x-revalidate-secret", &secret)
                .json(&json!({ "tag": tag }))
                .timeout(std::time::Duration::from_secs(5))
                .send()
                .await
            {
                Ok(res) if !res.status().is_success() => {
                    tracing::warn!("revalidate tag failed ({}): {}", res.status(), tag);
                }
                Err(e) => tracing::warn!("revalidate tag error ({}): {}", tag, e),
                _ => {}
            }
        }
        for path in paths {
            match client
                .post(&url)
                .header("x-revalidate-secret", &secret)
                .json(&json!({ "path": path }))
                .timeout(std::time::Duration::from_secs(5))
                .send()
                .await
            {
                Ok(res) if !res.status().is_success() => {
                    tracing::warn!("revalidate path failed ({}): {}", res.status(), path);
                }
                Err(e) => tracing::warn!("revalidate path error ({}): {}", path, e),
                _ => {}
            }
        }
    });
}

// ---------------------------------------------------------------------------
// 1. Auth — POST /api/v1/admin/login (Argon2 + JWT)
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

pub async fn login(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let pool = require_pool(&state)?;
    let email = req.email.trim().to_lowercase();

    let row: Option<(String, String, String, String, String, bool, i32)> = sqlx::query_as(
        "SELECT id, name, email, password_hash, role, COALESCE(active, TRUE), COALESCE(token_version, 1) \
         FROM admin_users WHERE email = ? LIMIT 1",
    )
    .bind(&email)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((id, name, db_email, password_hash, role, is_active, token_version)) = row else {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": { "code": "INVALID_CREDENTIALS", "message": "Invalid email or password" } })),
        ));
    };

    if !is_active {
        return Err((
            StatusCode::FORBIDDEN,
            Json(json!({ "error": { "code": "USER_DISABLED", "message": "This admin account has been disabled" } })),
        ));
    }

    let parsed = PasswordHash::new(&password_hash).map_err(|_| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": { "code": "HASH_ERROR", "message": "Invalid stored hash" } })),
        )
    })?;

    if Argon2::default()
        .verify_password(req.password.as_bytes(), &parsed)
        .is_err()
    {
        let _ = sqlx::query("UPDATE admin_users SET failed_logins = failed_logins + 1 WHERE id = ?")
            .bind(&id)
            .execute(pool)
            .await;
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": { "code": "INVALID_CREDENTIALS", "message": "Invalid email or password" } })),
        ));
    }

    let _ = sqlx::query("UPDATE admin_users SET failed_logins = 0 WHERE id = ?")
        .bind(&id)
        .execute(pool)
        .await;

    let exp = (Utc::now() + Duration::hours(state.config.jwt_ttl_hours)).timestamp() as usize;
    let claims = Claims {
        sub: id.clone(),
        email: db_email.clone(),
        role: role.clone(),
        exp,
        tv: Some(token_version),
    };

    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &claims,
        &jsonwebtoken::EncodingKey::from_secret(state.config.jwt_secret.as_bytes()),
    )
    .map_err(db_err)?;

    let ip = client_ip(&headers);
    write_audit(pool, &claims, "login", "auth", json!({ "email": db_email, "_ip": ip })).await;

    let must_change_password = req.password == "Khandani@2026";

    Ok(Json(json!({
        "token": token,
        "user": {
            "id": id,
            "name": name,
            "email": db_email,
            "role": role,
            "must_change_password": must_change_password
        }
    })))
}

pub async fn refresh_token(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let row: Option<(bool, i32, String)> = sqlx::query_as(
        "SELECT COALESCE(active, TRUE), COALESCE(token_version, 1), role FROM admin_users WHERE id = ? LIMIT 1",
    )
    .bind(&claims.sub)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((is_active, db_tv, db_role)) = row else {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": { "code": "TOKEN_REVOKED", "message": "Account no longer exists" } })),
        ));
    };
    if !is_active {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": { "code": "USER_DISABLED", "message": "Account has been disabled" } })),
        ));
    }
    if let Some(claim_tv) = claims.tv {
        if claim_tv != db_tv {
            return Err((
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": { "code": "TOKEN_REVOKED", "message": "Session was revoked — please sign in again" } })),
            ));
        }
    }

    let exp = (Utc::now() + Duration::hours(state.config.jwt_ttl_hours)).timestamp() as usize;
    let new_claims = Claims {
        sub: claims.sub,
        email: claims.email,
        role: db_role,
        exp,
        tv: Some(db_tv),
    };
    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &new_claims,
        &jsonwebtoken::EncodingKey::from_secret(state.config.jwt_secret.as_bytes()),
    )
    .map_err(db_err)?;
    Ok(Json(json!({ "token": token, "exp": exp })))
}

#[derive(Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

pub async fn change_password(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(req): Json<ChangePasswordRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    if req.new_password.trim().len() < 8 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "WEAK_PASSWORD", "message": "New password must be at least 8 characters." } })),
        ));
    }
    if req.new_password == "Khandani@2026" {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "DEFAULT_PASSWORD", "message": "Please choose a password different from the default seed password." } })),
        ));
    }

    let row: Option<(String,)> = sqlx::query_as("SELECT password_hash FROM admin_users WHERE id = ? LIMIT 1")
        .bind(&claims.sub)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;

    let Some((stored_hash,)) = row else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "User not found" } })),
        ));
    };

    let parsed = PasswordHash::new(&stored_hash).map_err(|_| db_err("Invalid stored hash"))?;
    if Argon2::default()
        .verify_password(req.current_password.as_bytes(), &parsed)
        .is_err()
    {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": { "code": "INVALID_PASSWORD", "message": "Current password is incorrect." } })),
        ));
    }

    let salt = SaltString::generate(&mut OsRng);
    let new_hash = Argon2::default()
        .hash_password(req.new_password.as_bytes(), &salt)
        .map_err(|e| db_err(e.to_string()))?
        .to_string();

    sqlx::query("UPDATE admin_users SET password_hash = ? WHERE id = ?")
        .bind(&new_hash)
        .bind(&claims.sub)
        .execute(pool)
        .await
        .map_err(db_err)?;

    write_audit(pool, &claims, "change_password", "auth", json!({})).await;
    Ok(Json(json!({ "changed": true, "must_change_password": false })))
}

// ---------------------------------------------------------------------------
// 2. Products CRUD
// ---------------------------------------------------------------------------
#[derive(sqlx::FromRow)]
struct AdminProductRow {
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
    created_at: String,
}

pub async fn list_products(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _c = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, AdminProductRow>(
        "SELECT p.id, p.name, p.name_bn, p.slug, p.sku, c.name AS cat_name, c.slug AS cat_slug, \
         p.description_en, p.description_bn, p.base_price_bdt, p.compare_at_price_bdt, \
         p.unit, p.featured, p.new_arrival, p.status, CAST(p.images_json AS CHAR) AS images_raw, \
         p.seo_title, p.seo_description, \
         CAST(p.created_at AS CHAR) AS created_at \
         FROM products p LEFT JOIN categories c ON c.id = p.category_id \
         ORDER BY p.created_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;

    let var_rows = sqlx::query_as::<_, (String, String, String, i32, Option<i32>, i32, String, Option<String>, f64)>(
        "SELECT id, product_id, size, price_bdt, compare_at_bdt, stock, sku, image, CAST(weight_kg AS DOUBLE) FROM product_variants ORDER BY price_bdt ASC",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let images: Value = serde_json::from_str(&r.images_raw).unwrap_or_else(|_| json!([]));
            let variants: Vec<Value> = var_rows
                .iter()
                .filter(|v| v.1 == r.id)
                .map(|(vid, pid, size, price_bdt, cmp, stock, vsku, img, w_kg)| {
                    let effective_weight = if *w_kg > 0.0 {
                        *w_kg
                    } else {
                        crate::services::delivery::estimate_variant_weight_kg(size)
                    };
                    json!({
                        "id": vid,
                        "product_id": pid,
                        "size": size,
                        "price_bdt": price_bdt,
                        "compare_at_bdt": cmp,
                        "stock": stock,
                        "sku": vsku,
                        "image": img,
                        "weight_kg": effective_weight,
                    })
                })
                .collect();
            json!({
                "id": r.id,
                "name": r.name,
                "name_bn": r.name_bn,
                "slug": r.slug,
                "sku": r.sku,
                "category": r.cat_name.unwrap_or_default(),
                "category_slug": r.cat_slug.unwrap_or_default(),
                "description_en": r.description_en,
                "description_bn": r.description_bn,
                "base_price_bdt": r.base_price_bdt,
                "compare_at_price_bdt": r.compare_at_price_bdt,
                "unit": r.unit,
                "weight": 1,
                "featured": r.featured,
                "new_arrival": r.new_arrival,
                "status": r.status,
                "images": images,
                "variants": variants,
                "tags": [],
                "seo_title": r.seo_title.unwrap_or_default(),
                "seo_description": r.seo_description.unwrap_or_default(),
                "created_at": r.created_at,
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize, Clone)]
pub struct VariantInput {
    pub id: Option<String>,
    pub size: String,
    pub price_bdt: i32,
    pub compare_at_bdt: Option<i32>,
    pub stock: Option<i32>,
    pub sku: Option<String>,
    pub weight_kg: Option<f64>,
    pub image: Option<String>,
}

async fn sync_product_variants(
    pool: &sqlx::MySqlPool,
    product_id: &str,
    product_sku: &str,
    variants: &[VariantInput],
) -> Result<Vec<Value>, (StatusCode, Json<Value>)> {
    let mut keep_ids: Vec<String> = Vec::new();
    let mut saved: Vec<Value> = Vec::new();

    for (idx, v) in variants.iter().enumerate() {
        let size = v.size.trim().to_string();
        if size.is_empty() {
            continue;
        }
        let raw_id = v.id.clone().unwrap_or_default();
        let is_existing_for_product = if !raw_id.is_empty() && !raw_id.starts_with("tmp-") {
            sqlx::query_scalar::<_, i64>(
                "SELECT COUNT(*) FROM product_variants WHERE id = ? AND product_id = ?",
            )
            .bind(&raw_id)
            .bind(product_id)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten()
            .unwrap_or(0)
                > 0
        } else {
            false
        };
        let vid = if is_existing_for_product {
            raw_id
        } else {
            format!("var-{}", &Uuid::new_v4().to_string()[..8])
        };

        let base_sku = v
            .sku
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| format!("{}-{}", product_sku, idx + 1));

        // Ensure SKU is unique across OTHER variant rows so INSERT never collides with another product
        let sku_taken_by_other: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM product_variants WHERE sku = ? AND id != ?",
        )
        .bind(&base_sku)
        .bind(&vid)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .unwrap_or(0);
        let sku = if sku_taken_by_other > 0 {
            format!("{}-{}", base_sku, &Uuid::new_v4().to_string()[..4].to_uppercase())
        } else {
            base_sku
        };

        let stock = v.stock.unwrap_or(0);
        let weight_kg = v
            .weight_kg
            .filter(|w| *w > 0.0)
            .unwrap_or_else(|| crate::services::delivery::estimate_variant_weight_kg(&size));

        if is_existing_for_product {
            sqlx::query(
                "UPDATE product_variants SET size = ?, price_bdt = ?, compare_at_bdt = ?, stock = ?, sku = ?, weight_kg = ?, image = ? \
                 WHERE id = ? AND product_id = ?",
            )
            .bind(&size)
            .bind(v.price_bdt)
            .bind(v.compare_at_bdt)
            .bind(stock)
            .bind(&sku)
            .bind(weight_kg)
            .bind(&v.image)
            .bind(&vid)
            .bind(product_id)
            .execute(pool)
            .await
            .map_err(db_err)?;
        } else {
            sqlx::query(
                "INSERT INTO product_variants (id, product_id, size, price_bdt, compare_at_bdt, stock, sku, weight_kg, image) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(&vid)
            .bind(product_id)
            .bind(&size)
            .bind(v.price_bdt)
            .bind(v.compare_at_bdt)
            .bind(stock)
            .bind(&sku)
            .bind(weight_kg)
            .bind(&v.image)
            .execute(pool)
            .await
            .map_err(db_err)?;
        }

        keep_ids.push(vid.clone());
        saved.push(json!({
            "id": vid,
            "product_id": product_id,
            "size": size,
            "price_bdt": v.price_bdt,
            "compare_at_bdt": v.compare_at_bdt,
            "stock": stock,
            "sku": sku,
            "weight_kg": weight_kg,
            "image": v.image
        }));
    }

    // Delete any removed variants for this product
    let existing: Vec<(String,)> = sqlx::query_as("SELECT id FROM product_variants WHERE product_id = ?")
        .bind(product_id)
        .fetch_all(pool)
        .await
        .unwrap_or_default();
    for (eid,) in existing {
        if !keep_ids.contains(&eid) {
            let _ = sqlx::query("DELETE FROM product_variants WHERE id = ? AND product_id = ?")
                .bind(&eid)
                .bind(product_id)
                .execute(pool)
                .await;
        }
    }

    // Sync base_price_bdt to lowest variant price if variants exist
    if let Some(min_price) = variants.iter().map(|v| v.price_bdt).min() {
        let _ = sqlx::query("UPDATE products SET base_price_bdt = ? WHERE id = ?")
            .bind(min_price)
            .bind(product_id)
            .execute(pool)
            .await;
    }

    Ok(saved)
}

#[derive(Deserialize)]
pub struct ProductPatch {
    pub name: Option<String>,
    pub name_bn: Option<String>,
    pub slug: Option<String>,
    pub sku: Option<String>,
    pub category_id: Option<String>,
    pub base_price_bdt: Option<i32>,
    pub compare_at_price_bdt: Option<i32>,
    pub description_en: Option<String>,
    pub description_bn: Option<String>,
    pub unit: Option<String>,
    pub featured: Option<bool>,
    pub new_arrival: Option<bool>,
    pub status: Option<String>,
    pub images: Option<Vec<String>>,
    pub seo_title: Option<String>,
    pub seo_description: Option<String>,
    pub variants: Option<Vec<VariantInput>>,
}

pub async fn patch_product(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<ProductPatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    if let Some(name) = &body.name {
        sqlx::query("UPDATE products SET name = ? WHERE id = ?").bind(name).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(name_bn) = &body.name_bn {
        sqlx::query("UPDATE products SET name_bn = ? WHERE id = ?").bind(name_bn).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(slug) = &body.slug {
        let clean_slug = slugify(slug);
        if !clean_slug.is_empty() {
            sqlx::query("UPDATE products SET slug = ? WHERE id = ?").bind(&clean_slug).bind(&id).execute(pool).await.map_err(db_err)?;
        }
    }
    if let Some(sku) = &body.sku {
        sqlx::query("UPDATE products SET sku = ? WHERE id = ?").bind(sku).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(cat) = &body.category_id {
        sqlx::query("UPDATE products SET category_id = ? WHERE id = ?").bind(cat).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(price) = body.base_price_bdt {
        sqlx::query("UPDATE products SET base_price_bdt = ? WHERE id = ?").bind(price).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(cmp) = body.compare_at_price_bdt {
        sqlx::query("UPDATE products SET compare_at_price_bdt = ? WHERE id = ?").bind(cmp).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(d_en) = &body.description_en {
        sqlx::query("UPDATE products SET description_en = ? WHERE id = ?").bind(d_en).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(d_bn) = &body.description_bn {
        sqlx::query("UPDATE products SET description_bn = ? WHERE id = ?").bind(d_bn).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(unit) = &body.unit {
        sqlx::query("UPDATE products SET unit = ? WHERE id = ?").bind(unit).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(f) = body.featured {
        sqlx::query("UPDATE products SET featured = ? WHERE id = ?").bind(f).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(n) = body.new_arrival {
        sqlx::query("UPDATE products SET new_arrival = ? WHERE id = ?").bind(n).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(status) = &body.status {
        sqlx::query("UPDATE products SET status = ? WHERE id = ?").bind(status).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(imgs) = &body.images {
        let images_json = serde_json::to_string(imgs).unwrap_or_else(|_| "[]".to_string());
        sqlx::query("UPDATE products SET images_json = ? WHERE id = ?").bind(&images_json).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(seo_title) = &body.seo_title {
        sqlx::query("UPDATE products SET seo_title = ? WHERE id = ?").bind(seo_title.trim()).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(seo_desc) = &body.seo_description {
        sqlx::query("UPDATE products SET seo_description = ? WHERE id = ?").bind(seo_desc.trim()).bind(&id).execute(pool).await.map_err(db_err)?;
    }

    let mut saved_variants = Vec::new();
    if let Some(variants) = &body.variants {
        let p_sku = body.sku.clone().unwrap_or_else(|| "SKU".to_string());
        saved_variants = sync_product_variants(pool, &id, &p_sku, variants).await?;
    }

    let meta_slugs: Option<(String, Option<String>)> = sqlx::query_as(
        "SELECT p.slug, c.slug FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ? LIMIT 1",
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    let mut paths = vec!["/".into(), "/products".into(), "/order".into(), "/sitemap.xml".into()];
    let mut tags = vec!["bootstrap".into(), "products".into(), "categories".into()];
    if let Some((p_slug, c_slug)) = meta_slugs {
        paths.push(format!("/products/{p_slug}"));
        tags.push(format!("product-{p_slug}"));
        if let Some(cs) = c_slug {
            if !cs.is_empty() {
                paths.push(format!("/category/{cs}"));
            }
        }
    }

    state.invalidate_bootstrap_cache().await;
    spawn_next_revalidate(&state, paths, tags);
    write_audit(pool, &claims, "update", &format!("products/{id}"), json!({ "variants": saved_variants.len(), "status": body.status })).await;
    Ok(Json(json!({ "updated": true, "id": id, "variants": saved_variants })))
}

#[derive(serde::Deserialize)]
pub struct CreateProductInput {
    pub name: String,
    pub name_bn: Option<String>,
    pub slug: Option<String>,
    pub sku: Option<String>,
    pub category_id: Option<String>,
    pub base_price_bdt: Option<i32>,
    pub compare_at_price_bdt: Option<i32>,
    pub description_en: Option<String>,
    pub description_bn: Option<String>,
    pub unit: Option<String>,
    pub featured: Option<bool>,
    pub new_arrival: Option<bool>,
    pub status: Option<String>,
    pub images: Option<Vec<String>>,
    pub seo_title: Option<String>,
    pub seo_description: Option<String>,
    pub variants: Option<Vec<VariantInput>>,
}

pub async fn create_product(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<CreateProductInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let id = format!("prod-{}", &Uuid::new_v4().to_string()[..8]);
    let name = body.name.trim().to_string();
    let name_bn = body.name_bn.unwrap_or_else(|| name.clone());
    let slug = body
        .slug
        .as_deref()
        .map(slugify)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let s = slugify(&name);
            if s.is_empty() { id.clone() } else { s }
        });
    let sku = body.sku.unwrap_or_else(|| format!("KF-{}", &id[5..].to_uppercase()));
    let cat_id = body.category_id.unwrap_or_else(|| "cat-oil".to_string());
    let status = body.status.unwrap_or_else(|| "Active".to_string());
    let seo_title = body.seo_title.unwrap_or_default().trim().to_string();
    let seo_description = body.seo_description.unwrap_or_default().trim().to_string();
    let mut imgs = body.images.unwrap_or_default();
    if imgs.iter().all(|s| s.trim().is_empty()) {
        // Fallback: promote first variant image to Main Product Image so images chosen at create persist
        if let Some(first_var_img) = body
            .variants
            .as_ref()
            .and_then(|vs| {
                vs.iter()
                    .filter_map(|v| v.image.as_deref())
                    .find(|s| !s.trim().is_empty())
            })
        {
            imgs = vec![first_var_img.trim().to_string()];
        }
    }
    let images_json = serde_json::to_string(&imgs).unwrap_or_else(|_| "[]".to_string());
    let base_price = body
        .variants
        .as_ref()
        .and_then(|vs| vs.iter().map(|v| v.price_bdt).min())
        .or(body.base_price_bdt)
        .unwrap_or(0);

    sqlx::query(
        "INSERT INTO products (id, name, name_bn, slug, sku, category_id, description_en, description_bn, base_price_bdt, compare_at_price_bdt, unit, featured, new_arrival, status, images_json, seo_title, seo_description) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&name)
    .bind(&name_bn)
    .bind(&slug)
    .bind(&sku)
    .bind(&cat_id)
    .bind(body.description_en.unwrap_or_default())
    .bind(body.description_bn.unwrap_or_default())
    .bind(base_price)
    .bind(body.compare_at_price_bdt)
    .bind(body.unit.unwrap_or_else(|| "L".to_string()))
    .bind(body.featured.unwrap_or(false))
    .bind(body.new_arrival.unwrap_or(false))
    .bind(&status)
    .bind(&images_json)
    .bind(&seo_title)
    .bind(&seo_description)
    .execute(pool)
    .await
    .map_err(db_err)?;

    let saved_variants = if let Some(variants) = &body.variants {
        sync_product_variants(pool, &id, &sku, variants).await?
    } else {
        Vec::new()
    };

    let cat_slug: Option<String> = sqlx::query_scalar("SELECT slug FROM categories WHERE id = ? LIMIT 1")
        .bind(&cat_id)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();

    let mut paths = vec!["/".into(), "/products".into(), "/order".into(), "/sitemap.xml".into(), format!("/products/{slug}")];
    let tags = vec!["bootstrap".into(), "products".into(), "categories".into(), format!("product-{slug}")];
    if let Some(cs) = cat_slug {
        if !cs.is_empty() {
            paths.push(format!("/category/{cs}"));
        }
    }

    state.invalidate_bootstrap_cache().await;
    spawn_next_revalidate(&state, paths, tags);
    write_audit(pool, &claims, "create", &format!("products/{id}"), json!({ "name": name, "variants": saved_variants.len() })).await;
    Ok(Json(json!({
        "id": id, "name": name, "name_bn": name_bn, "slug": slug, "sku": sku, "status": status,
        "base_price_bdt": base_price, "images": imgs, "seo_title": seo_title, "seo_description": seo_description,
        "variants": saved_variants
    })))
}

pub async fn delete_product(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let order_ref_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM order_items oi \
         JOIN product_variants pv ON pv.id = oi.variant_id \
         WHERE pv.product_id = ?",
    )
    .bind(&id)
    .fetch_one(pool)
    .await
    .map_err(db_err)?;

    if order_ref_count.0 > 0 {
        return Err((
            StatusCode::CONFLICT,
            Json(json!({
                "error": {
                    "code": "HAS_ORDER_HISTORY",
                    "message": "This product has order history and cannot be permanently deleted. Archive it instead."
                }
            })),
        ));
    }

    let meta_slugs: Option<(String, Option<String>)> = sqlx::query_as(
        "SELECT p.slug, c.slug FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ? LIMIT 1",
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    let _ = sqlx::query("DELETE FROM product_variants WHERE product_id = ?").bind(&id).execute(pool).await;
    sqlx::query("DELETE FROM products WHERE id = ?").bind(&id).execute(pool).await.map_err(db_err)?;

    let mut paths = vec!["/".into(), "/products".into(), "/order".into(), "/sitemap.xml".into()];
    let mut tags = vec!["bootstrap".into(), "products".into(), "categories".into()];
    if let Some((p_slug, c_slug)) = meta_slugs {
        paths.push(format!("/products/{p_slug}"));
        tags.push(format!("product-{p_slug}"));
        if let Some(cs) = c_slug {
            if !cs.is_empty() {
                paths.push(format!("/category/{cs}"));
            }
        }
    }

    state.invalidate_bootstrap_cache().await;
    spawn_next_revalidate(&state, paths, tags);
    write_audit(pool, &claims, "delete", &format!("products/{id}"), json!({})).await;
    Ok(Json(json!({ "deleted": true })))
}

// ---------------------------------------------------------------------------
// 3. Categories CRUD
// ---------------------------------------------------------------------------
pub async fn list_categories(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _c = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, String, Option<String>, i32, bool, i64, i64)>(
        "SELECT c.id, c.name, c.name_bn, c.slug, c.image, c.sort, c.show_on_website, \
         (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status = 'Active'), \
         (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status = 'Archived') \
         FROM categories c ORDER BY c.sort ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, name, name_bn, slug, image, sort, show_on_website, active_count, archived_count)| {
            json!({
                "id": id,
                "name": name,
                "name_bn": name_bn,
                "slug": slug,
                "image": image,
                "sort": sort,
                "show_on_website": show_on_website,
                "product_count": active_count,
                "active_count": active_count,
                "archived_count": archived_count,
                "total_count": active_count + archived_count,
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct CreateCategoryInput {
    pub name: String,
    pub name_bn: Option<String>,
    pub slug: Option<String>,
    pub sort: Option<i32>,
    pub show_on_website: Option<bool>,
    pub image: Option<String>,
}

pub async fn create_category(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<CreateCategoryInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let id = format!("cat-{}", &Uuid::new_v4().to_string()[..8]);
    let name = body.name.trim().to_string();
    let name_bn = body.name_bn.unwrap_or_else(|| name.clone());
    let slug = body
        .slug
        .as_deref()
        .map(slugify)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let s = slugify(&name);
            if s.is_empty() { id.clone() } else { s }
        });
    let sort = body.sort.unwrap_or(10);
    let show = body.show_on_website.unwrap_or(true);
    let image = body
        .image
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    sqlx::query(
        "INSERT INTO categories (id, name, name_bn, slug, image, sort, show_on_website) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&name)
    .bind(&name_bn)
    .bind(&slug)
    .bind(&image)
    .bind(sort)
    .bind(show)
    .execute(pool)
    .await
    .map_err(db_err)?;

    state.invalidate_bootstrap_cache().await;
    spawn_next_revalidate(
        &state,
        vec!["/".into(), "/products".into(), "/sitemap.xml".into(), format!("/category/{slug}")],
        vec!["bootstrap".into(), "categories".into(), "products".into()],
    );
    write_audit(pool, &claims, "create", &format!("categories/{id}"), json!({ "name": name })).await;
    Ok(Json(json!({
        "id": id,
        "name": name,
        "name_bn": name_bn,
        "slug": slug,
        "image": image,
        "sort": sort,
        "show_on_website": show,
        "product_count": 0,
        "active_count": 0,
        "archived_count": 0,
        "total_count": 0,
    })))
}

pub async fn delete_category(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let cnt: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM products WHERE category_id = ?")
        .bind(&id)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;

    if cnt.0 > 0 {
        return Err((
            StatusCode::CONFLICT,
            Json(json!({
                "error": {
                    "code": "CATEGORY_HAS_PRODUCTS",
                    "message": format!("Cannot delete category: {} product(s) still attached. Move or delete them first.", cnt.0)
                }
            })),
        ));
    }

    let old_slug: Option<String> = sqlx::query_scalar("SELECT slug FROM categories WHERE id = ? LIMIT 1")
        .bind(&id)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();

    sqlx::query("DELETE FROM categories WHERE id = ?").bind(&id).execute(pool).await.map_err(db_err)?;
    state.invalidate_bootstrap_cache().await;
    let mut paths = vec!["/".into(), "/products".into(), "/sitemap.xml".into()];
    if let Some(s) = old_slug {
        paths.push(format!("/category/{s}"));
    }
    spawn_next_revalidate(&state, paths, vec!["bootstrap".into(), "categories".into(), "products".into()]);
    write_audit(pool, &claims, "delete", &format!("categories/{id}"), json!({})).await;
    Ok(Json(json!({ "deleted": true })))
}

#[derive(Deserialize)]
pub struct CategoryPatch {
    pub name: Option<String>,
    pub name_bn: Option<String>,
    pub slug: Option<String>,
    pub image: Option<String>,
    pub sort: Option<i32>,
    pub show_on_website: Option<bool>,
}

pub async fn patch_category(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<CategoryPatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let old_slug: Option<String> = sqlx::query_scalar("SELECT slug FROM categories WHERE id = ? LIMIT 1")
        .bind(&id)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();

    if let Some(n) = &body.name {
        sqlx::query("UPDATE categories SET name = ? WHERE id = ?").bind(n.trim()).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(nb) = &body.name_bn {
        sqlx::query("UPDATE categories SET name_bn = ? WHERE id = ?").bind(nb.trim()).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    let mut new_slug_opt = None;
    if let Some(sl) = &body.slug {
        let clean = slugify(sl);
        if !clean.is_empty() {
            sqlx::query("UPDATE categories SET slug = ? WHERE id = ?").bind(&clean).bind(&id).execute(pool).await.map_err(db_err)?;
            new_slug_opt = Some(clean);
        }
    }
    if let Some(img) = &body.image {
        let trimmed = img.trim();
        if trimmed.is_empty() {
            sqlx::query("UPDATE categories SET image = NULL WHERE id = ?").bind(&id).execute(pool).await.map_err(db_err)?;
        } else {
            sqlx::query("UPDATE categories SET image = ? WHERE id = ?").bind(trimmed).bind(&id).execute(pool).await.map_err(db_err)?;
        }
    }
    if let Some(s) = body.sort {
        sqlx::query("UPDATE categories SET sort = ? WHERE id = ?").bind(s).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(sw) = body.show_on_website {
        sqlx::query("UPDATE categories SET show_on_website = ? WHERE id = ?").bind(sw).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    state.invalidate_bootstrap_cache().await;
    let mut paths = vec!["/".into(), "/products".into(), "/sitemap.xml".into()];
    if let Some(os) = old_slug {
        paths.push(format!("/category/{os}"));
    }
    if let Some(ns) = new_slug_opt {
        paths.push(format!("/category/{ns}"));
    }
    spawn_next_revalidate(&state, paths, vec!["bootstrap".into(), "categories".into(), "products".into()]);
    write_audit(pool, &claims, "update", &format!("categories/{id}"), json!({ "show_on_website": body.show_on_website })).await;
    Ok(Json(json!({ "updated": true, "id": id })))
}

// ---------------------------------------------------------------------------
// 4. Coupons CRUD (Owner-only writes, authenticated read)
// ---------------------------------------------------------------------------
pub async fn list_coupons(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _c = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, i32, i32, i32, i32, bool, String)>(
        "SELECT id, code, type, value, min_order_bdt, usage_limit, used_count, active, CAST(expiry_date AS CHAR) FROM coupons ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, code, ctype, value, min_order_bdt, usage_limit, used_count, active, expiry_date)| {
            json!({ "id": id, "code": code, "type": ctype, "value": value, "min_order_bdt": min_order_bdt, "usage_limit": usage_limit, "used_count": used_count, "active": active, "expiry_date": expiry_date })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct CreateCouponInput {
    pub code: String,
    pub r#type: String,
    pub value: i32,
    pub min_order_bdt: Option<i32>,
    pub expiry_date: Option<String>,
    pub usage_limit: Option<i32>,
    pub active: Option<bool>,
}

pub async fn create_coupon(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<CreateCouponInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let id = format!("cpn-{}", &Uuid::new_v4().to_string()[..8]);
    let code = body.code.trim().to_uppercase();
    let expiry = body.expiry_date.unwrap_or_else(|| "2027-06-30".to_string());

    sqlx::query(
        "INSERT INTO coupons (id, code, type, value, min_order_bdt, expiry_date, usage_limit, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&code)
    .bind(&body.r#type)
    .bind(body.value)
    .bind(body.min_order_bdt.unwrap_or(0))
    .bind(&expiry)
    .bind(body.usage_limit.unwrap_or(100))
    .bind(body.active.unwrap_or(true))
    .execute(pool)
    .await
    .map_err(db_err)?;

    write_audit(pool, &claims, "create", &format!("coupons/{code}"), json!({ "value": body.value })).await;
    Ok(Json(json!({ "id": id, "code": code, "type": body.r#type, "value": body.value, "min_order_bdt": body.min_order_bdt.unwrap_or(0), "expiry_date": expiry, "usage_limit": body.usage_limit.unwrap_or(100), "used_count": 0, "active": body.active.unwrap_or(true) })))
}

#[derive(serde::Deserialize)]
pub struct PatchCouponInput {
    pub code: Option<String>,
    pub r#type: Option<String>,
    pub value: Option<i32>,
    pub min_order_bdt: Option<i32>,
    pub expiry_date: Option<String>,
    pub usage_limit: Option<i32>,
    pub active: Option<bool>,
}

pub async fn patch_coupon(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<PatchCouponInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    if let Some(code) = &body.code {
        sqlx::query("UPDATE coupons SET code = ? WHERE id = ?").bind(code.trim().to_uppercase()).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(t) = &body.r#type {
        sqlx::query("UPDATE coupons SET type = ? WHERE id = ?").bind(t).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(v) = body.value {
        sqlx::query("UPDATE coupons SET value = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(m) = body.min_order_bdt {
        sqlx::query("UPDATE coupons SET min_order_bdt = ? WHERE id = ?").bind(m).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(exp) = &body.expiry_date {
        sqlx::query("UPDATE coupons SET expiry_date = ? WHERE id = ?").bind(exp).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(lim) = body.usage_limit {
        sqlx::query("UPDATE coupons SET usage_limit = ? WHERE id = ?").bind(lim).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(active) = body.active {
        sqlx::query("UPDATE coupons SET active = ? WHERE id = ?").bind(active).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    write_audit(pool, &claims, "update", &format!("coupons/{id}"), json!({ "active": body.active })).await;
    Ok(Json(json!({ "updated": true, "id": id })))
}

pub async fn delete_coupon(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query("DELETE FROM coupons WHERE id = ?").bind(&id).execute(pool).await.map_err(db_err)?;
    write_audit(pool, &claims, "delete", &format!("coupons/{id}"), json!({})).await;
    Ok(Json(json!({ "deleted": true })))
}

// ---------------------------------------------------------------------------
// 5. Reviews Moderation CRUD
// ---------------------------------------------------------------------------
pub async fn list_reviews(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _c = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, Option<String>, String, String, i8, String, String, Option<String>, String)>(
        "SELECT r.id, r.product_id, p.name, r.author_name, r.phone, r.rating, r.body, r.status, r.admin_reply, CAST(r.created_at AS CHAR) \
         FROM reviews r LEFT JOIN products p ON p.id = r.product_id \
         ORDER BY r.created_at DESC LIMIT 200",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let mut items: Vec<Value> = Vec::with_capacity(rows.len());
    for (id, product_id, product_name, author_name, phone, rating, body, status, admin_reply, created_at) in rows {
        let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
        let phone_tail = if digits.len() >= 11 {
            digits[digits.len() - 11..].to_string()
        } else {
            digits
        };
        let verified_buyer = if phone_tail.len() == 11 {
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
            .bind(&product_id)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten()
            .map(|(c,)| c > 0)
            .unwrap_or(false)
        } else {
            false
        };
        items.push(json!({
            "id": id,
            "product_id": product_id,
            "product_name": product_name.unwrap_or_default(),
            "author_name": author_name,
            "phone": phone,
            "rating": rating,
            "body": body,
            "status": status,
            "admin_reply": admin_reply,
            "verified_buyer": verified_buyer,
            "created_at": created_at.replace(' ', "T") + "Z",
        }));
    }
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct ReviewPatch {
    pub status: Option<String>,
    pub admin_reply: Option<String>,
}

pub async fn patch_review(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<ReviewPatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    if let Some(st) = &body.status {
        let normalized = st.trim().to_lowercase();
        if !["pending", "approved", "rejected"].contains(&normalized.as_str()) {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "INVALID_STATUS", "message": "Invalid review status" } })),
            ));
        }
        sqlx::query("UPDATE reviews SET status = ? WHERE id = ?")
            .bind(&normalized)
            .bind(&id)
            .execute(pool)
            .await
            .map_err(db_err)?;
    }
    if let Some(rep) = &body.admin_reply {
        let trimmed = rep.trim();
        if trimmed.is_empty() {
            sqlx::query("UPDATE reviews SET admin_reply = NULL WHERE id = ?")
                .bind(&id)
                .execute(pool)
                .await
                .map_err(db_err)?;
        } else {
            sqlx::query("UPDATE reviews SET admin_reply = ? WHERE id = ?")
                .bind(trimmed)
                .bind(&id)
                .execute(pool)
                .await
                .map_err(db_err)?;
        }
    }
    let p_slug: Option<String> = sqlx::query_scalar(
        "SELECT p.slug FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.id = ? LIMIT 1",
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();
    state.invalidate_bootstrap_cache().await;
    if let Some(slug) = p_slug {
        spawn_next_revalidate(&state, vec![format!("/products/{slug}")], vec!["products".into(), format!("product-{slug}")]);
    }
    write_audit(pool, &claims, "update", &format!("reviews/{id}"), json!({ "status": body.status })).await;
    Ok(Json(json!({ "updated": true, "id": id })))
}

pub async fn delete_review(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let p_slug: Option<String> = sqlx::query_scalar(
        "SELECT p.slug FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.id = ? LIMIT 1",
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();
    sqlx::query("DELETE FROM reviews WHERE id = ?")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    state.invalidate_bootstrap_cache().await;
    if let Some(slug) = p_slug {
        spawn_next_revalidate(&state, vec![format!("/products/{slug}")], vec!["products".into(), format!("product-{slug}")]);
    }
    write_audit(pool, &claims, "delete", &format!("reviews/{id}"), json!({})).await;
    Ok(Json(json!({ "deleted": true, "id": id })))
}

// ---------------------------------------------------------------------------
// 6. Pages, Hero Slides, Settings & Delivery (Owner-only for Settings/Delivery)
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
pub struct PagePatch {
    pub title_bn: String,
    pub title_en: String,
    pub body_bn: String,
    pub body_en: String,
}

pub async fn upsert_page(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(slug): Path<String>,
    Json(body): Json<PagePatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query(
        "INSERT INTO pages (slug, title_bn, title_en, body_bn, body_en) VALUES (?, ?, ?, ?, ?) \
         ON DUPLICATE KEY UPDATE title_bn = VALUES(title_bn), title_en = VALUES(title_en), body_bn = VALUES(body_bn), body_en = VALUES(body_en)",
    )
    .bind(&slug)
    .bind(&body.title_bn)
    .bind(&body.title_en)
    .bind(&body.body_bn)
    .bind(&body.body_en)
    .execute(pool)
    .await
    .map_err(db_err)?;
    write_audit(pool, &claims, "upsert", &format!("pages/{slug}"), json!({})).await;
    Ok(Json(json!({ "saved": true, "slug": slug })))
}

pub async fn patch_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query(
        "INSERT INTO settings (`key`, value_json) VALUES ('store', ?) ON DUPLICATE KEY UPDATE value_json = VALUES(value_json)",
    )
    .bind(body.to_string())
    .execute(pool)
    .await
    .map_err(db_err)?;
    state.invalidate_bootstrap_cache().await;
    write_audit(pool, &claims, "update", "settings/store", json!({})).await;
    Ok(Json(json!({ "saved": true })))
}

pub async fn patch_delivery_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query(
        "INSERT INTO settings (`key`, value_json) VALUES ('delivery', ?) ON DUPLICATE KEY UPDATE value_json = VALUES(value_json)",
    )
    .bind(body.to_string())
    .execute(pool)
    .await
    .map_err(db_err)?;
    state.invalidate_bootstrap_cache().await;
    write_audit(pool, &claims, "update", "settings/delivery", json!({})).await;
    Ok(Json(json!({ "saved": true })))
}

pub async fn list_hero_slides(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _c = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, Option<String>, Option<String>, String, String, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, String, i32, bool)>(
        "SELECT id, badge_en, badge_bn, title_en, title_bn, subtitle_en, subtitle_bn, button_text_en, button_text_bn, button_link, image, sort_order, active FROM hero_slides ORDER BY sort_order ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, badge_en, badge_bn, title_en, title_bn, subtitle_en, subtitle_bn, button_text_en, button_text_bn, button_link, image, sort_order, active)| {
            json!({
                "id": id,
                "badge_en": badge_en.unwrap_or_default(),
                "badge_bn": badge_bn.unwrap_or_default(),
                "title_en": title_en,
                "title_bn": title_bn,
                "subtitle_en": subtitle_en.unwrap_or_default(),
                "subtitle_bn": subtitle_bn.unwrap_or_default(),
                "button_text_en": button_text_en.unwrap_or_default(),
                "button_text_bn": button_text_bn.unwrap_or_default(),
                "button_link": button_link.unwrap_or_default(),
                "image": image,
                "order": sort_order,
                "active": active
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct HeroPatch {
    pub badge_en: Option<String>,
    pub badge_bn: Option<String>,
    pub title_en: Option<String>,
    pub title_bn: Option<String>,
    pub subtitle_en: Option<String>,
    pub subtitle_bn: Option<String>,
    pub button_text_en: Option<String>,
    pub button_text_bn: Option<String>,
    pub button_link: Option<String>,
    pub image: Option<String>,
    pub active: Option<bool>,
}

pub async fn patch_hero_slide(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<HeroPatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    if let Some(v) = &body.badge_en { sqlx::query("UPDATE hero_slides SET badge_en = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(v) = &body.badge_bn { sqlx::query("UPDATE hero_slides SET badge_bn = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(te) = &body.title_en { sqlx::query("UPDATE hero_slides SET title_en = ? WHERE id = ?").bind(te).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(tb) = &body.title_bn { sqlx::query("UPDATE hero_slides SET title_bn = ? WHERE id = ?").bind(tb).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(v) = &body.subtitle_en { sqlx::query("UPDATE hero_slides SET subtitle_en = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(v) = &body.subtitle_bn { sqlx::query("UPDATE hero_slides SET subtitle_bn = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(v) = &body.button_text_en { sqlx::query("UPDATE hero_slides SET button_text_en = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(v) = &body.button_text_bn { sqlx::query("UPDATE hero_slides SET button_text_bn = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(v) = &body.button_link { sqlx::query("UPDATE hero_slides SET button_link = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(v) = &body.image { sqlx::query("UPDATE hero_slides SET image = ? WHERE id = ?").bind(v).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(act) = body.active { sqlx::query("UPDATE hero_slides SET active = ? WHERE id = ?").bind(act).bind(&id).execute(pool).await.map_err(db_err)?; }
    state.invalidate_bootstrap_cache().await;
    spawn_next_revalidate(&state, vec!["/".into()], vec!["bootstrap".into(), "hero-slides".into()]);
    write_audit(pool, &claims, "update", &format!("hero_slides/{id}"), json!({})).await;
    Ok(Json(json!({ "updated": true, "id": id })))
}

// ---------------------------------------------------------------------------
// 7. Existing Ops Endpoints (Orders, Servers, Jobs, Audit Log)
// ---------------------------------------------------------------------------
pub async fn get_configured_servers(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    Ok(Json(json!({
        "instance_id": state.config.instance_id,
        "site_id": state.config.site_id,
        "server_urls": state.config.server_urls,
        "max_supported_instances": 4,
    })))
}

pub async fn get_jobs(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, i32, Option<String>)>(
        "SELECT id, job_type, status, attempts, last_error FROM jobs ORDER BY created_at DESC LIMIT 50",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, job_type, status, attempts, last_error)| {
            json!({ "id": id, "job_type": job_type, "status": status, "attempts": attempts, "last_error": last_error })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

fn default_permissions_for_role(role: &str) -> Value {
    let is_owner = role == "owner";
    json!({
        "orders": true,
        "products": true,
        "inventory": true,
        "reports": is_owner,
        "settings_view": is_owner,
        "settings_edit": is_owner
    })
}

fn parse_user_permissions(role: &str, raw: Option<&str>) -> Value {
    if role == "owner" {
        return default_permissions_for_role("owner");
    }
    let parsed = raw
        .and_then(|s| serde_json::from_str::<Value>(s).ok())
        .filter(|v| v.is_object());
    let mut base = default_permissions_for_role("staff");
    if let (Some(obj), Some(bobj)) = (parsed.as_ref().and_then(|v| v.as_object()), base.as_object_mut()) {
        for key in ["orders", "products", "inventory", "reports", "settings_view", "settings_edit"] {
            if let Some(val) = obj.get(key).and_then(|v| v.as_bool()) {
                bobj.insert(key.to_string(), json!(val));
            }
        }
    }
    base
}

fn hash_admin_password(password: &str) -> Result<String, (StatusCode, Json<Value>)> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|_| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": { "code": "HASH_ERROR", "message": "Failed to hash password" } })),
            )
        })
}

pub async fn list_users(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, String, Option<String>, bool, i32, String)>(
        "SELECT u.id, u.name, u.email, u.role, CAST(u.permissions_json AS CHAR), \
         COALESCE(u.active, TRUE), COALESCE(u.token_version, 1), \
         COALESCE((SELECT CAST(MAX(a.created_at) AS CHAR) FROM audit_log a WHERE a.actor_email = u.email AND a.action = 'login'), CAST(u.created_at AS CHAR)) \
         FROM admin_users u ORDER BY u.created_at ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, name, email, role, perms_raw, active, token_version, last_login)| {
            json!({
                "id": id,
                "name": name,
                "email": email,
                "role": role,
                "active": active,
                "token_version": token_version,
                "last_login_at": last_login.replace(' ', "T") + "Z",
                "permissions": parse_user_permissions(&role, perms_raw.as_deref()),
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct CreateUserRequest {
    pub name: String,
    pub email: String,
    pub password: String,
    pub role: Option<String>,
    pub permissions: Option<Value>,
}

pub async fn create_user(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(req): Json<CreateUserRequest>,
) -> Result<(StatusCode, Json<Value>), (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let name = req.name.trim();
    let email = req.email.trim().to_lowercase();
    if name.len() < 2 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_NAME", "message": "Name must be at least 2 characters" } })),
        ));
    }
    if !email.contains('@') || !email.contains('.') || email.len() < 5 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_EMAIL", "message": "Enter a valid email address" } })),
        ));
    }
    if req.password.len() < 8 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "WEAK_PASSWORD", "message": "Password must be at least 8 characters" } })),
        ));
    }

    let role = match req.role.as_deref().map(str::trim).unwrap_or("staff") {
        "owner" => "owner",
        "staff" => "staff",
        _ => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "INVALID_ROLE", "message": "Role must be owner or staff" } })),
            ));
        }
    };

    let dup: Option<(String,)> = sqlx::query_as("SELECT id FROM admin_users WHERE email = ? LIMIT 1")
        .bind(&email)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;
    if dup.is_some() {
        return Err((
            StatusCode::CONFLICT,
            Json(json!({ "error": { "code": "EMAIL_EXISTS", "message": "An admin user with this email already exists" } })),
        ));
    }

    let perms_str = req.permissions.as_ref().map(|v| v.to_string());
    let perms = parse_user_permissions(role, perms_str.as_deref());
    let password_hash = hash_admin_password(&req.password)?;
    let id = format!("usr-{}", &Uuid::new_v4().simple().to_string()[..12]);

    sqlx::query(
        "INSERT INTO admin_users (id, name, email, password_hash, role, permissions_json, active, token_version) \
         VALUES (?, ?, ?, ?, ?, ?, TRUE, 1)",
    )
    .bind(&id)
    .bind(name)
    .bind(&email)
    .bind(&password_hash)
    .bind(role)
    .bind(perms.to_string())
    .execute(pool)
    .await
    .map_err(db_err)?;

    let ip = client_ip(&headers);
    write_audit(
        pool,
        &claims,
        "user.create",
        &format!("admin_users/{email}"),
        json!({ "id": id, "role": role, "_ip": ip }),
    )
    .await;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": id,
            "name": name,
            "email": email,
            "role": role,
            "active": true,
            "token_version": 1,
            "permissions": perms,
            "last_login_at": Utc::now().to_rfc3339(),
        })),
    ))
}

#[derive(Deserialize)]
pub struct UpdateUserRequest {
    pub name: Option<String>,
    pub email: Option<String>,
    pub role: Option<String>,
    pub active: Option<bool>,
    pub permissions: Option<Value>,
}

pub async fn update_user(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<UpdateUserRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let row: Option<(String, String, String, String, Option<String>, bool, i32)> = sqlx::query_as(
        "SELECT id, name, email, role, CAST(permissions_json AS CHAR), COALESCE(active, TRUE), COALESCE(token_version, 1) \
         FROM admin_users WHERE id = ? LIMIT 1",
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((uid, cur_name, cur_email, cur_role, cur_perms, cur_active, cur_tv)) = row else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "User not found" } })),
        ));
    };

    let new_name = req
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&cur_name)
        .to_string();
    let new_email = req
        .email
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| cur_email.clone());

    if !new_email.contains('@') || !new_email.contains('.') {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_EMAIL", "message": "Enter a valid email address" } })),
        ));
    }
    if new_email != cur_email {
        let dup: Option<(String,)> =
            sqlx::query_as("SELECT id FROM admin_users WHERE email = ? AND id != ? LIMIT 1")
                .bind(&new_email)
                .bind(&uid)
                .fetch_optional(pool)
                .await
                .map_err(db_err)?;
        if dup.is_some() {
            return Err((
                StatusCode::CONFLICT,
                Json(json!({ "error": { "code": "EMAIL_EXISTS", "message": "Another user already uses this email" } })),
            ));
        }
    }

    let new_role = match req.role.as_deref().map(str::trim) {
        Some("owner") => "owner".to_string(),
        Some("staff") => "staff".to_string(),
        Some(_) => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "INVALID_ROLE", "message": "Role must be owner or staff" } })),
            ));
        }
        None => cur_role.clone(),
    };

    let new_active = req.active.unwrap_or(cur_active);
    if uid == claims.sub && !new_active {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "SELF_DISABLE", "message": "You cannot disable your own owner account" } })),
        ));
    }
    if cur_role == "owner" && (new_role != "owner" || !new_active) {
        let (owner_count,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM admin_users WHERE role = 'owner' AND COALESCE(active, TRUE) = TRUE AND id != ?",
        )
        .bind(&uid)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
        if owner_count == 0 {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "LAST_OWNER", "message": "Cannot demote or disable the last active owner" } })),
            ));
        }
    }

    let perms_str = req.permissions.as_ref().map(|v| v.to_string()).or(cur_perms);
    let new_perms = parse_user_permissions(&new_role, perms_str.as_deref());
    let bump_tv = (!new_active && cur_active) || (new_role != cur_role);
    let new_tv = if bump_tv { cur_tv + 1 } else { cur_tv };

    sqlx::query(
        "UPDATE admin_users SET name = ?, email = ?, role = ?, active = ?, permissions_json = ?, token_version = ? WHERE id = ?",
    )
    .bind(&new_name)
    .bind(&new_email)
    .bind(&new_role)
    .bind(new_active)
    .bind(new_perms.to_string())
    .bind(new_tv)
    .bind(&uid)
    .execute(pool)
    .await
    .map_err(db_err)?;

    let ip = client_ip(&headers);
    write_audit(
        pool,
        &claims,
        "user.update",
        &format!("admin_users/{new_email}"),
        json!({ "id": uid, "role": new_role, "active": new_active, "session_revoked": bump_tv, "_ip": ip }),
    )
    .await;

    Ok(Json(json!({
        "id": uid,
        "name": new_name,
        "email": new_email,
        "role": new_role,
        "active": new_active,
        "token_version": new_tv,
        "permissions": new_perms,
    })))
}

#[derive(Deserialize)]
pub struct ResetUserPasswordRequest {
    pub password: String,
}

pub async fn reset_user_password(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<ResetUserPasswordRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    if req.password.len() < 8 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "WEAK_PASSWORD", "message": "Password must be at least 8 characters" } })),
        ));
    }

    let existing: Option<(String,)> = sqlx::query_as("SELECT email FROM admin_users WHERE id = ? LIMIT 1")
        .bind(&id)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;
    let Some((email,)) = existing else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "User not found" } })),
        ));
    };

    let hash = hash_admin_password(&req.password)?;
    sqlx::query(
        "UPDATE admin_users SET password_hash = ?, failed_logins = 0, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?",
    )
    .bind(&hash)
    .bind(&id)
    .execute(pool)
    .await
    .map_err(db_err)?;

    let ip = client_ip(&headers);
    write_audit(
        pool,
        &claims,
        "user.reset_password",
        &format!("admin_users/{email}"),
        json!({ "id": id, "session_revoked": true, "_ip": ip }),
    )
    .await;

    Ok(Json(json!({ "reset": true, "session_revoked": true })))
}

pub async fn revoke_user_sessions(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let existing: Option<(String,)> = sqlx::query_as("SELECT email FROM admin_users WHERE id = ? LIMIT 1")
        .bind(&id)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;
    let Some((email,)) = existing else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "User not found" } })),
        ));
    };

    sqlx::query("UPDATE admin_users SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;

    let ip = client_ip(&headers);
    write_audit(
        pool,
        &claims,
        "user.revoke_sessions",
        &format!("admin_users/{email}"),
        json!({ "id": id, "_ip": ip }),
    )
    .await;

    Ok(Json(json!({ "revoked": true })))
}

pub async fn delete_user(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    if id == claims.sub {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "SELF_DELETE", "message": "You cannot delete your own account" } })),
        ));
    }

    let existing: Option<(String, String)> =
        sqlx::query_as("SELECT email, role FROM admin_users WHERE id = ? LIMIT 1")
            .bind(&id)
            .fetch_optional(pool)
            .await
            .map_err(db_err)?;
    let Some((email, role)) = existing else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "User not found" } })),
        ));
    };

    if role == "owner" {
        let (owner_count,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM admin_users WHERE role = 'owner' AND id != ?",
        )
        .bind(&id)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
        if owner_count == 0 {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "LAST_OWNER", "message": "Cannot delete the last owner account" } })),
            ));
        }
    }

    sqlx::query("DELETE FROM admin_users WHERE id = ?")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;

    let ip = client_ip(&headers);
    write_audit(
        pool,
        &claims,
        "user.delete",
        &format!("admin_users/{email}"),
        json!({ "id": id, "role": role, "_ip": ip }),
    )
    .await;

    Ok(Json(json!({ "deleted": true })))
}

pub async fn get_audit_log(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, Option<String>, String, String, Option<String>, String)>(
        "SELECT id, actor_email, action, resource, CAST(diff_json AS CHAR), CAST(created_at AS CHAR) \
         FROM audit_log ORDER BY created_at DESC LIMIT 200",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, actor_email, action, resource, diff_raw, created_at)| {
            let actor = actor_email.unwrap_or_else(|| "system".to_string());
            let ip = diff_raw
                .as_deref()
                .and_then(|s| serde_json::from_str::<Value>(s).ok())
                .and_then(|v| v.get("_ip").and_then(Value::as_str).map(ToString::to_string))
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| "-".to_string());
            json!({
                "id": id,
                "actor": actor,
                "actor_email": actor,
                "role": "owner",
                "action": action,
                "target": resource,
                "resource": resource,
                "ip": ip,
                "created_at": created_at.replace(' ', "T") + "Z"
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize, Default)]
pub struct OrdersQuery {
    pub status: Option<String>,
    pub search: Option<String>,
    pub courier: Option<String>,
    pub date_from: Option<String>,
    pub date_to: Option<String>,
    pub sort: Option<String>,
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub scope: Option<String>,
}

fn push_order_filters<'a>(qb: &mut sqlx::QueryBuilder<'a, sqlx::MySql>, q: &'a OrdersQuery) {
    let status_filter = q
        .status
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty() && s != "all");
    let search_filter = q
        .search
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());
    let courier_filter = q
        .courier
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty() && s != "all");
    let date_from = q.date_from.as_deref().map(str::trim).filter(|s| s.len() >= 10);
    let date_to = q.date_to.as_deref().map(str::trim).filter(|s| s.len() >= 10);

    let mut has_where = false;
    let mut sep = |qb: &mut sqlx::QueryBuilder<'a, sqlx::MySql>| {
        if has_where {
            qb.push(" AND ");
        } else {
            qb.push(" WHERE ");
            has_where = true;
        }
    };

    if let Some(st) = status_filter {
        sep(qb);
        qb.push("status = ").push_bind(st);
    }
    if let Some(c) = courier_filter {
        sep(qb);
        if c == "none" {
            qb.push("(courier IS NULL OR courier = '')");
        } else {
            qb.push("LOWER(COALESCE(courier, '')) = ").push_bind(c);
        }
    }
    if let Some(term) = search_filter {
        sep(qb);
        let pat = format!("%{}%", term);
        qb.push("(LOWER(order_number) LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(customer_name) LIKE ")
            .push_bind(pat.clone())
            .push(" OR phone LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(address) LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(COALESCE(tracking_code, '')) LIKE ")
            .push_bind(pat)
            .push(")");
    }
    if let Some(df) = date_from {
        sep(qb);
        qb.push("DATE(created_at) >= ").push_bind(df[..10].to_string());
    }
    if let Some(dt) = date_to {
        sep(qb);
        qb.push("DATE(created_at) <= ").push_bind(dt[..10].to_string());
    }
}

fn order_sort_sql(sort: Option<&str>) -> &'static str {
    match sort.unwrap_or("newest") {
        "oldest" => " ORDER BY created_at ASC, id ASC",
        "total_desc" => " ORDER BY total DESC, created_at DESC",
        "total_asc" => " ORDER BY total ASC, created_at DESC",
        _ => " ORDER BY created_at DESC, id DESC",
    }
}

#[derive(sqlx::FromRow)]
struct AdminOrderRow {
    id: String,
    order_number: String,
    customer_id: Option<String>,
    customer_name: String,
    phone: String,
    address: String,
    area: String,
    status: String,
    subtotal: i32,
    delivery_charge: i32,
    total: i32,
    courier: Option<String>,
    consignment_id: Option<String>,
    tracking_code: Option<String>,
    payment_method: String,
    payment_status: String,
    created_at: String,
}

pub async fn get_orders(
    headers: HeaderMap,
    State(state): State<AppState>,
    axum::extract::Query(q): axum::extract::Query<OrdersQuery>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let per_page = match q.per_page.unwrap_or(20) {
        10 => 10i64,
        20 => 20i64,
        50 => 50i64,
        100 => 100i64,
        n => n.clamp(1, 100),
    };
    let page = q.page.unwrap_or(1).max(1);
    let offset = (page - 1) * per_page;

    let mut count_qb = sqlx::QueryBuilder::new("SELECT COUNT(*) FROM orders");
    push_order_filters(&mut count_qb, &q);
    let (total,): (i64,) = count_qb.build_query_as().fetch_one(pool).await.map_err(db_err)?;

    let mut data_qb = sqlx::QueryBuilder::new(
        "SELECT id, order_number, customer_id, customer_name, phone, address, area, status, \
         subtotal, delivery_charge, total, courier, consignment_id, tracking_code, \
         payment_method, payment_status, CAST(created_at AS CHAR) AS created_at \
         FROM orders",
    );
    push_order_filters(&mut data_qb, &q);
    data_qb.push(order_sort_sql(q.sort.as_deref()));
    data_qb.push(" LIMIT ").push_bind(per_page).push(" OFFSET ").push_bind(offset);

    let rows: Vec<AdminOrderRow> = data_qb.build_query_as().fetch_all(pool).await.map_err(db_err)?;

    let mut items_by_order: std::collections::HashMap<String, Vec<Value>> =
        std::collections::HashMap::new();
    if !rows.is_empty() {
        let mut item_qb = sqlx::QueryBuilder::new(
            "SELECT oi.order_id, \
             COALESCE(NULLIF(oi.product_name, 'Khandani Item'), p.name, oi.product_name), \
             oi.size, oi.sku, oi.qty, oi.unit_price_bdt, oi.line_total_bdt \
             FROM order_items oi \
             LEFT JOIN product_variants pv ON pv.id = oi.variant_id \
             LEFT JOIN products p ON p.id = pv.product_id \
             WHERE oi.order_id IN (",
        );
        let mut separated = item_qb.separated(", ");
        for r in &rows {
            separated.push_bind(&r.id);
        }
        separated.push_unseparated(")");
        let item_rows: Vec<(String, String, String, String, i32, i32, i32)> =
            item_qb.build_query_as().fetch_all(pool).await.unwrap_or_default();
        for (order_id, product_name, size, sku, qty, unit_price_bdt, line_total_bdt) in item_rows {
            items_by_order.entry(order_id).or_default().push(json!({
                "product_name": product_name,
                "size": size,
                "sku": sku,
                "qty": qty,
                "unit_price_bdt": unit_price_bdt,
                "line_total_bdt": line_total_bdt
            }));
        }
    }

    let page_items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let iso_created = r.created_at.replace(' ', "T") + "Z";
            let order_items = items_by_order.remove(&r.id).unwrap_or_default();
            json!({
                "id": r.id,
                "order_number": r.order_number,
                "customer_id": r.customer_id.unwrap_or_else(|| r.phone.clone()),
                "customer_name": r.customer_name,
                "phone": r.phone,
                "address": r.address,
                "area": r.area,
                "zone_id": r.area,
                "status": r.status,
                "payment_status": r.payment_status,
                "payment_method": r.payment_method,
                "subtotal": r.subtotal,
                "delivery_charge": r.delivery_charge,
                "total": r.total,
                "note": "",
                "courier": r.courier,
                "consignment_id": r.consignment_id,
                "tracking_code": r.tracking_code,
                "items": order_items,
                "timeline": [],
                "notes": [],
                "created_at": iso_created,
                "updated_at": iso_created,
            })
        })
        .collect();

    let total_pages = if total == 0 {
        1
    } else {
        (total + per_page - 1) / per_page
    };

    Ok(Json(json!({
        "items": page_items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": total_pages,
    })))
}

fn csv_esc(s: &str) -> String {
    if s.contains(',') || s.contains('"') || s.contains('\n') {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

pub async fn export_orders_csv(
    headers: HeaderMap,
    State(state): State<AppState>,
    axum::extract::Query(q): axum::extract::Query<OrdersQuery>,
) -> Result<axum::response::Response, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let is_all = q.scope.as_deref() == Some("all");

    let mut data_qb = sqlx::QueryBuilder::new(
        "SELECT id, order_number, customer_id, customer_name, phone, address, area, status, \
         subtotal, delivery_charge, total, courier, consignment_id, tracking_code, \
         payment_method, payment_status, CAST(created_at AS CHAR) AS created_at \
         FROM orders",
    );
    if !is_all {
        push_order_filters(&mut data_qb, &q);
    }
    data_qb.push(order_sort_sql(q.sort.as_deref()));
    data_qb.push(" LIMIT 10000");

    let rows: Vec<AdminOrderRow> = data_qb.build_query_as().fetch_all(pool).await.map_err(db_err)?;

    let mut out = String::from(
        "order_number,customer_name,phone,address,area,status,payment_method,payment_status,courier,tracking_code,subtotal_bdt,delivery_bdt,total_bdt,created_at\n",
    );
    for r in rows {
        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{}\n",
            csv_esc(&r.order_number),
            csv_esc(&r.customer_name),
            csv_esc(&r.phone),
            csv_esc(&r.address),
            csv_esc(&r.area),
            csv_esc(&r.status),
            csv_esc(&r.payment_method),
            csv_esc(&r.payment_status),
            csv_esc(r.courier.as_deref().unwrap_or("")),
            csv_esc(r.tracking_code.as_deref().unwrap_or("")),
            r.subtotal,
            r.delivery_charge,
            r.total,
            csv_esc(&r.created_at),
        ));
    }

    let filename = if is_all {
        "khandani-orders-all.csv"
    } else {
        "khandani-orders-filtered.csv"
    };
    Ok(axum::response::Response::builder()
        .status(StatusCode::OK)
        .header("content-type", "text/csv; charset=utf-8")
        .header(
            "content-disposition",
            format!("attachment; filename=\"{}\"", filename),
        )
        .body(axum::body::Body::from(out))
        .unwrap())
}

pub async fn get_order_by_id(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let row = sqlx::query_as::<_, (String, String, String, String, String, String, String, i32, i32, i32, String)>(
        "SELECT id, order_number, customer_name, phone, address, area, status, subtotal, delivery_charge, total, CAST(created_at AS CHAR) \
         FROM orders WHERE id = ? OR order_number = ? LIMIT 1",
    )
    .bind(&id)
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((oid, order_number, customer_name, phone, address, area, status, subtotal, delivery_charge, total, created_at)) = row else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Order not found" } })),
        ));
    };

    let item_rows = sqlx::query_as::<_, (String, String, String, i32, i32, i32)>(
        "SELECT COALESCE(NULLIF(oi.product_name, 'Khandani Item'), p.name, oi.product_name), \
         oi.size, oi.sku, oi.qty, oi.unit_price_bdt, oi.line_total_bdt \
         FROM order_items oi \
         LEFT JOIN product_variants pv ON pv.id = oi.variant_id \
         LEFT JOIN products p ON p.id = pv.product_id \
         WHERE oi.order_id = ?",
    )
    .bind(&oid)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let order_items: Vec<Value> = item_rows
        .into_iter()
        .enumerate()
        .map(|(idx, (product_name, size, sku, qty, unit_price_bdt, line_total_bdt))| {
            json!({
                "id": format!("{oid}-item-{idx}"),
                "product_name": product_name,
                "size": size,
                "sku": sku,
                "qty": qty,
                "unit_price_bdt": unit_price_bdt,
                "line_total_bdt": line_total_bdt,
            })
        })
        .collect();

    let iso_created = created_at.replace(' ', "T") + "Z";

    let hist_rows = sqlx::query_as::<_, (String, String, Option<String>, Option<String>, String)>(
        "SELECT status, label, note, actor, CAST(created_at AS CHAR) \
         FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC",
    )
    .bind(&oid)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let timeline: Vec<Value> = if hist_rows.is_empty() {
        vec![json!({
            "status": "pending",
            "label": "Order placed",
            "timestamp": iso_created,
        })]
    } else {
        hist_rows
            .into_iter()
            .map(|(st, label, note, actor, ts)| {
                json!({
                    "status": st,
                    "label": label,
                    "note": note.unwrap_or_default(),
                    "actor": actor.unwrap_or_default(),
                    "timestamp": ts.replace(' ', "T") + "Z",
                })
            })
            .collect()
    };

    Ok(Json(json!({
        "id": oid,
        "order_number": order_number,
        "customer_id": phone,
        "customer_name": customer_name,
        "phone": phone,
        "address": address,
        "area": area,
        "zone_id": area,
        "status": status,
        "payment_status": if status == "delivered" { "paid" } else { "unpaid" },
        "payment_method": "cod",
        "subtotal": subtotal,
        "delivery_charge": delivery_charge,
        "discount": 0,
        "total": total,
        "note": "",
        "courier": null,
        "consignment_id": null,
        "tracking_code": null,
        "items": order_items,
        "timeline": timeline,
        "notes": [],
        "created_at": iso_created,
        "updated_at": iso_created,
    })))
}

#[derive(serde::Deserialize)]
pub struct OrderStatusBody {
    pub status: String,
}

pub async fn confirm_order(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let row: Option<(String,)> =
        sqlx::query_as("SELECT id FROM orders WHERE id = ? OR order_number = ? LIMIT 1")
            .bind(&id)
            .bind(&id)
            .fetch_optional(pool)
            .await
            .map_err(db_err)?;
    let order_id = row.map(|(i,)| i).unwrap_or_else(|| id.clone());
    sqlx::query("UPDATE orders SET status = 'confirmed' WHERE id = ? OR order_number = ?")
        .bind(&id)
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    write_audit(pool, &claims, "confirm", &format!("orders/{id}"), json!({})).await;
    {
        let wa_pool = pool.clone();
        let wa_cfg = state.config.clone();
        let wa_engine = state.wa_engine.clone();
        let wa_oid = order_id;
        let wa_actor = claims.email.clone();
        tokio::spawn(async move {
            crate::services::whatsapp::enqueue_and_dispatch_order_event(
                &wa_pool,
                &wa_cfg,
                &wa_engine,
                &wa_oid,
                "confirmed",
                &wa_actor,
            )
            .await;
        });
    }
    Ok(Json(json!({ "id": id, "status": "confirmed" })))
}

async fn update_order_status_tx(
    pool: &MySqlPool,
    id_or_number: &str,
    new_status: &str,
) -> Result<(String, bool), (StatusCode, Json<Value>)> {
    let mut tx = pool.begin().await.map_err(db_err)?;
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT id, status FROM orders WHERE id = ? OR order_number = ? LIMIT 1 FOR UPDATE",
    )
    .bind(id_or_number)
    .bind(id_or_number)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;

    let Some((order_id, prev_status)) = row else {
        let _ = tx.rollback().await;
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Order not found" } })),
        ));
    };

    let prev = prev_status.to_lowercase();
    let was_stock_deducted = prev != "cancelled" && prev != "returned";
    let should_restore = was_stock_deducted && (new_status == "cancelled" || new_status == "returned");

    if should_restore {
        let items: Vec<(String, i32)> = sqlx::query_as(
            "SELECT variant_id, qty FROM order_items WHERE order_id = ?",
        )
        .bind(&order_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(db_err)?;

        for (vid, qty) in items {
            if qty > 0 && !vid.is_empty() {
                sqlx::query("UPDATE product_variants SET stock = stock + ? WHERE id = ?")
                    .bind(qty)
                    .bind(&vid)
                    .execute(&mut *tx)
                    .await
                    .map_err(db_err)?;
            }
        }
    }

    sqlx::query("UPDATE orders SET status = ? WHERE id = ?")
        .bind(new_status)
        .bind(&order_id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;

    tx.commit().await.map_err(db_err)?;
    Ok((order_id, should_restore))
}

pub async fn cancel_order(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let (_oid, stock_restored) = update_order_status_tx(pool, &id, "cancelled").await?;
    if stock_restored {
        state.invalidate_bootstrap_cache().await;
    }
    write_audit(
        pool,
        &claims,
        "cancel",
        &format!("orders/{id}"),
        json!({ "stock_restored": stock_restored }),
    )
    .await;
    {
        let wa_pool = pool.clone();
        let wa_cfg = state.config.clone();
        let wa_engine = state.wa_engine.clone();
        let wa_oid = _oid.clone();
        let wa_actor = claims.email.clone();
        tokio::spawn(async move {
            crate::services::whatsapp::enqueue_and_dispatch_order_event(
                &wa_pool,
                &wa_cfg,
                &wa_engine,
                &wa_oid,
                "cancelled",
                &wa_actor,
            )
            .await;
        });
    }
    Ok(Json(json!({ "id": id, "status": "cancelled", "stock_restored": stock_restored })))
}

pub async fn set_order_status(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<OrderStatusBody>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let st = body.status.trim().to_lowercase();
    let allowed = ["pending", "confirmed", "shipped", "delivered", "returned", "cancelled"];
    if !allowed.contains(&st.as_str()) {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_STATUS", "message": "Invalid order status" } })),
        ));
    }
    let (_oid, stock_restored) = update_order_status_tx(pool, &id, &st).await?;
    if stock_restored {
        state.invalidate_bootstrap_cache().await;
    }
    write_audit(
        pool,
        &claims,
        "status",
        &format!("orders/{id}"),
        json!({ "status": st, "stock_restored": stock_restored }),
    )
    .await;
    if st != "pending" {
        let wa_pool = pool.clone();
        let wa_cfg = state.config.clone();
        let wa_engine = state.wa_engine.clone();
        let wa_oid = _oid.clone();
        let wa_ev = st.clone();
        let wa_actor = claims.email.clone();
        tokio::spawn(async move {
            crate::services::whatsapp::enqueue_and_dispatch_order_event(
                &wa_pool,
                &wa_cfg,
                &wa_engine,
                &wa_oid,
                &wa_ev,
                &wa_actor,
            )
            .await;
        });
    }
    Ok(Json(json!({ "id": id, "status": st, "stock_restored": stock_restored })))
}

#[derive(Deserialize)]
pub struct AdminOrderItemInput {
    pub variant_id: String,
    pub qty: i32,
    pub unit_price_override: Option<i32>,
    pub override_reason: Option<String>,
}

#[derive(Deserialize)]
pub struct AdminCreateOrderInput {
    pub customer_name: String,
    pub phone: String,
    pub address: String,
    pub area: String,
    pub items: Vec<AdminOrderItemInput>,
    pub delivery_charge_override: Option<i32>,
    pub discount_bdt: Option<i32>,
    pub coupon_code: Option<String>,
    pub payment_method: Option<String>,
    pub advance_paid_bdt: Option<i32>,
    pub source: Option<String>,
    pub note: Option<String>,
    pub status: Option<String>,
}

pub async fn create_admin_order(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(input): Json<AdminCreateOrderInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let name = input.customer_name.trim();
    let phone = input.phone.trim();
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    if name.is_empty() || digits.len() < 11 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_INPUT", "message": "Customer name and valid 11-digit BD phone are required." } })),
        ));
    }
    if input.items.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "EMPTY_ITEMS", "message": "Order must contain at least one item." } })),
        ));
    }

    let source_clean = input
        .source
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| ["website", "phone", "facebook", "whatsapp", "other"].contains(&s.as_str()))
        .unwrap_or_else(|| "phone".to_string());

    let status_clean = input
        .status
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| *s == "pending" || *s == "confirmed")
        .unwrap_or_else(|| "pending".to_string());

    let payment_method = input
        .payment_method
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| *s == "cod" || *s == "paid_advance")
        .unwrap_or_else(|| "cod".to_string());

    let payment_status = if payment_method == "paid_advance" { "paid" } else { "unpaid" };
    let discount_bdt = input.discount_bdt.unwrap_or(0).max(0) as i64;

    let mut tx = pool.begin().await.map_err(db_err)?;

    let mut subtotal: i64 = 0;
    let mut raw_weight: f64 = 0.0;
    let mut resolved_items: Vec<(String, String, String, String, i32, i64, f64)> = Vec::new();
    let mut override_notes: Vec<String> = Vec::new();

    for it in &input.items {
        if it.qty <= 0 {
            let _ = tx.rollback().await;
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "INVALID_QTY", "message": "Quantity must be at least 1." } })),
            ));
        }

        let row: Option<(String, String, String, i32, i32, f64)> = sqlx::query_as(
            "SELECT p.name, pv.size, pv.sku, pv.price_bdt, pv.stock, CAST(pv.weight_kg AS DOUBLE) \
             FROM product_variants pv \
             JOIN products p ON p.id = pv.product_id \
             WHERE pv.id = ? FOR UPDATE",
        )
        .bind(&it.variant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;

        let Some((product_name, size, sku, db_price, stock, w_kg)) = row else {
            let _ = tx.rollback().await;
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "INVALID_VARIANT", "message": format!("Variant {} not found", it.variant_id) } })),
            ));
        };

        if stock < it.qty {
            let _ = tx.rollback().await;
            return Err((
                StatusCode::CONFLICT,
                Json(json!({ "error": { "code": "OUT_OF_STOCK", "message": format!("Insufficient stock for {sku} (available: {stock})") } })),
            ));
        }

        sqlx::query("UPDATE product_variants SET stock = stock - ? WHERE id = ?")
            .bind(it.qty)
            .bind(&it.variant_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;

        let unit_price = match it.unit_price_override {
            Some(p) if p >= 0 && p != db_price => {
                let reason = it.override_reason.as_deref().unwrap_or("manual override").trim();
                override_notes.push(format!("{sku}: ৳{db_price}->৳{p} ({reason})"));
                p as i64
            }
            _ => db_price as i64,
        };

        let effective_w_kg = if w_kg > 0.0 {
            w_kg
        } else {
            crate::services::delivery::estimate_variant_weight_kg(&size)
        };

        subtotal += unit_price * it.qty as i64;
        raw_weight += effective_w_kg * it.qty as f64;
        resolved_items.push((it.variant_id.clone(), product_name, size, sku, it.qty, unit_price, effective_w_kg));
    }

    let zone = if input.area == "inside_dhaka" {
        crate::services::delivery::DeliveryZoneId::InsideDhaka
    } else if input.area == "dhaka_suburb" {
        crate::services::delivery::DeliveryZoneId::DhakaSuburb
    } else {
        crate::services::delivery::DeliveryZoneId::OutsideDhaka
    };
    let zone_str = if input.area == "inside_dhaka" {
        "inside_dhaka"
    } else if input.area == "dhaka_suburb" {
        "dhaka_suburb"
    } else {
        "outside_dhaka"
    };

    let quote = crate::services::delivery::calculate_delivery_quote(
        zone,
        raw_weight,
        subtotal,
        0.1,
        3000,
        5.0,
        1.0,
    );
    let delivery_charge = match input.delivery_charge_override {
        Some(dc) if dc >= 0 => dc as i64,
        _ => quote.customer_charge,
    };

    let total = (subtotal - discount_bdt).max(0) + delivery_charge;
    let order_id = Uuid::new_v4().to_string();
    let order_number = format!("KF-2027-{}", &order_id[..6].to_uppercase());
    let idem_key = format!("manual-{order_id}");

    let mut note_parts = vec![format!("[Source: {source_clean}]")];
    if let Some(adv) = input.advance_paid_bdt.filter(|v| *v > 0) {
        note_parts.push(format!("[Advance: ৳{adv}]"));
    }
    if !override_notes.is_empty() {
        note_parts.push(format!("[Price override: {}]", override_notes.join("; ")));
    }
    if let Some(n) = input.note.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        note_parts.push(n.to_string());
    }
    let final_note = note_parts.join(" ");

    // Upsert customer record (best effort)
    let _ = sqlx::query(
        "INSERT INTO customers (id, phone, name, address, order_count) VALUES (?, ?, ?, ?, 1) \
         ON DUPLICATE KEY UPDATE name = VALUES(name), address = VALUES(address), order_count = order_count + 1",
    )
    .bind(format!("cust-{}", &Uuid::new_v4().to_string()[..8]))
    .bind(phone)
    .bind(name)
    .bind(input.address.trim())
    .execute(&mut *tx)
    .await;

    sqlx::query(
        "INSERT INTO orders (id, order_number, idempotency_key, customer_name, phone, address, area, zone_id, weight_kg, subtotal, discount_bdt, coupon_code, delivery_charge, courier_cost_estimate, cod_fee_estimate, net_margin, total, status, payment_status, payment_method, note) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&order_id)
    .bind(&order_number)
    .bind(&idem_key)
    .bind(name)
    .bind(phone)
    .bind(input.address.trim())
    .bind(zone_str)
    .bind(zone_str)
    .bind(quote.billable_weight_kg)
    .bind(subtotal as i32)
    .bind(discount_bdt as i32)
    .bind(&input.coupon_code)
    .bind(delivery_charge as i32)
    .bind(quote.courier_cost as i32)
    .bind(quote.cod_fee as i32)
    .bind(quote.net_margin as i32)
    .bind(total as i32)
    .bind(&status_clean)
    .bind(payment_status)
    .bind(&payment_method)
    .bind(&final_note)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;

    for (vid, product_name, size, sku, qty, unit_price, w_kg) in resolved_items {
        sqlx::query(
            "INSERT INTO order_items (id, order_id, variant_id, product_name, size, sku, qty, unit_price_bdt, line_total_bdt, weight_kg) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(Uuid::new_v4().to_string())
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
        .map_err(db_err)?;
    }

    let _ = sqlx::query(
        "INSERT INTO order_status_history (id, order_id, status, label, note, actor) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(&order_id)
    .bind(&status_clean)
    .bind(format!("Manual order created ({source_clean})"))
    .bind(&final_note)
    .bind(&claims.email)
    .execute(&mut *tx)
    .await;

    tx.commit().await.map_err(db_err)?;
    state.invalidate_bootstrap_cache().await;

    write_audit(
        pool,
        &claims,
        "order.create_manual",
        &format!("orders/{order_number}"),
        json!({ "source": source_clean, "total": total, "status": status_clean }),
    )
    .await;

    {
        let wa_pool = pool.clone();
        let wa_cfg = state.config.clone();
        let wa_engine = state.wa_engine.clone();
        let wa_oid = order_id.clone();
        let wa_ev = if status_clean == "confirmed" {
            "confirmed"
        } else {
            "placed"
        };
        let wa_actor = claims.email.clone();
        tokio::spawn(async move {
            crate::services::whatsapp::enqueue_and_dispatch_order_event(
                &wa_pool,
                &wa_cfg,
                &wa_engine,
                &wa_oid,
                wa_ev,
                &wa_actor,
            )
            .await;
        });
    }

    Ok(Json(json!({
        "id": order_id,
        "order_number": order_number,
        "subtotal": subtotal,
        "discount": discount_bdt,
        "delivery_charge": delivery_charge,
        "total": total,
        "status": status_clean,
        "source": source_clean
    })))
}

#[derive(Deserialize)]
pub struct AdminOrderPatch {
    pub address: Option<String>,
    pub area: Option<String>,
    pub delivery_charge: Option<i32>,
    pub discount_bdt: Option<i32>,
    pub note: Option<String>,
}

pub async fn update_admin_order(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<AdminOrderPatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let ip = client_ip(&headers);

    let mut tx = pool.begin().await.map_err(db_err)?;
    let row: Option<(String, String, String, String, String, i32, i32, i32)> = sqlx::query_as(
        "SELECT id, order_number, status, address, area, subtotal, discount_bdt, delivery_charge \
         FROM orders WHERE id = ? OR order_number = ? LIMIT 1 FOR UPDATE",
    )
    .bind(&id)
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;

    let Some((oid, order_number, status, cur_addr, cur_area, subtotal, cur_disc, cur_del)) = row else {
        let _ = tx.rollback().await;
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Order not found" } })),
        ));
    };

    if matches!(status.as_str(), "shipped" | "delivered" | "cancelled" | "returned") {
        let _ = tx.rollback().await;
        return Err((
            StatusCode::CONFLICT,
            Json(json!({ "error": { "code": "ORDER_LOCKED", "message": format!("Cannot edit order in '{status}' status.") } })),
        ));
    }

    let next_addr = body.address.as_deref().map(str::trim).filter(|s| !s.is_empty()).unwrap_or(&cur_addr).to_string();
    let next_area = body
        .area
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| matches!(s.as_str(), "inside_dhaka" | "dhaka_suburb" | "outside_dhaka"))
        .unwrap_or(cur_area);
    let next_disc = body.discount_bdt.unwrap_or(cur_disc).max(0);
    let next_del = body.delivery_charge.unwrap_or(cur_del).max(0);
    let next_total = (subtotal - next_disc).max(0) + next_del;

    sqlx::query(
        "UPDATE orders SET address = ?, area = ?, zone_id = ?, discount_bdt = ?, delivery_charge = ?, total = ?, note = COALESCE(?, note) WHERE id = ?",
    )
    .bind(&next_addr)
    .bind(&next_area)
    .bind(&next_area)
    .bind(next_disc)
    .bind(next_del)
    .bind(next_total)
    .bind(&body.note)
    .bind(&oid)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;

    let _ = sqlx::query(
        "INSERT INTO order_status_history (id, order_id, status, label, note, actor) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(&oid)
    .bind(&status)
    .bind("Order edited")
    .bind(format!("Total: ৳{next_total} (del ৳{next_del}, disc ৳{next_disc})"))
    .bind(&claims.email)
    .execute(&mut *tx)
    .await;

    tx.commit().await.map_err(db_err)?;
    write_audit(
        pool,
        &claims,
        "order.edit",
        &format!("orders/{order_number}"),
        json!({ "total": next_total, "delivery_charge": next_del, "discount_bdt": next_disc, "_ip": ip }),
    )
    .await;

    Ok(Json(json!({ "id": oid, "order_number": order_number, "total": next_total, "updated": true })))
}

#[derive(Deserialize)]
pub struct AdminRefundInput {
    pub amount_bdt: i32,
    pub reason: String,
    pub restock: Option<bool>,
}

pub async fn refund_order(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<AdminRefundInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let ip = client_ip(&headers);
    let reason = body.reason.trim();
    if body.amount_bdt < 0 || reason.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_INPUT", "message": "Refund amount and reason are required." } })),
        ));
    }

    let mut tx = pool.begin().await.map_err(db_err)?;
    let row: Option<(String, String, String)> = sqlx::query_as(
        "SELECT id, order_number, status FROM orders WHERE id = ? OR order_number = ? LIMIT 1 FOR UPDATE",
    )
    .bind(&id)
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;

    let Some((oid, order_number, prev_status)) = row else {
        let _ = tx.rollback().await;
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Order not found" } })),
        ));
    };

    let want_restock = body.restock.unwrap_or(false);
    let prev = prev_status.to_lowercase();
    let should_restock = want_restock && prev != "cancelled" && prev != "returned";
    if should_restock {
        let items: Vec<(String, i32)> = sqlx::query_as(
            "SELECT variant_id, qty FROM order_items WHERE order_id = ?",
        )
        .bind(&oid)
        .fetch_all(&mut *tx)
        .await
        .map_err(db_err)?;
        for (vid, qty) in items {
            if qty > 0 && !vid.is_empty() {
                sqlx::query("UPDATE product_variants SET stock = stock + ? WHERE id = ?")
                    .bind(qty)
                    .bind(&vid)
                    .execute(&mut *tx)
                    .await
                    .map_err(db_err)?;
            }
        }
    }

    sqlx::query("UPDATE orders SET status = 'returned' WHERE id = ?")
        .bind(&oid)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;

    let hist_note = format!(
        "Refund/Return: ৳{} — {} (restock: {})",
        body.amount_bdt,
        reason,
        if should_restock { "yes" } else { "no" }
    );
    let _ = sqlx::query(
        "INSERT INTO order_status_history (id, order_id, status, label, note, actor) VALUES (?, ?, 'returned', ?, ?, ?)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(&oid)
    .bind(format!("Refunded / Returned (৳{})", body.amount_bdt))
    .bind(&hist_note)
    .bind(&claims.email)
    .execute(&mut *tx)
    .await;

    tx.commit().await.map_err(db_err)?;
    if should_restock {
        state.invalidate_bootstrap_cache().await;
    }
    {
        let wa_pool = pool.clone();
        let wa_cfg = state.config.clone();
        let wa_engine = state.wa_engine.clone();
        let wa_oid = oid.clone();
        let wa_actor = claims.email.clone();
        tokio::spawn(async move {
            crate::services::whatsapp::enqueue_and_dispatch_order_event(
                &wa_pool,
                &wa_cfg,
                &wa_engine,
                &wa_oid,
                "refund",
                &wa_actor,
            )
            .await;
        });
    }

    write_audit(
        pool,
        &claims,
        "order.refund",
        &format!("orders/{order_number}"),
        json!({ "amount_bdt": body.amount_bdt, "reason": reason, "restocked": should_restock, "_ip": ip }),
    )
    .await;

    Ok(Json(json!({ "id": oid, "order_number": order_number, "status": "returned", "restocked": should_restock })))
}

#[derive(Deserialize)]
pub struct AdminNoteInput {
    pub text: String,
}

pub async fn add_order_note(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<AdminNoteInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let text = body.text.trim();
    if text.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_INPUT", "message": "Note text is required." } })),
        ));
    }

    let row: Option<(String, String, String)> = sqlx::query_as(
        "SELECT id, order_number, status FROM orders WHERE id = ? OR order_number = ? LIMIT 1",
    )
    .bind(&id)
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((oid, order_number, status)) = row else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Order not found" } })),
        ));
    };

    sqlx::query(
        "INSERT INTO order_status_history (id, order_id, status, label, note, actor) VALUES (?, ?, ?, 'Note added', ?, ?)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(&oid)
    .bind(&status)
    .bind(text)
    .bind(&claims.email)
    .execute(pool)
    .await
    .map_err(db_err)?;

    write_audit(pool, &claims, "order.note", &format!("orders/{order_number}"), json!({ "note": text })).await;
    Ok(Json(json!({ "id": oid, "saved": true })))
}

// ---------------------------------------------------------------------------
// Dashboard, Order Counts, Settings GET, Inventory, Customers (Real TiDB)
// ---------------------------------------------------------------------------

pub async fn get_dashboard(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let (today_orders, today_sales): (i64, i64) = sqlx::query_as(
        "SELECT COUNT(*), CAST(COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'returned') THEN total ELSE 0 END), 0) AS SIGNED) FROM orders WHERE DATE(created_at) = CURDATE()",
    )
    .fetch_one(pool)
    .await
    .unwrap_or((0, 0));

    let (pending_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM orders WHERE status = 'pending'")
            .fetch_one(pool)
            .await
            .unwrap_or((0,));

    let (delivered_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM orders WHERE status = 'delivered'")
            .fetch_one(pool)
            .await
            .unwrap_or((0,));

    let low_rows = sqlx::query_as::<_, (String, String, String, String, i32)>(
        "SELECT v.id, p.name, v.size, v.sku, v.stock \
         FROM product_variants v JOIN products p ON p.id = v.product_id \
         WHERE p.status = 'Active' AND v.stock <= 50 ORDER BY v.stock ASC LIMIT 10",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let low_stock: Vec<Value> = low_rows
        .into_iter()
        .map(|(variant_id, product_name, size, sku, stock)| {
            json!({ "variant_id": variant_id, "product_name": product_name, "size": size, "sku": sku, "stock": stock })
        })
        .collect();

    let recent_rows = sqlx::query_as::<_, (String, String, String, String, String, i32, String)>(
        "SELECT id, order_number, customer_name, phone, status, total, CAST(created_at AS CHAR) \
         FROM orders ORDER BY created_at DESC LIMIT 8",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let recent_orders: Vec<Value> = recent_rows
        .into_iter()
        .map(|(id, order_number, customer_name, phone, status, total, created_at)| {
            json!({
                "id": id,
                "order_number": order_number,
                "customer_id": "",
                "customer_name": customer_name,
                "phone": phone,
                "address": "",
                "area": "inside_dhaka",
                "status": status,
                "payment_status": "unpaid",
                "payment_method": "cod",
                "subtotal": total,
                "delivery_charge": 0,
                "total": total,
                "note": "",
                "courier": null,
                "consignment_id": null,
                "tracking_code": null,
                "items": [],
                "timeline": [],
                "notes": [],
                "created_at": created_at,
                "updated_at": created_at,
            })
        })
        .collect();

    let series_rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT CAST(DATE(created_at) AS CHAR), CAST(COALESCE(SUM(total), 0) AS SIGNED), COUNT(*) \
         FROM orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) AND status NOT IN ('cancelled', 'returned') \
         GROUP BY DATE(created_at) ORDER BY DATE(created_at) ASC",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let series_30d: Vec<Value> = series_rows
        .into_iter()
        .map(|(date, sales, orders)| json!({ "date": date, "sales": sales, "orders": orders }))
        .collect();
    let series_7d: Vec<Value> = series_30d.iter().rev().take(7).rev().cloned().collect();

    let (active_coupons_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM coupons WHERE active = TRUE")
            .fetch_one(pool)
            .await
            .unwrap_or((0,));

    let count_rows = sqlx::query_as::<_, (String, i64)>(
        "SELECT status, COUNT(*) FROM orders GROUP BY status",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let mut order_counts_map = serde_json::Map::new();
    let mut all_orders_count = 0i64;
    for (status, count) in count_rows {
        all_orders_count += count;
        order_counts_map.insert(status, json!(count));
    }
    order_counts_map.insert("all".to_string(), json!(all_orders_count));

    let top_rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT COALESCE(NULLIF(oi.product_name, 'Khandani Item'), p.name, oi.product_name) AS pname, \
         CAST(COALESCE(SUM(oi.qty), 0) AS SIGNED) AS units, \
         CAST(COALESCE(SUM(oi.line_total_bdt), 0) AS SIGNED) AS rev \
         FROM order_items oi \
         JOIN orders o ON o.id = oi.order_id \
         LEFT JOIN product_variants pv ON pv.id = oi.variant_id \
         LEFT JOIN products p ON p.id = pv.product_id \
         WHERE o.status NOT IN ('cancelled', 'returned') \
         GROUP BY pname ORDER BY rev DESC LIMIT 5",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let top_products: Vec<Value> = top_rows
        .into_iter()
        .map(|(name, units, revenue_bdt)| json!({ "name": name, "units": units, "revenue_bdt": revenue_bdt }))
        .collect();

    Ok(Json(json!({
        "today_orders": today_orders,
        "today_sales": today_sales,
        "pending_count": pending_count,
        "delivered_count": delivered_count,
        "active_coupons_count": active_coupons_count,
        "order_counts": Value::Object(order_counts_map),
        "series_7d": series_7d,
        "series_30d": series_30d,
        "top_products": top_products,
        "low_stock": low_stock,
        "courier_balances": [],
        "recent_orders": recent_orders,
    })))
}

pub async fn get_order_counts(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, i64)>(
        "SELECT status, COUNT(*) FROM orders GROUP BY status",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let mut map = serde_json::Map::new();
    let mut all = 0i64;
    for (status, count) in rows {
        all += count;
        map.insert(status, json!(count));
    }
    map.insert("all".to_string(), json!(all));
    Ok(Json(Value::Object(map)))
}

pub async fn get_admin_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let row: Option<(String, String, String, String, String)> = sqlx::query_as(
        "SELECT site_name, site_name_bn, phone, facebook, address_bn FROM settings WHERE id = 'default' LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .unwrap_or(None);
    let (site_name, site_name_bn, phone, facebook, address_bn) = row.unwrap_or_else(|| {
        (
            "Khandani Foods".to_string(),
            "খানদানী ফুডস".to_string(),
            "+880 18 9631 5082".to_string(),
            "https://www.facebook.com/food.khandani".to_string(),
            "ঢাকা, বাংলাদেশ".to_string(),
        )
    });
    Ok(Json(json!({
        "site_name": site_name,
        "site_name_bn": site_name_bn,
        "support_phone": phone,
        "whatsapp_number": phone,
        "facebook": facebook,
        "address_bn": address_bn,
        "canonical_domain": "https://khandanifood.bd",
    })))
}

pub async fn get_inventory(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, String, String, String, String, i32, i32, Option<String>)>(
        "SELECT v.id, p.id, p.name, COALESCE(c.name, ''), p.status, v.size, v.sku, v.price_bdt, v.stock, \
         COALESCE(NULLIF(v.image, ''), NULL) \
         FROM product_variants v \
         JOIN products p ON p.id = v.product_id \
         LEFT JOIN categories c ON c.id = p.category_id \
         ORDER BY p.name ASC, v.price_bdt ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;

    let out_rows: Vec<Value> = rows
        .into_iter()
        .map(|(variant_id, product_id, product_name, category, status, size, sku, price_bdt, stock, image)| {
            json!({
                "variant_id": variant_id,
                "product_id": product_id,
                "product_name": product_name,
                "category": category,
                "status": status,
                "size": size,
                "sku": sku,
                "price_bdt": price_bdt,
                "stock": stock,
                "image": image,
            })
        })
        .collect();

    let adj_rows = sqlx::query_as::<_, (String, String, String, String, i32, String, Option<String>, Option<i32>, Option<i32>, String)>(
        "SELECT a.id, a.variant_id, COALESCE(p.name, 'Unknown'), COALESCE(v.size, ''), a.delta, a.reason, a.actor, a.previous_stock, a.new_stock, CAST(a.created_at AS CHAR) \
         FROM inventory_adjustments a \
         LEFT JOIN product_variants v ON v.id = a.variant_id \
         LEFT JOIN products p ON p.id = v.product_id \
         ORDER BY a.created_at DESC LIMIT 200",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let adjustments: Vec<Value> = adj_rows
        .into_iter()
        .map(|(id, variant_id, product_name, size, delta, reason, actor, previous_stock, new_stock, created_at)| {
            json!({
                "id": id,
                "variant_id": variant_id,
                "product_name": product_name,
                "size": size,
                "delta": delta,
                "reason": reason,
                "actor": actor.unwrap_or_else(|| "admin".to_string()),
                "previous_stock": previous_stock,
                "new_stock": new_stock,
                "created_at": created_at.replace(' ', "T") + "Z",
            })
        })
        .collect();

    Ok(Json(json!({ "rows": out_rows, "adjustments": adjustments })))
}

#[derive(Deserialize)]
pub struct AdjustInventoryInput {
    pub variant_id: String,
    pub delta: i32,
    pub reason: String,
}

pub async fn adjust_inventory(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<AdjustInventoryInput>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let reason = body.reason.trim().to_string();
    if body.delta == 0 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "INVALID_DELTA", "message": "Quantity change must be non-zero." } })),
        ));
    }
    if reason.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "REASON_REQUIRED", "message": "Reason is required for stock adjustments." } })),
        ));
    }

    let mut tx = pool.begin().await.map_err(db_err)?;
    let row: Option<(i32, String, String, String)> = sqlx::query_as(
        "SELECT v.stock, p.name, v.size, p.slug \
         FROM product_variants v \
         JOIN products p ON p.id = v.product_id \
         WHERE v.id = ? LIMIT 1 FOR UPDATE",
    )
    .bind(&body.variant_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;

    let Some((prev_stock, product_name, size, p_slug)) = row else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Variant not found." } })),
        ));
    };

    let new_stock = (prev_stock + body.delta).max(0);
    let actual_delta = new_stock - prev_stock;

    sqlx::query("UPDATE product_variants SET stock = ? WHERE id = ?")
        .bind(new_stock)
        .bind(&body.variant_id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;

    let adj_id = format!("adj-{}", &Uuid::new_v4().to_string()[..8]);
    let actor = claims.sub.clone();
    sqlx::query(
        "INSERT INTO inventory_adjustments (id, variant_id, delta, reason, actor, previous_stock, new_stock) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&adj_id)
    .bind(&body.variant_id)
    .bind(actual_delta)
    .bind(&reason)
    .bind(&actor)
    .bind(prev_stock)
    .bind(new_stock)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;

    tx.commit().await.map_err(db_err)?;

    state.invalidate_bootstrap_cache().await;
    spawn_next_revalidate(
        &state,
        vec!["/".into(), "/products".into(), "/order".into(), format!("/products/{p_slug}")],
        vec!["bootstrap".into(), "products".into(), format!("product-{p_slug}")],
    );
    write_audit(
        pool,
        &claims,
        "inventory.adjust",
        &format!("product_variants/{}", body.variant_id),
        json!({ "previous_stock": prev_stock, "new_stock": new_stock, "delta": actual_delta, "reason": reason }),
    )
    .await;

    Ok(Json(json!({
        "id": adj_id,
        "variant_id": body.variant_id,
        "product_name": product_name,
        "size": size,
        "delta": actual_delta,
        "reason": reason,
        "actor": actor,
        "previous_stock": prev_stock,
        "new_stock": new_stock,
        "created_at": chrono::Utc::now().to_rfc3339(),
    })))
}

pub async fn get_courier_status(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let (active_orders,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM orders WHERE status IN ('confirmed', 'shipped')")
            .fetch_one(pool)
            .await
            .unwrap_or((0,));
    Ok(Json(json!({
        "default_courier": "steadfast",
        "couriers": [
            {
                "provider": "steadfast",
                "label": "Steadfast Courier",
                "connected": false,
                "api_key_masked": "",
                "balance_bdt": 0,
                "active_consignments": active_orders,
                "success_rate": 0,
                "is_default": true
            },
            {
                "provider": "pathao",
                "label": "Pathao Courier",
                "connected": false,
                "api_key_masked": "",
                "balance_bdt": 0,
                "active_consignments": 0,
                "success_rate": 0,
                "is_default": false
            }
        ],
        "consignments": []
    })))
}

pub async fn get_reports_summary(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let (total_orders, total_revenue): (i64, i64) = sqlx::query_as(
        "SELECT COUNT(*), CAST(COALESCE(SUM(total), 0) AS SIGNED) FROM orders WHERE status NOT IN ('cancelled', 'returned')",
    )
    .fetch_one(pool)
    .await
    .unwrap_or((0, 0));
    let series_rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT CAST(DATE(created_at) AS CHAR), CAST(COALESCE(SUM(total), 0) AS SIGNED), COUNT(*) \
         FROM orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) AND status NOT IN ('cancelled', 'returned') \
         GROUP BY DATE(created_at) ORDER BY DATE(created_at) ASC",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let sales_by_day: Vec<Value> = series_rows
        .into_iter()
        .map(|(date, sales, orders)| json!({ "date": date, "sales": sales, "orders": orders }))
        .collect();
    let area_rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT area, COUNT(*), CAST(COALESCE(SUM(total), 0) AS SIGNED) FROM orders WHERE status NOT IN ('cancelled', 'returned') GROUP BY area",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let by_area: Vec<Value> = area_rows
        .into_iter()
        .map(|(area, orders, revenue_bdt)| json!({ "area": area, "orders": orders, "revenue_bdt": revenue_bdt }))
        .collect();
    let prod_rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT COALESCE(NULLIF(oi.product_name, 'Khandani Item'), p.name, oi.product_name) AS pname, \
         CAST(COALESCE(SUM(oi.qty), 0) AS SIGNED) AS units, \
         CAST(COALESCE(SUM(oi.line_total_bdt), 0) AS SIGNED) AS rev \
         FROM order_items oi \
         JOIN orders o ON o.id = oi.order_id \
         LEFT JOIN product_variants pv ON pv.id = oi.variant_id \
         LEFT JOIN products p ON p.id = pv.product_id \
         WHERE o.status NOT IN ('cancelled', 'returned') \
         GROUP BY pname ORDER BY rev DESC LIMIT 20",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let by_product: Vec<Value> = prod_rows
        .into_iter()
        .map(|(name, units, revenue_bdt)| json!({ "name": name, "units": units, "revenue_bdt": revenue_bdt }))
        .collect();

    let courier_rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT courier, \
         CAST(SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS SIGNED), \
         CAST(SUM(CASE WHEN status = 'returned' THEN 1 ELSE 0 END) AS SIGNED) \
         FROM orders WHERE courier IS NOT NULL AND courier != '' GROUP BY courier",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let courier_success_rate: Vec<Value> = courier_rows
        .into_iter()
        .map(|(courier, delivered, returned)| {
            let denom = delivered + returned;
            let rate = if denom > 0 { ((delivered as f64 / denom as f64) * 100.0).round() as i64 } else { 0 };
            json!({ "courier": courier, "delivered": delivered, "returned": returned, "rate_pct": rate })
        })
        .collect();

    let (returned_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM orders WHERE status = 'returned'")
            .fetch_one(pool)
            .await
            .unwrap_or((0,));
    let return_rate_pct = if total_orders + returned_count > 0 {
        ((returned_count as f64 / (total_orders + returned_count) as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };

    Ok(Json(json!({
        "sales_by_day": sales_by_day,
        "by_product": by_product,
        "by_area": by_area,
        "return_rate_pct": return_rate_pct,
        "courier_success_rate": courier_success_rate,
        "total_revenue_bdt": total_revenue,
        "total_orders": total_orders
    })))
}

fn mask_secret(val: &str) -> String {
    let s = val.trim();
    if s.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = s.chars().collect();
    if chars.len() <= 4 {
        return "••••".to_string();
    }
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("••••{tail}")
}

fn is_masked_or_empty(val: &str) -> bool {
    let s = val.trim();
    s.is_empty() || s.contains('•') || s.contains('*')
}

async fn load_raw_integrations(pool: &sqlx::MySqlPool) -> Value {
    let row: Option<(String,)> =
        sqlx::query_as("SELECT CAST(value_json AS CHAR) FROM settings WHERE `key` = 'integrations_secrets' LIMIT 1")
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();
    if let Some((raw,)) = row {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            return v;
        }
    }
    json!({})
}

async fn save_raw_integrations(pool: &sqlx::MySqlPool, val: &Value) -> Result<(), (StatusCode, Json<Value>)> {
    let serialized = serde_json::to_string(val).unwrap_or_else(|_| "{}".to_string());
    sqlx::query(
        "INSERT INTO settings (`key`, value_json) VALUES ('integrations_secrets', ?) \
         ON DUPLICATE KEY UPDATE value_json = VALUES(value_json)",
    )
    .bind(&serialized)
    .execute(pool)
    .await
    .map_err(db_err)?;
    Ok(())
}

fn build_masked_integrations(raw: &Value) -> Value {
    let sf_key = raw.pointer("/courier/steadfast_api_key").and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| std::env::var("STEADFAST_API_KEY").unwrap_or_default());
    let sf_sec = raw.pointer("/courier/steadfast_secret_key").and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| std::env::var("STEADFAST_SECRET_KEY").unwrap_or_default());
    let sf_wh = raw.pointer("/courier/steadfast_webhook_token").and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| std::env::var("STEADFAST_WEBHOOK_TOKEN").unwrap_or_default());

    let p_id = raw.pointer("/courier/pathao_client_id").and_then(Value::as_str).unwrap_or("");
    let p_sec = raw.pointer("/courier/pathao_client_secret").and_then(Value::as_str).unwrap_or("");
    let p_wh = raw.pointer("/courier/pathao_webhook_secret").and_then(Value::as_str).unwrap_or("");
    let sms_key = raw.pointer("/sms/api_key").and_then(Value::as_str).unwrap_or("");
    let empty_meta = json!({ "status": "not_configured", "last_tested_at": null, "last_message": "" });
    let sf_meta = raw.pointer("/courier/steadfast_meta").cloned().unwrap_or_else(|| {
        if !sf_key.is_empty() && !sf_sec.is_empty() {
            json!({ "status": "configured", "last_tested_at": null, "last_message": "Keys saved — click Test to verify" })
        } else {
            empty_meta.clone()
        }
    });
    let p_meta = raw.pointer("/courier/pathao_meta").cloned().unwrap_or_else(|| empty_meta.clone());
    let sf_bal = raw.pointer("/courier/steadfast_balance_bdt").and_then(Value::as_f64).unwrap_or(0.0);
    let sf_enabled = raw.pointer("/courier/steadfast_enabled").and_then(Value::as_bool).unwrap_or(!sf_key.is_empty());

    let px_id = raw.pointer("/analytics/meta_pixel_id").and_then(Value::as_str).unwrap_or("").trim();
    let px_meta = if !px_id.is_empty() {
        json!({ "status": "connected", "last_tested_at": null, "last_message": "Pixel ID configured" })
    } else {
        empty_meta.clone()
    };
    let ga4_val = raw.pointer("/analytics/ga4_measurement_id").and_then(Value::as_str).unwrap_or("").trim();
    let ga4_meta = if !ga4_val.is_empty() {
        json!({ "status": "connected", "last_tested_at": null, "last_message": "GA4 ID configured" })
    } else {
        empty_meta.clone()
    };
    let gtm_val = raw.pointer("/analytics/gtm_container_id").and_then(Value::as_str).unwrap_or("").trim();
    let gtm_meta = if !gtm_val.is_empty() {
        json!({ "status": "connected", "last_tested_at": null, "last_message": "GTM ID configured" })
    } else {
        empty_meta.clone()
    };

    json!({
        "analytics": {
            "ga4_enabled": raw.pointer("/analytics/ga4_enabled").and_then(Value::as_bool).unwrap_or(false),
            "ga4_measurement_id": ga4_val,
            "ga4_meta": ga4_meta,
            "gtm_enabled": raw.pointer("/analytics/gtm_enabled").and_then(Value::as_bool).unwrap_or(false),
            "gtm_container_id": gtm_val,
            "gtm_meta": gtm_meta,
            "meta_pixel_enabled": raw.pointer("/analytics/meta_pixel_enabled").and_then(Value::as_bool).unwrap_or(false),
            "meta_pixel_id": px_id,
            "meta_pixel_meta": px_meta,
            "meta_capi_enabled": false, "meta_capi_token_masked": "", "meta_capi_test_code": "", "meta_capi_meta": empty_meta,
            "tiktok_pixel_enabled": false, "tiktok_pixel_id": "", "tiktok_pixel_meta": empty_meta,
            "gsc_verification": "", "clarity_id": "", "hotjar_id": "", "cookie_consent_enabled": false,
            "custom_head_script": "", "custom_body_script": ""
        },
        "courier": {
            "default_courier": raw.pointer("/courier/default_courier").and_then(Value::as_str).unwrap_or("steadfast"),
            "auto_confirm": raw.pointer("/courier/auto_confirm").and_then(Value::as_bool).unwrap_or(false),
            "steadfast_enabled": sf_enabled,
            "steadfast_api_key_masked": mask_secret(&sf_key),
            "steadfast_secret_masked": mask_secret(&sf_sec),
            "steadfast_webhook_url": "https://khandani.onrender.com/api/v1/webhooks/steadfast",
            "steadfast_webhook_token_masked": mask_secret(&sf_wh),
            "steadfast_cod_charge_pct": raw.pointer("/courier/steadfast_cod_charge_pct").and_then(Value::as_f64).unwrap_or(1.0),
            "steadfast_balance_bdt": sf_bal,
            "steadfast_meta": sf_meta,
            "pathao_enabled": raw.pointer("/courier/pathao_enabled").and_then(Value::as_bool).unwrap_or(false),
            "pathao_client_id_masked": mask_secret(p_id),
            "pathao_client_secret_masked": mask_secret(p_sec),
            "pathao_merchant_email": raw.pointer("/courier/pathao_merchant_email").and_then(Value::as_str).unwrap_or(""),
            "pathao_store_id": raw.pointer("/courier/pathao_store_id").and_then(Value::as_str).unwrap_or(""),
            "pathao_stores": [],
            "pathao_webhook_url": "https://khandani.onrender.com/api/v1/webhooks/pathao",
            "pathao_webhook_secret_masked": mask_secret(p_wh),
            "pathao_sandbox": raw.pointer("/courier/pathao_sandbox").and_then(Value::as_bool).unwrap_or(false),
            "pathao_cod_charge_pct": raw.pointer("/courier/pathao_cod_charge_pct").and_then(Value::as_f64).unwrap_or(1.0),
            "pathao_balance_bdt": raw.pointer("/courier/pathao_balance_bdt").and_then(Value::as_f64).unwrap_or(0.0),
            "pathao_meta": p_meta
        },
        "sms": {
            "enabled": raw.pointer("/sms/enabled").and_then(Value::as_bool).unwrap_or(false),
            "provider": raw.pointer("/sms/provider").and_then(Value::as_str).unwrap_or("bulksmsbd"),
            "api_url": raw.pointer("/sms/api_url").and_then(Value::as_str).unwrap_or(""),
            "api_key_masked": mask_secret(sms_key),
            "sender_id": raw.pointer("/sms/sender_id").and_then(Value::as_str).unwrap_or(""),
            "balance_bdt": null,
            "templates": { "confirmed": "", "shipped": "", "delivered": "", "cancelled": "" },
            "notifications": { "confirmed": false, "shipped": false, "delivered": false, "cancelled": false },
            "meta": empty_meta
        },
        "payments": {
            "cod_enabled": true, "advance_delivery_manual_enabled": false, "bkash_manual_number": "", "nagad_manual_number": "",
            "bkash_pgw_enabled": false, "bkash_pgw_sandbox": false, "bkash_app_key_masked": "", "bkash_app_secret_masked": "", "bkash_username": "", "bkash_password_masked": "", "bkash_meta": empty_meta,
            "nagad_enabled": false, "nagad_merchant_id": "", "nagad_public_key_masked": "", "nagad_private_key_masked": "", "nagad_meta": empty_meta,
            "sslcommerz_enabled": false, "sslcommerz_sandbox": false, "sslcommerz_store_id_masked": "", "sslcommerz_store_password_masked": "", "sslcommerz_meta": empty_meta
        },
        "marketing": {
            "facebook": "https://www.facebook.com/food.khandani",
            "messenger_enabled": false, "messenger_page_id": "",
            "whatsapp_number": "+880 18 9631 5082", "whatsapp_button_enabled": true, "call_button_enabled": true,
            "promo_bar": { "enabled": true, "text_bn": "", "text_en": "", "link": "/products" },
            "popup_offer": { "enabled": false, "image": "", "text": "", "link": "", "delay_seconds": 5, "once_per_session": true }
        },
        "seo": {
            "default_title_en": "Khandani Food — Pure Cold-Pressed Mustard Oil",
            "default_title_bn": "খানদানী ফুড — খাঁটি ঘানি ভাঙা সরিষার তেল",
            "default_description_en": "Cold-pressed mustard oil with nationwide Cash on Delivery across Bangladesh.",
            "default_description_bn": "ঐতিহ্যবাহী ঘানিতে ভাঙা খাঁটি সরিষার তেল — সারা দেশে ক্যাশ অন ডেলিভারি।",
            "og_image": "/images/og-khandani.jpg", "favicon": "/favicon.ico", "robots_txt": "",
            "sitemap_url": "https://khandanifood.bd/sitemap.xml", "canonical_domain": "https://khandanifood.bd"
        },
        "store": {
            "site_name": "Khandani Food", "site_name_bn": "খানদানী ফুড", "logo": "/images/khandani-logo.png", "favicon": "/favicon.ico",
            "phone": "+880 18 9631 5082", "whatsapp": "+880 18 9631 5082", "email": "info@khandanifood.bd",
            "address": "Dhaka, Bangladesh", "address_bn": "ঢাকা, বাংলাদেশ",
            "facebook": "https://www.facebook.com/food.khandani", "youtube": "", "instagram": "", "tiktok": "",
            "delivery_inside_dhaka_bdt": 70, "delivery_outside_dhaka_bdt": 125, "free_delivery_threshold_bdt": 3000,
            "delivery_eta_text": "ঢাকার ভিতরে ২৪ ঘণ্টা, ঢাকার পাশের এলাকায় ২৪–৪৮ ঘণ্টা, বাইরে ৪৮–৭২ ঘণ্টা",
            "min_order_amount_bdt": 0, "max_qty_per_item": 20, "order_note_required": false,
            "phone_otp_enabled": false, "maintenance_mode": false, "maintenance_message": "", "announcement_bar": ""
        }
    })
}

pub async fn get_integrations_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let raw = load_raw_integrations(pool).await;
    Ok(Json(build_masked_integrations(&raw)))
}

pub async fn patch_integrations_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(patch): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let mut current = load_raw_integrations(pool).await;
    if !current.is_object() {
        current = json!({});
    }
    if let (Some(dst), Some(src)) = (current.as_object_mut(), patch.as_object()) {
        for (section, sec_val) in src {
            if let Some(sec_obj) = sec_val.as_object() {
                let entry = dst.entry(section.clone()).or_insert_with(|| json!({}));
                if let Some(entry_obj) = entry.as_object_mut() {
                    for (k, v) in sec_obj {
                        // Ignore empty/masked secret writes so existing keys are preserved
                        if (k.contains("key") || k.contains("secret") || k.contains("token") || k.contains("password"))
                            && v.as_str().map(is_masked_or_empty).unwrap_or(false)
                        {
                            continue;
                        }
                        // Normalize *_masked field names submitted from UI forms into storage keys
                        let storage_k = k.trim_end_matches("_masked").to_string();
                        entry_obj.insert(storage_k, v.clone());
                    }
                }
            }
        }
    }
    save_raw_integrations(pool, &current).await?;
    write_audit(pool, &claims, "update", "settings/integrations", json!({})).await;
    Ok(Json(build_masked_integrations(&current)))
}

pub async fn test_integration(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(name): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let now = chrono::Utc::now().to_rfc3339();
    let provider = name.trim().to_lowercase();

    if provider == "steadfast" {
        let mut raw = load_raw_integrations(pool).await;
        let sf_key = raw.pointer("/courier/steadfast_api_key").and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| std::env::var("STEADFAST_API_KEY").unwrap_or_default());
        let sf_sec = raw.pointer("/courier/steadfast_secret_key").and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| std::env::var("STEADFAST_SECRET_KEY").unwrap_or_default());

        if sf_key.trim().is_empty() || sf_sec.trim().is_empty() {
            return Ok(Json(json!({
                "ok": false,
                "message": "Steadfast API Key ও Secret Key সেভ করা নেই। আগে Credentials সেভ করে আবার Test করুন।",
                "tested_at": now
            })));
        }

        let resp = state
            .http_client
            .get("https://portal.packzy.com/api/v1/get_balance")
            .header("Api-Key", sf_key.trim())
            .header("Secret-Key", sf_sec.trim())
            .timeout(std::time::Duration::from_secs(8))
            .send()
            .await;

        match resp {
            Ok(r) if r.status().is_success() => {
                let body: Value = r.json().await.unwrap_or_else(|_| json!({}));
                let bal = body.get("current_balance").and_then(Value::as_f64).unwrap_or(0.0);
                let msg = format!("Steadfast connected! Current balance: ৳{bal:.2}");
                if let Some(c) = raw.as_object_mut().and_then(|m| {
                    m.entry("courier").or_insert_with(|| json!({})).as_object_mut()
                }) {
                    c.insert("steadfast_balance_bdt".into(), json!(bal));
                    c.insert("steadfast_enabled".into(), json!(true));
                    c.insert("steadfast_meta".into(), json!({
                        "status": "connected",
                        "last_tested_at": now,
                        "last_message": msg
                    }));
                }
                let _ = save_raw_integrations(pool, &raw).await;
                Ok(Json(json!({
                    "ok": true,
                    "balance_bdt": bal,
                    "message": msg,
                    "tested_at": now
                })))
            }
            Ok(r) => {
                let code = r.status().as_u16();
                let msg = format!("Steadfast rejected the API credentials (HTTP {code}). Key ও Secret আবার চেক করুন।");
                Ok(Json(json!({ "ok": false, "message": msg, "tested_at": now })))
            }
            Err(e) => {
                let msg = format!("Could not reach Steadfast API: {e}");
                Ok(Json(json!({ "ok": false, "message": msg, "tested_at": now })))
            }
        }
    } else if provider == "pathao" {
        let raw = load_raw_integrations(pool).await;
        let cid = raw.pointer("/courier/pathao_client_id").and_then(Value::as_str).unwrap_or("");
        let csec = raw.pointer("/courier/pathao_client_secret").and_then(Value::as_str).unwrap_or("");
        if cid.is_empty() || csec.is_empty() {
            return Ok(Json(json!({
                "ok": false,
                "message": "Pathao Client ID ও Client Secret সেভ করা নেই। আগে সেভ করুন।",
                "tested_at": now
            })));
        }
        Ok(Json(json!({
            "ok": true,
            "message": "Pathao credentials saved and ready.",
            "tested_at": now
        })))
    } else {
        let raw = load_raw_integrations(pool).await;
        let check = |ptr: &str, label: &str, prefix: Option<&str>| {
            let v = raw.pointer(ptr).and_then(Value::as_str).unwrap_or("").trim();
            if v.is_empty() {
                (false, format!("{label} সেভ করা নেই। আগে সেভ করে Test করুন।"))
            } else if let Some(pfx) = prefix {
                if !v.starts_with(pfx) {
                    (false, format!("{label} format ভুল ({pfx}... হওয়া উচিত)।"))
                } else {
                    (true, format!("{label} configured and ready."))
                }
            } else {
                (true, format!("{label} configured and ready."))
            }
        };
        let (ok, message) = match provider.as_str() {
            "gtm" => check("/analytics/gtm_container_id", "GTM Container ID", Some("GTM-")),
            "ga4" => check("/analytics/ga4_measurement_id", "GA4 Measurement ID", Some("G-")),
            "meta_pixel" => check("/analytics/meta_pixel_id", "Meta Pixel ID", None),
            "meta_capi" => check("/analytics/meta_capi_token", "Meta CAPI Token", None),
            "tiktok_pixel" => check("/analytics/tiktok_pixel_id", "TikTok Pixel ID", None),
            "sms" => check("/sms/api_key", "SMS API Key", None),
            "bkash" => check("/payments/bkash_app_key", "bKash App Key", None),
            "nagad" => check("/payments/nagad_merchant_id", "Nagad Merchant ID", None),
            "sslcommerz" => check("/payments/sslcommerz_store_id", "SSLCommerz Store ID", None),
            _ => (false, format!("Provider '{provider}' is not configured yet.")),
        };
        Ok(Json(json!({ "ok": ok, "message": message, "tested_at": now })))
    }
}

pub async fn regenerate_webhook_token(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(provider): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let new_token = format!("wh_{}", Uuid::new_v4().to_string().replace('-', ""));
    let masked = mask_secret(&new_token);
    let mut raw = load_raw_integrations(pool).await;
    if let Some(c) = raw.as_object_mut().and_then(|m| {
        m.entry("courier").or_insert_with(|| json!({})).as_object_mut()
    }) {
        if provider == "pathao" {
            c.insert("pathao_webhook_secret".into(), json!(new_token));
        } else {
            c.insert("steadfast_webhook_token".into(), json!(new_token));
        }
    }
    save_raw_integrations(pool, &raw).await?;
    write_audit(pool, &claims, "regenerate_token", &format!("integrations/{provider}"), json!({})).await;
    Ok(Json(json!({ "masked": masked })))
}

#[derive(Deserialize, Default)]
pub struct CustomersQuery {
    pub search: Option<String>,
    pub filter: Option<String>,
    pub area: Option<String>,
    pub date_from: Option<String>,
    pub date_to: Option<String>,
    pub sort: Option<String>,
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub scope: Option<String>,
}

#[derive(sqlx::FromRow)]
struct CustomerListRow {
    id: String,
    name: String,
    phone: String,
    email: Option<String>,
    address: String,
    area: String,
    notes: Option<String>,
    tags: Option<String>,
    is_blacklisted: bool,
    deleted_at: Option<String>,
    total_orders: i64,
    active_order_count: i64,
    delivered_count: i64,
    returned_count: i64,
    cancelled_count: i64,
    delivered_spent_bdt: i64,
    active_spent_bdt: i64,
    last_order_at: Option<String>,
}

fn normalize_bd_phone(raw: &str) -> String {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() >= 11 {
        let tail = &digits[digits.len() - 11..];
        if tail.starts_with("01") {
            return tail.to_string();
        }
    }
    raw.trim().to_string()
}

fn customer_base_cte() -> &'static str {
    "WITH agg AS ( \
        SELECT phone, \
               COUNT(*) AS total_orders, \
               COUNT(CASE WHEN status NOT IN ('cancelled','returned') THEN 1 END) AS active_order_count, \
               COUNT(CASE WHEN status = 'delivered' THEN 1 END) AS delivered_count, \
               COUNT(CASE WHEN status = 'returned' THEN 1 END) AS returned_count, \
               COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled_count, \
               CAST(COALESCE(SUM(CASE WHEN status = 'delivered' THEN total ELSE 0 END), 0) AS SIGNED) AS delivered_spent_bdt, \
               CAST(COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','returned') THEN total ELSE 0 END), 0) AS SIGNED) AS active_spent_bdt, \
               MAX(created_at) AS last_order_at \
        FROM orders GROUP BY phone \
     ), latest AS ( \
        SELECT phone, customer_name, address, area \
        FROM ( \
            SELECT phone, customer_name, address, area, \
                   ROW_NUMBER() OVER (PARTITION BY phone ORDER BY created_at DESC, id DESC) AS rn \
            FROM orders \
        ) t WHERE t.rn = 1 \
     ) "
}

fn push_customer_filters<'a>(qb: &mut sqlx::QueryBuilder<'a, sqlx::MySql>, q: &'a CustomersQuery) {
    let filter = q
        .filter
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .unwrap_or_else(|| "all".to_string());
    let area = q
        .area
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty() && s != "all");
    let search = q
        .search
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());
    let date_from = q.date_from.as_deref().map(str::trim).filter(|s| s.len() >= 10);
    let date_to = q.date_to.as_deref().map(str::trim).filter(|s| s.len() >= 10);

    if filter == "deleted" {
        qb.push(" WHERE c.deleted_at IS NOT NULL");
    } else {
        qb.push(" WHERE c.deleted_at IS NULL");
    }

    match filter.as_str() {
        "blacklisted" => {
            qb.push(" AND c.is_blacklisted = TRUE");
        }
        "returning" => {
            qb.push(" AND COALESCE(a.total_orders, 0) >= 2");
        }
        "has_returns" => {
            qb.push(" AND COALESCE(a.returned_count, 0) > 0");
        }
        "has_cancelled" => {
            qb.push(" AND COALESCE(a.cancelled_count, 0) > 0");
        }
        _ => {}
    }

    if let Some(ar) = area {
        qb.push(" AND COALESCE(NULLIF(c.area, ''), l.area, 'outside_dhaka') = ")
            .push_bind(ar);
    }
    if let Some(term) = search {
        let pat = format!("%{}%", term);
        qb.push(" AND (LOWER(COALESCE(NULLIF(c.name, ''), l.customer_name, '')) LIKE ")
            .push_bind(pat.clone())
            .push(" OR c.phone LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(COALESCE(c.email, '')) LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(COALESCE(NULLIF(c.address, ''), l.address, '')) LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(COALESCE(c.tags, '')) LIKE ")
            .push_bind(pat)
            .push(")");
    }
    if let Some(df) = date_from {
        qb.push(" AND DATE(COALESCE(a.last_order_at, c.created_at)) >= ")
            .push_bind(df[..10].to_string());
    }
    if let Some(dt) = date_to {
        qb.push(" AND DATE(COALESCE(a.last_order_at, c.created_at)) <= ")
            .push_bind(dt[..10].to_string());
    }
}

fn customer_sort_sql(sort: Option<&str>) -> &'static str {
    match sort.unwrap_or("last_order_desc") {
        "last_order_asc" => " ORDER BY COALESCE(a.last_order_at, c.created_at) ASC",
        "spent_desc" => " ORDER BY COALESCE(a.delivered_spent_bdt, 0) DESC, COALESCE(a.last_order_at, c.created_at) DESC",
        "spent_asc" => " ORDER BY COALESCE(a.delivered_spent_bdt, 0) ASC, COALESCE(a.last_order_at, c.created_at) DESC",
        "orders_desc" => " ORDER BY COALESCE(a.total_orders, 0) DESC, COALESCE(a.last_order_at, c.created_at) DESC",
        "returns_desc" => " ORDER BY COALESCE(a.returned_count, 0) DESC, COALESCE(a.cancelled_count, 0) DESC",
        "name_asc" => " ORDER BY COALESCE(NULLIF(c.name, ''), l.customer_name, c.phone) ASC",
        _ => " ORDER BY COALESCE(a.last_order_at, c.created_at) DESC",
    }
}

fn customer_row_to_json(r: CustomerListRow) -> Value {
    let iso_last = r.last_order_at.map(|s| s.replace(' ', "T") + "Z");
    let iso_del = r.deleted_at.map(|s| s.replace(' ', "T") + "Z");
    json!({
        "id": r.id,
        "name": r.name,
        "phone": r.phone,
        "email": r.email.unwrap_or_default(),
        "address": r.address,
        "area": r.area,
        "notes": r.notes.unwrap_or_default(),
        "tags": r.tags.unwrap_or_default(),
        "order_count": r.active_order_count,
        "active_order_count": r.active_order_count,
        "total_orders": r.total_orders,
        "delivered_count": r.delivered_count,
        "return_count": r.returned_count,
        "returned_count": r.returned_count,
        "cancelled_count": r.cancelled_count,
        "total_spent_bdt": r.delivered_spent_bdt,
        "delivered_spent_bdt": r.delivered_spent_bdt,
        "active_spent_bdt": r.active_spent_bdt,
        "blacklisted": r.is_blacklisted,
        "deleted_at": iso_del,
        "last_order_at": iso_last.unwrap_or_default(),
    })
}

async fn ensure_missing_customers_synced(pool: &MySqlPool) {
    let _ = sqlx::query(
        "INSERT IGNORE INTO customers (id, phone, name, address, area, created_at) \
         SELECT CONCAT('cust-', SUBSTRING(SHA2(o.phone, 256), 1, 16)), o.phone, o.customer_name, o.address, o.area, o.created_at \
         FROM ( \
           SELECT phone, customer_name, address, area, created_at, \
                  ROW_NUMBER() OVER (PARTITION BY phone ORDER BY created_at DESC, id DESC) AS rn \
           FROM orders WHERE phone IS NOT NULL AND phone != '' \
         ) o \
         LEFT JOIN customers c ON c.phone = o.phone \
         WHERE o.rn = 1 AND c.id IS NULL",
    )
    .execute(pool)
    .await;
}

pub async fn get_customers(
    headers: HeaderMap,
    State(state): State<AppState>,
    axum::extract::Query(q): axum::extract::Query<CustomersQuery>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    ensure_missing_customers_synced(pool).await;

    let per_page = match q.per_page.unwrap_or(20) {
        10 => 10i64,
        20 => 20i64,
        50 => 50i64,
        100 => 100i64,
        n => n.clamp(1, 100),
    };
    let page = q.page.unwrap_or(1).max(1);
    let offset = (page - 1) * per_page;

    let mut count_qb = sqlx::QueryBuilder::new(customer_base_cte());
    count_qb.push(
        "SELECT COUNT(*) FROM customers c \
         LEFT JOIN agg a ON a.phone = c.phone \
         LEFT JOIN latest l ON l.phone = c.phone",
    );
    push_customer_filters(&mut count_qb, &q);
    let (total,): (i64,) = count_qb.build_query_as().fetch_one(pool).await.map_err(db_err)?;

    let mut data_qb = sqlx::QueryBuilder::new(customer_base_cte());
    data_qb.push(
        "SELECT c.id, \
         COALESCE(NULLIF(c.name, ''), l.customer_name, c.phone) AS name, \
         c.phone, c.email, \
         COALESCE(NULLIF(c.address, ''), l.address, '') AS address, \
         COALESCE(NULLIF(c.area, ''), l.area, 'outside_dhaka') AS area, \
         c.notes, c.tags, c.is_blacklisted, \
         CAST(c.deleted_at AS CHAR) AS deleted_at, \
         COALESCE(a.total_orders, 0) AS total_orders, \
         COALESCE(a.active_order_count, 0) AS active_order_count, \
         COALESCE(a.delivered_count, 0) AS delivered_count, \
         COALESCE(a.returned_count, 0) AS returned_count, \
         COALESCE(a.cancelled_count, 0) AS cancelled_count, \
         COALESCE(a.delivered_spent_bdt, 0) AS delivered_spent_bdt, \
         COALESCE(a.active_spent_bdt, 0) AS active_spent_bdt, \
         CAST(a.last_order_at AS CHAR) AS last_order_at \
         FROM customers c \
         LEFT JOIN agg a ON a.phone = c.phone \
         LEFT JOIN latest l ON l.phone = c.phone",
    );
    push_customer_filters(&mut data_qb, &q);
    data_qb.push(customer_sort_sql(q.sort.as_deref()));
    data_qb.push(" LIMIT ").push_bind(per_page).push(" OFFSET ").push_bind(offset);

    let rows: Vec<CustomerListRow> = data_qb.build_query_as().fetch_all(pool).await.map_err(db_err)?;
    let items: Vec<Value> = rows.into_iter().map(customer_row_to_json).collect();
    let total_pages = if total == 0 {
        1
    } else {
        (total + per_page - 1) / per_page
    };

    Ok(Json(json!({
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": total_pages,
    })))
}

pub async fn export_customers_csv(
    headers: HeaderMap,
    State(state): State<AppState>,
    axum::extract::Query(q): axum::extract::Query<CustomersQuery>,
) -> Result<axum::response::Response, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let is_all = q.scope.as_deref() == Some("all");

    let mut data_qb = sqlx::QueryBuilder::new(customer_base_cte());
    data_qb.push(
        "SELECT c.id, \
         COALESCE(NULLIF(c.name, ''), l.customer_name, c.phone) AS name, \
         c.phone, c.email, \
         COALESCE(NULLIF(c.address, ''), l.address, '') AS address, \
         COALESCE(NULLIF(c.area, ''), l.area, 'outside_dhaka') AS area, \
         c.notes, c.tags, c.is_blacklisted, \
         CAST(c.deleted_at AS CHAR) AS deleted_at, \
         COALESCE(a.total_orders, 0) AS total_orders, \
         COALESCE(a.active_order_count, 0) AS active_order_count, \
         COALESCE(a.delivered_count, 0) AS delivered_count, \
         COALESCE(a.returned_count, 0) AS returned_count, \
         COALESCE(a.cancelled_count, 0) AS cancelled_count, \
         COALESCE(a.delivered_spent_bdt, 0) AS delivered_spent_bdt, \
         COALESCE(a.active_spent_bdt, 0) AS active_spent_bdt, \
         CAST(a.last_order_at AS CHAR) AS last_order_at \
         FROM customers c \
         LEFT JOIN agg a ON a.phone = c.phone \
         LEFT JOIN latest l ON l.phone = c.phone",
    );
    if is_all {
        data_qb.push(" WHERE c.deleted_at IS NULL");
    } else {
        push_customer_filters(&mut data_qb, &q);
    }
    data_qb.push(customer_sort_sql(q.sort.as_deref()));
    data_qb.push(" LIMIT 10000");

    let rows: Vec<CustomerListRow> = data_qb.build_query_as().fetch_all(pool).await.map_err(db_err)?;

    let mut out = String::from(
        "name,phone,email,address,area,tags,blacklisted,total_orders,active_orders,delivered_orders,returned_orders,cancelled_orders,delivered_spent_bdt,active_spent_bdt,last_order_at\n",
    );
    for r in rows {
        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}\n",
            csv_esc(&r.name),
            csv_esc(&r.phone),
            csv_esc(r.email.as_deref().unwrap_or("")),
            csv_esc(&r.address),
            csv_esc(&r.area),
            csv_esc(r.tags.as_deref().unwrap_or("")),
            if r.is_blacklisted { "yes" } else { "no" },
            r.total_orders,
            r.active_order_count,
            r.delivered_count,
            r.returned_count,
            r.cancelled_count,
            r.delivered_spent_bdt,
            r.active_spent_bdt,
            csv_esc(r.last_order_at.as_deref().unwrap_or("")),
        ));
    }

    let filename = if is_all {
        "khandani-customers-all.csv"
    } else {
        "khandani-customers-filtered.csv"
    };
    Ok(axum::response::Response::builder()
        .status(StatusCode::OK)
        .header("content-type", "text/csv; charset=utf-8")
        .header("content-disposition", format!("attachment; filename=\"{}\"", filename))
        .body(axum::body::Body::from(out))
        .unwrap())
}

pub async fn get_customer_by_id(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    ensure_missing_customers_synced(pool).await;

    let mut qb = sqlx::QueryBuilder::new(customer_base_cte());
    qb.push(
        "SELECT c.id, \
         COALESCE(NULLIF(c.name, ''), l.customer_name, c.phone) AS name, \
         c.phone, c.email, \
         COALESCE(NULLIF(c.address, ''), l.address, '') AS address, \
         COALESCE(NULLIF(c.area, ''), l.area, 'outside_dhaka') AS area, \
         c.notes, c.tags, c.is_blacklisted, \
         CAST(c.deleted_at AS CHAR) AS deleted_at, \
         COALESCE(a.total_orders, 0) AS total_orders, \
         COALESCE(a.active_order_count, 0) AS active_order_count, \
         COALESCE(a.delivered_count, 0) AS delivered_count, \
         COALESCE(a.returned_count, 0) AS returned_count, \
         COALESCE(a.cancelled_count, 0) AS cancelled_count, \
         COALESCE(a.delivered_spent_bdt, 0) AS delivered_spent_bdt, \
         COALESCE(a.active_spent_bdt, 0) AS active_spent_bdt, \
         CAST(a.last_order_at AS CHAR) AS last_order_at \
         FROM customers c \
         LEFT JOIN agg a ON a.phone = c.phone \
         LEFT JOIN latest l ON l.phone = c.phone \
         WHERE c.id = ",
    );
    qb.push_bind(&id);
    qb.push(" OR c.phone = ").push_bind(&id).push(" LIMIT 1");

    let row: Option<CustomerListRow> = qb.build_query_as().fetch_optional(pool).await.map_err(db_err)?;
    let Some(cust) = row else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Customer not found" } })),
        ));
    };

    let phone = cust.phone.clone();
    let cust_id = cust.id.clone();

    let order_rows = sqlx::query_as::<_, (String, String, String, String, String, i32, i32, i32, String)>(
        "SELECT id, order_number, status, address, area, subtotal, delivery_charge, total, CAST(created_at AS CHAR) \
         FROM orders WHERE phone = ? ORDER BY created_at DESC LIMIT 200",
    )
    .bind(&phone)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let mut addr_map: std::collections::HashMap<String, (String, String, i64)> =
        std::collections::HashMap::new();
    let mut orders_json = Vec::with_capacity(order_rows.len());
    for (oid, order_number, status, address, area, subtotal, delivery_charge, total, created_at) in order_rows {
        let iso = created_at.replace(' ', "T") + "Z";
        if !address.trim().is_empty() {
            let entry = addr_map.entry(address.trim().to_string()).or_insert((area.clone(), iso.clone(), 0));
            entry.2 += 1;
        }
        orders_json.push(json!({
            "id": oid,
            "order_number": order_number,
            "status": status,
            "address": address,
            "area": area,
            "subtotal": subtotal,
            "delivery_charge": delivery_charge,
            "total": total,
            "created_at": iso,
        }));
    }
    if !cust.address.trim().is_empty() && !addr_map.contains_key(cust.address.trim()) {
        addr_map.insert(cust.address.trim().to_string(), (cust.area.clone(), String::new(), 0));
    }
    let addresses_json: Vec<Value> = addr_map
        .into_iter()
        .map(|(address, (area, last_used_at, count))| {
            json!({ "address": address, "area": area, "last_used_at": last_used_at, "count": count })
        })
        .collect();

    let review_rows = sqlx::query_as::<_, (String, String, Option<String>, i32, String, String, Option<String>, bool, String)>(
        "SELECT r.id, r.product_id, p.name, r.rating, r.comment, r.status, r.owner_reply, r.verified_buyer, CAST(r.created_at AS CHAR) \
         FROM reviews r LEFT JOIN products p ON p.id = r.product_id \
         WHERE r.phone = ? ORDER BY r.created_at DESC LIMIT 100",
    )
    .bind(&phone)
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let reviews_json: Vec<Value> = review_rows
        .into_iter()
        .map(|(rid, pid, pname, rating, comment, status, reply, verified, created_at)| {
            json!({
                "id": rid,
                "product_id": pid,
                "product_name": pname.unwrap_or_else(|| "Product".to_string()),
                "rating": rating,
                "comment": comment,
                "status": status,
                "owner_reply": reply,
                "verified_buyer": verified,
                "created_at": created_at.replace(' ', "T") + "Z",
            })
        })
        .collect();

    // Detect duplicate customer rows sharing the last 10 digits of phone
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    let mut duplicates_json: Vec<Value> = Vec::new();
    if digits.len() >= 10 {
        let tail = &digits[digits.len() - 10..];
        let pat = format!("%{}", tail);
        let dup_rows = sqlx::query_as::<_, (String, String, String)>(
            "SELECT id, name, phone FROM customers WHERE id != ? AND deleted_at IS NULL AND phone LIKE ? LIMIT 10",
        )
        .bind(&cust_id)
        .bind(pat)
        .fetch_all(pool)
        .await
        .unwrap_or_default();
        for (did, dname, dphone) in dup_rows {
            duplicates_json.push(json!({ "id": did, "name": dname, "phone": dphone }));
        }
    }

    Ok(Json(json!({
        "customer": customer_row_to_json(cust),
        "orders": orders_json,
        "addresses": addresses_json,
        "reviews": reviews_json,
        "duplicates": duplicates_json,
    })))
}

#[derive(Deserialize)]
pub struct UpdateCustomerRequest {
    pub name: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub address: Option<String>,
    pub area: Option<String>,
    pub notes: Option<String>,
    pub tags: Option<String>,
    pub is_blacklisted: Option<bool>,
}

pub async fn update_customer(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<UpdateCustomerRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let existing = sqlx::query_as::<_, (String, String, String)>(
        "SELECT id, name, phone FROM customers WHERE id = ? OR phone = ? LIMIT 1",
    )
    .bind(&id)
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((cid, old_name, old_phone)) = existing else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Customer not found" } })),
        ));
    };

    let new_phone = if let Some(ref p) = body.phone {
        let norm = normalize_bd_phone(p);
        if norm.is_empty() {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": { "code": "INVALID_PHONE", "message": "Phone number cannot be empty" } })),
            ));
        }
        let conflict: Option<(String,)> = sqlx::query_as(
            "SELECT id FROM customers WHERE phone = ? AND id != ? LIMIT 1",
        )
        .bind(&norm)
        .bind(&cid)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;
        if conflict.is_some() {
            return Err((
                StatusCode::CONFLICT,
                Json(json!({ "error": { "code": "PHONE_EXISTS", "message": "Another customer already uses this phone number. Use Merge instead." } })),
            ));
        }
        Some(norm)
    } else {
        None
    };

    let mut qb = sqlx::QueryBuilder::new("UPDATE customers SET updated_at = NOW()");
    if let Some(ref name) = body.name {
        let trimmed = name.trim();
        if !trimmed.is_empty() {
            qb.push(", name = ").push_bind(trimmed.to_string());
        }
    }
    if let Some(ref p) = new_phone {
        qb.push(", phone = ").push_bind(p.clone());
    }
    if let Some(ref email) = body.email {
        let v = email.trim();
        if v.is_empty() {
            qb.push(", email = NULL");
        } else {
            qb.push(", email = ").push_bind(v.to_string());
        }
    }
    if let Some(ref address) = body.address {
        qb.push(", address = ").push_bind(address.trim().to_string());
    }
    if let Some(ref area) = body.area {
        qb.push(", area = ").push_bind(area.trim().to_string());
    }
    if let Some(ref notes) = body.notes {
        qb.push(", notes = ").push_bind(notes.trim().to_string());
    }
    if let Some(ref tags) = body.tags {
        qb.push(", tags = ").push_bind(tags.trim().to_string());
    }
    if let Some(bl) = body.is_blacklisted {
        qb.push(", is_blacklisted = ").push_bind(bl);
    }
    qb.push(" WHERE id = ").push_bind(&cid);
    qb.build().execute(pool).await.map_err(db_err)?;

    // Keep orders linked if phone changed
    if let Some(ref p) = new_phone {
        if *p != old_phone {
            let _ = sqlx::query("UPDATE orders SET phone = ?, customer_id = ? WHERE phone = ?")
                .bind(p)
                .bind(&cid)
                .bind(&old_phone)
                .execute(pool)
                .await;
            let _ = sqlx::query("UPDATE reviews SET phone = ? WHERE phone = ?")
                .bind(p)
                .bind(&old_phone)
                .execute(pool)
                .await;
        }
    }

    write_audit(
        pool,
        &claims,
        "update_customer",
        &format!("customers/{cid}"),
        json!({ "old_name": old_name, "old_phone": old_phone, "new_name": body.name, "new_phone": new_phone }),
    )
    .await;

    Ok(Json(json!({ "updated": true, "id": cid })))
}

pub async fn delete_customer(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let existing = sqlx::query_as::<_, (String, String, String)>(
        "SELECT id, name, phone FROM customers WHERE id = ? OR phone = ? LIMIT 1",
    )
    .bind(&id)
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((cid, name, phone)) = existing else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Customer not found" } })),
        ));
    };

    let (order_count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM orders WHERE phone = ?")
        .bind(&phone)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;

    let mode = if order_count > 0 {
        sqlx::query("UPDATE customers SET deleted_at = NOW(), updated_at = NOW() WHERE id = ?")
            .bind(&cid)
            .execute(pool)
            .await
            .map_err(db_err)?;
        "soft_deleted"
    } else {
        sqlx::query("DELETE FROM customers WHERE id = ?")
            .bind(&cid)
            .execute(pool)
            .await
            .map_err(db_err)?;
        "hard_deleted"
    };

    write_audit(
        pool,
        &claims,
        "delete_customer",
        &format!("customers/{cid}"),
        json!({ "name": name, "phone": phone, "mode": mode, "order_count": order_count }),
    )
    .await;

    Ok(Json(json!({ "deleted": true, "mode": mode, "order_count": order_count })))
}

pub async fn restore_customer(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let res = sqlx::query("UPDATE customers SET deleted_at = NULL, updated_at = NOW() WHERE id = ? OR phone = ?")
        .bind(&id)
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;

    if res.rows_affected() == 0 {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Customer not found" } })),
        ));
    }

    write_audit(pool, &claims, "restore_customer", &format!("customers/{id}"), json!({})).await;
    Ok(Json(json!({ "restored": true })))
}

#[derive(Deserialize)]
pub struct MergeCustomersRequest {
    pub primary_id: String,
    pub duplicate_ids: Vec<String>,
}

pub async fn merge_customers(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<MergeCustomersRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    if body.duplicate_ids.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "BAD_REQUEST", "message": "No duplicates specified" } })),
        ));
    }

    let mut tx = pool.begin().await.map_err(db_err)?;

    let primary = sqlx::query_as::<_, (String, String, Option<String>, Option<String>, bool)>(
        "SELECT id, phone, notes, tags, is_blacklisted FROM customers WHERE id = ? FOR UPDATE",
    )
    .bind(&body.primary_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;

    let Some((pid, primary_phone, mut notes_acc, mut tags_acc, mut is_bl)) = primary else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Primary customer not found" } })),
        ));
    };

    let mut merged_count = 0i64;
    for dup_id in &body.duplicate_ids {
        if dup_id == &pid {
            continue;
        }
        let dup = sqlx::query_as::<_, (String, String, Option<String>, Option<String>, bool)>(
            "SELECT id, phone, notes, tags, is_blacklisted FROM customers WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
        )
        .bind(dup_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;

        let Some((did, dup_phone, dnotes, dtags, dbl)) = dup else {
            continue;
        };

        sqlx::query("UPDATE orders SET customer_id = ?, phone = ? WHERE customer_id = ? OR phone = ?")
            .bind(&pid)
            .bind(&primary_phone)
            .bind(&did)
            .bind(&dup_phone)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;

        sqlx::query("UPDATE reviews SET phone = ? WHERE phone = ?")
            .bind(&primary_phone)
            .bind(&dup_phone)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;

        if let Some(dn) = dnotes.filter(|s| !s.trim().is_empty()) {
            let cur = notes_acc.unwrap_or_default();
            notes_acc = Some(if cur.trim().is_empty() { dn } else { format!("{cur}\n{dn}") });
        }
        if let Some(dt) = dtags.filter(|s| !s.trim().is_empty()) {
            let cur = tags_acc.unwrap_or_default();
            let mut set: Vec<String> = cur
                .split(',')
                .chain(dt.split(','))
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
            set.sort();
            set.dedup();
            tags_acc = Some(set.join(", "));
        }
        is_bl = is_bl || dbl;

        sqlx::query("UPDATE customers SET deleted_at = NOW(), updated_at = NOW() WHERE id = ?")
            .bind(&did)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;

        merged_count += 1;
    }

    sqlx::query("UPDATE customers SET notes = ?, tags = ?, is_blacklisted = ?, updated_at = NOW() WHERE id = ?")
        .bind(notes_acc)
        .bind(tags_acc)
        .bind(is_bl)
        .bind(&pid)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;

    tx.commit().await.map_err(db_err)?;

    write_audit(
        pool,
        &claims,
        "merge_customers",
        &format!("customers/{pid}"),
        json!({ "merged_ids": body.duplicate_ids, "merged_count": merged_count }),
    )
    .await;

    Ok(Json(json!({ "merged_count": merged_count, "primary_id": pid })))
}

// ---------------------------------------------------------------------------
// Media Library (Backblaze B2 Native API + Zero-Egress TiDB Metadata)
// ---------------------------------------------------------------------------

pub async fn list_media(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, i64, Option<i32>, Option<i32>, String, Option<String>, String)>(
        "SELECT id, filename, url, size_bytes, width, height, mime_type, alt, CAST(created_at AS CHAR) FROM media ORDER BY created_at DESC LIMIT 200",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, filename, url, size_bytes, width, height, mime_type, alt, uploaded_at)| {
            json!({
                "id": id,
                "filename": filename,
                "url": url,
                "size_bytes": size_bytes,
                "width": width,
                "height": height,
                "mime_type": mime_type,
                "alt": alt.unwrap_or_default(),
                "used_in": [],
                "uploaded_at": uploaded_at
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(serde::Deserialize)]
pub struct UploadMediaRequest {
    pub filename: String,
    pub content_base64: String,
    pub alt: Option<String>,
    pub width: Option<i32>,
    pub height: Option<i32>,
}

pub async fn upload_media(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<UploadMediaRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    use base64::{engine::general_purpose::STANDARD as B64, Engine};
    let clean_b64 = body
        .content_base64
        .split(',')
        .last()
        .unwrap_or(&body.content_base64);
    let bytes = B64.decode(clean_b64).map_err(|_| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid base64 image payload" })),
        )
    })?;
    let mime = crate::services::media::validate_image_magic(&bytes).ok_or_else(|| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Unsupported file type or exceeds 10 MB limit" })),
        )
    })?;
    let safe_name = body
        .filename
        .trim()
        .replace("..", "")
        .replace(['/', '\\'], "_");
    let size_bytes = bytes.len() as i64;

    // Dedupe by filename + byte size before hitting B2
    if let Ok(Some((id, filename, url, existing_size))) = sqlx::query_as::<_, (String, String, String, i64)>(
        "SELECT id, filename, url, size_bytes FROM media WHERE filename = ? AND size_bytes = ? LIMIT 1",
    )
    .bind(&safe_name)
    .bind(size_bytes)
    .fetch_optional(pool)
    .await
    {
        return Ok(Json(json!({
            "id": id,
            "filename": filename,
            "url": url,
            "size_bytes": existing_size,
            "mime_type": mime,
            "deduped": true
        })));
    }

    let remote_path = format!("images/{safe_name}");
    let auth = crate::services::media::b2_authorize(
        &state.http_client,
        &state.config.b2_key_id,
        &state.config.b2_application_key,
        &state.config.b2_bucket_id,
    )
    .await
    .map_err(|e| (StatusCode::BAD_GATEWAY, Json(json!({ "error": e }))))?;

    crate::services::media::b2_upload_bytes(&state.http_client, &auth, &remote_path, mime, bytes)
        .await
        .map_err(|e| (StatusCode::BAD_GATEWAY, Json(json!({ "error": e }))))?;

    let id = format!("media-{}", uuid::Uuid::new_v4().simple());
    let cdn_base = state.config.b2_public_cdn_base.trim().trim_end_matches('/');
    let cdn_origin = if cdn_base.is_empty()
        || cdn_base.contains("backblazeb2.com")
        || cdn_base.contains("r2.dev")
        || cdn_base.contains("api.khandanifood")
        || cdn_base.contains("localhost")
        || cdn_base.contains("127.0.0.1")
    {
        "https://cdn.khandanifood.bd"
    } else {
        cdn_base
    };
    let public_url = format!("{cdn_origin}/api/v1/media/{safe_name}");
    sqlx::query(
        "INSERT INTO media (id, filename, url, size_bytes, width, height, mime_type, alt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&safe_name)
    .bind(&public_url)
    .bind(size_bytes)
    .bind(body.width)
    .bind(body.height)
    .bind(mime)
    .bind(body.alt.unwrap_or_default())
    .execute(pool)
    .await
    .map_err(db_err)?;

    write_audit(pool, &claims, "media.upload", &safe_name, json!({ "size_bytes": size_bytes })).await;
    Ok(Json(json!({
        "id": id,
        "filename": safe_name,
        "url": public_url,
        "size_bytes": size_bytes,
        "mime_type": mime,
        "deduped": false
    })))
}

pub async fn preview_media(
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let (filename,): (String,) = sqlx::query_as("SELECT filename FROM media WHERE id = ? LIMIT 1")
        .bind(&id)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(json!({ "error": "Media not found" }))))?;

    let auth = crate::services::media::b2_authorize(
        &state.http_client,
        &state.config.b2_key_id,
        &state.config.b2_application_key,
        &state.config.b2_bucket_id,
    )
    .await
    .map_err(|e| (StatusCode::BAD_GATEWAY, Json(json!({ "error": e }))))?;

    let remote_path = format!("images/{filename}");
    let signed_url = crate::services::media::b2_signed_preview_url(
        &state.http_client,
        &auth,
        &state.config.b2_bucket,
        &remote_path,
        3600,
    )
    .await
    .map_err(|e| (StatusCode::BAD_GATEWAY, Json(json!({ "error": e }))))?;

    Ok(Json(json!({ "id": id, "filename": filename, "preview_url": signed_url, "expires_in": 3600 })))
}

#[derive(serde::Deserialize)]
pub struct PatchMediaAltRequest {
    pub alt: String,
}

pub async fn patch_media(
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    State(state): State<AppState>,
    Json(body): Json<PatchMediaAltRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query("UPDATE media SET alt = ? WHERE id = ?")
        .bind(&body.alt)
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    write_audit(pool, &claims, "media.alt", &id, json!({ "alt": body.alt })).await;
    Ok(Json(json!({ "id": id, "alt": body.alt })))
}

pub async fn delete_media(
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let (filename,): (String,) = sqlx::query_as("SELECT filename FROM media WHERE id = ? LIMIT 1")
        .bind(&id)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(json!({ "error": "Media not found" }))))?;

    let auth = crate::services::media::b2_authorize(
        &state.http_client,
        &state.config.b2_key_id,
        &state.config.b2_application_key,
        &state.config.b2_bucket_id,
    )
    .await
    .map_err(|e| (StatusCode::BAD_GATEWAY, Json(json!({ "error": e }))))?;

    let remote_path = format!("images/{filename}");
    let deleted_versions =
        crate::services::media::b2_delete_by_name(&state.http_client, &auth, &remote_path)
            .await
            .map_err(|e| (StatusCode::BAD_GATEWAY, Json(json!({ "error": e }))))?;

    sqlx::query("DELETE FROM media WHERE id = ?")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    write_audit(pool, &claims, "media.delete", &filename, json!({ "b2_versions_deleted": deleted_versions })).await;
    Ok(Json(json!({ "deleted": true, "id": id, "b2_versions_deleted": deleted_versions })))
}

pub async fn get_version(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;

    let version = env!("CARGO_PKG_VERSION");

    let git_commit = std::env::var("RENDER_GIT_COMMIT")
        .or_else(|_| std::env::var("GITHUB_SHA"))
        .or_else(|_| std::env::var("GIT_COMMIT"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| option_env!("GIT_COMMIT").unwrap_or("unknown").to_string());

    let git_commit_short: String = if git_commit == "unknown" {
        "unknown".to_string()
    } else {
        git_commit.chars().take(7).collect()
    };

    let build_time = std::env::var("BUILD_TIME")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| option_env!("BUILD_TIME").unwrap_or("unknown").to_string());

    let db_status = if let Some(pool) = &state.pool {
        match sqlx::query_scalar::<_, i32>("SELECT 1").fetch_one(pool).await {
            Ok(_) => "connected",
            Err(_) => "error",
        }
    } else {
        "disconnected"
    };

    Ok(Json(json!({
        "version": version,
        "git_commit": git_commit,
        "git_commit_short": git_commit_short,
        "build_time": build_time,
        "db_status": db_status,
    })))
}
