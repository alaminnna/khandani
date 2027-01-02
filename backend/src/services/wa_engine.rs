use std::sync::Arc;
use std::time::Duration;

use base64::Engine;
use qrcode::{render::svg, QrCode};
use sqlx::MySqlPool;
use tokio::sync::{broadcast, Mutex, Notify};
use tokio::task::JoinHandle;
use tracing::{info, warn};
use uuid::Uuid;
use whatsapp_rust::{
    bot::{Bot, BotHandle},
    pair_code::PairCodeOptions,
    proto_helpers::{MessageBuilderExt, MessageExt},
    wacore::types::events::Event,
    waproto::whatsapp as wa,
    Client, Jid, SendRequest,
};

use crate::config::Config;
use crate::services::wa_tidb_store::TiDbWaBackend;
use crate::services::whatsapp::{
    is_opt_in_command, is_opt_out_command, is_within_working_hours, match_auto_reply,
    normalize_wa_phone, resolve_wa_config, upsert_conversation_for_phone,
};

const PRIMARY_SESSION_ID: &str = "primary";

struct RunningBot {
    handle: BotHandle,
    client: Arc<Client>,
    lock_task: JoinHandle<()>,
}

/// Embedded in-process `oxidezap/whatsapp-rust` engine manager backed by encrypted TiDB storage.
/// Runs inside `khandani-backend` as a background Tokio task — no separate service,
/// no local SQLite disk, no WA_ENGINE_URL, and no WA_ENGINE_SECRET required.
pub struct WaEngineManager {
    inner: Mutex<Option<RunningBot>>,
    send_lock: Mutex<()>,
    qr_notify: Arc<Notify>,
    code_notify: Arc<Notify>,
    latest_qr: Arc<Mutex<Option<String>>>,
    latest_code: Arc<Mutex<Option<String>>>,
    events_tx: broadcast::Sender<String>,
}

impl Default for WaEngineManager {
    fn default() -> Self {
        Self::new()
    }
}

impl WaEngineManager {
    pub fn new() -> Self {
        let (events_tx, _) = broadcast::channel(128);
        Self {
            inner: Mutex::new(None),
            send_lock: Mutex::new(()),
            qr_notify: Arc::new(Notify::new()),
            code_notify: Arc::new(Notify::new()),
            latest_qr: Arc::new(Mutex::new(None)),
            latest_code: Arc::new(Mutex::new(None)),
            events_tx,
        }
    }

    pub fn emit_event(&self, event_type: &str, payload: serde_json::Value) {
        let msg = serde_json::json!({
            "type": event_type,
            "ts": chrono::Utc::now().to_rfc3339(),
            "data": payload,
        })
        .to_string();
        let _ = self.events_tx.send(msg);
    }

    pub fn subscribe_events(&self) -> broadcast::Receiver<String> {
        self.events_tx.subscribe()
    }

    pub async fn is_running(&self) -> bool {
        self.inner.lock().await.is_some()
    }

    /// Returns live `(has_client, phone_number, push_name)` from the running in-process client.
    pub async fn live_identity(&self) -> (bool, Option<String>, Option<String>) {
        let inner = self.inner.lock().await;
        if let Some(bot) = inner.as_ref() {
            let pn = bot.client.pn().map(|j| normalize_wa_phone(&j.user));
            let name = {
                let n = bot.client.push_name();
                if n.trim().is_empty() { None } else { Some(n) }
            };
            (true, pn.filter(|s| !s.is_empty()), name)
        } else {
            (false, None, None)
        }
    }

    /// Reads identity from live client first, then falls back to the encrypted TiDB device record,
    /// and persists discovered values into `wa_sessions`.
    pub async fn sync_identity(
        &self,
        pool: &MySqlPool,
        cfg: &Config,
    ) -> (bool, Option<String>, Option<String>, Option<String>) {
        let (running, mut phone, mut name) = self.live_identity().await;
        let mut device_name: Option<String> = if running {
            Some("Khandani Business Web".to_string())
        } else {
            None
        };

        if phone.is_none() || name.is_none() {
            let resolved = resolve_wa_config(pool, cfg).await;
            let enc_row: Option<(String,)> = sqlx::query_as(
                "SELECT value_enc FROM wa_kv_store WHERE session_id = ? AND namespace = 'device' LIMIT 1",
            )
            .bind(PRIMARY_SESSION_ID)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();

            if let Some((enc,)) = enc_row {
                if let Some(plain) = crate::services::whatsapp::open_session_blob(&enc, &resolved.session_key) {
                    if let Ok(dev) = serde_json::from_str::<whatsapp_rust::wacore::store::Device>(&plain) {
                        if phone.is_none() {
                            phone = dev
                                .pn
                                .as_ref()
                                .map(|j| normalize_wa_phone(&j.user))
                                .filter(|s| !s.is_empty());
                        }
                        if name.is_none() && !dev.push_name.trim().is_empty() {
                            name = Some(dev.push_name.clone());
                        }
                        if device_name.is_none() && (dev.pn.is_some() || dev.lid.is_some()) {
                            device_name = Some("Khandani Business Web".to_string());
                        }
                    }
                }
            }
        }

        if phone.is_some() || name.is_some() || device_name.is_some() {
            let _ = sqlx::query(
                "UPDATE wa_sessions SET \
                 phone_number = COALESCE(?, phone_number), \
                 display_name = COALESCE(?, display_name), \
                 device_name = COALESCE(?, device_name), \
                 last_seen_at = IF(status = 'connected', NOW(), last_seen_at), \
                 updated_at = NOW() \
                 WHERE id = 'primary'",
            )
            .bind(phone.as_deref())
            .bind(name.as_deref())
            .bind(device_name.as_deref())
            .execute(pool)
            .await;
        }

        (running, phone, name, device_name)
    }

