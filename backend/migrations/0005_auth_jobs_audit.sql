-- 0005_auth_jobs_audit.sql — Admin Users, Audit Log, Stock History, Jobs Queue, SMS Log

CREATE TABLE IF NOT EXISTS admin_users (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('owner','staff') NOT NULL DEFAULT 'staff',
  permissions_json JSON NULL,
  failed_logins INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_log (
  id VARCHAR(64) PRIMARY KEY,
  actor_id VARCHAR(64) NULL,
  actor_email VARCHAR(160) NULL,
  action VARCHAR(80) NOT NULL,
  resource VARCHAR(120) NOT NULL,
  diff_json JSON NULL,
  ip VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (created_at)
);

CREATE TABLE IF NOT EXISTS inventory_adjustments (
  id VARCHAR(64) PRIMARY KEY,
  variant_id VARCHAR(64) NOT NULL,
  delta INT NOT NULL,
  reason VARCHAR(255) NOT NULL,
  actor VARCHAR(120) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inv_variant (variant_id)
);

CREATE TABLE IF NOT EXISTS jobs (
  id VARCHAR(64) PRIMARY KEY,
  job_type VARCHAR(64) NOT NULL,
  payload_json JSON NOT NULL,
  status ENUM('pending','running','done','dead') NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  next_run_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_error TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_jobs_claim (status, next_run_at)
);

CREATE TABLE IF NOT EXISTS sms_log (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NULL,
  phone VARCHAR(20) NOT NULL,
  template VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL,
  provider_response TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
