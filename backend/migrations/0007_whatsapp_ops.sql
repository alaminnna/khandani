-- 0007_whatsapp_ops.sql — WhatsApp Operations (oxidezap/whatsapp-rust engine bridge)

CREATE TABLE IF NOT EXISTS wa_sessions (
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
);

CREATE TABLE IF NOT EXISTS wa_templates (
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
);

CREATE TABLE IF NOT EXISTS wa_settings (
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
);

CREATE TABLE IF NOT EXISTS wa_conversations (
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
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_wa_conv_last (last_message_at),
  INDEX idx_wa_conv_unread (unread_count)
);

CREATE TABLE IF NOT EXISTS wa_messages (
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
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_wa_msg_conv (conversation_id, created_at),
  INDEX idx_wa_msg_status (status, next_retry_at),
  INDEX idx_wa_msg_order (order_id),
  INDEX idx_wa_msg_phone (phone)
);

CREATE TABLE IF NOT EXISTS wa_suppressions (
  phone VARCHAR(32) PRIMARY KEY,
  reason VARCHAR(40) NOT NULL DEFAULT 'opt_out',
  note VARCHAR(255) NULL,
  source VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wa_runtime_config (
  id VARCHAR(32) PRIMARY KEY,
  engine_url VARCHAR(255) NULL,
  engine_secret VARCHAR(160) NULL,
  session_key VARCHAR(160) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wa_kv_store (
  session_id VARCHAR(32) NOT NULL,
  namespace VARCHAR(48) NOT NULL,
  entry_key VARCHAR(255) NOT NULL,
  value_enc LONGTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id, namespace, entry_key)
);

CREATE TABLE IF NOT EXISTS wa_instance_lock (
  session_id VARCHAR(32) PRIMARY KEY,
  instance_id VARCHAR(120) NOT NULL,
  lease_until TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