    async fn stop_existing(&self) {
        let existing = self.inner.lock().await.take();
        if let Some(bot) = existing {
            bot.lock_task.abort();
            let _ = tokio::time::timeout(Duration::from_secs(3), bot.handle.shutdown()).await;
        }
    }

    fn spawn_lock_renewer(pool: MySqlPool, instance_id: String) -> JoinHandle<()> {
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_secs(15));
            loop {
                ticker.tick().await;
                TiDbWaBackend::renew_lock(&pool, PRIMARY_SESSION_ID, &instance_id).await;
            }
        })
    }

    async fn mark_session_error(pool: &MySqlPool, msg: &str) {
        let _ = sqlx::query(
            "UPDATE wa_sessions SET last_error = ?, updated_at = NOW() WHERE id = 'primary'",
        )
        .bind(msg)
        .execute(pool)
        .await;
    }

    /// Automatically restores a previously paired WhatsApp session from TiDB on backend boot/wake.
    /// Acquires the distributed `wa_instance_lock` so two backend instances never collide on one session.
    /// Returns `true` if a saved device existed and restore was started.
    pub async fn try_auto_restore_on_boot(self: Arc<Self>, pool: MySqlPool, cfg: Config) -> bool {
        if !TiDbWaBackend::try_acquire_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await {
            info!(
                "WhatsApp session lock held by another instance; skipping auto-restore on [{}]",
                cfg.instance_id
            );
            return false;
        }

        let resolved = resolve_wa_config(&pool, &cfg).await;
        let (backend, has_device) = match TiDbWaBackend::load_or_create(
            pool.clone(),
            PRIMARY_SESSION_ID.to_string(),
            resolved.session_key,
        )
        .await
        {
            Ok(v) => v,
            Err(e) => {
                warn!("Failed to load WhatsApp session from TiDB: {e}");
                Self::mark_session_error(&pool, &format!("TiDB session load failed: {e}")).await;
                TiDbWaBackend::release_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await;
                return false;
            }
        };

        if !has_device {
            info!("No paired WhatsApp device found in TiDB; awaiting QR scan.");
            TiDbWaBackend::release_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await;
            return false;
        }

        self.stop_existing().await;
        info!(
            "Restoring paired WhatsApp session from TiDB on instance [{}] (no QR required)...",
            cfg.instance_id
        );
        let _ = sqlx::query(
            "UPDATE wa_sessions SET status = 'connecting', last_error = NULL, updated_at = NOW() WHERE id = 'primary'",
        )
        .execute(&pool)
        .await;

        let code_notify = self.code_notify.clone();
        let latest_code = self.latest_code.clone();
        let pool_ev = pool.clone();
        let engine_for_flush = self.clone();

        let bot = match Bot::builder()
            .with_backend(backend)
            .on_event(move |event, client| {
                let pool_ev = pool_ev.clone();
                let code_notify = code_notify.clone();
                let latest_code = latest_code.clone();
                let engine_for_flush = engine_for_flush.clone();
                async move {
                    handle_wa_event(
                        event,
                        client,
                        pool_ev,
                        code_notify,
                        latest_code,
                        Some(engine_for_flush),
                    )
                    .await;
                }
            })
            .build()
            .await
        {
            Ok(b) => b,
            Err(e) => {
                warn!("Failed to restore WhatsApp bot from TiDB: {e}");
                Self::mark_session_error(&pool, &format!("Auto-restore failed: {e}")).await;
                TiDbWaBackend::release_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await;
                return false;
            }
        };

        let handle = bot.spawn();
        let client = handle.client();
        let lock_task = Self::spawn_lock_renewer(pool, cfg.instance_id);
        *self.inner.lock().await = Some(RunningBot {
            handle,
            client,
            lock_task,
        });
        true
    }

    /// Reconnects using the saved TiDB session without destroying it with a new QR.
    /// Returns `Ok(true)` if a saved device was found and reconnection started,
    /// `Ok(false)` if no saved device exists (caller should generate a QR).
    pub async fn reconnect_saved_session(self: &Arc<Self>, pool: MySqlPool, cfg: &Config) -> bool {
        let has_saved: Option<(i64,)> = sqlx::query_as(
            "SELECT COUNT(*) FROM wa_kv_store WHERE session_id = ? AND namespace = 'device'",
        )
        .bind(PRIMARY_SESSION_ID)
        .fetch_optional(&pool)
        .await
        .ok()
        .flatten();
        if has_saved.map(|(c,)| c).unwrap_or(0) == 0 {
            return false;
        }
        self.clone().try_auto_restore_on_boot(pool, cfg.clone()).await
    }

    /// Graceful shutdown hook: stops bot cleanly and releases TiDB instance lock.
    pub async fn graceful_shutdown(&self, pool: &MySqlPool, instance_id: &str) {
        info!("Shutting down embedded WhatsApp engine on [{instance_id}]...");
        self.stop_existing().await;
        TiDbWaBackend::release_lock(pool, PRIMARY_SESSION_ID, instance_id).await;
    }

    /// Starts an embedded WhatsApp Web pairing session persisted in TiDB and waits for the SVG QR.
    pub async fn start_qr_pairing(
        self: &Arc<Self>,
        pool: MySqlPool,
        cfg: &Config,
    ) -> Result<String, String> {
        if !TiDbWaBackend::try_acquire_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await {
            return Err("Another backend instance currently holds the WhatsApp session lock. Retry in a few seconds.".to_string());
        }

        self.stop_existing().await;
        *self.latest_qr.lock().await = None;

        let _ = sqlx::query(
            "UPDATE wa_sessions SET status = 'connecting', qr_data = NULL, last_error = NULL, updated_at = NOW() WHERE id = 'primary'",
        )
        .execute(&pool)
        .await;

        let resolved = resolve_wa_config(&pool, cfg).await;
        let (backend, _has_device) = TiDbWaBackend::load_or_create(
            pool.clone(),
            PRIMARY_SESSION_ID.to_string(),
            resolved.session_key,
        )
        .await
        .map_err(|e| format!("Failed to open TiDB WhatsApp store: {e}"))?;

        let qr_notify = self.qr_notify.clone();
        let latest_qr = self.latest_qr.clone();
        let code_notify = self.code_notify.clone();
        let latest_code = self.latest_code.clone();
        let pool_ev = pool.clone();
        let pool_qr_outer = pool.clone();
        let engine_for_flush = self.clone();

        let bot = Bot::builder()
            .with_backend(backend)
            .on_qr_code(move |code: String, _timeout| {
                let pool_qr = pool_qr_outer.clone();
                let qr_notify = qr_notify.clone();
                let latest_qr = latest_qr.clone();
                async move {
                    if let Some(svg_url) = qr_to_svg_data_url(&code) {
                        *latest_qr.lock().await = Some(svg_url.clone());
                        let _ = sqlx::query(
                            "UPDATE wa_sessions SET status = 'qr_ready', qr_data = ?, last_error = NULL, updated_at = NOW() WHERE id = 'primary'",
                        )
                        .bind(&svg_url)
                        .execute(&pool_qr)
                        .await;
                        qr_notify.notify_waiters();
                    }
                }
            })
            .on_event(move |event, client| {
                let pool_ev = pool_ev.clone();
                let code_notify = code_notify.clone();
                let latest_code = latest_code.clone();
                let engine_for_flush = engine_for_flush.clone();
                async move {
                    handle_wa_event(
                        event,
                        client,
                        pool_ev,
                        code_notify,
                        latest_code,
                        Some(engine_for_flush),
                    )
                    .await;
                }
            })
            .build()
            .await
            .map_err(|e| format!("Failed to initialize embedded WhatsApp engine: {e}"))?;

        let handle = bot.spawn();
        let client = handle.client();
        let lock_task = Self::spawn_lock_renewer(pool, cfg.instance_id.clone());
        *self.inner.lock().await = Some(RunningBot {
            handle,
            client,
            lock_task,
        });

        let wait_res = tokio::time::timeout(Duration::from_secs(10), async {
            loop {
                if let Some(qr) = self.latest_qr.lock().await.clone() {
                    return qr;
                }
                self.qr_notify.notified().await;
            }
        })
        .await;

        match wait_res {
            Ok(qr) => Ok(qr),
            Err(_) => Err("WhatsApp Web is still generating the QR code. Wait a moment and refresh.".to_string()),
        }
    }

    /// Starts an embedded WhatsApp pairing session using an 8-char phone pairing code.
    pub async fn start_pairing_code(
        self: &Arc<Self>,
        pool: MySqlPool,
        cfg: &Config,
        phone_number: String,
    ) -> Result<String, String> {
        if !TiDbWaBackend::try_acquire_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await {
            return Err("Another backend instance currently holds the WhatsApp session lock. Retry in a few seconds.".to_string());
        }

        self.stop_existing().await;
        *self.latest_code.lock().await = None;

        let norm = normalize_wa_phone(&phone_number);
        if norm.is_empty() {
            return Err("Invalid phone number".to_string());
        }

        let _ = sqlx::query(
            "UPDATE wa_sessions SET status = 'connecting', pairing_code = NULL, last_error = NULL, updated_at = NOW() WHERE id = 'primary'",
        )
        .execute(&pool)
        .await;

        let resolved = resolve_wa_config(&pool, cfg).await;
        let (backend, _has_device) = TiDbWaBackend::load_or_create(
            pool.clone(),
            PRIMARY_SESSION_ID.to_string(),
            resolved.session_key,
        )
        .await
        .map_err(|e| format!("Failed to open TiDB WhatsApp store: {e}"))?;

        let code_notify = self.code_notify.clone();
        let latest_code = self.latest_code.clone();
        let pool_ev = pool.clone();
        let engine_for_flush = self.clone();

        let opts = PairCodeOptions {
            phone_number: norm,
            show_push_notification: true,
            ..Default::default()
        };

        let bot = Bot::builder()
            .with_backend(backend)
            .with_pair_code(opts)
            .on_event(move |event, client| {
                let pool_ev = pool_ev.clone();
                let code_notify = code_notify.clone();
                let latest_code = latest_code.clone();
                let engine_for_flush = engine_for_flush.clone();
                async move {
                    handle_wa_event(
                        event,
                        client,
                        pool_ev,
                        code_notify,
                        latest_code,
                        Some(engine_for_flush),
                    )
                    .await;
                }
            })
            .build()
            .await
            .map_err(|e| format!("Failed to initialize pairing session: {e}"))?;

        let handle = bot.spawn();
        let client = handle.client();
        let lock_task = Self::spawn_lock_renewer(pool, cfg.instance_id.clone());
        *self.inner.lock().await = Some(RunningBot {
            handle,
            client,
            lock_task,
        });

        let wait_res = tokio::time::timeout(Duration::from_secs(12), async {
            loop {
                if let Some(code) = self.latest_code.lock().await.clone() {
                    return code;
                }
                self.code_notify.notified().await;
            }
        })
        .await;

        match wait_res {
            Ok(code) => Ok(code),
            Err(_) => Err("Pairing code is still being requested from WhatsApp. Try again shortly.".to_string()),
        }
    }

    pub async fn logout(&self, pool: &MySqlPool, instance_id: &str) {
        self.stop_existing().await;
        *self.latest_qr.lock().await = None;
        *self.latest_code.lock().await = None;
        TiDbWaBackend::clear_session_in_tidb(pool, PRIMARY_SESSION_ID).await;
        TiDbWaBackend::release_lock(pool, PRIMARY_SESSION_ID, instance_id).await;
        let _ = sqlx::query(
            "UPDATE wa_sessions SET status = 'logged_out', phone_number = NULL, display_name = NULL, \
             device_name = NULL, qr_data = NULL, pairing_code = NULL, encrypted_state = NULL, updated_at = NOW() WHERE id = 'primary'",
        )
        .execute(pool)
        .await;
    }

    /// Sends a plain text message through the embedded `oxidezap/whatsapp-rust` client.
    /// Serialized by `send_lock` so two concurrent admin/order sends never race.
    pub async fn send_text(&self, phone: &str, body: &str) -> Result<String, String> {
        let _guard = self.send_lock.lock().await;
        let client = {
            let inner = self.inner.lock().await;
            inner.as_ref().map(|b| b.client.clone())
        };
        let Some(client) = client else {
            return Err("WhatsApp not connected — message queued safely until paired via QR.".to_string());
        };
        let norm = normalize_wa_phone(phone);
        if norm.is_empty() {
            return Err("Invalid destination phone number".to_string());
        }
        let jid: Jid = format!("{norm}@s.whatsapp.net")
            .parse()
            .map_err(|e| format!("Invalid WhatsApp JID: {e}"))?;
        let res = client
            .send(SendRequest::new(&jid, wa::Message::text(body)))
            .await
            .map_err(|e| format!("Send failed: {e}"))?;
        Ok(res.message_id.to_string())
    }

    /// Dispatches a single queued `wa_messages` row immediately via the embedded engine.
    pub async fn dispatch_message_by_id(&self, pool: &MySqlPool, msg_id: &str) {
        let row: Option<(String, String, i32, i32)> = sqlx::query_as(
            "SELECT phone, body, attempts, max_attempts FROM wa_messages \
             WHERE id = ? AND direction = 'outbound' AND status = 'queued' LIMIT 1",
        )
        .bind(msg_id)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();
        let Some((phone, body, attempts, max_attempts)) = row else {
            return;
        };
        match self.send_text(&phone, &body).await {
            Ok(wa_msg_id) => {
                let _ = sqlx::query(
                    "UPDATE wa_messages SET status = 'sent', wa_message_id = ?, attempts = attempts + 1, \
                     error_reason = NULL, updated_at = NOW() WHERE id = ?",
                )
                .bind(&wa_msg_id)
                .bind(msg_id)
                .execute(pool)
                .await;
            }
            Err(err) => {
                let next_attempts = attempts + 1;
                let max_a = max_attempts.max(1);
                let next_status = if next_attempts >= max_a { "failed" } else { "queued" };
                let _ = sqlx::query(
                    "UPDATE wa_messages SET status = ?, attempts = ?, error_reason = ?, \
                     next_retry_at = DATE_ADD(NOW(), INTERVAL 2 MINUTE), updated_at = NOW() WHERE id = ?",
                )
                .bind(next_status)
                .bind(next_attempts)
                .bind(&err)
                .bind(msg_id)
                .execute(pool)
                .await;
            }
        }
    }

    /// Flushes queued outbound messages after reconnect or boot restore.
    /// Uses the real `wa_messages` schema columns (`attempts`, `max_attempts`, `updated_at`).
    pub async fn flush_queued_messages(&self, pool: &MySqlPool) {
        let rows: Vec<(String, String, String, i32, i32)> = match sqlx::query_as(
            "SELECT id, phone, body, attempts, max_attempts FROM wa_messages \
             WHERE direction = 'outbound' AND status = 'queued' \
               AND (next_retry_at IS NULL OR next_retry_at <= NOW()) \
             ORDER BY created_at ASC LIMIT 25",
        )
        .fetch_all(pool)
        .await
        {
            Ok(r) => r,
            Err(e) => {
                warn!("Failed to fetch queued WhatsApp messages: {e}");
                return;
            }
        };

        if rows.is_empty() {
            return;
        }
        info!("Flushing {} queued WhatsApp message(s)...", rows.len());
        for (id, phone, body, attempts, max_attempts) in rows {
            match self.send_text(&phone, &body).await {
                Ok(wa_msg_id) => {
                    let _ = sqlx::query(
                        "UPDATE wa_messages SET status = 'sent', wa_message_id = ?, attempts = attempts + 1, \
                         error_reason = NULL, updated_at = NOW() WHERE id = ?",
                    )
                    .bind(&wa_msg_id)
                    .bind(&id)
                    .execute(pool)
                    .await;
                }
                Err(err) => {
                    let next_attempts = attempts + 1;
                    let max_a = max_attempts.max(1);
                    let next_status = if next_attempts >= max_a { "failed" } else { "queued" };
                    let _ = sqlx::query(
                        "UPDATE wa_messages SET status = ?, attempts = ?, error_reason = ?, \
                         next_retry_at = DATE_ADD(NOW(), INTERVAL 2 MINUTE), updated_at = NOW() WHERE id = ?",
                    )
                    .bind(next_status)
                    .bind(next_attempts)
                    .bind(&err)
                    .bind(&id)
                    .execute(pool)
                    .await;
                }
            }
            tokio::time::sleep(Duration::from_millis(800)).await;
        }
    }
}

