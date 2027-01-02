use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::{
    routes::admin::{require_owner, verify_token, Claims},
    services::whatsapp::{
        build_order_template_vars, compute_rate_limit, compute_risk_score,
        dispatch_message_to_engine, is_opt_in_command, is_opt_out_command,
        is_within_working_hours, match_auto_reply, normalize_wa_phone, render_template,
        resolve_wa_config, rotate_wa_engine_secret, seal_session_blob,
        upsert_conversation_for_phone, HealthMetricsInput, RateLimitConfig,
    },
    state::AppState,
};

fn verify_admin(headers: &HeaderMap, jwt_secret: &str) -> Result<Claims, (StatusCode, Json<Value>)> {
    verify_token(headers, jwt_secret)
}

fn verify_owner_admin(headers: &HeaderMap, jwt_secret: &str) -> Result<Claims, (StatusCode, Json<Value>)> {
    require_owner(headers, jwt_secret)
}

#[derive(Deserialize, Default)]
pub struct EventsQuery {
    pub token: Option<String>,
}

/// Server-Sent Events stream for realtime WhatsApp updates (messages, status ticks,
/// handoffs, presence, 15s keep-alive heartbeat).
pub async fn stream_events(
    headers: HeaderMap,
    Query(q): Query<EventsQuery>,
    State(state): State<AppState>,
) -> Result<
    axum::response::sse::Sse<
        impl futures_util::Stream<Item = Result<axum::response::sse::Event, std::convert::Infallible>>,
    >,
    (StatusCode, Json<Value>),
> {
    let mut auth_headers = headers.clone();
    if !auth_headers.contains_key(axum::http::header::AUTHORIZATION) {
        if let Some(tok) = q.token.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            if let Ok(hv) = axum::http::HeaderValue::from_str(&format!("Bearer {tok}")) {
                auth_headers.insert(axum::http::header::AUTHORIZATION, hv);
            }
        }
    }
    let _claims = verify_admin(&auth_headers, &state.config.jwt_secret)?;

    let rx = state.wa_engine.subscribe_events();
    let stream = futures_util::stream::unfold(rx, |mut rx| async move {
        loop {
            match rx.recv().await {
                Ok(json_str) => {
                    return Some((
                        Ok(axum::response::sse::Event::default().data(json_str)),
                        rx,
                    ));
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(tokio::sync::broadcast::error::RecvError::Closed) => return None,
            }
        }
    });

    Ok(axum::response::sse::Sse::new(stream).keep_alive(
        axum::response::sse::KeepAlive::new()
            .interval(std::time::Duration::from_secs(15))
            .text("heartbeat"),
    ))
}

fn db_err<E: std::fmt::Display>(e: E) -> (StatusCode, Json<Value>) {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "error": { "code": "DB_ERROR", "message": e.to_string() } })),
    )
}

fn require_pool(state: &AppState) -> Result<&sqlx::MySqlPool, (StatusCode, Json<Value>)> {
    state.pool.as_ref().ok_or_else(|| {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": { "code": "NO_DB", "message": "Database not connected" } })),
        )
    })
}

