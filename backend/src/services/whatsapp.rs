use base64::Engine;
use chrono::{NaiveTime, Utc};
use serde_json::{json, Value};
use sqlx::MySqlPool;
use std::collections::HashMap;
use uuid::Uuid;

use crate::config::Config;

pub const DEFAULT_INTERNAL_ENGINE_URL: &str = "http://127.0.0.1:8089";

/// Resolved runtime config: env overrides if present, otherwise auto-generated
/// secrets persisted in DB and internal localhost engine URL. Zero manual env required.
#[derive(Clone, Debug)]
pub struct ResolvedWaConfig {
    pub engine_url: String,
    pub engine_secret: String,
    pub session_key: String,
    pub source: &'static str,
}

pub async fn resolve_wa_config(pool: &MySqlPool, cfg: &Config) -> ResolvedWaConfig {
    let db_row: Option<(Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT engine_url, engine_secret, session_key FROM wa_runtime_config WHERE id = 'default' LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    let (db_url, db_secret, db_key) = db_row.unwrap_or((None, None, None));

    let engine_url = if !cfg.wa_engine_url.trim().is_empty() {
        cfg.wa_engine_url.trim().to_string()
    } else if let Some(u) = db_url.filter(|s| !s.trim().is_empty()) {
        u
    } else {
        DEFAULT_INTERNAL_ENGINE_URL.to_string()
    };

    let (engine_secret, secret_from_db) = if !cfg.wa_engine_secret.trim().is_empty() {
        (cfg.wa_engine_secret.clone(), false)
    } else if let Some(s) = db_secret.filter(|s| !s.trim().is_empty()) {
        (s, true)
    } else {
        (format!("wae_{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple()), true)
    };

    let (session_key, key_from_db) = if !cfg.wa_session_key.trim().is_empty() && cfg.wa_session_key != cfg.jwt_secret {
        (cfg.wa_session_key.clone(), false)
    } else if let Some(k) = db_key.filter(|s| !s.trim().is_empty()) {
        (k, true)
    } else {
        (format!("was_{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple()), true)
    };

    // Persist any auto-generated values safely (never logged)
    if secret_from_db || key_from_db {
        let _ = sqlx::query(
            "INSERT INTO wa_runtime_config (id, engine_url, engine_secret, session_key, updated_at) \
             VALUES ('default', ?, ?, ?, NOW()) \
             ON DUPLICATE KEY UPDATE \
               engine_secret = COALESCE(NULLIF(engine_secret, ''), VALUES(engine_secret)), \
               session_key = COALESCE(NULLIF(session_key, ''), VALUES(session_key))",
        )
        .bind(&engine_url)
        .bind(&engine_secret)
        .bind(&session_key)
        .execute(pool)
        .await;
    }

    ResolvedWaConfig {
        engine_url,
        engine_secret,
        session_key,
        source: if !cfg.wa_engine_url.trim().is_empty() { "env" } else { "auto_db" },
    }
}

pub async fn rotate_wa_engine_secret(pool: &MySqlPool) -> Result<(), String> {
    let new_secret = format!("wae_{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    sqlx::query(
        "INSERT INTO wa_runtime_config (id, engine_url, engine_secret, updated_at) \
         VALUES ('default', ?, ?, NOW()) \
         ON DUPLICATE KEY UPDATE engine_secret = VALUES(engine_secret), updated_at = NOW()",
    )
    .bind(DEFAULT_INTERNAL_ENGINE_URL)
    .bind(&new_secret)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub const DEFAULT_WA_EVENTS: &[(&str, &str, &str, &str, &str)] = &[
    (
        "placed",
        "Order Placed",
        "অর্ডার গৃহীত",
        "আসসালামু আলাইকুম {name}!\nখানদানী ফুডে আপনার অর্ডারটি সফলভাবে গৃহীত হয়েছে।\n\n• অর্ডার নম্বর: #{order_id}\n• পণ্য: {items}\n• ডেলিভারি চার্জ: ৳{delivery_charge}\n• মোট প্রদেয় (COD): ৳{total}\n• ঠিকানা: {address}\n\nআমাদের টিম শীঘ্রই কনফার্ম করবে।\nস্ট্যাটাস জানতে লিখুন: status",
        "Assalamu Alaikum {name}!\nYour order with Khandani Food has been received.\n\n• Order ID: #{order_id}\n• Items: {items}\n• Delivery: ৳{delivery_charge}\n• Total (COD): ৳{total}\n• Address: {address}\n\nWe will confirm your order shortly.\nReply \"status\" anytime for updates.",
    ),
    (
        "confirmed",
        "Order Confirmed",
        "অর্ডার নিশ্চিত",
        "ধন্যবাদ {name}!\nআপনার অর্ডার #{order_id} নিশ্চিত করা হয়েছে।\n\n• পণ্য: {items}\n• মোট প্রদেয়: ৳{total}\n• ঠিকানা: {address}\n\nআমরা এখন যত্নসহকারে প্যাকিং শুরু করছি।\nসহায়তার জন্য লিখুন: admin",
        "Thank you {name}!\nYour order #{order_id} has been confirmed.\n\n• Items: {items}\n• Total: ৳{total}\n• Address: {address}\n\nWe are now carefully packing your order.\nReply \"admin\" if you need any help.",
    ),
    (
        "packed",
        "Order Packed",
        "অর্ডার প্যাকড",
        "প্রিয় {name},\nআপনার অর্ডার #{order_id} যত্নসহকারে প্যাক করা হয়েছে।\n\n• পণ্য: {items}\n• মোট: ৳{total}\n\nখুব শীঘ্রই কুরিয়ারে হস্তান্তর করা হবে।",
        "Dear {name},\nYour order #{order_id} has been carefully packed and sealed.\n\n• Items: {items}\n• Total: ৳{total}\n\nCourier pickup will happen shortly.",
    ),
    (
        "handed_to_courier",
        "Handed to Courier",
        "কুরিয়ারে হস্তান্তর",
        "প্রিয় {name},\nআপনার অর্ডার #{order_id} কুরিয়ারে হস্তান্তর করা হয়েছে।\n\n• কুরিয়ার: {courier}\n• ট্র্যাকিং কোড: {tracking}\n• আনুমানিক সময়: {eta}\n\nযেকোনো প্রয়োজনে লিখুন: admin",
        "Dear {name},\nYour order #{order_id} has been handed over to the courier.\n\n• Courier: {courier}\n• Tracking: {tracking}\n• ETA: {eta}\n\nReply \"admin\" for any assistance.",
    ),
    (
        "shipped",
        "Order Shipped",
        "অর্ডার পাঠানো হয়েছে",
        "সুখবর {name}!\nআপনার অর্ডার #{order_id} এখন পথে আছে।\n\n• কুরিয়ার: {courier}\n• ট্র্যাকিং কোড: {tracking}\n• আনুমানিক ডেলিভারি: {eta}\n• প্রদেয় (COD): ৳{total}\n\nপণ্য হাতে পেয়ে মূল্য পরিশোধ করবেন।",
        "Good news {name}!\nYour order #{order_id} is on the way.\n\n• Courier: {courier}\n• Tracking: {tracking}\n• ETA: {eta}\n• Amount due (COD): ৳{total}\n\nPay comfortably when your order arrives.",
    ),
    (
        "out_for_delivery",
        "Out for Delivery",
        "ডেলিভারির পথে",
        "প্রিয় {name},\nআপনার অর্ডার #{order_id} আজ ডেলিভারির জন্য বের হয়েছে।\n\n• মোট প্রদেয় (COD): ৳{total}\n• ঠিকানা: {address}\n\nঅনুগ্রহ করে ফোনটি সচল রাখুন। সহায়তার জন্য: {shop_phone}",
        "Dear {name},\nYour order #{order_id} is out for delivery today.\n\n• Amount due (COD): ৳{total}\n• Address: {address}\n\nPlease keep your phone reachable. Support: {shop_phone}",
    ),
    (
        "delivered",
        "Order Delivered",
        "ডেলিভারি সম্পন্ন",
        "ধন্যবাদ {name}!\nআপনার অর্ডার #{order_id} সফলভাবে ডেলিভারি হয়েছে।\n\nখাঁটি স্বাদ উপভোগ করুন!\nকোনো প্রশ্ন বা মতামত থাকলে নির্দ্বিধায় আমাদের মেসেজ করুন: {shop_phone}",
        "Thank you {name}!\nYour order #{order_id} has been delivered.\n\nEnjoy pure Khandani quality!\nFeel free to message us anytime: {shop_phone}",
    ),
    (
        "returned",
        "Order Returned",
        "অর্ডার রিটার্নড",
        "প্রিয় {name},\nআপনার অর্ডার #{order_id} রিটার্ন হিসেবে চিহ্নিত হয়েছে।\n\nপুনরায় পাঠাতে চাইলে অথবা কোনো অসুবিধা থাকলে আমাদের জানান:\n• কল/হোয়াটসঅ্যাপ: {shop_phone}",
        "Dear {name},\nYour order #{order_id} was marked as returned.\n\nIf you would like to reschedule or need help, please contact us:\n• Call/WhatsApp: {shop_phone}",
    ),
    (
        "cancelled",
        "Order Cancelled",
        "অর্ডার বাতিল",
        "প্রিয় {name},\nআপনার অর্ডার #{order_id} বাতিল করা হয়েছে।\n\nপুনরায় অর্ডার করতে চাইলে এই মেসেজের উত্তর দিন অথবা কল করুন:\n• {shop_phone}",
        "Dear {name},\nYour order #{order_id} has been cancelled.\n\nReply to this message or call us anytime to reorder:\n• {shop_phone}",
    ),
    (
        "refund",
        "Refund Processed",
        "রিফান্ড সম্পন্ন",
        "প্রিয় {name},\nআপনার অর্ডার #{order_id}-এর রিফান্ড প্রক্রিয়া সম্পন্ন হয়েছে।\n\nবিস্তারিত জানতে যোগাযোগ করুন:\n• {shop_phone}",
        "Dear {name},\nThe refund for your order #{order_id} has been processed.\n\nFor any questions, reach us at:\n• {shop_phone}",
    ),
    (
        "payment_due",
        "Payment Reminder",
        "পেমেন্ট রিমাইন্ডার",
        "প্রিয় {name},\nআপনার অর্ডার #{order_id}-এর প্রদেয় পরিমাণ ৳{total}।\n\nকোনো সহায়তার প্রয়োজন হলে লিখুন: admin\n• হটলাইন: {shop_phone}",
        "Dear {name},\nPayment of ৳{total} is pending for order #{order_id}.\n\nReply \"admin\" if you need assistance.\n• Support: {shop_phone}",
    ),
    (
        "payment_paid",
        "Payment Received",
        "পেমেন্ট গৃহীত",
        "ধন্যবাদ {name}!\nআপনার অর্ডার #{order_id}-এর পেমেন্ট ৳{total} সফলভাবে গৃহীত হয়েছে।\n\nআমরা শীঘ্রই পরবর্তী আপডেট জানাব।",
        "Thank you {name}!\nYour payment of ৳{total} for order #{order_id} has been received.\n\nWe will keep you updated shortly.",
    ),
    (
        "review_request",
        "Review Request",
        "রিভিউ অনুরোধ",
        "প্রিয় {name},\nআশা করি খানদানী ফুডের অর্ডার #{order_id} আপনার ভালো লেগেছে!\n\nআপনার একটি ছোট্ট মতামত অন্য গ্রাহকদের সঠিক সিদ্ধান্ত নিতে সাহায্য করবে।\nকোনো পরামর্শ থাকলে আমাদের জানান।",
        "Dear {name},\nWe hope you enjoyed your Khandani Food order #{order_id}!\n\nA quick review helps other customers shop with confidence.\nReply anytime with feedback.",
    ),
];

/// Normalize BD phone numbers to international WhatsApp digits (`8801XXXXXXXXX`).
pub fn normalize_wa_phone(raw: &str) -> String {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() == 11 && digits.starts_with("01") {
        return format!("88{digits}");
    }
    if digits.len() == 10 && digits.starts_with('1') {
        return format!("880{digits}");
    }
    if digits.len() == 13 && digits.starts_with("8801") {
        return digits;
    }
    if digits.len() >= 11 && digits.ends_with(&digits[digits.len() - 11..]) {
        let tail = &digits[digits.len() - 11..];
        if tail.starts_with("01") {
            return format!("88{tail}");
        }
    }
    digits
}

/// Detect explicit opt-out requests in EN/BN.
pub fn is_opt_out_command(text: &str) -> bool {
    let t = text.trim().to_lowercase();
    matches!(
        t.as_str(),
        "stop" | "stop message" | "unsubscribe" | "opt out" | "optout" | "বন্ধ" | "বন্ধ করুন" | "মেসেজ বন্ধ"
    )
}

/// Detect explicit opt-in requests in EN/BN.
pub fn is_opt_in_command(text: &str) -> bool {
    let t = text.trim().to_lowercase();
    matches!(t.as_str(), "start" | "unstop" | "চালু" | "চালু করুন")
}

/// Render a template with placeholders and deterministic wording variation.
pub fn render_template(
    base: &str,
    variants: &[String],
    vars: &HashMap<&str, String>,
    seed: &str,
) -> String {
    let mut pool: Vec<&str> = Vec::new();
    if !base.trim().is_empty() {
        pool.push(base);
    }
    for v in variants {
        if !v.trim().is_empty() {
            pool.push(v.as_str());
        }
    }
    let chosen = if pool.is_empty() {
        ""
    } else {
        let hash = seed.bytes().fold(0usize, |acc, b| acc.wrapping_mul(31).wrapping_add(b as usize));
        pool[hash % pool.len()]
    };

    let mut out = chosen.to_string();
    for (k, v) in vars {
        out = out.replace(&format!("{{{k}}}"), v);
    }
    out
}

/// Lightweight keyed XOR+checksum envelope so session blobs are never stored in plaintext.
pub fn seal_session_blob(plaintext: &str, key: &str) -> String {
    let key_bytes = key.as_bytes();
    if key_bytes.is_empty() {
        return String::new();
    }
    let data = plaintext.as_bytes();
    let mut out = Vec::with_capacity(data.len() + 8);
    let mut tag: u64 = 0xcbf2_9ce4_8422_2325;
    for (i, b) in data.iter().enumerate() {
        let kb = key_bytes[i % key_bytes.len()];
        let enc = b ^ kb ^ ((i as u8).wrapping_mul(37));
        out.push(enc);
        tag ^= *b as u64;
        tag = tag.wrapping_mul(0x100_0000_01b3);
    }
    for kb in key_bytes {
        tag ^= *kb as u64;
        tag = tag.wrapping_mul(0x100_0000_01b3);
    }
    out.extend_from_slice(&tag.to_le_bytes());
    format!("enc1:{}", base64::engine::general_purpose::STANDARD.encode(out))
}

pub fn open_session_blob(envelope: &str, key: &str) -> Option<String> {
    let payload = envelope.strip_prefix("enc1:")?;
    let key_bytes = key.as_bytes();
    if key_bytes.is_empty() {
        return None;
    }
    let raw = base64::engine::general_purpose::STANDARD.decode(payload).ok()?;
    if raw.len() < 8 {
        return None;
    }
    let (enc, tag_bytes) = raw.split_at(raw.len() - 8);
    let expected_tag = u64::from_le_bytes(tag_bytes.try_into().ok()?);

    let mut plain = Vec::with_capacity(enc.len());
    let mut tag: u64 = 0xcbf2_9ce4_8422_2325;
    for (i, eb) in enc.iter().enumerate() {
        let kb = key_bytes[i % key_bytes.len()];
        let b = eb ^ kb ^ ((i as u8).wrapping_mul(37));
        plain.push(b);
        tag ^= b as u64;
        tag = tag.wrapping_mul(0x100_0000_01b3);
    }
    for kb in key_bytes {
        tag ^= *kb as u64;
        tag = tag.wrapping_mul(0x100_0000_01b3);
    }
    if tag != expected_tag {
        return None;
    }
    String::from_utf8(plain).ok()
}

pub struct RateLimitConfig {
    pub hourly_cap: i64,
    pub daily_cap: i64,
    pub warmup_mode: bool,
    pub warmup_day: i64,
    pub sent_last_hour: i64,
    pub sent_today: i64,
    pub automation_paused: bool,
}

pub struct RateLimitDecision {
    pub allowed: bool,
    pub effective_daily_cap: i64,
    pub reason: Option<String>,
}

pub fn compute_rate_limit(cfg: &RateLimitConfig) -> RateLimitDecision {
    if cfg.automation_paused {
        return RateLimitDecision {
            allowed: false,
            effective_daily_cap: 0,
            reason: Some("Automation is paused".to_string()),
        };
    }
    let effective_daily = if cfg.warmup_mode {
        let ramp = match cfg.warmup_day {
            1..=2 => 20,
            3..=5 => 40,
            6..=10 => 80,
            11..=14 => 140,
            _ => cfg.daily_cap,
        };
        ramp.min(cfg.daily_cap)
    } else {
        cfg.daily_cap
    };

    if cfg.sent_last_hour >= cfg.hourly_cap {
        return RateLimitDecision {
            allowed: false,
            effective_daily_cap: effective_daily,
            reason: Some(format!("Hourly cap reached ({}/{})", cfg.sent_last_hour, cfg.hourly_cap)),
        };
    }
    if cfg.sent_today >= effective_daily {
        return RateLimitDecision {
            allowed: false,
            effective_daily_cap: effective_daily,
            reason: Some(format!("Daily cap reached ({}/{})", cfg.sent_today, effective_daily)),
        };
    }
    RateLimitDecision {
        allowed: true,
        effective_daily_cap: effective_daily,
        reason: None,
    }
}

pub struct HealthMetricsInput {
    pub connected: bool,
    pub sent_24h: i64,
    pub failed_24h: i64,
    pub queued_count: i64,
    pub opt_out_count: i64,
    pub warmup_mode: bool,
    pub automation_paused: bool,
}

pub struct RiskAssessment {
    pub score: i32,
    pub level: &'static str,
    pub reasons: Vec<String>,
    pub fail_rate_pct: f64,
}

pub fn compute_risk_score(m: &HealthMetricsInput) -> RiskAssessment {
    let mut score = 0i32;
    let mut reasons = Vec::new();
    let total = (m.sent_24h + m.failed_24h).max(0);
    let fail_rate_pct = if total > 0 {
        (m.failed_24h as f64 / total as f64) * 100.0
    } else {
        0.0
    };

    if !m.connected {
        score += 30;
        reasons.push("WhatsApp engine disconnected (messages are queued safely)".to_string());
    }
    if m.automation_paused {
        score += 15;
        reasons.push("Automation is currently paused".to_string());
    }
    if fail_rate_pct >= 20.0 {
        score += 40;
        reasons.push(format!("High failure rate in 24h ({fail_rate_pct:.1}%)"));
    } else if fail_rate_pct >= 8.0 {
        score += 20;
        reasons.push(format!("Elevated failure rate in 24h ({fail_rate_pct:.1}%)"));
    }
    if m.opt_out_count >= 5 {
        score += 20;
        reasons.push(format!("{} customer opt-outs recorded", m.opt_out_count));
    }
    if m.queued_count >= 50 {
        score += 15;
        reasons.push(format!("Large queue backlog ({} pending)", m.queued_count));
    }
    if !m.warmup_mode && total > 150 {
        score += 10;
        reasons.push("Warm-up mode is off at higher volume".to_string());
    }

    score = score.clamp(0, 100);
    let level = if score >= 50 {
        "red"
    } else if score >= 25 {
        "yellow"
    } else {
        "green"
    };

    if reasons.is_empty() {
        reasons.push("Healthy pacing, low error rate, active opt-out protection.".to_string());
    }

    RiskAssessment {
        score,
        level,
        reasons,
        fail_rate_pct,
    }
}

pub fn is_within_working_hours(start_hhmm: &str, end_hhmm: &str) -> bool {
    let Ok(start) = NaiveTime::parse_from_str(start_hhmm, "%H:%M") else {
        return true;
    };
    let Ok(end) = NaiveTime::parse_from_str(end_hhmm, "%H:%M") else {
        return true;
    };
    // Asia/Dhaka is UTC+6
    let now_dhaka = (Utc::now() + chrono::Duration::hours(6)).time();
    if start <= end {
        now_dhaka >= start && now_dhaka <= end
    } else {
        now_dhaka >= start || now_dhaka <= end
    }
}

/// Extract an order number like `KF-2026-1A2B3C` from customer text.
pub fn extract_order_number(text: &str) -> Option<String> {
    let upper = text.to_uppercase();
    for raw_tok in upper.split(|c: char| !(c.is_ascii_alphanumeric() || c == '-')) {
        let tok = raw_tok.trim_matches('-');
        if tok.starts_with("KF-") && tok.len() >= 8 {
            return Some(tok.to_string());
        }
    }
    None
}

/// Extract a Bangladesh mobile number from customer text (normalized `8801XXXXXXXXX`).
pub fn extract_bd_phone(text: &str) -> Option<String> {
    for raw_tok in text.split(|c: char| !(c.is_ascii_digit() || c == '+')) {
        let digits: String = raw_tok.chars().filter(|c| c.is_ascii_digit()).collect();
        if digits.len() == 11 && digits.starts_with("01") {
            return Some(format!("88{digits}"));
        }
        if digits.len() == 13 && digits.starts_with("8801") {
            return Some(digits);
        }
    }
    None
}

/// Detect messages that require pausing the bot and handing off to a human admin.
pub fn classify_handoff_reason(text: &str) -> Option<&'static str> {
    let t = text.trim().to_lowercase();
    if t.contains("refund") || t.contains("রিফান্ড") || t.contains("টাকা ফেরত") || t.contains("ferot") {
        return Some("refund_request");
    }
    if t.contains("complaint")
        || t.contains("অভিযোগ")
        || t.contains("খারাপ")
        || t.contains("নষ্ট")
        || t.contains("বাজে")
        || t.contains("angry")
        || t.contains("scam")
        || t.contains("প্রতারণা")
        || t.contains("ভুল পণ্য")
    {
        return Some("complaint");
    }
    if t.contains("address change")
        || t.contains("ঠিকানা পরিবর্তন")
        || t.contains("ঠিকানা ভুল")
        || (t.contains("address") && (t.contains("change") || t.contains("wrong") || t.contains("update")))
    {
        return Some("address_change");
    }
    if t.contains("payment issue")
        || t.contains("টাকা কেটে")
        || t.contains("double charge")
        || t.contains("পেমেন্ট সমস্যা")
    {
        return Some("payment_issue");
    }
    if t.contains("human")
        || t.contains("admin")
        || t.contains("manus")
        || t.contains("মানুষ")
        || t.contains("support")
        || t.contains("agent")
        || t.contains("কথা বলতে")
        || t.contains("সাপোর্ট")
        || t.contains("কল করুন")
    {
        return Some("customer_requested_admin");
    }
    None
}

pub fn match_auto_reply(text: &str, order_status_reply: Option<String>) -> Option<String> {
    if let Some(reply) = order_status_reply {
        return Some(reply);
    }
    let t = text.trim().to_lowercase();
    if t.is_empty() {
        return None;
    }
    if t.contains("price") || t.contains("দাম") || t.contains("rate") || t.contains("dam") || t.contains("koto") || t.contains("কত") {
        return Some(
            "আমাদের খাঁটি সরিষার তেলের দাম:\n• 500ml: ৳165\n• 1L: ৳300\n• 2L: ৳600\n• 5L: ৳1,450\n\nঅর্ডার করতে ভিজিট করুন: https://khandanifood.bd/products\nঅথবা লিখুন: অর্ডার করব".to_string(),
        );
    }
    if t.contains("delivery") || t.contains("ডেলিভারি") || t.contains("charge") || t.contains("চার্জ") || t.contains("vara") || t.contains("ভাড়া") {
        return Some(
            "ডেলিভারি চার্জ (ওজন অনুযায়ী):\n• ঢাকার ভিতরে: ১ কেজি ৳৮৫, ২ কেজি ৳১০৫\n• ঢাকা উপশহর: ১ কেজি ৳১০৫\n• ঢাকার বাইরে: ১ কেজি ৳১২৫\n৳৩,০০০+ অর্ডারে ফ্রি ডেলিভারি!".to_string(),
        );
    }
    if t.contains("area") || t.contains("এলাকা") || t.contains("কোথায়") || t.contains("kothay") {
        return Some("আমরা সারা বাংলাদেশে (৬৪ জেলায়) ক্যাশ অন ডেলিভারিতে পণ্য পাঠাই।".to_string());
    }
    if t.contains("payment") || t.contains("পেমেন্ট") || t.contains("bkash") || t.contains("বিকাশ") || t.contains("cod") {
        return Some("আপনি সম্পূর্ণ ক্যাশ অন ডেলিভারিতে (COD) পণ্য হাতে পেয়ে মূল্য পরিশোধ করতে পারবেন।".to_string());
    }
    if t == "hi"
        || t == "hello"
        || t == "menu"
        || t == "help"
        || t.contains("salam")
        || t.contains("সালাম")
        || t.contains("অর্ডার")
        || t.contains("order koi")
        || t.contains("status")
    {
        return Some(
            "আসসালামু আলাইকুম! খানদানী ফুডে স্বাগতম। যেকোনো অপশন লিখুন:\n1️⃣ status / অর্ডার নম্বর (অর্ডারের অবস্থা)\n2️⃣ দাম / dam (পণ্যের তালিকা)\n3️⃣ ডেলিভারি (চার্জ ও সময়)\n4️⃣ পেমেন্ট (COD তথ্য)\n5️⃣ admin / সাপোর্ট (প্রতিনিধির সাথে কথা)\n\nমেসেজ বন্ধ করতে লিখুন: STOP".to_string(),
        );
    }
    None
}

pub async fn ensure_wa_schema_and_seed(pool: &MySqlPool) {
    let stmts = [
        "CREATE TABLE IF NOT EXISTS wa_runtime_config (
            id VARCHAR(32) PRIMARY KEY,
            engine_url VARCHAR(255) NULL,
            engine_secret VARCHAR(160) NULL,
            session_key VARCHAR(160) NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
        "CREATE TABLE IF NOT EXISTS wa_kv_store (
            session_id VARCHAR(32) NOT NULL,
            namespace VARCHAR(48) NOT NULL,
            entry_key VARCHAR(255) NOT NULL,
            value_enc LONGTEXT NOT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (session_id, namespace, entry_key)
        )",
        "CREATE TABLE IF NOT EXISTS wa_instance_lock (
            session_id VARCHAR(32) PRIMARY KEY,
            instance_id VARCHAR(120) NOT NULL,
            lease_until TIMESTAMP NOT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
        "CREATE TABLE IF NOT EXISTS wa_sessions (
            id VARCHAR(32) PRIMARY KEY,
            status VARCHAR(32) NOT NULL DEFAULT 'disconnected',
            phone_number VARCHAR(32) NULL,
            display_name VARCHAR(120) NULL,
            profile_photo_url TEXT NULL,
            device_name VARCHAR(120) NULL,
            battery_pct INT NULL,
            qr_data TEXT NULL,
            pairing_code VARCHAR(32) NULL,
            encrypted_state LONGTEXT NULL,
            last_seen_at TIMESTAMP NULL,
            session_expires_at TIMESTAMP NULL,
            last_error TEXT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
        "CREATE TABLE IF NOT EXISTS wa_templates (
            event_key VARCHAR(48) PRIMARY KEY,
            label_en VARCHAR(120) NOT NULL,
            label_bn VARCHAR(120) NOT NULL,
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            delay_minutes INT NOT NULL DEFAULT 0,
            allow_after_opt_out BOOLEAN NOT NULL DEFAULT TRUE,
            body_bn TEXT NOT NULL,
            body_en TEXT NOT NULL,
            variants_bn JSON NULL,
            variants_en JSON NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
        "CREATE TABLE IF NOT EXISTS wa_settings (
            id VARCHAR(32) PRIMARY KEY,
            automation_paused BOOLEAN NOT NULL DEFAULT FALSE,
            pause_reason VARCHAR(255) NULL,
            hourly_cap INT NOT NULL DEFAULT 40,
            daily_cap INT NOT NULL DEFAULT 250,
            min_delay_secs INT NOT NULL DEFAULT 8,
            max_delay_secs INT NOT NULL DEFAULT 25,
            warmup_mode BOOLEAN NOT NULL DEFAULT TRUE,
            warmup_day INT NOT NULL DEFAULT 1,
            auto_pause_fail_rate_pct INT NOT NULL DEFAULT 15,
            working_hours_start VARCHAR(8) NOT NULL DEFAULT '09:00',
            working_hours_end VARCHAR(8) NOT NULL DEFAULT '22:00',
            away_message_bn TEXT NULL,
            away_message_en TEXT NULL,
            bot_enabled BOOLEAN NOT NULL DEFAULT TRUE,
            default_lang VARCHAR(8) NOT NULL DEFAULT 'bn',
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
        "CREATE TABLE IF NOT EXISTS wa_conversations (
            id VARCHAR(64) PRIMARY KEY,
            phone VARCHAR(32) NOT NULL UNIQUE,
            customer_id VARCHAR(64) NULL,
            customer_name VARCHAR(120) NULL,
            latest_order_id VARCHAR(64) NULL,
            latest_order_number VARCHAR(40) NULL,
            assigned_staff VARCHAR(120) NULL,
            unread_count INT NOT NULL DEFAULT 0,
            opted_out BOOLEAN NOT NULL DEFAULT FALSE,
            last_message_preview VARCHAR(255) NULL,
            last_message_at TIMESTAMP NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
        "CREATE TABLE IF NOT EXISTS wa_messages (
            id VARCHAR(64) PRIMARY KEY,
            conversation_id VARCHAR(64) NOT NULL,
            phone VARCHAR(32) NOT NULL,
            direction VARCHAR(16) NOT NULL,
            msg_type VARCHAR(24) NOT NULL DEFAULT 'text',
            body TEXT NOT NULL,
            media_url TEXT NULL,
            wa_message_id VARCHAR(120) NULL,
            order_id VARCHAR(64) NULL,
            order_number VARCHAR(40) NULL,
            event_key VARCHAR(48) NULL,
            status VARCHAR(24) NOT NULL DEFAULT 'queued',
            error_reason TEXT NULL,
            attempts INT NOT NULL DEFAULT 0,
            max_attempts INT NOT NULL DEFAULT 3,
            next_retry_at TIMESTAMP NULL,
            idempotency_key VARCHAR(160) NULL UNIQUE,
            actor VARCHAR(120) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
        "CREATE TABLE IF NOT EXISTS wa_suppressions (
            phone VARCHAR(32) PRIMARY KEY,
            reason VARCHAR(40) NOT NULL DEFAULT 'opt_out',
            note VARCHAR(255) NULL,
            source VARCHAR(64) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )",
    ];
    for s in stmts {
        let _ = sqlx::query(s).execute(pool).await;
    }

    // Idempotent column additions for human handoff state
    let _ = sqlx::query("ALTER TABLE wa_conversations ADD COLUMN bot_paused BOOLEAN NOT NULL DEFAULT FALSE")
        .execute(pool)
        .await;
    let _ = sqlx::query("ALTER TABLE wa_conversations ADD COLUMN handoff_reason VARCHAR(120) NULL")
        .execute(pool)
        .await;

    let _ = sqlx::query("INSERT IGNORE INTO wa_sessions (id, status) VALUES ('primary', 'disconnected')")
        .execute(pool)
        .await;
    let _ = sqlx::query(
        "INSERT IGNORE INTO wa_settings (id, away_message_bn, away_message_en) VALUES ( \
         'default', \
         'ধন্যবাদ আপনার মেসেজের জন্য! এখন আমাদের অফিস সময়ের বাইরে (সকাল ৯টা – রাত ১০টা)। সকালে প্রথম সুযোগেই আমাদের টিম উত্তর দেবে।', \
         'Thank you for messaging Khandani Food! We are currently outside working hours (9AM–10PM). Our team will reply first thing in the morning.' \
        )",
    )
    .execute(pool)
    .await;

    for (key, en_label, bn_label, bn_body, en_body) in DEFAULT_WA_EVENTS {
        let _ = sqlx::query(
            "INSERT IGNORE INTO wa_templates (event_key, label_en, label_bn, body_bn, body_en, variants_bn, variants_en) \
             VALUES (?, ?, ?, ?, ?, JSON_ARRAY(), JSON_ARRAY())",
        )
        .bind(key)
        .bind(en_label)
        .bind(bn_label)
        .bind(bn_body)
        .bind(en_body)
        .execute(pool)
        .await;
    }
}

pub async fn upsert_conversation_for_phone(
    pool: &MySqlPool,
    phone_norm: &str,
    customer_name: Option<&str>,
    order_id: Option<&str>,
    order_number: Option<&str>,
    preview: Option<&str>,
    increment_unread: bool,
) -> String {
    let existing: Option<(String,)> =
        sqlx::query_as("SELECT id FROM wa_conversations WHERE phone = ? LIMIT 1")
            .bind(phone_norm)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();

    let conv_id = existing
        .map(|(id,)| id)
        .unwrap_or_else(|| format!("wac-{}", Uuid::new_v4().simple()));

    let _ = sqlx::query(
        "INSERT INTO wa_conversations (id, phone, customer_name, latest_order_id, latest_order_number, last_message_preview, last_message_at, unread_count) \
         VALUES (?, ?, ?, ?, ?, ?, NOW(), ?) \
         ON DUPLICATE KEY UPDATE \
           customer_name = COALESCE(NULLIF(VALUES(customer_name), ''), customer_name), \
           latest_order_id = COALESCE(VALUES(latest_order_id), latest_order_id), \
           latest_order_number = COALESCE(VALUES(latest_order_number), latest_order_number), \
           last_message_preview = COALESCE(VALUES(last_message_preview), last_message_preview), \
           last_message_at = NOW(), \
           unread_count = unread_count + ?",
    )
    .bind(&conv_id)
    .bind(phone_norm)
    .bind(customer_name.unwrap_or(""))
    .bind(order_id)
    .bind(order_number)
    .bind(preview.map(|p| {
        let mut s = p.chars().take(180).collect::<String>();
        s.truncate(s.len());
        s
    }))
    .bind(if increment_unread { 1 } else { 0 })
    .bind(if increment_unread { 1 } else { 0 })
    .execute(pool)
    .await;

    conv_id
}

pub async fn build_order_template_vars(pool: &MySqlPool, order_id: &str) -> Option<(String, String, HashMap<&'static str, String>)> {
    let order = sqlx::query_as::<_, (String, String, String, String, String, i32, i32, Option<String>, Option<String>)>(
        "SELECT order_number, customer_name, phone, address, area, delivery_charge, total, courier, tracking_code \
         FROM orders WHERE id = ? OR order_number = ? LIMIT 1",
    )
    .bind(order_id)
    .bind(order_id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten()?;

    let (order_number, name, phone, address, area, delivery_charge, total, courier, tracking) = order;
    let item_rows: Vec<(String, String, i32)> = sqlx::query_as(
        "SELECT product_name, size, qty FROM order_items WHERE order_id = ? LIMIT 20",
    )
    .bind(order_id)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let items = if item_rows.is_empty() {
        "Khandani Product".to_string()
    } else {
        item_rows
            .into_iter()
            .map(|(pn, sz, qty)| format!("{pn} ({sz}) × {qty}"))
            .collect::<Vec<_>>()
            .join(", ")
    };

    let eta = if area == "inside_dhaka" {
        "1–2 days"
    } else {
        "2–4 days"
    };

    let mut vars = HashMap::new();
    vars.insert("name", name);
    vars.insert("order_id", order_number.clone());
    vars.insert("items", items);
    vars.insert("total", total.to_string());
    vars.insert("delivery_charge", delivery_charge.to_string());
    vars.insert("courier", courier.unwrap_or_else(|| "Steadfast/Pathao".to_string()));
    vars.insert("tracking", tracking.unwrap_or_else(|| "Pending".to_string()));
    vars.insert("eta", eta.to_string());
    vars.insert("address", address);
    vars.insert("shop_phone", "+880 1896-315082".to_string());

    Some((order_number, normalize_wa_phone(&phone), vars))
}

/// Enqueue an idempotent automated order notification. Returns the new `wa_messages.id` if created.
/// Never panics or blocks order flow.
pub async fn enqueue_order_event(
    pool: &MySqlPool,
    cfg: &Config,
    order_id: &str,
    event_key: &str,
    actor: &str,
) -> Option<String> {
    let idemp = format!("order:{order_id}:{event_key}");
    let exists: Option<(String,)> =
        sqlx::query_as("SELECT id FROM wa_messages WHERE idempotency_key = ? LIMIT 1")
            .bind(&idemp)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();
    if exists.is_some() {
        return None;
    }

    let tpl: Option<(bool, i32, bool, String, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT enabled, delay_minutes, allow_after_opt_out, body_bn, body_en, \
         CAST(variants_bn AS CHAR), CAST(variants_en AS CHAR) \
         FROM wa_templates WHERE event_key = ? LIMIT 1",
    )
    .bind(event_key)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    let Some((enabled, delay_minutes, allow_after_opt_out, body_bn, _body_en, variants_bn_raw, _variants_en_raw)) = tpl else {
        return None;
    };
    if !enabled {
        return None;
    }

    let Some((order_number, phone_norm, vars)) = build_order_template_vars(pool, order_id).await else {
        return None;
    };
    if phone_norm.is_empty() {
        return None;
    }

    let suppressed: Option<(String,)> =
        sqlx::query_as("SELECT reason FROM wa_suppressions WHERE phone = ? LIMIT 1")
            .bind(&phone_norm)
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();

    let is_suppressed = match suppressed {
        Some((r,)) if r == "opt_out" => !allow_after_opt_out,
        Some(_) => true,
        None => false,
    };

    let variants: Vec<String> = variants_bn_raw
        .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
        .unwrap_or_default();
    let rendered = render_template(&body_bn, &variants, &vars, &idemp);
    let conv_id = upsert_conversation_for_phone(
        pool,
        &phone_norm,
        vars.get("name").map(|s| s.as_str()),
        Some(order_id),
        Some(&order_number),
        Some(&rendered),
        false,
    )
    .await;

    let msg_id = format!("wam-{}", Uuid::new_v4().simple());
    let initial_status = if is_suppressed { "suppressed" } else { "queued" };
    let error_reason = if is_suppressed {
        Some("Suppressed by opt-out or block list")
    } else {
        None
    };

    let _ = sqlx::query(
        "INSERT IGNORE INTO wa_messages \
         (id, conversation_id, phone, direction, msg_type, body, order_id, order_number, event_key, status, error_reason, next_retry_at, idempotency_key, actor) \
         VALUES (?, ?, ?, 'outbound', 'text', ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), ?, ?)",
    )
    .bind(&msg_id)
    .bind(&conv_id)
    .bind(&phone_norm)
    .bind(&rendered)
    .bind(order_id)
    .bind(&order_number)
    .bind(event_key)
    .bind(initial_status)
    .bind(error_reason)
    .bind(delay_minutes.max(0))
    .bind(&idemp)
    .bind(actor)
    .execute(pool)
    .await;

    if !is_suppressed && delay_minutes <= 0 {
        if !cfg.wa_engine_url.is_empty() {
            let _ = dispatch_message_to_engine(pool, cfg, &msg_id).await;
            return None;
        }
        return Some(msg_id);
    }
    None
}

/// Enqueues an idempotent order notification row in TiDB and immediately attempts delivery
/// through the embedded `oxidezap/whatsapp-rust` engine when connected.
pub async fn enqueue_and_dispatch_order_event(
    pool: &MySqlPool,
    cfg: &Config,
    wa_engine: &crate::services::wa_engine::WaEngineManager,
    order_id: &str,
    event_key: &str,
    actor: &str,
) {
    if let Some(msg_id) = enqueue_order_event(pool, cfg, order_id, event_key, actor).await {
        wa_engine.dispatch_message_by_id(pool, &msg_id).await;
    }
}

/// Dispatches a queued message to the standalone `oxidezap/whatsapp-rust` engine service.
/// Never fakes success: if `WA_ENGINE_URL` is not configured, leaves message `queued` with honest reason.
pub async fn dispatch_message_to_engine(
    pool: &MySqlPool,
    cfg: &Config,
    msg_id: &str,
) -> Result<Value, String> {
    let resolved = resolve_wa_config(pool, cfg).await;

    let row: Option<(String, String, String, Option<String>, i32, i32)> = sqlx::query_as(
        "SELECT phone, msg_type, body, media_url, attempts, max_attempts FROM wa_messages WHERE id = ? LIMIT 1",
    )
    .bind(msg_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?;

    let Some((phone, msg_type, body, media_url, attempts, max_attempts)) = row else {
        return Err("Message not found".to_string());
    };

    let url = format!("{}/send", resolved.engine_url.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .build()
        .map_err(|e| e.to_string())?;

    let mut req = client.post(&url).json(&json!({
        "id": msg_id,
        "to": phone,
        "type": msg_type,
        "body": body,
        "media_url": media_url,
    }));
    if !resolved.engine_secret.is_empty() {
        req = req.header("X-WA-Engine-Secret", &resolved.engine_secret);
    }

    match req.send().await {
        Ok(resp) if resp.status().is_success() => {
            let payload: Value = resp.json().await.unwrap_or_else(|_| json!({}));
            let wa_id = payload.get("wa_message_id").and_then(|v| v.as_str()).map(|s| s.to_string());
            let _ = sqlx::query(
                "UPDATE wa_messages SET status = 'sent', wa_message_id = ?, attempts = attempts + 1, error_reason = NULL, updated_at = NOW() WHERE id = ?",
            )
            .bind(wa_id)
            .bind(msg_id)
            .execute(pool)
            .await;
            Ok(json!({ "status": "sent" }))
        }
        Ok(resp) => {
            let status_code = resp.status().as_u16();
            let err_txt = resp.text().await.unwrap_or_else(|_| format!("HTTP {status_code}"));
            let next_attempts = attempts + 1;
            let new_status = if next_attempts >= max_attempts { "failed" } else { "queued" };
            let backoff_mins = (2i32).pow(next_attempts.min(5) as u32);
            let _ = sqlx::query(
                "UPDATE wa_messages SET status = ?, attempts = ?, error_reason = ?, next_retry_at = DATE_ADD(NOW(), INTERVAL ? MINUTE), updated_at = NOW() WHERE id = ?",
            )
            .bind(new_status)
            .bind(next_attempts)
            .bind(&err_txt[..err_txt.len().min(250)])
            .bind(backoff_mins)
            .bind(msg_id)
            .execute(pool)
            .await;
            Err(err_txt)
        }
        Err(e) => {
            let err_txt = e.to_string();
            let next_attempts = attempts + 1;
            let new_status = if next_attempts >= max_attempts { "failed" } else { "queued" };
            let backoff_mins = (2i32).pow(next_attempts.min(5) as u32);
            let _ = sqlx::query(
                "UPDATE wa_messages SET status = ?, attempts = ?, error_reason = ?, next_retry_at = DATE_ADD(NOW(), INTERVAL ? MINUTE), updated_at = NOW() WHERE id = ?",
            )
            .bind(new_status)
            .bind(next_attempts)
            .bind(&err_txt[..err_txt.len().min(250)])
            .bind(backoff_mins)
            .bind(msg_id)
            .execute(pool)
            .await;
            Err(err_txt)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_bangladesh_phones() {
        assert_eq!(normalize_wa_phone("01712-345678"), "8801712345678");
        assert_eq!(normalize_wa_phone("+8801712345678"), "8801712345678");
        assert_eq!(normalize_wa_phone("1712345678"), "8801712345678");
    }

    #[test]
    fn renders_template_with_variables_and_variants() {
        let mut vars = HashMap::new();
        vars.insert("name", "Rahim".to_string());
        vars.insert("order_id", "KF-2027-ABC123".to_string());
        vars.insert("total", "385".to_string());
        let base = "Hello {name}, order #{order_id} total ৳{total}";
        let variants = vec!["Hi {name}, your order #{order_id} is ৳{total}".to_string()];
        let out = render_template(base, &variants, &vars, "order:1:placed");
        assert!(out.contains("Rahim"));
        assert!(out.contains("KF-2027-ABC123"));
        assert!(out.contains("385"));
    }

    #[test]
    fn detects_opt_out_and_opt_in() {
        assert!(is_opt_out_command("STOP"));
        assert!(is_opt_out_command("বন্ধ"));
        assert!(!is_opt_out_command("status"));
        assert!(is_opt_in_command("START"));
        assert!(is_opt_in_command("চালু"));
    }

    #[test]
    fn enforces_rate_limit_and_warmup() {
        let res = compute_rate_limit(&RateLimitConfig {
            hourly_cap: 40,
            daily_cap: 250,
            warmup_mode: true,
            warmup_day: 1,
            sent_last_hour: 5,
            sent_today: 20,
            automation_paused: false,
        });
        assert!(!res.allowed);
        assert_eq!(res.effective_daily_cap, 20);
    }

    #[test]
    fn session_envelope_roundtrip_and_tamper_check() {
        let key = "test-session-secret-key";
        let secret_state = r#"{"device_id":"123","noise_key":"abc"}"#;
        let sealed = seal_session_blob(secret_state, key);
        assert!(sealed.starts_with("enc1:"));
        assert!(!sealed.contains("noise_key"));
        assert_eq!(open_session_blob(&sealed, key).as_deref(), Some(secret_state));
        assert_eq!(open_session_blob(&sealed, "wrong-key"), None);
    }

    #[test]
    fn computes_risk_score_levels() {
        let green = compute_risk_score(&HealthMetricsInput {
            connected: true,
            sent_24h: 30,
            failed_24h: 0,
            queued_count: 1,
            opt_out_count: 0,
            warmup_mode: true,
            automation_paused: false,
        });
        assert_eq!(green.level, "green");

        let red = compute_risk_score(&HealthMetricsInput {
            connected: false,
            sent_24h: 10,
            failed_24h: 5,
            queued_count: 60,
            opt_out_count: 2,
            warmup_mode: true,
            automation_paused: false,
        });
        assert_eq!(red.level, "red");
    }

    #[test]
    fn extracts_order_and_phone_and_handoff_intents() {
        assert_eq!(
            extract_order_number("amar order kf-2026-ffb9ba koi?").as_deref(),
            Some("KF-2026-FFB9BA")
        );
        assert_eq!(extract_order_number("no order here"), None);
        assert_eq!(
            extract_bd_phone("check 01896315082 please").as_deref(),
            Some("8801896315082")
        );
        assert_eq!(
            extract_bd_phone("num +8801712345678").as_deref(),
            Some("8801712345678")
        );
        assert_eq!(classify_handoff_reason("I want a refund"), Some("refund_request"));
        assert_eq!(classify_handoff_reason("অর্ডারটা নষ্ট ছিল"), Some("complaint"));
        assert_eq!(classify_handoff_reason("ঠিকানা পরিবর্তন করব"), Some("address_change"));
        assert_eq!(classify_handoff_reason("admin manus dorkar"), Some("customer_requested_admin"));
        assert_eq!(classify_handoff_reason("dam koto?"), None);
        assert!(match_auto_reply("dam koto?", None).is_some());
        assert_eq!(match_auto_reply("totally random xyzabc", None), None);
    }
}
