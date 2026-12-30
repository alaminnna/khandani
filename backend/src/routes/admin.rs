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
}

fn verify_token(headers: &HeaderMap, jwt_secret: &str) -> Result<Claims, (StatusCode, Json<Value>)> {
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

fn require_owner(headers: &HeaderMap, jwt_secret: &str) -> Result<Claims, (StatusCode, Json<Value>)> {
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

// ---------------------------------------------------------------------------
// 1. Auth — POST /api/v1/admin/login (Argon2 + JWT)
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let pool = require_pool(&state)?;
    let email = req.email.trim().to_lowercase();

    let row: Option<(String, String, String, String, String)> = sqlx::query_as(
        "SELECT id, name, email, password_hash, role FROM admin_users WHERE email = ? LIMIT 1",
    )
    .bind(&email)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some((id, name, db_email, password_hash, role)) = row else {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": { "code": "INVALID_CREDENTIALS", "message": "Invalid email or password" } })),
        ));
    };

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
    };

    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &claims,
        &jsonwebtoken::EncodingKey::from_secret(state.config.jwt_secret.as_bytes()),
    )
    .map_err(db_err)?;

    write_audit(pool, &claims, "login", "auth", json!({ "email": db_email })).await;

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
         CAST(p.created_at AS CHAR) AS created_at \
         FROM products p LEFT JOIN categories c ON c.id = p.category_id \
         ORDER BY p.created_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;

    let var_rows = sqlx::query_as::<_, (String, String, String, i32, Option<i32>, i32, String, Option<String>)>(
        "SELECT id, product_id, size, price_bdt, compare_at_bdt, stock, sku, image FROM product_variants ORDER BY price_bdt ASC",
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
                .map(|(vid, pid, size, price_bdt, cmp, stock, vsku, img)| {
                    json!({
                        "id": vid,
                        "product_id": pid,
                        "size": size,
                        "price_bdt": price_bdt,
                        "compare_at_bdt": cmp,
                        "stock": stock,
                        "sku": vsku,
                        "image": img,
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
                "seo_title": "",
                "seo_description": "",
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
        let vid = if raw_id.is_empty() || raw_id.starts_with("tmp-") {
            format!("var-{}", &Uuid::new_v4().to_string()[..8])
        } else {
            raw_id
        };
        let sku = v
            .sku
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| format!("{}-{}", product_sku, idx + 1));
        let stock = v.stock.unwrap_or(0);
        let weight_kg = v.weight_kg.unwrap_or(1.0);

        sqlx::query(
            "INSERT INTO product_variants (id, product_id, size, price_bdt, compare_at_bdt, stock, sku, weight_kg, image) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE \
               size = VALUES(size), price_bdt = VALUES(price_bdt), compare_at_bdt = VALUES(compare_at_bdt), \
               stock = VALUES(stock), sku = VALUES(sku), weight_kg = VALUES(weight_kg), image = VALUES(image)",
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
        sqlx::query("UPDATE products SET slug = ? WHERE id = ?").bind(slug).bind(&id).execute(pool).await.map_err(db_err)?;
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

    let mut saved_variants = Vec::new();
    if let Some(variants) = &body.variants {
        let p_sku = body.sku.clone().unwrap_or_else(|| "SKU".to_string());
        saved_variants = sync_product_variants(pool, &id, &p_sku, variants).await?;
    }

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
        .unwrap_or_else(|| name.to_lowercase().replace(' ', "-"))
        .trim()
        .to_string();
    let sku = body.sku.unwrap_or_else(|| format!("KF-{}", &id[5..].to_uppercase()));
    let cat_id = body.category_id.unwrap_or_else(|| "cat-oil".to_string());
    let status = body.status.unwrap_or_else(|| "Active".to_string());
    let images_json = serde_json::to_string(&body.images.unwrap_or_default()).unwrap_or_else(|_| "[]".to_string());
    let base_price = body
        .variants
        .as_ref()
        .and_then(|vs| vs.iter().map(|v| v.price_bdt).min())
        .or(body.base_price_bdt)
        .unwrap_or(0);

    sqlx::query(
        "INSERT INTO products (id, name, name_bn, slug, sku, category_id, description_en, description_bn, base_price_bdt, compare_at_price_bdt, unit, featured, new_arrival, status, images_json) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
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
    .execute(pool)
    .await
    .map_err(db_err)?;

    let saved_variants = if let Some(variants) = &body.variants {
        sync_product_variants(pool, &id, &sku, variants).await?
    } else {
        Vec::new()
    };

    write_audit(pool, &claims, "create", &format!("products/{id}"), json!({ "name": name, "variants": saved_variants.len() })).await;
    Ok(Json(json!({ "id": id, "name": name, "name_bn": name_bn, "slug": slug, "sku": sku, "status": status, "base_price_bdt": base_price, "variants": saved_variants })))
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

    let _ = sqlx::query("DELETE FROM product_variants WHERE product_id = ?").bind(&id).execute(pool).await;
    sqlx::query("DELETE FROM products WHERE id = ?").bind(&id).execute(pool).await.map_err(db_err)?;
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
    let rows = sqlx::query_as::<_, (String, String, String, String, i32, bool)>(
        "SELECT id, name, name_bn, slug, sort, show_on_website FROM categories ORDER BY sort ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, name, name_bn, slug, sort, show_on_website)| {
            json!({ "id": id, "name": name, "name_bn": name_bn, "slug": slug, "sort": sort, "show_on_website": show_on_website })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct CategoryPatch {
    pub name: Option<String>,
    pub name_bn: Option<String>,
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
    if let Some(n) = &body.name { sqlx::query("UPDATE categories SET name = ? WHERE id = ?").bind(n).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(nb) = &body.name_bn { sqlx::query("UPDATE categories SET name_bn = ? WHERE id = ?").bind(nb).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(s) = body.sort { sqlx::query("UPDATE categories SET sort = ? WHERE id = ?").bind(s).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(sw) = body.show_on_website { sqlx::query("UPDATE categories SET show_on_website = ? WHERE id = ?").bind(sw).bind(&id).execute(pool).await.map_err(db_err)?; }
    write_audit(pool, &claims, "update", &format!("categories/{id}"), json!({})).await;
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
    let rows = sqlx::query_as::<_, (String, String, String, String, i8, String, String, Option<String>)>(
        "SELECT id, product_id, author_name, phone, rating, body, status, admin_reply FROM reviews ORDER BY created_at DESC LIMIT 100",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, product_id, author_name, phone, rating, body, status, admin_reply)| {
            json!({ "id": id, "product_id": product_id, "author_name": author_name, "phone": phone, "rating": rating, "body": body, "status": status, "admin_reply": admin_reply })
        })
        .collect();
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
        sqlx::query("UPDATE reviews SET status = ? WHERE id = ?").bind(st).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    if let Some(rep) = &body.admin_reply {
        sqlx::query("UPDATE reviews SET admin_reply = ? WHERE id = ?").bind(rep).bind(&id).execute(pool).await.map_err(db_err)?;
    }
    write_audit(pool, &claims, "update", &format!("reviews/{id}"), json!({ "status": body.status })).await;
    Ok(Json(json!({ "updated": true, "id": id })))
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
    write_audit(pool, &claims, "update", "settings/delivery", json!({})).await;
    Ok(Json(json!({ "saved": true })))
}

pub async fn list_hero_slides(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _c = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, String, i32, bool)>(
        "SELECT id, title_en, title_bn, image, sort_order, active FROM hero_slides ORDER BY sort_order ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, title_en, title_bn, image, sort_order, active)| {
            json!({ "id": id, "title_en": title_en, "title_bn": title_bn, "image": image, "order": sort_order, "active": active })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct HeroPatch {
    pub title_en: Option<String>,
    pub title_bn: Option<String>,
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
    if let Some(te) = &body.title_en { sqlx::query("UPDATE hero_slides SET title_en = ? WHERE id = ?").bind(te).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(tb) = &body.title_bn { sqlx::query("UPDATE hero_slides SET title_bn = ? WHERE id = ?").bind(tb).bind(&id).execute(pool).await.map_err(db_err)?; }
    if let Some(act) = body.active { sqlx::query("UPDATE hero_slides SET active = ? WHERE id = ?").bind(act).bind(&id).execute(pool).await.map_err(db_err)?; }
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

pub async fn list_users(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, String, String)>(
        "SELECT id, name, email, role, CAST(created_at AS CHAR) FROM admin_users ORDER BY created_at ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, name, email, role, created_at)| {
            let is_owner = role == "owner";
            json!({
                "id": id,
                "name": name,
                "email": email,
                "role": role,
                "last_login_at": created_at.replace(' ', "T") + "Z",
                "permissions": {
                    "orders": true,
                    "products": true,
                    "inventory": true,
                    "reports": is_owner,
                    "settings_view": is_owner,
                    "settings_edit": is_owner
                }
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

pub async fn get_audit_log(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, Option<String>, String, String, String)>(
        "SELECT id, actor_email, action, resource, CAST(created_at AS CHAR) FROM audit_log ORDER BY created_at DESC LIMIT 100",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, actor_email, action, resource, created_at)| {
            let actor = actor_email.unwrap_or_else(|| "system".to_string());
            json!({
                "id": id,
                "actor": actor,
                "actor_email": actor,
                "role": "owner",
                "action": action,
                "target": resource,
                "resource": resource,
                "ip": "-",
                "created_at": created_at.replace(' ', "T") + "Z"
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

pub async fn get_orders(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, String, String, String, String, i32, i32, i32, String)>(
        "SELECT id, order_number, customer_name, phone, address, area, status, subtotal, delivery_charge, total, CAST(created_at AS CHAR) \
         FROM orders ORDER BY created_at DESC LIMIT 50",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let item_rows = sqlx::query_as::<_, (String, String, String, String, i32, i32, i32)>(
        "SELECT order_id, product_name, size, sku, qty, unit_price_bdt, line_total_bdt FROM order_items",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let mut items_by_order: std::collections::HashMap<String, Vec<Value>> = std::collections::HashMap::new();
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
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, order_number, customer_name, phone, address, area, status, subtotal, delivery_charge, total, created_at)| {
            let iso_created = created_at.replace(' ', "T") + "Z";
            let order_items = items_by_order.remove(&id).unwrap_or_default();
            json!({
                "id": id,
                "order_number": order_number,
                "customer_id": phone,
                "customer_name": customer_name,
                "phone": phone,
                "address": address,
                "area": area,
                "zone_id": area,
                "status": status,
                "payment_status": "unpaid",
                "payment_method": "cod",
                "subtotal": subtotal,
                "delivery_charge": delivery_charge,
                "total": total,
                "note": "",
                "courier": null,
                "consignment_id": null,
                "tracking_code": null,
                "items": order_items,
                "timeline": [],
                "notes": [],
                "created_at": iso_created,
                "updated_at": iso_created,
            })
        })
        .collect();
    Ok(Json(json!({ "items": items, "total": items.len() })))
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
    sqlx::query("UPDATE orders SET status = 'confirmed' WHERE id = ? OR order_number = ?")
        .bind(&id)
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    write_audit(pool, &claims, "confirm", &format!("orders/{id}"), json!({})).await;
    Ok(Json(json!({ "id": id, "status": "confirmed" })))
}

pub async fn cancel_order(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query("UPDATE orders SET status = 'cancelled' WHERE id = ? OR order_number = ?")
        .bind(&id)
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    write_audit(pool, &claims, "cancel", &format!("orders/{id}"), json!({})).await;
    Ok(Json(json!({ "id": id, "status": "cancelled" })))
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
    sqlx::query("UPDATE orders SET status = ? WHERE id = ? OR order_number = ?")
        .bind(&st)
        .bind(&id)
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    write_audit(pool, &claims, "status", &format!("orders/{id}"), json!({ "status": st })).await;
    Ok(Json(json!({ "id": id, "status": st })))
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
        "SELECT COUNT(*), CAST(COALESCE(SUM(total), 0) AS SIGNED) FROM orders WHERE DATE(created_at) = CURDATE()",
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
         WHERE v.stock <= 15 ORDER BY v.stock ASC LIMIT 10",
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
         FROM orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) \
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

    Ok(Json(json!({
        "today_orders": today_orders,
        "today_sales": today_sales,
        "pending_count": pending_count,
        "delivered_count": delivered_count,
        "series_7d": series_7d,
        "series_30d": series_30d,
        "top_products": [],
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
        "SELECT v.id, p.id, p.name, COALESCE(c.name, ''), p.status, v.size, v.sku, v.price_bdt, v.stock, v.image \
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
    Ok(Json(json!({ "rows": out_rows, "adjustments": [] })))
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
        "SELECT COUNT(*), CAST(COALESCE(SUM(total), 0) AS SIGNED) FROM orders",
    )
    .fetch_one(pool)
    .await
    .unwrap_or((0, 0));
    let series_rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT CAST(DATE(created_at) AS CHAR), CAST(COALESCE(SUM(total), 0) AS SIGNED), COUNT(*) \
         FROM orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) \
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
        "SELECT area, COUNT(*), CAST(COALESCE(SUM(total), 0) AS SIGNED) FROM orders GROUP BY area",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let by_area: Vec<Value> = area_rows
        .into_iter()
        .map(|(area, orders, revenue_bdt)| json!({ "area": area, "orders": orders, "revenue_bdt": revenue_bdt }))
        .collect();
    Ok(Json(json!({
        "sales_by_day": sales_by_day,
        "by_product": [],
        "by_area": by_area,
        "return_rate_pct": 0,
        "courier_success_rate": [],
        "total_revenue_bdt": total_revenue,
        "total_orders": total_orders
    })))
}

pub async fn get_integrations_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = require_owner(&headers, &state.config.jwt_secret)?;
    let empty_meta = json!({ "status": "not_configured", "last_tested_at": null, "last_message": "" });
    Ok(Json(json!({
        "analytics": {
            "ga4_enabled": false, "ga4_measurement_id": "", "ga4_meta": empty_meta,
            "gtm_enabled": false, "gtm_container_id": "", "gtm_meta": empty_meta,
            "meta_pixel_enabled": false, "meta_pixel_id": "", "meta_pixel_meta": empty_meta,
            "meta_capi_enabled": false, "meta_capi_token_masked": "", "meta_capi_test_code": "", "meta_capi_meta": empty_meta,
            "tiktok_pixel_enabled": false, "tiktok_pixel_id": "", "tiktok_pixel_meta": empty_meta,
            "gsc_verification": "", "clarity_id": "", "hotjar_id": "", "cookie_consent_enabled": false,
            "custom_head_script": "", "custom_body_script": ""
        },
        "courier": {
            "default_courier": "steadfast", "auto_confirm": false,
            "steadfast_enabled": false, "steadfast_api_key_masked": "", "steadfast_secret_masked": "",
            "steadfast_webhook_url": "https://khandani.onrender.com/api/v1/webhooks/steadfast",
            "steadfast_webhook_token_masked": "", "steadfast_cod_charge_pct": 1, "steadfast_balance_bdt": 0, "steadfast_meta": empty_meta,
            "pathao_enabled": false, "pathao_client_id_masked": "", "pathao_client_secret_masked": "",
            "pathao_merchant_email": "", "pathao_store_id": "", "pathao_stores": [],
            "pathao_webhook_url": "https://khandani.onrender.com/api/v1/webhooks/pathao",
            "pathao_webhook_secret_masked": "", "pathao_sandbox": true, "pathao_cod_charge_pct": 1, "pathao_balance_bdt": 0, "pathao_meta": empty_meta
        },
        "sms": {
            "enabled": false, "provider": "generic_http", "api_url": "", "api_key_masked": "", "sender_id": "", "balance_bdt": null,
            "templates": { "confirmed": "", "shipped": "", "delivered": "", "cancelled": "" },
            "notifications": { "confirmed": false, "shipped": false, "delivered": false, "cancelled": false },
            "meta": empty_meta
        },
        "payments": {
            "cod_enabled": true, "advance_delivery_manual_enabled": false, "bkash_manual_number": "", "nagad_manual_number": "",
            "bkash_pgw_enabled": false, "bkash_pgw_sandbox": true, "bkash_app_key_masked": "", "bkash_app_secret_masked": "", "bkash_username": "", "bkash_password_masked": "", "bkash_meta": empty_meta,
            "nagad_enabled": false, "nagad_merchant_id": "", "nagad_public_key_masked": "", "nagad_private_key_masked": "", "nagad_meta": empty_meta,
            "sslcommerz_enabled": false, "sslcommerz_sandbox": true, "sslcommerz_store_id_masked": "", "sslcommerz_store_password_masked": "", "sslcommerz_meta": empty_meta
        },
        "marketing": {
            "facebook": "https://www.facebook.com/food.khandani",
            "messenger_enabled": false, "messenger_page_id": "",
            "whatsapp_number": "+880 18 9631 5082", "whatsapp_button_enabled": true, "call_button_enabled": true,
            "promo_bar": { "enabled": false, "text_bn": "", "text_en": "", "link": "" },
            "popup_offer": { "enabled": false, "image": "", "text": "", "link": "", "delay_seconds": 5, "once_per_session": true }
        },
        "seo": {
            "default_title_en": "Khandani Foods — Pure Mustard Oil & Premium Dates",
            "default_title_bn": "খানদানী ফুডস — খাঁটি সরিষার তেল ও প্রিমিয়াম খেজুর",
            "default_description_en": "Cold-pressed mustard oil and premium dates with nationwide COD.",
            "default_description_bn": "ঐতিহ্যবাহী ঘানিতে ভাঙা খাঁটি সরিষার তেল ও প্রিমিয়াম খেজুর — সারা দেশে ক্যাশ অন ডেলিভারি।",
            "og_image": "/images/hero-1.webp", "favicon": "/favicon.ico", "robots_txt": "",
            "sitemap_url": "https://khandanifood.bd/sitemap.xml", "canonical_domain": "https://khandanifood.bd"
        },
        "store": {
            "site_name": "Khandani Foods", "site_name_bn": "খানদানী ফুডস", "logo": "/images/khandani-logo.webp", "favicon": "/favicon.ico",
            "phone": "+880 18 9631 5082", "whatsapp": "+880 18 9631 5082", "email": "owner@khandanifood.bd",
            "address": "Dhaka, Bangladesh", "address_bn": "ঢাকা, বাংলাদেশ",
            "facebook": "https://www.facebook.com/food.khandani", "youtube": "", "instagram": "", "tiktok": "",
            "delivery_inside_dhaka_bdt": 70, "delivery_outside_dhaka_bdt": 125, "free_delivery_threshold_bdt": 3000,
            "delivery_eta_text": "ঢাকায় ২৪ ঘণ্টা, ঢাকার বাইরে ৪৮–৭২ ঘণ্টা",
            "min_order_amount_bdt": 0, "max_qty_per_item": 20, "order_note_required": false,
            "phone_otp_enabled": false, "maintenance_mode": false, "maintenance_message": "", "announcement_bar": ""
        }
    })))
}

pub async fn get_customers(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_token(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows = sqlx::query_as::<_, (String, String, String, String, i64, i64, String)>(
        "SELECT phone, MAX(customer_name), MAX(address), MAX(area), COUNT(*), CAST(COALESCE(SUM(total), 0) AS SIGNED), CAST(MAX(created_at) AS CHAR) \
         FROM orders GROUP BY phone ORDER BY MAX(created_at) DESC LIMIT 100",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let items: Vec<Value> = rows
        .into_iter()
        .map(|(phone, name, address, area, order_count, total_spent_bdt, last_order_at)| {
            json!({
                "id": phone,
                "name": name,
                "phone": phone,
                "address": address,
                "area": area,
                "order_count": order_count,
                "total_spent_bdt": total_spent_bdt,
                "return_count": 0,
                "blacklisted": false,
                "last_order_at": last_order_at,
            })
        })
        .collect();
    Ok(Json(json!(items)))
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
    let public_url = crate::services::media::build_b2_public_url(
        &state.config.b2_public_cdn_base,
        &remote_path,
    );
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