async fn write_wa_audit(pool: &sqlx::MySqlPool, claims: &Claims, action: &str, resource: &str, details: Value) {
    let id = Uuid::new_v4().to_string();
    let _ = sqlx::query(
        "INSERT INTO audit_logs (id, actor_email, actor_role, action, resource, details_json) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id)
    .bind(&claims.email)
    .bind(&claims.role)
    .bind(action)
    .bind(resource)
    .bind(details.to_string())
    .execute(pool)
    .await;
}

// ---------------------------------------------------------------------------
// Dashboard Summary & Session
// ---------------------------------------------------------------------------

pub async fn get_summary(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let sess: Option<(String, Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT status, phone_number, display_name, CAST(last_seen_at AS CHAR) FROM wa_sessions WHERE id = 'primary' LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .unwrap_or(None);

    let (status, phone_number, display_name, last_seen_at) =
        sess.unwrap_or_else(|| ("disconnected".to_string(), None, None, None));

    let (queued_count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM wa_messages WHERE status = 'queued'")
        .fetch_one(pool)
        .await
        .unwrap_or((0,));
    let (failed_24h,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM wa_messages WHERE status = 'failed' AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)",
    )
    .fetch_one(pool)
    .await
    .unwrap_or((0,));
    let (sent_24h,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM wa_messages WHERE direction = 'outbound' AND status IN ('sent','delivered','read') AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)",
    )
    .fetch_one(pool)
    .await
    .unwrap_or((0,));
    let (unread_count,): (i64,) = sqlx::query_as("SELECT CAST(COALESCE(SUM(unread_count), 0) AS SIGNED) FROM wa_conversations")
        .fetch_one(pool)
        .await
        .unwrap_or((0,));
    let (opt_out_count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM wa_suppressions WHERE reason = 'opt_out'")
        .fetch_one(pool)
        .await
        .unwrap_or((0,));
    let settings: Option<(bool, bool)> = sqlx::query_as("SELECT warmup_mode, automation_paused FROM wa_settings WHERE id = 'default' LIMIT 1")
        .fetch_optional(pool)
        .await
        .unwrap_or(None);
    let (warmup_mode, automation_paused) = settings.unwrap_or((true, false));

    let risk = compute_risk_score(&HealthMetricsInput {
        connected: status == "connected",
        sent_24h,
        failed_24h,
        queued_count,
        opt_out_count,
        warmup_mode,
        automation_paused,
    });

    let (_has_client, live_phone, live_name) = state.wa_engine.live_identity().await;
    let phone_number = phone_number.or(live_phone);
    let display_name = display_name.or(live_name);

    Ok(Json(json!({
        "engine_configured": true,
        "engine_mode": "embedded",
        "session_store": "tidb",
        "status": status,
        "phone_number": phone_number,
        "display_name": display_name,
        "last_seen_at": last_seen_at.map(|s| s.replace(' ', "T") + "Z"),
        "queued": queued_count,
        "failed_24h": failed_24h,
        "sent_24h": sent_24h,
        "unread": unread_count,
        "risk_score": risk.score,
        "risk_level": risk.level,
        "risk_reasons": risk.reasons,
    })))
}

#[derive(sqlx::FromRow)]
struct WaSessionRow {
    status: String,
    phone_number: Option<String>,
    display_name: Option<String>,
    profile_photo_url: Option<String>,
    device_name: Option<String>,
    battery_pct: Option<i32>,
    qr_data: Option<String>,
    pairing_code: Option<String>,
    last_seen_at: Option<String>,
    session_expires_at: Option<String>,
    last_error: Option<String>,
    has_saved_state: i64,
}

pub async fn get_session(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let row: Option<WaSessionRow> = sqlx::query_as(
        "SELECT status, phone_number, display_name, profile_photo_url, device_name, battery_pct, \
         qr_data, pairing_code, CAST(last_seen_at AS CHAR) AS last_seen_at, \
         CAST(session_expires_at AS CHAR) AS session_expires_at, last_error, \
         CASE WHEN (encrypted_state IS NOT NULL AND encrypted_state != '') \
           OR EXISTS (SELECT 1 FROM wa_kv_store WHERE session_id = 'primary' AND namespace = 'device' LIMIT 1) \
           THEN 1 ELSE 0 END AS has_saved_state \
         FROM wa_sessions WHERE id = 'primary' LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;

    let Some(s) = row else {
        return Ok(Json(json!({
            "engine_configured": true,
            "engine_mode": "embedded",
            "session_store": "tidb",
            "status": "disconnected",
            "has_saved_state": false,
        })));
    };

    let (mut engine_running, mut live_phone, mut live_name) = state.wa_engine.live_identity().await;
    let mut device_name = s.device_name;
    if (s.phone_number.is_none() && live_phone.is_none())
        || (s.display_name.is_none() && live_name.is_none())
        || device_name.is_none()
    {
        let (r, p, n, d) = state.wa_engine.sync_identity(pool, &state.config).await;
        engine_running = r;
        if live_phone.is_none() {
            live_phone = p;
        }
        if live_name.is_none() {
            live_name = n;
        }
        if device_name.is_none() {
            device_name = d;
        }
    }

    Ok(Json(json!({
        "engine_configured": true,
        "engine_mode": "embedded",
        "engine_running": engine_running,
        "session_store": "tidb",
        "status": s.status,
        "phone_number": s.phone_number.or(live_phone),
        "display_name": s.display_name.or(live_name),
        "profile_photo_url": s.profile_photo_url,
        "device_name": device_name,
        "battery_pct": s.battery_pct,
        "qr_data": s.qr_data,
        "pairing_code": s.pairing_code,
        "last_seen_at": s.last_seen_at.map(|v| v.replace(' ', "T") + "Z"),
        "session_expires_at": s.session_expires_at.map(|v| v.replace(' ', "T") + "Z"),
        "last_error": s.last_error,
        "has_saved_state": s.has_saved_state > 0,
    })))
}

async fn call_engine_action(
    pool: &sqlx::MySqlPool,
    state: &AppState,
    path: &str,
    body: Value,
) -> Result<Value, (StatusCode, Json<Value>)> {
    let resolved = resolve_wa_config(pool, &state.config).await;
    let url = format!("{}{}", resolved.engine_url.trim_end_matches('/'), path);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(db_err)?;
    let mut req = client.post(&url).json(&body);
    if !resolved.engine_secret.is_empty() {
        req = req.header("X-WA-Engine-Secret", &resolved.engine_secret);
    }
    let resp = req.send().await.map_err(|_e| {
        (
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "error": {
                    "code": "WA_ENGINE_OFFLINE",
                    "message": "WhatsApp engine service is starting or offline. Messages are safely queued and will retry automatically."
                }
            })),
        )
    })?;
    let status = resp.status();
    let payload: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    if !status.is_success() {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "error": {
                    "code": "WA_ENGINE_ERROR",
                    "message": payload.get("error").and_then(|v| v.as_str()).unwrap_or("Engine returned error")
                }
            })),
        ));
    }
    Ok(payload)
}

pub async fn request_qr(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let qr_svg = state
        .wa_engine
        .start_qr_pairing(pool.clone(), &state.config)
        .await
        .map_err(|msg| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": { "code": "WA_QR_ERROR", "message": msg } })),
            )
        })?;
    write_wa_audit(pool, &claims, "wa_request_qr", "whatsapp/session", json!({})).await;
    Ok(Json(json!({ "qr_data": qr_svg, "status": "qr_ready" })))
}

#[derive(Deserialize)]
pub struct PairingCodeRequest {
    pub phone_number: String,
}

pub async fn request_pairing_code(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<PairingCodeRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let norm = normalize_wa_phone(&body.phone_number);
    let code = state
        .wa_engine
        .start_pairing_code(pool.clone(), &state.config, norm.clone())
        .await
        .map_err(|msg| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": { "code": "WA_PAIR_ERROR", "message": msg } })),
            )
        })?;
    write_wa_audit(pool, &claims, "wa_request_pairing_code", "whatsapp/session", json!({ "phone": norm })).await;
    Ok(Json(json!({ "pairing_code": code, "status": "pairing_code" })))
}

pub async fn reconnect_session(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    if state
        .wa_engine
        .reconnect_saved_session(pool.clone(), &state.config)
        .await
    {
        write_wa_audit(
            pool,
            &claims,
            "wa_reconnect",
            "whatsapp/session",
            json!({ "mode": "tidb_restore" }),
        )
        .await;
        return Ok(Json(json!({
            "ok": true,
            "mode": "tidb_restore",
            "status": "connecting",
        })));
    }
    let qr_svg = state
        .wa_engine
        .start_qr_pairing(pool.clone(), &state.config)
        .await
        .map_err(|msg| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": { "code": "WA_RECONNECT_ERROR", "message": msg } })),
            )
        })?;
    write_wa_audit(
        pool,
        &claims,
        "wa_reconnect",
        "whatsapp/session",
        json!({ "mode": "qr_pairing" }),
    )
    .await;
    Ok(Json(json!({ "ok": true, "mode": "qr_pairing", "qr_data": qr_svg, "status": "qr_ready" })))
}

pub async fn sync_session(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let (running, phone, name, device_name) = state.wa_engine.sync_identity(pool, &state.config).await;
    write_wa_audit(
        pool,
        &claims,
        "wa_sync_identity",
        "whatsapp/session",
        json!({ "running": running, "has_phone": phone.is_some() }),
    )
    .await;
    Ok(Json(json!({
        "ok": true,
        "engine_running": running,
        "phone_number": phone,
        "display_name": name,
        "device_name": device_name,
    })))
}

pub async fn logout_session(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_owner_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    state.wa_engine.logout(pool, &state.config.instance_id).await;
    write_wa_audit(pool, &claims, "wa_logout", "whatsapp/session", json!({})).await;
    Ok(Json(json!({ "logged_out": true })))
}

