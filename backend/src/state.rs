use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};
use std::time::Instant;
use serde_json::Value;
use sqlx::MySqlPool;
use tokio::sync::RwLock;
use crate::config::Config;
use crate::services::media::B2Auth;

#[derive(Clone)]
pub struct CachedPacket {
    pub built_at: Instant,
    pub etag: String,
    pub body: Value,
}

#[derive(Clone)]
pub struct AppState {
    pub config: Config,
    pub pool: Option<MySqlPool>,
    pub started_at: Instant,
    pub active_ws: Arc<AtomicUsize>,
    pub http_client: reqwest::Client,
    pub b2_auth_cache: Arc<RwLock<Option<(B2Auth, Instant)>>>,
    pub bootstrap_cache: Arc<RwLock<Option<CachedPacket>>>,
    pub wa_engine: Arc<crate::services::wa_engine::WaEngineManager>,
}

impl AppState {
    pub fn uptime_sec(&self) -> u64 {
        self.started_at.elapsed().as_secs()
    }

    pub fn active_ws_count(&self) -> usize {
        self.active_ws.load(Ordering::Relaxed)
    }

    pub async fn invalidate_bootstrap_cache(&self) {
        let mut guard = self.bootstrap_cache.write().await;
        *guard = None;
    }
}
