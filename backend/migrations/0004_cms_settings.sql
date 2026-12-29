-- 0004_cms_settings.sql — Settings, Encrypted Secrets, Hero Slides, Pages, Reviews

CREATE TABLE IF NOT EXISTS settings (
  `key` VARCHAR(80) PRIMARY KEY,
  value_json JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS integration_secrets (
  `key` VARCHAR(80) PRIMARY KEY,
  ciphertext_blob TEXT NOT NULL,
  last4 VARCHAR(8) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS hero_slides (
  id VARCHAR(64) PRIMARY KEY,
  badge_en VARCHAR(120) NULL,
  badge_bn VARCHAR(120) NULL,
  title_en VARCHAR(220) NOT NULL,
  title_bn VARCHAR(220) NOT NULL,
  subtitle_en VARCHAR(400) NULL,
  subtitle_bn VARCHAR(400) NULL,
  button_text_en VARCHAR(80) NULL,
  button_text_bn VARCHAR(80) NULL,
  button_link VARCHAR(255) NULL,
  secondary_button_text_en VARCHAR(80) NULL,
  secondary_button_text_bn VARCHAR(80) NULL,
  secondary_button_link VARCHAR(255) NULL,
  text_align ENUM('left','center') NOT NULL DEFAULT 'left',
  overlay_opacity DECIMAL(3,2) NOT NULL DEFAULT 0.35,
  image VARCHAR(512) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  start_at TIMESTAMP NULL,
  end_at TIMESTAMP NULL
);

CREATE TABLE IF NOT EXISTS pages (
  slug VARCHAR(80) PRIMARY KEY,
  title_bn VARCHAR(180) NOT NULL,
  title_en VARCHAR(180) NOT NULL,
  body_bn MEDIUMTEXT NOT NULL,
  body_en MEDIUMTEXT NOT NULL,
  seo_title VARCHAR(180) NULL,
  seo_description VARCHAR(320) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL,
  author_name VARCHAR(120) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  rating TINYINT NOT NULL,
  body TEXT NOT NULL,
  photo_url VARCHAR(512) NULL,
  verified_buyer BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('pending','approved','rejected','spam') NOT NULL DEFAULT 'pending',
  admin_reply TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reviews_product_status (product_id, status)
);