pub fn qr_to_svg_data_url(raw_qr: &str) -> Option<String> {
    let code = QrCode::new(raw_qr.as_bytes()).ok()?;
    let svg_str = code
        .render::<svg::Color>()
        .min_dimensions(240, 240)
        .dark_color(svg::Color("#111827"))
        .light_color(svg::Color("#ffffff"))
        .build();
    let b64 = base64::engine::general_purpose::STANDARD.encode(svg_str.as_bytes());
    Some(format!("data:image/svg+xml;base64,{b64}"))
}

/// Resolves a sender JID (possibly `@lid`) to a normalized Bangladesh/international phone number.
async fn resolve_sender_phone(
    client: &Client,
    sender: &Jid,
    sender_alt: Option<&Jid>,
) -> String {
    if sender.server.is_pn_family() {
        let p = normalize_wa_phone(&sender.user);
        if !p.is_empty() {
            return p;
        }
    }
    if let Some(alt) = sender_alt {
        if alt.server.is_pn_family() {
            let p = normalize_wa_phone(&alt.user);
            if !p.is_empty() {
                return p;
            }
        }
    }
    if sender.server.is_lid_family() {
        if let Ok(Some(entry)) = client.get_lid_pn_entry(sender).await {
            let p = normalize_wa_phone(&entry.phone_number);
            if !p.is_empty() {
                return p;
            }
        }
    }
    normalize_wa_phone(&sender.user)
}

