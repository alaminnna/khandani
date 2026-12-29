use std::time::Instant;
use axum::{extract::State, Json};
use serde::Serialize;
use crate::state::AppState;

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub instance_id: String,
    pub site_id: String,
    pub version: &'static str,
    pub uptime_sec: u64,
    pub db_connected: bool,
    pub db_latency_ms: Option<u64>,
    pub active_ws: usize,
    pub configured_servers: usize,
}

pub async fn health_check(State(state): State<AppState>) -> Json<HealthResponse> {
    let (db_connected, db_latency_ms) = if let Some(pool) = &state.pool {
        let t0 = Instant::now();
        let ok = sqlx::query("SELECT 1").fetch_one(pool).await.is_ok();
        let ms = t0.elapsed().as_millis() as u64;
        (ok, Some(ms))
    } else {
        (false, None)
    };

    Json(HealthResponse {
        status: "ok",
        instance_id: state.config.instance_id.clone(),
        site_id: state.config.site_id.clone(),
        version: env!("CARGO_PKG_VERSION"),
        uptime_sec: state.uptime_sec(),
        db_connected,
        db_latency_ms,
        active_ws: state.active_ws_count(),
        configured_servers: state.config.server_urls.len(),
    })
}