pub async fn rotate_secret(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_owner_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    rotate_wa_engine_secret(pool).await.map_err(db_err)?;
    write_wa_audit(pool, &claims, "wa_rotate_engine_secret", "whatsapp/runtime", json!({})).await;
    Ok(Json(json!({ "rotated": true })))
}

// ---------------------------------------------------------------------------
// Conversations & Inbox
// ---------------------------------------------------------------------------

#[derive(Deserialize, Default)]
pub struct ConversationsQuery {
    pub search: Option<String>,
    pub filter: Option<String>,
}

pub async fn list_conversations(
    headers: HeaderMap,
    State(state): State<AppState>,
    Query(q): Query<ConversationsQuery>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let mut qb = sqlx::QueryBuilder::new(
        "SELECT id, phone, customer_id, customer_name, latest_order_id, latest_order_number, \
         assigned_staff, unread_count, opted_out, last_message_preview, CAST(last_message_at AS CHAR), \
         COALESCE(bot_paused, FALSE), handoff_reason \
         FROM wa_conversations WHERE 1=1",
    );
    if let Some(f) = q.filter.as_deref() {
        match f {
            "unread" => { qb.push(" AND unread_count > 0"); }
            "ordered" => { qb.push(" AND latest_order_id IS NOT NULL"); }
            "opted_out" => { qb.push(" AND opted_out = TRUE"); }
            "handoff" => { qb.push(" AND bot_paused = TRUE"); }
            _ => {}
        }
    }
    if let Some(s) = q.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let pat = format!("%{}%", s.to_lowercase());
        qb.push(" AND (LOWER(COALESCE(customer_name, '')) LIKE ")
            .push_bind(pat.clone())
            .push(" OR phone LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(COALESCE(latest_order_number, '')) LIKE ")
            .push_bind(pat)
            .push(")");
    }
    qb.push(" ORDER BY COALESCE(bot_paused, FALSE) DESC, COALESCE(last_message_at, created_at) DESC LIMIT 100");

    let rows: Vec<(String, String, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, i32, bool, Option<String>, Option<String>, bool, Option<String>)> =
        qb.build_query_as().fetch_all(pool).await.map_err(db_err)?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, phone, customer_id, customer_name, latest_order_id, latest_order_number, assigned_staff, unread_count, opted_out, preview, last_at, bot_paused, handoff_reason)| {
            json!({
                "id": id,
                "phone": phone,
                "customer_id": customer_id,
                "customer_name": customer_name.unwrap_or_default(),
                "latest_order_id": latest_order_id,
                "latest_order_number": latest_order_number,
                "assigned_staff": assigned_staff,
                "unread_count": unread_count,
                "opted_out": opted_out,
                "last_message_preview": preview.unwrap_or_default(),
                "last_message_at": last_at.map(|v| v.replace(' ', "T") + "Z"),
                "bot_paused": bot_paused,
                "handoff_reason": handoff_reason,
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct MessagesQuery {
    pub limit: Option<i64>,
    pub before: Option<String>,
    pub paged: Option<bool>,
}

pub async fn get_conversation_messages(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(q): Query<MessagesQuery>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let paged = q.paged.unwrap_or(false) || q.limit.is_some() || q.before.is_some();
    let limit = q.limit.unwrap_or(if paged { 30 } else { 200 }).clamp(10, 200);
    let fetch_limit = if paged { limit + 1 } else { limit };

    let before_cursor: Option<(String, String)> = if let Some(ref bid) = q.before {
        let trimmed = bid.trim();
        if trimmed.is_empty() {
            None
        } else {
            sqlx::query_as("SELECT CAST(created_at AS CHAR), id FROM wa_messages WHERE id = ? AND conversation_id = ? LIMIT 1")
                .bind(trimmed)
                .bind(&id)
                .fetch_optional(pool)
                .await
                .ok()
                .flatten()
        }
    } else {
        None
    };

    let mut rows: Vec<(String, String, String, String, String, Option<String>, Option<String>, Option<String>, Option<String>, String, Option<String>, i32, Option<String>, String)> =
        if let Some((ref cts, ref cid)) = before_cursor {
            sqlx::query_as(
                "SELECT id, phone, direction, msg_type, body, media_url, order_id, order_number, event_key, \
                 status, error_reason, attempts, actor, CAST(created_at AS CHAR) \
                 FROM wa_messages WHERE conversation_id = ? \
                 AND (created_at < ? OR (created_at = ? AND id < ?)) \
                 ORDER BY created_at DESC, id DESC LIMIT ?",
            )
            .bind(&id)
            .bind(cts)
            .bind(cts)
            .bind(cid)
            .bind(fetch_limit)
            .fetch_all(pool)
            .await
            .map_err(db_err)?
        } else {
            sqlx::query_as(
                "SELECT id, phone, direction, msg_type, body, media_url, order_id, order_number, event_key, \
                 status, error_reason, attempts, actor, CAST(created_at AS CHAR) \
                 FROM wa_messages WHERE conversation_id = ? \
                 ORDER BY created_at DESC, id DESC LIMIT ?",
            )
            .bind(&id)
            .bind(fetch_limit)
            .fetch_all(pool)
            .await
            .map_err(db_err)?
        };

    let has_more = paged && rows.len() as i64 > limit;
    if has_more {
        rows.truncate(limit as usize);
    }
    rows.reverse();

    let next_before = if has_more {
        rows.first().map(|r| r.0.clone())
    } else {
        None
    };

    let items: Vec<Value> = rows
        .into_iter()
        .map(|(mid, phone, direction, msg_type, body, media_url, order_id, order_number, event_key, status, error_reason, attempts, actor, created_at)| {
            json!({
                "id": mid,
                "phone": phone,
                "direction": direction,
                "msg_type": msg_type,
                "body": body,
                "media_url": media_url,
                "order_id": order_id,
                "order_number": order_number,
                "event_key": event_key,
                "status": status,
                "error_reason": error_reason,
                "attempts": attempts,
                "actor": actor,
                "created_at": created_at.replace(' ', "T") + "Z",
            })
        })
        .collect();

    if paged {
        Ok(Json(json!({
            "items": items,
            "has_more": has_more,
            "next_before": next_before,
        })))
    } else {
        Ok(Json(json!(items)))
    }
}

pub async fn mark_conversation_read(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query("UPDATE wa_conversations SET unread_count = 0 WHERE id = ?")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn resolve_conversation(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query(
        "UPDATE wa_conversations SET bot_paused = FALSE, handoff_reason = NULL, unread_count = 0 WHERE id = ?",
    )
    .bind(&id)
    .execute(pool)
    .await
    .map_err(db_err)?;
    write_wa_audit(
        pool,
        &claims,
        "wa_resolve_handoff",
        &format!("whatsapp/conversations/{id}"),
        json!({}),
    )
    .await;
    state.wa_engine.emit_event(
        "conversation",
        json!({ "conversation_id": id, "bot_paused": false }),
    );
    Ok(Json(json!({ "ok": true, "bot_paused": false })))
}

#[derive(Deserialize)]
pub struct AssignRequest {
    pub staff: Option<String>,
}

pub async fn assign_conversation(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<AssignRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    sqlx::query("UPDATE wa_conversations SET assigned_staff = ? WHERE id = ?")
        .bind(body.staff.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .bind(&id)
        .execute(pool)
        .await
        .map_err(db_err)?;
    write_wa_audit(pool, &claims, "wa_assign_chat", &format!("whatsapp/conversations/{id}"), json!({ "staff": body.staff })).await;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct SendMessageRequest {
    pub phone: String,
    pub body: String,
    pub msg_type: Option<String>,
    pub media_url: Option<String>,
    pub order_id: Option<String>,
    pub order_number: Option<String>,
    pub customer_name: Option<String>,
}

pub async fn send_message(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<SendMessageRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let phone_norm = normalize_wa_phone(&body.phone);
    if phone_norm.is_empty() || body.body.trim().is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": { "code": "BAD_REQUEST", "message": "Phone and message body are required" } })),
        ));
    }

    let suppressed: Option<(String,)> = sqlx::query_as("SELECT reason FROM wa_suppressions WHERE phone = ? LIMIT 1")
        .bind(&phone_norm)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();
    if let Some((reason,)) = suppressed {
        if reason != "opt_out" {
            return Err((
                StatusCode::CONFLICT,
                Json(json!({ "error": { "code": "SUPPRESSED", "message": format!("Number is suppressed ({reason})") } })),
            ));
        }
    }

    let conv_id = upsert_conversation_for_phone(
        pool,
        &phone_norm,
        body.customer_name.as_deref(),
        body.order_id.as_deref(),
        body.order_number.as_deref(),
        Some(body.body.trim()),
        false,
    )
    .await;

    let msg_id = format!("wam-{}", Uuid::new_v4().simple());
    let msg_type = body.msg_type.as_deref().unwrap_or("text");
    sqlx::query(
        "INSERT INTO wa_messages (id, conversation_id, phone, direction, msg_type, body, media_url, order_id, order_number, status, actor) \
         VALUES (?, ?, ?, 'outbound', ?, ?, ?, ?, ?, 'queued', ?)",
    )
    .bind(&msg_id)
    .bind(&conv_id)
    .bind(&phone_norm)
    .bind(msg_type)
    .bind(body.body.trim())
    .bind(body.media_url.as_deref().filter(|s| !s.trim().is_empty()))
    .bind(body.order_id.as_deref())
    .bind(body.order_number.as_deref())
    .bind(&claims.email)
    .execute(pool)
    .await
    .map_err(db_err)?;

    let (status, error_reason) = match state.wa_engine.send_text(&phone_norm, body.body.trim()).await {
        Ok(wa_id) => {
            let _ = sqlx::query(
                "UPDATE wa_messages SET status = 'sent', wa_message_id = ?, attempts = attempts + 1, error_reason = NULL, updated_at = NOW() WHERE id = ?",
            )
            .bind(&wa_id)
            .bind(&msg_id)
            .execute(pool)
            .await;
            ("sent", None)
        }
        Err(e) => {
            let _ = sqlx::query(
                "UPDATE wa_messages SET error_reason = ?, updated_at = NOW() WHERE id = ?",
            )
            .bind(&e)
            .bind(&msg_id)
            .execute(pool)
            .await;
            ("queued", Some(e))
        }
    };

    state.wa_engine.emit_event(
        "message",
        json!({ "conversation_id": conv_id, "message_id": msg_id, "direction": "outbound", "status": status }),
    );

    Ok(Json(json!({
        "id": msg_id,
        "conversation_id": conv_id,
        "status": status,
        "error_reason": error_reason,
    })))
}

// ---------------------------------------------------------------------------
// Templates & Preview
// ---------------------------------------------------------------------------

pub async fn list_templates(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let rows: Vec<(String, String, String, bool, i32, bool, String, String, Option<String>, Option<String>)> =
        sqlx::query_as(
            "SELECT event_key, label_en, label_bn, enabled, delay_minutes, allow_after_opt_out, \
             body_bn, body_en, CAST(variants_bn AS CHAR), CAST(variants_en AS CHAR) \
             FROM wa_templates ORDER BY event_key ASC",
        )
        .fetch_all(pool)
        .await
        .map_err(db_err)?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|(k, le, lb, en, dm, aao, bb, be, vb, ve)| {
            json!({
                "event_key": k,
                "label_en": le,
                "label_bn": lb,
                "enabled": en,
                "delay_minutes": dm,
                "allow_after_opt_out": aao,
                "body_bn": bb,
                "body_en": be,
                "variants_bn": vb.and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok()).unwrap_or_default(),
                "variants_en": ve.and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok()).unwrap_or_default(),
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

#[derive(Deserialize)]
pub struct TemplatePatch {
    pub enabled: Option<bool>,
    pub delay_minutes: Option<i32>,
    pub allow_after_opt_out: Option<bool>,
    pub body_bn: Option<String>,
    pub body_en: Option<String>,
    pub variants_bn: Option<Vec<String>>,
    pub variants_en: Option<Vec<String>>,
}

pub async fn patch_template(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(event_key): Path<String>,
    Json(body): Json<TemplatePatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let mut qb = sqlx::QueryBuilder::new("UPDATE wa_templates SET updated_at = NOW()");
    if let Some(v) = body.enabled { qb.push(", enabled = ").push_bind(v); }
    if let Some(v) = body.delay_minutes { qb.push(", delay_minutes = ").push_bind(v.max(0)); }
    if let Some(v) = body.allow_after_opt_out { qb.push(", allow_after_opt_out = ").push_bind(v); }
    if let Some(ref v) = body.body_bn { qb.push(", body_bn = ").push_bind(v); }
    if let Some(ref v) = body.body_en { qb.push(", body_en = ").push_bind(v); }
    if let Some(ref v) = body.variants_bn {
        qb.push(", variants_bn = ").push_bind(serde_json::to_string(v).unwrap_or_else(|_| "[]".to_string()));
    }
    if let Some(ref v) = body.variants_en {
        qb.push(", variants_en = ").push_bind(serde_json::to_string(v).unwrap_or_else(|_| "[]".to_string()));
    }
    qb.push(" WHERE event_key = ").push_bind(&event_key);
    qb.build().execute(pool).await.map_err(db_err)?;
    write_wa_audit(pool, &claims, "wa_update_template", &format!("whatsapp/templates/{event_key}"), json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct PreviewRequest {
    pub order_id: Option<String>,
    pub body: String,
    pub variants: Option<Vec<String>>,
}

pub async fn preview_template(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(req): Json<PreviewRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let vars = if let Some(ref oid) = req.order_id.as_deref().filter(|s| !s.trim().is_empty()) {
        build_order_template_vars(pool, oid)
            .await
            .map(|(_, _, v)| v)
            .unwrap_or_default()
    } else {
        let latest_id: Option<(String,)> = sqlx::query_as("SELECT id FROM orders ORDER BY created_at DESC LIMIT 1")
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();
        if let Some((oid,)) = latest_id {
            build_order_template_vars(pool, &oid)
                .await
                .map(|(_, _, v)| v)
                .unwrap_or_default()
        } else {
            let mut sample = std::collections::HashMap::new();
            sample.insert("name", "Rahim".to_string());
            sample.insert("order_id", "KF-2027-SAMPLE".to_string());
            sample.insert("items", "Mustard Oil (1L) × 1".to_string());
            sample.insert("total", "385".to_string());
            sample.insert("delivery_charge", "85".to_string());
            sample.insert("courier", "Steadfast".to_string());
            sample.insert("tracking", "SF123456".to_string());
            sample.insert("eta", "1–2 days".to_string());
            sample.insert("address", "Dhanmondi, Dhaka".to_string());
            sample.insert("shop_phone", "+880 1896-315082".to_string());
            sample
        }
    };
    let rendered = render_template(&req.body, req.variants.as_deref().unwrap_or(&[]), &vars, "preview");
    Ok(Json(json!({ "rendered": rendered })))
}

// ---------------------------------------------------------------------------
// Automation Rules & Settings
// ---------------------------------------------------------------------------

pub async fn get_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let row: Option<(bool, Option<String>, i32, i32, i32, i32, bool, i32, i32, String, String, Option<String>, Option<String>, bool, String)> =
        sqlx::query_as(
            "SELECT automation_paused, pause_reason, hourly_cap, daily_cap, min_delay_secs, max_delay_secs, \
             warmup_mode, warmup_day, auto_pause_fail_rate_pct, working_hours_start, working_hours_end, \
             away_message_bn, away_message_en, bot_enabled, default_lang \
             FROM wa_settings WHERE id = 'default' LIMIT 1",
        )
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;

    let Some((paused, reason, hcap, dcap, mind, maxd, wm, wday, apf, ws, we, abn, aen, bot, lang)) = row else {
        return Ok(Json(json!({})));
    };
    Ok(Json(json!({
        "automation_paused": paused,
        "pause_reason": reason,
        "hourly_cap": hcap,
        "daily_cap": dcap,
        "min_delay_secs": mind,
        "max_delay_secs": maxd,
        "warmup_mode": wm,
        "warmup_day": wday,
        "auto_pause_fail_rate_pct": apf,
        "working_hours_start": ws,
        "working_hours_end": we,
        "away_message_bn": abn.unwrap_or_default(),
        "away_message_en": aen.unwrap_or_default(),
        "bot_enabled": bot,
        "default_lang": lang,
    })))
}

#[derive(Deserialize)]
pub struct SettingsPatch {
    pub automation_paused: Option<bool>,
    pub pause_reason: Option<String>,
    pub hourly_cap: Option<i32>,
    pub daily_cap: Option<i32>,
    pub min_delay_secs: Option<i32>,
    pub max_delay_secs: Option<i32>,
    pub warmup_mode: Option<bool>,
    pub warmup_day: Option<i32>,
    pub auto_pause_fail_rate_pct: Option<i32>,
    pub working_hours_start: Option<String>,
    pub working_hours_end: Option<String>,
    pub away_message_bn: Option<String>,
    pub away_message_en: Option<String>,
    pub bot_enabled: Option<bool>,
    pub default_lang: Option<String>,
}

pub async fn patch_settings(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<SettingsPatch>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let mut qb = sqlx::QueryBuilder::new("UPDATE wa_settings SET updated_at = NOW()");
    if let Some(v) = body.automation_paused { qb.push(", automation_paused = ").push_bind(v); }
    if let Some(ref v) = body.pause_reason { qb.push(", pause_reason = ").push_bind(v); }
    if let Some(v) = body.hourly_cap { qb.push(", hourly_cap = ").push_bind(v.clamp(1, 500)); }
    if let Some(v) = body.daily_cap { qb.push(", daily_cap = ").push_bind(v.clamp(1, 2000)); }
    if let Some(v) = body.min_delay_secs { qb.push(", min_delay_secs = ").push_bind(v.clamp(1, 300)); }
    if let Some(v) = body.max_delay_secs { qb.push(", max_delay_secs = ").push_bind(v.clamp(2, 600)); }
    if let Some(v) = body.warmup_mode { qb.push(", warmup_mode = ").push_bind(v); }
    if let Some(v) = body.warmup_day { qb.push(", warmup_day = ").push_bind(v.clamp(1, 60)); }
    if let Some(v) = body.auto_pause_fail_rate_pct { qb.push(", auto_pause_fail_rate_pct = ").push_bind(v.clamp(1, 100)); }
    if let Some(ref v) = body.working_hours_start { qb.push(", working_hours_start = ").push_bind(v); }
    if let Some(ref v) = body.working_hours_end { qb.push(", working_hours_end = ").push_bind(v); }
    if let Some(ref v) = body.away_message_bn { qb.push(", away_message_bn = ").push_bind(v); }
    if let Some(ref v) = body.away_message_en { qb.push(", away_message_en = ").push_bind(v); }
    if let Some(v) = body.bot_enabled { qb.push(", bot_enabled = ").push_bind(v); }
    if let Some(ref v) = body.default_lang { qb.push(", default_lang = ").push_bind(v); }
    qb.push(" WHERE id = 'default'");
    qb.build().execute(pool).await.map_err(db_err)?;
    write_wa_audit(pool, &claims, "wa_update_rules", "whatsapp/settings", json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

// ---------------------------------------------------------------------------
// Queue / Log & Health / Suppressions
// ---------------------------------------------------------------------------

#[derive(Deserialize, Default)]
pub struct QueueQuery {
    pub status: Option<String>,
    pub search: Option<String>,
}

pub async fn list_queue(
    headers: HeaderMap,
    State(state): State<AppState>,
    Query(q): Query<QueueQuery>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let mut qb = sqlx::QueryBuilder::new(
        "SELECT id, phone, direction, msg_type, body, order_number, event_key, status, \
         error_reason, attempts, max_attempts, actor, CAST(created_at AS CHAR) \
         FROM wa_messages WHERE 1=1",
    );
    if let Some(st) = q.status.as_deref().map(str::trim).filter(|s| !s.is_empty() && *s != "all") {
        qb.push(" AND status = ").push_bind(st);
    }
    if let Some(s) = q.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let pat = format!("%{}%", s.to_lowercase());
        qb.push(" AND (phone LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(body) LIKE ")
            .push_bind(pat.clone())
            .push(" OR LOWER(COALESCE(order_number, '')) LIKE ")
            .push_bind(pat)
            .push(")");
    }
    qb.push(" ORDER BY created_at DESC LIMIT 150");

    let rows: Vec<(String, String, String, String, String, Option<String>, Option<String>, String, Option<String>, i32, i32, Option<String>, String)> =
        qb.build_query_as().fetch_all(pool).await.map_err(db_err)?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, phone, dir, mt, body, onum, ekey, st, err, att, maxa, actor, ca)| {
            json!({
                "id": id,
                "phone": phone,
                "direction": dir,
                "msg_type": mt,
                "body": body,
                "order_number": onum,
                "event_key": ekey,
                "status": st,
                "error_reason": err,
                "attempts": att,
                "max_attempts": maxa,
                "actor": actor,
                "created_at": ca.replace(' ', "T") + "Z",
            })
        })
        .collect();
    Ok(Json(json!(items)))
}

pub async fn retry_message(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let row: Option<(String, String)> =
        sqlx::query_as("SELECT phone, body FROM wa_messages WHERE id = ? LIMIT 1")
            .bind(&id)
            .fetch_optional(pool)
            .await
            .map_err(db_err)?;
    let Some((phone, body)) = row else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "code": "NOT_FOUND", "message": "Message not found" } })),
        ));
    };
    let _ = sqlx::query("UPDATE wa_messages SET status = 'queued', next_retry_at = NOW(), updated_at = NOW() WHERE id = ?")
        .bind(&id)
        .execute(pool)
        .await;
    match state.wa_engine.send_text(&phone, &body).await {
        Ok(wa_id) => {
            let _ = sqlx::query(
                "UPDATE wa_messages SET status = 'sent', wa_message_id = ?, attempts = attempts + 1, error_reason = NULL, updated_at = NOW() WHERE id = ?",
            )
            .bind(&wa_id)
            .bind(&id)
            .execute(pool)
            .await;
            state.wa_engine.emit_event(
                "status",
                json!({ "message_id": id, "status": "sent", "wa_message_id": wa_id }),
            );
            Ok(Json(json!({ "status": "sent", "wa_message_id": wa_id })))
        }
        Err(e) => {
            let _ = sqlx::query("UPDATE wa_messages SET error_reason = ?, updated_at = NOW() WHERE id = ?")
                .bind(&e)
                .bind(&id)
                .execute(pool)
                .await;
            state.wa_engine.emit_event(
                "status",
                json!({ "message_id": id, "status": "queued", "error_reason": e }),
            );
            Ok(Json(json!({ "status": "queued", "error_reason": e })))
        }
    }
}