async fn handle_wa_event(
    event: Arc<Event>,
    client: Arc<Client>,
    pool: MySqlPool,
    code_notify: Arc<Notify>,
    latest_code: Arc<Mutex<Option<String>>>,
    engine_for_flush: Option<Arc<WaEngineManager>>,
) {
    match &*event {
        Event::PairingCode(pc) => {
            *latest_code.lock().await = Some(pc.code.clone());
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'pairing_code', pairing_code = ?, last_error = NULL, updated_at = NOW() WHERE id = 'primary'",
            )
            .bind(&pc.code)
            .execute(&pool)
            .await;
            code_notify.notify_waiters();
        }
        Event::PairingQrCode(qr) => {
            if let Some(svg_url) = qr_to_svg_data_url(&qr.code) {
                let _ = sqlx::query(
                    "UPDATE wa_sessions SET status = 'qr_ready', qr_data = ?, last_error = NULL, updated_at = NOW() WHERE id = 'primary'",
                )
                .bind(&svg_url)
                .execute(&pool)
                .await;
            }
        }
        Event::Connected(_) => {
            let phone_number = client.pn().map(|j| normalize_wa_phone(&j.user)).filter(|s| !s.is_empty());
            let push_name = {
                let n = client.push_name();
                if n.trim().is_empty() { None } else { Some(n) }
            };
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'connected', \
                 phone_number = COALESCE(?, phone_number), \
                 display_name = COALESCE(?, display_name), \
                 device_name = 'Khandani Business Web', \
                 qr_data = NULL, pairing_code = NULL, last_error = NULL, \
                 last_seen_at = NOW(), updated_at = NOW() WHERE id = 'primary'",
            )
            .bind(phone_number.as_deref())
            .bind(push_name.as_deref())
            .execute(&pool)
            .await;
            info!(
                "WhatsApp connected (phone: {:?}, display_name: {:?})",
                phone_number, push_name
            );
            if let Some(engine) = engine_for_flush.as_ref() {
                engine.emit_event(
                    "presence",
                    serde_json::json!({ "status": "connected", "phone_number": phone_number, "display_name": push_name }),
                );
                let engine_clone = engine.clone();
                let pool_flush = pool.clone();
                tokio::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(2)).await;
                    engine_clone.flush_queued_messages(&pool_flush).await;
                });
            }
        }
        Event::Disconnected(_) => {
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'disconnected', last_seen_at = NOW(), updated_at = NOW() WHERE id = 'primary'",
            )
            .execute(&pool)
            .await;
            if let Some(engine) = engine_for_flush.as_ref() {
                engine.emit_event("presence", serde_json::json!({ "status": "disconnected" }));
            }
        }
        Event::LoggedOut(_) => {
            TiDbWaBackend::clear_session_in_tidb(&pool, PRIMARY_SESSION_ID).await;
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'logged_out', phone_number = NULL, display_name = NULL, \
                 device_name = NULL, qr_data = NULL, pairing_code = NULL, encrypted_state = NULL, updated_at = NOW() WHERE id = 'primary'",
            )
            .execute(&pool)
            .await;
            if let Some(engine) = engine_for_flush.as_ref() {
                engine.emit_event("presence", serde_json::json!({ "status": "logged_out" }));
            }
        }
        Event::Messages(batch) => {
            for msg in batch.messages.iter() {
                if msg.info.source.is_from_me {
                    continue;
                }
                let Some(text) = msg.message.text_content() else {
                    continue;
                };
                let text = text.trim();
                if text.is_empty() {
                    continue;
                }
                let from_norm = resolve_sender_phone(
                    &client,
                    &msg.info.source.sender,
                    msg.info.source.sender_alt.as_ref(),
                )
                .await;
                if from_norm.is_empty() {
                    continue;
                }

                let tail = if from_norm.len() >= 10 {
                    format!("%{}", &from_norm[from_norm.len() - 10..])
                } else {
                    format!("%{from_norm}")
                };
                let latest_order: Option<(String, String, String, String, i32)> = sqlx::query_as(
                    "SELECT id, order_number, customer_name, status, total FROM orders WHERE phone LIKE ? ORDER BY created_at DESC LIMIT 1",
                )
                .bind(&tail)
                .fetch_optional(&pool)
                .await
                .ok()
                .flatten();

                let (oid, onum, cname) = latest_order
                    .as_ref()
                    .map(|(i, n, c, _, _)| (Some(i.as_str()), Some(n.as_str()), Some(c.as_str())))
                    .unwrap_or((None, None, None));

                let in_idemp = format!("in:{}:{}", msg.info.id, from_norm);
                let already_in: Option<(String,)> = sqlx::query_as(
                    "SELECT id FROM wa_messages WHERE idempotency_key = ? LIMIT 1",
                )
                .bind(&in_idemp)
                .fetch_optional(&pool)
                .await
                .ok()
                .flatten();
                if already_in.is_some() {
                    continue;
                }

                let conv_id =
                    upsert_conversation_for_phone(&pool, &from_norm, cname, oid, onum, Some(text), true).await;
                let mid = format!("wam-{}", Uuid::new_v4().simple());
                let insert_res = sqlx::query(
                    "INSERT INTO wa_messages (id, conversation_id, phone, direction, msg_type, body, order_id, order_number, status, idempotency_key) \
                     VALUES (?, ?, ?, 'inbound', 'text', ?, ?, ?, 'delivered', ?)",
                )
                .bind(&mid)
                .bind(&conv_id)
                .bind(&from_norm)
                .bind(text)
                .bind(oid)
                .bind(onum)
                .bind(&in_idemp)
                .execute(&pool)
                .await;
                if insert_res.is_err() {
                    continue;
                }

                if let Some(engine) = engine_for_flush.as_ref() {
                    engine.emit_event(
                        "message",
                        serde_json::json!({ "conversation_id": conv_id, "message_id": mid, "direction": "inbound", "phone": from_norm }),
                    );
                }

                if is_opt_out_command(text) {
                    let _ = sqlx::query(
                        "INSERT INTO wa_suppressions (phone, reason, source) VALUES (?, 'opt_out', 'inbound_stop') \
                         ON DUPLICATE KEY UPDATE reason = 'opt_out'",
                    )
                    .bind(&from_norm)
                    .execute(&pool)
                    .await;
                    let _ = sqlx::query("UPDATE wa_conversations SET opted_out = TRUE WHERE id = ?")
                        .bind(&conv_id)
                        .execute(&pool)
                        .await;
                    continue;
                }
                if is_opt_in_command(text) {
                    let _ = sqlx::query("DELETE FROM wa_suppressions WHERE phone = ? AND reason = 'opt_out'")
                        .bind(&from_norm)
                        .execute(&pool)
                        .await;
                    let _ = sqlx::query("UPDATE wa_conversations SET opted_out = FALSE WHERE id = ?")
                        .bind(&conv_id)
                        .execute(&pool)
                        .await;
                    continue;
                }

                let settings: Option<(bool, String, String, Option<String>)> = sqlx::query_as(
                    "SELECT bot_enabled, working_hours_start, working_hours_end, away_message_bn FROM wa_settings WHERE id = 'default' LIMIT 1",
                )
                .fetch_optional(&pool)
                .await
                .ok()
                .flatten();

                // Respect per-conversation bot pause so admin handoffs never get interrupted
                let conv_paused: bool = sqlx::query_as::<_, (bool,)>(
                    "SELECT bot_paused FROM wa_conversations WHERE id = ? LIMIT 1",
                )
                .bind(&conv_id)
                .fetch_optional(&pool)
                .await
                .ok()
                .flatten()
                .map(|(p,)| p)
                .unwrap_or(false);

                if conv_paused {
                    continue;
                }

                if let Some((true, ws, we, away_bn)) = settings {
                    let lower = text.to_lowercase();
                    let handoff_reason = crate::services::whatsapp::classify_handoff_reason(text);
                    let reply_text: Option<String>;
                    let mut should_pause_for_human = false;
                    let mut pause_tag: Option<&str> = None;

                    if let Some(reason) = handoff_reason {
                        should_pause_for_human = true;
                        pause_tag = Some(reason);
                        reply_text = Some(
                            "আপনার বার্তাটি আমাদের অ্যাডমিন টিমের কাছে পৌঁছে দেওয়া হয়েছে। খুব শীঘ্রই একজন প্রতিনিধি আপনাকে এখানেই উত্তর দেবেন। ধৈর্য ধরার জন্য ধন্যবাদ!".to_string(),
                        );
                    } else if let Some(req_order_num) = crate::services::whatsapp::extract_order_number(text) {
                        let found: Option<(String, String, String, String, i32, i32)> = sqlx::query_as(
                            "SELECT order_number, customer_name, phone, status, total, delivery_charge FROM orders WHERE UPPER(order_number) = ? LIMIT 1",
                        )
                        .bind(&req_order_num)
                        .fetch_optional(&pool)
                        .await
                        .ok()
                        .flatten();
                        reply_text = match found {
                            Some((num, name, ophone, st, total, del)) => {
                                let onorm = normalize_wa_phone(&ophone);
                                let otail = if onorm.len() >= 10 { &onorm[onorm.len() - 10..] } else { &onorm };
                                let stail = if from_norm.len() >= 10 { &from_norm[from_norm.len() - 10..] } else { &from_norm };
                                if !otail.is_empty() && otail == stail {
                                    Some(format!(
                                        "প্রিয় {name}, আপনার অর্ডার #{num}-এর অবস্থা: {st}।\n• মোট: ৳{total} (ডেলিভারি ৳{del})\n\nঅন্য কোনো সহায়তায় লিখুন: admin"
                                    ))
                                } else {
                                    Some(
                                        "গোপনীয়তার স্বার্থে অন্য নম্বরের অর্ডার তথ্য দেখানো যায় না। অনুগ্রহ করে অর্ডারের সাথে যুক্ত মোবাইল নম্বর থেকে মেসেজ করুন অথবা অ্যাডমিনের সাথে কথা বলতে লিখুন: admin".to_string(),
                                    )
                                }
                            }
                            None => Some(format!(
                                "দুঃখিত, #{req_order_num} নম্বরটি খুঁজে পাওয়া যায়নি। অনুগ্রহ করে সঠিক অর্ডার নম্বর দিন অথবা লিখুন: admin"
                            )),
                        };
                    } else if let Some(req_phone) = crate::services::whatsapp::extract_bd_phone(text) {
                        let rtail = if req_phone.len() >= 10 { &req_phone[req_phone.len() - 10..] } else { &req_phone };
                        let stail = if from_norm.len() >= 10 { &from_norm[from_norm.len() - 10..] } else { &from_norm };
                        if rtail == stail {
                            reply_text = match &latest_order {
                                Some((_, num, name, st, total)) => Some(format!(
                                    "প্রিয় {name}, আপনার সর্বশেষ অর্ডার #{num}-এর অবস্থা: {st}। মোট: ৳{total}।\n\nসহায়তার জন্য লিখুন: admin"
                                )),
                                None => Some("এই নম্বরে এখনো কোনো অর্ডার পাওয়া যায়নি। অর্ডার করতে ভিজিট করুন: https://khandanifood.bd/products".to_string()),
                            };
                        } else {
                            reply_text = Some(
                                "গোপনীয়তার স্বার্থে অন্য মোবাইল নম্বরের অর্ডার তথ্য দেখানো যায় না। অনুগ্রহ করে অর্ডারের নম্বর থেকে মেসেজ করুন অথবা লিখুন: admin".to_string(),
                            );
                        }
                    } else {
                        let order_reply = if lower.contains("status")
                            || lower.contains("অর্ডার")
                            || lower.contains("order koi")
                            || lower.contains("স্ট্যাটাস")
                        {
                            latest_order.as_ref().map(|(_, num, name, st, total)| {
                                format!("প্রিয় {name}, আপনার সর্বশেষ অর্ডার #{num}-এর বর্তমান অবস্থা: {st}। মোট: ৳{total}।\n\nপ্রতিনিধির সাথে কথা বলতে লিখুন: admin")
                            })
                        } else {
                            None
                        };
                        if !is_within_working_hours(&ws, &we) && away_bn.is_some() && order_reply.is_none() {
                            reply_text = away_bn;
                        } else if let Some(matched) = match_auto_reply(text, order_reply) {
                            reply_text = Some(matched);
                        } else {
                            // Low confidence / beyond bot understanding -> hand off cleanly without looping
                            should_pause_for_human = true;
                            pause_tag = Some("low_confidence");
                            reply_text = Some(
                                "ধন্যবাদ আপনার মেসেজের জন্য! আমাদের টিমকে জানানো হয়েছে — খুব শীঘ্রই একজন প্রতিনিধি আপনাকে এখানেই উত্তর দেবেন।\n(দ্রুত অর্ডার স্ট্যাটাস জানতে লিখুন: status)".to_string(),
                            );
                        }
                    }

                    if should_pause_for_human {
                        let _ = sqlx::query(
                            "UPDATE wa_conversations SET bot_paused = TRUE, handoff_reason = ?, assigned_staff = COALESCE(assigned_staff, 'owner') WHERE id = ?",
                        )
                        .bind(pause_tag)
                        .bind(&conv_id)
                        .execute(&pool)
                        .await;
                    }

                    if let Some(rt) = reply_text {
                        let chat = msg.info.source.chat.clone();
                        let send_res = client.send(SendRequest::new(&chat, wa::Message::text(&rt))).await;
                        let (st, err) = match send_res {
                            Ok(_) => ("sent", None),
                            Err(e) => ("failed", Some(e.to_string())),
                        };
                        let bot_mid = format!("wam-{}", Uuid::new_v4().simple());
                        let bot_idemp = format!("bot-reply:{}", msg.info.id);
                        let _ = sqlx::query(
                            "INSERT INTO wa_messages (id, conversation_id, phone, direction, msg_type, body, order_id, order_number, status, error_reason, actor, idempotency_key) \
                             VALUES (?, ?, ?, 'outbound', 'text', ?, ?, ?, ?, ?, 'auto-bot', ?)",
                        )
                        .bind(&bot_mid)
                        .bind(&conv_id)
                        .bind(&from_norm)
                        .bind(&rt)
                        .bind(oid)
                        .bind(onum)
                        .bind(st)
                        .bind(err)
                        .bind(&bot_idemp)
                        .execute(&pool)
                        .await;
                        if let Some(engine) = engine_for_flush.as_ref() {
                            engine.emit_event(
                                "message",
                                serde_json::json!({ "conversation_id": conv_id, "message_id": bot_mid, "direction": "outbound", "phone": from_norm }),
                            );
                        }
                    }
                }
            }
        }
        _ => {}
    }
}
