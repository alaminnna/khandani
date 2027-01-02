use std::sync::Arc;
use std::time::Duration;

use base64::Engine;
use qrcode::{render::svg, QrCode};
use sqlx::MySqlPool;
use tokio::sync::{Mutex, Notify};
use uuid::Uuid;
use whatsapp_rust::{
    bot::{Bot, BotHandle},
    pair_code::PairCodeOptions,
    proto_helpers::{MessageBuilderExt, MessageExt},
    wacore::{
        store::in_memory::InMemoryBackend,
        types::events::Event,
    },
    waproto::whatsapp as wa,
    Client, Jid, SendRequest,
};

use crate::services::whatsapp::{
    is_opt_in_command, is_opt_out_command, is_within_working_hours, match_auto_reply,
    normalize_wa_phone, upsert_conversation_for_phone,
};

struct RunningBot {
    handle: BotHandle,
    client: Arc<Client>,
}

/// Embedded in-process `oxidezap/whatsapp-rust` engine manager.
/// Runs inside `khandani-backend` as a background Tokio task — no separate service,
/// no WA_ENGINE_URL, and no WA_ENGINE_SECRET required.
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
            let _ = tokio::time::timeout(Duration::from_secs(3), bot.handle.shutdown()).await;
        }
    }

    /// Starts an embedded WhatsApp Web pairing session and waits briefly for the real SVG QR.
    pub async fn start_qr_pairing(&self, pool: MySqlPool) -> Result<String, String> {
        self.stop_existing().await;
        *self.latest_qr.lock().await = None;

        let _ = sqlx::query(
            "UPDATE wa_sessions SET status = 'connecting', qr_data = NULL, last_error = NULL, updated_at = NOW() WHERE id = 'primary'",
        )
        .execute(&pool)
        .await;

        let qr_notify = self.qr_notify.clone();
        let latest_qr = self.latest_qr.clone();
        let code_notify = self.code_notify.clone();
        let latest_code = self.latest_code.clone();
        let pool_ev = pool.clone();

        let bot = Bot::builder()
            .with_backend(InMemoryBackend::new())
            .on_qr_code(move |code: String, _timeout| {
                let pool_qr = pool.clone();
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
                async move {
                    handle_wa_event(event, client, pool_ev, code_notify, latest_code).await;
                }
            })
            .build()
            .await
            .map_err(|e| format!("Failed to initialize embedded WhatsApp engine: {e}"))?;

        let handle = bot.spawn();
        let client = handle.client();
        *self.inner.lock().await = Some(RunningBot { handle, client });

        // Wait up to 10s for first QR frame from WhatsApp Web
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
        &self,
        pool: MySqlPool,
        phone_number: String,
    ) -> Result<String, String> {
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

        let code_notify = self.code_notify.clone();
        let latest_code = self.latest_code.clone();
        let pool_ev = pool.clone();

        let opts = PairCodeOptions {
            phone_number: norm,
            show_push_notification: true,
            ..Default::default()
        };

        let bot = Bot::builder()
            .with_backend(InMemoryBackend::new())
            .with_pair_code(opts)
            .on_event(move |event, client| {
                let pool_ev = pool_ev.clone();
                let code_notify = code_notify.clone();
                let latest_code = latest_code.clone();
                async move {
                    handle_wa_event(event, client, pool_ev, code_notify, latest_code).await;
                }
            })
            .build()
            .await
            .map_err(|e| format!("Failed to initialize pairing session: {e}"))?;

        let handle = bot.spawn();
        let client = handle.client();
        *self.inner.lock().await = Some(RunningBot { handle, client });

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

    pub async fn logout(&self, pool: &MySqlPool) {
        self.stop_existing().await;
        *self.latest_qr.lock().await = None;
        *self.latest_code.lock().await = None;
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
        }
        Event::Disconnected(_) => {
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'disconnected', last_seen_at = NOW(), updated_at = NOW() WHERE id = 'primary'",
            )
            .execute(&pool)
            .await;
        }
        Event::LoggedOut(_) => {
            let _ = sqlx::query(
                "UPDATE wa_sessions SET status = 'logged_out', phone_number = NULL, display_name = NULL, qr_data = NULL, pairing_code = NULL, updated_at = NOW() WHERE id = 'primary'",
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
