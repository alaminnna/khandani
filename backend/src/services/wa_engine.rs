use std::sync::Arc;
use std::time::Duration;

use base64::Engine;
use qrcode::{render::svg, QrCode};
use sqlx::MySqlPool;
use tokio::sync::{Mutex, Notify};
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
}

impl Default for WaEngineManager {
    fn default() -> Self {
        Self::new()
    }
}

impl WaEngineManager {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(None),
            send_lock: Mutex::new(()),
            qr_notify: Arc::new(Notify::new()),
            code_notify: Arc::new(Notify::new()),
            latest_qr: Arc::new(Mutex::new(None)),
            latest_code: Arc::new(Mutex::new(None)),
        }
    }

    pub async fn is_running(&self) -> bool {
        self.inner.lock().await.is_some()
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
    pub async fn try_auto_restore_on_boot(self: Arc<Self>, pool: MySqlPool, cfg: Config) {
        if !TiDbWaBackend::try_acquire_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await {
            info!(
                "WhatsApp session lock held by another instance; skipping auto-restore on [{}]",
                cfg.instance_id
            );
            return;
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
                return;
            }
        };

        if !has_device {
            info!("No paired WhatsApp device found in TiDB; awaiting QR scan.");
            TiDbWaBackend::release_lock(&pool, PRIMARY_SESSION_ID, &cfg.instance_id).await;
            return;
        }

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
                return;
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
        .map_err(|e| {
            let msg = format!("Failed to open TiDB WhatsApp store: {e}");
            msg
        })?;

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
             qr_data = NULL, pairing_code = NULL, encrypted_state = NULL, updated_at = NOW() WHERE id = 'primary'",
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

    /// Flushes queued outbound messages after reconnect or boot restore.
    pub async fn flush_queued_messages(&self, pool: &MySqlPool) {
        let rows: Vec<(String, String, String, i32)> = sqlx::query_as(
            "SELECT id, phone, body, retry_count FROM wa_messages \
             WHERE direction = 'outbound' AND status = 'queued' \
             ORDER BY created_at ASC LIMIT 25",
        )
        .fetch_all(pool)
        .await
        .unwrap_or_default();

        if rows.is_empty() {
            return;
        }
        info!("Flushing {} queued WhatsApp message(s)...", rows.len());
        for (id, phone, body, retry_count) in rows {
            match self.send_text(&phone, &body).await {
                Ok(wa_msg_id) => {
                    let _ = sqlx::query(
                        "UPDATE wa_messages SET status = 'sent', wa_message_id = ?, error_reason = NULL, sent_at = NOW() WHERE id = ?",
                    )
                    .bind(&wa_msg_id)
                    .bind(&id)
                    .execute(pool)
                    .await;
                }
                Err(err) => {
                    let next_retry = retry_count + 1;
                    let next_status = if next_retry >= 3 { "failed" } else { "queued" };
                    let _ = sqlx::query(
                        "UPDATE wa_messages SET status = ?, retry_count = ?, error_reason = ? WHERE id = ?",
                    )
                    .bind(next_status)
                    .bind(next_retry)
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
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'connected', qr_data = NULL, pairing_code = NULL, last_error = NULL, last_seen_at = NOW(), updated_at = NOW() WHERE id = 'primary'",
            )
            .execute(&pool)
            .await;
            if let Some(engine) = engine_for_flush {
                let pool_flush = pool.clone();
                tokio::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(2)).await;
                    engine.flush_queued_messages(&pool_flush).await;
                });
            }
        }
        Event::Disconnected(_) => {
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'disconnected', last_seen_at = NOW(), updated_at = NOW() WHERE id = 'primary'",
            )
            .execute(&pool)
            .await;
        }
        Event::LoggedOut(_) => {
            TiDbWaBackend::clear_session_in_tidb(&pool, PRIMARY_SESSION_ID).await;
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'logged_out', phone_number = NULL, display_name = NULL, qr_data = NULL, pairing_code = NULL, encrypted_state = NULL, updated_at = NOW() WHERE id = 'primary'",
            )
            .execute(&pool)
            .await;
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
                let from_raw = msg.info.source.sender.user.to_string();
                let from_norm = normalize_wa_phone(&from_raw);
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

                let conv_id =
                    upsert_conversation_for_phone(&pool, &from_norm, cname, oid, onum, Some(text), true).await;
                let mid = format!("wam-{}", Uuid::new_v4().simple());
                let _ = sqlx::query(
                    "INSERT INTO wa_messages (id, conversation_id, phone, direction, msg_type, body, order_id, order_number, status) \
                     VALUES (?, ?, ?, 'inbound', 'text', ?, ?, ?, 'delivered')",
                )
                .bind(&mid)
                .bind(&conv_id)
                .bind(&from_norm)
                .bind(text)
                .bind(oid)
                .bind(onum)
                .execute(&pool)
                .await;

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
                        let chat = msg.info.source.chat.clone();
                        let send_res = client.send(SendRequest::new(&chat, wa::Message::text(&rt))).await;
                        let (st, err) = match send_res {
                            Ok(_) => ("sent", None),
                            Err(e) => ("failed", Some(e.to_string())),
                        };
                        let bot_mid = format!("wam-{}", Uuid::new_v4().simple());
                        let _ = sqlx::query(
                            "INSERT INTO wa_messages (id, conversation_id, phone, direction, msg_type, body, order_id, order_number, status, error_reason, actor) \
                             VALUES (?, ?, ?, 'outbound', 'text', ?, ?, ?, ?, ?, 'auto-bot')",
                        )
                        .bind(&bot_mid)
                        .bind(&conv_id)
                        .bind(&from_norm)
                        .bind(&rt)
                        .bind(oid)
                        .bind(onum)
                        .bind(st)
                        .bind(err)
                        .execute(&pool)
                        .await;
                    }
                }
            }
        }
        _ => {}
    }
}
