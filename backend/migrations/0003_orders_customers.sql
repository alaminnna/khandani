-- 0003_orders_customers.sql — Customers, Orders, Coupons, Consignments, Blacklist

CREATE TABLE IF NOT EXISTS customers (
  id VARCHAR(64) PRIMARY KEY,
  phone VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  address TEXT NULL,
  order_count INT NOT NULL DEFAULT 0,
  return_count INT NOT NULL DEFAULT 0,
  is_blacklisted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(64) PRIMARY KEY,
  order_number VARCHAR(40) NOT NULL UNIQUE,
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  customer_id VARCHAR(64) NULL,
  customer_name VARCHAR(120) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  address TEXT NOT NULL,
  area VARCHAR(32) NOT NULL,
  zone_id VARCHAR(32) NOT NULL,
  division_id VARCHAR(16) NULL,
  district_id VARCHAR(16) NULL,
  upazila_id VARCHAR(16) NULL,
  weight_kg DECIMAL(6,2) NOT NULL DEFAULT 0.50,
  subtotal INT NOT NULL,
  discount_bdt INT NOT NULL DEFAULT 0,
  coupon_code VARCHAR(40) NULL,
  delivery_charge INT NOT NULL,
  courier_cost_estimate INT NOT NULL DEFAULT 0,
  cod_fee_estimate INT NOT NULL DEFAULT 0,
  net_margin INT NOT NULL DEFAULT 0,
  total INT NOT NULL,
  status ENUM('pending','confirmed','shipped','delivered','returned','cancelled') NOT NULL DEFAULT 'pending',
  payment_status ENUM('unpaid','paid') NOT NULL DEFAULT 'unpaid',
  payment_method VARCHAR(32) NOT NULL DEFAULT 'cod',
  courier VARCHAR(32) NULL,
  consignment_id VARCHAR(80) NULL,
  tracking_code VARCHAR(80) NULL,
  note TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_orders_phone (phone),
  INDEX idx_orders_status (status),
  INDEX idx_orders_created (created_at)
);

CREATE TABLE IF NOT EXISTS order_items (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL,
  variant_id VARCHAR(64) NOT NULL,
  product_name VARCHAR(180) NOT NULL,
  size VARCHAR(64) NOT NULL,
  sku VARCHAR(80) NOT NULL,
  qty INT NOT NULL,
  unit_price_bdt INT NOT NULL,
  line_total_bdt INT NOT NULL,
  weight_kg DECIMAL(6,2) NOT NULL DEFAULT 0.50,
  INDEX idx_items_order (order_id),
  CONSTRAINT fk_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL,
  label VARCHAR(180) NOT NULL,
  note TEXT NULL,
  actor VARCHAR(120) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_hist_order (order_id),
  CONSTRAINT fk_hist_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS consignments (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL,
  provider VARCHAR(32) NOT NULL,
  consignment_id VARCHAR(80) NOT NULL,
  tracking_code VARCHAR(80) NOT NULL,
  status VARCHAR(40) NOT NULL,
  raw_response_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_consignment_provider (provider, consignment_id)
);

CREATE TABLE IF NOT EXISTS coupons (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  type ENUM('flat','percent') NOT NULL,
  value INT NOT NULL,
  min_order_bdt INT NOT NULL DEFAULT 0,
  max_discount_bdt INT NULL,
  start_date DATE NULL,
  expiry_date DATE NOT NULL,
  usage_limit INT NOT NULL DEFAULT 100,
  per_phone_limit INT NOT NULL DEFAULT 1,
  used_count INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id VARCHAR(64) PRIMARY KEY,
  coupon_id VARCHAR(64) NOT NULL,
  order_id VARCHAR(64) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  discount_amount INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_redemption_coupon (coupon_id),
  INDEX idx_redemption_phone (coupon_id, phone),
  CONSTRAINT fk_redemption_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS blacklist (
  phone VARCHAR(20) PRIMARY KEY,
  reason VARCHAR(255) NULL,
  created_by VARCHAR(120) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
