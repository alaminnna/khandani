-- 0001_core_catalog.sql — TiDB Cloud / MySQL 8 compatible

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  name_bn VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  image VARCHAR(512) NULL,
  sort INT NOT NULL DEFAULT 0,
  show_on_website BOOLEAN NOT NULL DEFAULT TRUE,
  seo_title VARCHAR(180) NULL,
  seo_description VARCHAR(320) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  name_bn VARCHAR(180) NOT NULL,
  slug VARCHAR(180) NOT NULL UNIQUE,
  sku VARCHAR(80) NOT NULL UNIQUE,
  category_id VARCHAR(64) NULL,
  description_en TEXT NOT NULL,
  description_bn TEXT NOT NULL,
  base_price_bdt INT NOT NULL,
  compare_at_price_bdt INT NULL,
  unit VARCHAR(32) NOT NULL DEFAULT 'pcs',
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  new_arrival BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('Active', 'Archived') NOT NULL DEFAULT 'Active',
  images_json JSON NOT NULL,
  image_alts_json JSON NULL,
  seo_title VARCHAR(180) NULL,
  seo_description VARCHAR(320) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_products_status (status),
  INDEX idx_products_category (category_id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS product_variants (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL,
  size VARCHAR(64) NOT NULL,
  price_bdt INT NOT NULL,
  compare_at_bdt INT NULL,
  stock INT NOT NULL DEFAULT 0,
  sku VARCHAR(80) NOT NULL UNIQUE,
  weight_kg DECIMAL(6,2) NOT NULL DEFAULT 0.50,
  image VARCHAR(512) NULL,
  INDEX idx_variants_product (product_id),
  CONSTRAINT fk_variants_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS media (
  id VARCHAR(64) PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  url VARCHAR(512) NOT NULL,
  thumb_url VARCHAR(512) NULL,
  size_bytes BIGINT NOT NULL,
  width INT NULL,
  height INT NULL,
  mime_type VARCHAR(80) NOT NULL,
  alt VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