pub async fn get_health(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;

    let (status,): (String,) = sqlx::query_as("SELECT status FROM wa_sessions WHERE id = 'primary' LIMIT 1")
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .unwrap_or_else(|| ("disconnected".to_string(),));

    let (sent_24h,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM wa_messages WHERE direction = 'outbound' AND status IN ('sent','delivered','read') AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)")
        .fetch_one(pool).await.unwrap_or((0,));
    let (sent_1h,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM wa_messages WHERE direction = 'outbound' AND status IN ('sent','delivered','read') AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)")
        .fetch_one(pool).await.unwrap_or((0,));
    let (failed_24h,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM wa_messages WHERE status = 'failed' AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)")
        .fetch_one(pool).await.unwrap_or((0,));
    let (queued_count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM wa_messages WHERE status = 'queued'")
        .fetch_one(pool).await.unwrap_or((0,));
    let (opt_out_count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM wa_suppressions WHERE reason = 'opt_out'")
        .fetch_one(pool).await.unwrap_or((0,));

    let cfg_row: Option<(i32, i32, bool, i32, bool)> = sqlx::query_as(
        "SELECT hourly_cap, daily_cap, warmup_mode, warmup_day, automation_paused FROM wa_settings WHERE id = 'default' LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .unwrap_or(None);
    let (hourly_cap, daily_cap, warmup_mode, warmup_day, automation_paused) =
        cfg_row.unwrap_or((40, 250, true, 1, false));

    let rate = compute_rate_limit(&RateLimitConfig {
        hourly_cap: hourly_cap as i64,
        daily_cap: daily_cap as i64,
        warmup_mode,
        warmup_day: warmup_day as i64,
        sent_last_hour: sent_1h,
        sent_today: sent_24h,
        automation_paused,
    });
    let risk = compute_risk_score(&HealthMetricsInput {
        connected: status == "connected",
        sent_24h,
        failed_24h,
        queued_count,
        opt_out_count,
        warmup_mode,
        automation_paused,
    });

    let sup_rows: Vec<(String, String, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT phone, reason, note, source, CAST(created_at AS CHAR) FROM wa_suppressions ORDER BY created_at DESC LIMIT 100",
    )
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let suppressions: Vec<Value> = sup_rows
        .into_iter()
        .map(|(phone, reason, note, source, ca)| {
            json!({ "phone": phone, "reason": reason, "note": note.unwrap_or_default(), "source": source.unwrap_or_default(), "created_at": ca.replace(' ', "T") + "Z" })
        })
        .collect();

    Ok(Json(json!({
        "risk_score": risk.score,
        "risk_level": risk.level,
        "risk_reasons": risk.reasons,
        "fail_rate_pct": risk.fail_rate_pct,
        "sent_24h": sent_24h,
        "sent_1h": sent_1h,
        "failed_24h": failed_24h,
        "queued_count": queued_count,
        "opt_out_count": opt_out_count,
        "effective_daily_cap": rate.effective_daily_cap,
        "hourly_cap": hourly_cap,
        "rate_allowed": rate.allowed,
        "rate_reason": rate.reason,
        "suppressions": suppressions,
    })))
}

#[derive(Deserialize)]
pub struct SuppressionRequest {
    pub phone: String,
    pub reason: Option<String>,
    pub note: Option<String>,
}

pub async fn add_suppression(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<SuppressionRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let norm = normalize_wa_phone(&body.phone);
    if norm.is_empty() {
        return Err((StatusCode::BAD_REQUEST, Json(json!({ "error": { "code": "INVALID_PHONE", "message": "Phone required" } }))));
    }
    sqlx::query(
        "INSERT INTO wa_suppressions (phone, reason, note, source) VALUES (?, ?, ?, ?) \
         ON DUPLICATE KEY UPDATE reason = VALUES(reason), note = VALUES(note)",
    )
    .bind(&norm)
    .bind(body.reason.as_deref().unwrap_or("manual"))
    .bind(body.note.as_deref().unwrap_or(""))
    .bind(&claims.email)
    .execute(pool)
    .await
    .map_err(db_err)?;
    let _ = sqlx::query("UPDATE wa_conversations SET opted_out = TRUE WHERE phone = ?").bind(&norm).execute(pool).await;
    write_wa_audit(pool, &claims, "wa_add_suppression", &format!("whatsapp/suppressions/{norm}"), json!({ "reason": body.reason })).await;
    Ok(Json(json!({ "ok": true, "phone": norm })))
}

pub async fn delete_suppression(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(phone): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let norm = normalize_wa_phone(&phone);
    sqlx::query("DELETE FROM wa_suppressions WHERE phone = ?").bind(&norm).execute(pool).await.map_err(db_err)?;
    let _ = sqlx::query("UPDATE wa_conversations SET opted_out = FALSE WHERE phone = ?").bind(&norm).execute(pool).await;
    write_wa_audit(pool, &claims, "wa_remove_suppression", &format!("whatsapp/suppressions/{norm}"), json!({})).await;
    Ok(Json(json!({ "deleted": true })))
}

// ---------------------------------------------------------------------------
// Order & Customer Context Panels
// ---------------------------------------------------------------------------

pub async fn get_order_context(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(order_id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let row: Option<(String, String, String)> = sqlx::query_as("SELECT order_number, customer_name, phone FROM orders WHERE id = ? OR order_number = ? LIMIT 1")
        .bind(&order_id)
        .bind(&order_id)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;
    let Some((onum, cname, phone)) = row else {
        return Err((StatusCode::NOT_FOUND, Json(json!({ "error": { "code": "NOT_FOUND", "message": "Order not found" } }))));
    };
    let phone_norm = normalize_wa_phone(&phone);
    let msgs: Vec<(String, String, String, String, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT id, direction, body, status, event_key, error_reason, CAST(created_at AS CHAR) \
         FROM wa_messages WHERE phone = ? ORDER BY created_at DESC LIMIT 30",
    )
    .bind(&phone_norm)
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let messages: Vec<Value> = msgs
        .into_iter()
        .rev()
        .map(|(id, dir, body, st, ek, err, ca)| {
            json!({ "id": id, "direction": dir, "body": body, "status": st, "event_key": ek, "error_reason": err, "created_at": ca.replace(' ', "T") + "Z" })
        })
        .collect();
    Ok(Json(json!({ "phone": phone_norm, "customer_name": cname, "order_number": onum, "messages": messages })))
}

pub async fn get_customer_context(
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(cust_id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let _claims = verify_admin(&headers, &state.config.jwt_secret)?;
    let pool = require_pool(&state)?;
    let row: Option<(String, String)> = sqlx::query_as("SELECT name, phone FROM customers WHERE id = ? OR phone = ? LIMIT 1")
        .bind(&cust_id)
        .bind(&cust_id)
        .fetch_optional(pool)
        .await
        .map_err(db_err)?;
    let Some((cname, phone)) = row else {
        return Err((StatusCode::NOT_FOUND, Json(json!({ "error": { "code": "NOT_FOUND", "message": "Customer not found" } }))));
    };
    let phone_norm = normalize_wa_phone(&phone);
    let msgs: Vec<(String, String, String, String, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT id, direction, body, status, event_key, error_reason, CAST(created_at AS CHAR) \
         FROM wa_messages WHERE phone = ? ORDER BY created_at DESC LIMIT 30",
    )
    .bind(&phone_norm)
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let messages: Vec<Value> = msgs
        .into_iter()
        .rev()
        .map(|(id, dir, body, st, ek, err, ca)| {
            json!({ "id": id, "direction": dir, "body": body, "status": st, "event_key": ek, "error_reason": err, "created_at": ca.replace(' ', "T") + "Z" })
        })
        .collect();
    Ok(Json(json!({ "phone": phone_norm, "customer_name": cname, "messages": messages })))
}

// ---------------------------------------------------------------------------
// Engine Webhook (called by oxidezap/whatsapp-rust bridge)
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct EngineWebhookPayload {
    pub event: String,
    pub status: Option<String>,
    pub phone_number: Option<String>,
    pub display_name: Option<String>,
    pub device_name: Option<String>,
    pub battery_pct: Option<i32>,
    pub qr_data: Option<String>,
    pub encrypted_state_plain: Option<String>,
    pub error: Option<String>,
    pub from: Option<String>,
    pub body: Option<String>,
    pub msg_type: Option<String>,
    pub media_url: Option<String>,
    pub wa_message_id: Option<String>,
    pub message_id: Option<String>,
    pub ack_status: Option<String>,
}

pub async fn engine_webhook(
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(p): Json<EngineWebhookPayload>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let pool = require_pool(&state)?;
    let resolved = resolve_wa_config(pool, &state.config).await;
    if !resolved.engine_secret.is_empty() {
        let provided = headers
            .get("x-wa-engine-secret")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if provided != resolved.engine_secret {
            return Err((
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": { "code": "UNAUTHORIZED", "message": "Invalid engine secret" } })),
            ));
        }
    }

    match p.event.as_str() {
        "session" => {
            let sealed = p
                .encrypted_state_plain
                .as_deref()
                .map(|raw| seal_session_blob(raw, &resolved.session_key));
            let _ = sqlx::query(
                "UPDATE wa_sessions SET \
                 status = COALESCE(?, status), \
                 phone_number = COALESCE(?, phone_number), \
                 display_name = COALESCE(?, display_name), \
                 device_name = COALESCE(?, device_name), \
                 battery_pct = COALESCE(?, battery_pct), \
                 qr_data = COALESCE(?, qr_data), \
                 encrypted_state = COALESCE(?, encrypted_state), \
                 last_error = ?, \
                 last_seen_at = NOW(), \
                 updated_at = NOW() \
                 WHERE id = 'primary'",
            )
            .bind(p.status.as_deref())
            .bind(p.phone_number.as_deref())
            .bind(p.display_name.as_deref())
            .bind(p.device_name.as_deref())
            .bind(p.battery_pct)
            .bind(p.qr_data.as_deref())
            .bind(sealed.as_deref())
            .bind(p.error.as_deref())
            .execute(pool)
            .await;
        }
        "ack" => {
            if let (Some(st), Some(mid)) = (p.ack_status.as_deref(), p.message_id.as_deref().or(p.wa_message_id.as_deref())) {
                let _ = sqlx::query(
                    "UPDATE wa_messages SET status = ?, updated_at = NOW() WHERE id = ? OR wa_message_id = ?",
                )
                .bind(st)
                .bind(mid)
                .bind(mid)
                .execute(pool)
                .await;
            }
        }
        "inbound" => {
            let from_norm = normalize_wa_phone(p.from.as_deref().unwrap_or(""));
            let text = p.body.as_deref().unwrap_or("").trim();
            if from_norm.is_empty() || text.is_empty() {
                return Ok(Json(json!({ "ok": true })));
            }

            // Link latest order by phone tail
            let tail = if from_norm.len() >= 11 {
                format!("%{}", &from_norm[from_norm.len() - 10..])
            } else {
                format!("%{from_norm}")
            };
            let latest_order: Option<(String, String, String, String, i32)> = sqlx::query_as(
                "SELECT id, order_number, customer_name, status, total FROM orders WHERE phone LIKE ? ORDER BY created_at DESC LIMIT 1",
            )
            .bind(&tail)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();

            let (oid, onum, cname) = latest_order
                .as_ref()
                .map(|(i, n, c, _, _)| (Some(i.as_str()), Some(n.as_str()), Some(c.as_str())))
                .unwrap_or((None, None, None));

            let conv_id = upsert_conversation_for_phone(pool, &from_norm, cname, oid, onum, Some(text), true).await;
            let mid = format!("wam-{}", Uuid::new_v4().simple());
            let _ = sqlx::query(
                "INSERT INTO wa_messages (id, conversation_id, phone, direction, msg_type, body, media_url, wa_message_id, order_id, order_number, status) \
                 VALUES (?, ?, ?, 'inbound', ?, ?, ?, ?, ?, ?, 'delivered')",
            )
            .bind(&mid)
            .bind(&conv_id)
            .bind(&from_norm)
            .bind(p.msg_type.as_deref().unwrap_or("text"))
            .bind(text)
            .bind(p.media_url.as_deref())
            .bind(p.wa_message_id.as_deref())
            .bind(oid)
            .bind(onum)
            .execute(pool)
            .await;

            // Handle opt-out / opt-in immediately
            if is_opt_out_command(text) {
                let _ = sqlx::query("INSERT INTO wa_suppressions (phone, reason, source) VALUES (?, 'opt_out', 'inbound_stop') ON DUPLICATE KEY UPDATE reason = 'opt_out'")
                    .bind(&from_norm).execute(pool).await;
                let _ = sqlx::query("UPDATE wa_conversations SET opted_out = TRUE WHERE id = ?").bind(&conv_id).execute(pool).await;
                return Ok(Json(json!({ "ok": true, "action": "opted_out" })));
            }
            if is_opt_in_command(text) {
                let _ = sqlx::query("DELETE FROM wa_suppressions WHERE phone = ? AND reason = 'opt_out'")
                    .bind(&from_norm).execute(pool).await;
                let _ = sqlx::query("UPDATE wa_conversations SET opted_out = FALSE WHERE id = ?").bind(&conv_id).execute(pool).await;
                return Ok(Json(json!({ "ok": true, "action": "opted_in" })));
            }

            // Auto-reply bot (order lookup or menu or away message)
            let settings: Option<(bool, String, String, Option<String>)> = sqlx::query_as(
                "SELECT bot_enabled, working_hours_start, working_hours_end, away_message_bn FROM wa_settings WHERE id = 'default' LIMIT 1",
            )
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();

            if let Some((true, ws, we, away_bn)) = settings {
                let lower = text.to_lowercase();
                let order_reply = if lower.contains("kf-") || lower.contains("status") || lower.contains("অর্ডার") {
                    latest_order.as_ref().map(|(_, num, name, st, total)| {
                        format!("প্রিয় {name}, আপনার সর্বশেষ অর্ডার #{num}-এর বর্তমান অবস্থা: {st}। মোট: ৳{total}।")
                    })
                } else {
                    None
                };
                let reply_text = if !is_within_working_hours(&ws, &we) && away_bn.is_some() && order_reply.is_none() {
                    away_bn
                } else {
                    match_auto_reply(text, order_reply)
                };

                if let Some(rt) = reply_text {
                    let bot_mid = format!("wam-{}", Uuid::new_v4().simple());
                    let _ = sqlx::query(
                        "INSERT INTO wa_messages (id, conversation_id, phone, direction, msg_type, body, order_id, order_number, status, actor) \
                         VALUES (?, ?, ?, 'outbound', 'text', ?, ?, ?, 'queued', 'auto-bot')",
                    )
                    .bind(&bot_mid)
                    .bind(&conv_id)
                    .bind(&from_norm)
                    .bind(&rt)
                    .bind(oid)
                    .bind(onum)
                    .execute(pool)
                    .await;
                    let _ = dispatch_message_to_engine(pool, &state.config, &bot_mid).await;
                }
            }
        }
        _ => {}
    }

    Ok(Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;
    use jsonwebtoken::{encode, EncodingKey, Header};

    #[test]
    fn whatsapp_auth_accepts_admin_claims_without_name_field() {
        let secret = "unit-test-jwt-secret";
        let claims = Claims {
            sub: "user-1".to_string(),
            email: "owner@khandanifood.bd".to_string(),
            role: "owner".to_string(),
            exp: (chrono::Utc::now() + chrono::Duration::hours(1)).timestamp() as usize,
            tv: Some(1),
        };
        let token = encode(
            &Header::default(),
            &claims,
            &EncodingKey::from_secret(secret.as_bytes()),
        )
        .unwrap();

        let mut headers = HeaderMap::new();
        headers.insert(
            "authorization",
            HeaderValue::from_str(&format!("Bearer {token}")).unwrap(),
        );

        let decoded = verify_admin(&headers, secret).expect("verify_admin must accept admin::Claims");
        assert_eq!(decoded.email, "owner@khandanifood.bd");
        assert_eq!(decoded.role, "owner");

        let owner = verify_owner_admin(&headers, secret).expect("verify_owner_admin must accept owner");
        assert_eq!(owner.role, "owner");
    }
}
