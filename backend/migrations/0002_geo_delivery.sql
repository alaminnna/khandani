-- 0002_geo_delivery.sql — Bangladesh Geocode & Weight-Based Delivery Slabs

CREATE TABLE IF NOT EXISTS geo_divisions (
  id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  bn_name VARCHAR(80) NOT NULL
);

CREATE TABLE IF NOT EXISTS geo_districts (
  id VARCHAR(16) PRIMARY KEY,
  division_id VARCHAR(16) NOT NULL,
  name VARCHAR(80) NOT NULL,
  bn_name VARCHAR(80) NOT NULL,
  lat DECIMAL(9,6) NULL,
  lon DECIMAL(9,6) NULL,
  INDEX idx_geo_dist_div (division_id),
  INDEX idx_geo_dist_name (name)
);

CREATE TABLE IF NOT EXISTS geo_upazilas (
  id VARCHAR(16) PRIMARY KEY,
  district_id VARCHAR(16) NOT NULL,
  name VARCHAR(100) NOT NULL,
  bn_name VARCHAR(100) NOT NULL,
  lat DECIMAL(9,6) NULL,
  lon DECIMAL(9,6) NULL,
  INDEX idx_geo_upa_dist (district_id),
  INDEX idx_geo_upa_name (name)
);

CREATE TABLE IF NOT EXISTS geo_city_corporations (
  id VARCHAR(16) PRIMARY KEY,
  district_id VARCHAR(16) NOT NULL,
  name VARCHAR(120) NOT NULL,
  bn_name VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS geo_postcodes (
  id VARCHAR(16) PRIMARY KEY,
  district_id VARCHAR(16) NOT NULL,
  upazila_name VARCHAR(100) NULL,
  post_office VARCHAR(120) NOT NULL,
  post_code VARCHAR(16) NOT NULL,
  lat DECIMAL(9,6) NULL,
  lon DECIMAL(9,6) NULL,
  INDEX idx_geo_post_code (post_code)
);

CREATE TABLE IF NOT EXISTS delivery_zones (
  id VARCHAR(32) PRIMARY KEY,
  label_en VARCHAR(80) NOT NULL,
  label_bn VARCHAR(80) NOT NULL,
  eta_en VARCHAR(40) NOT NULL,
  eta_bn VARCHAR(40) NOT NULL,
  extra_per_kg_customer INT NOT NULL DEFAULT 25,
  extra_per_kg_courier INT NOT NULL DEFAULT 20
);

CREATE TABLE IF NOT EXISTS delivery_slabs (
  id VARCHAR(64) PRIMARY KEY,
  zone_id VARCHAR(32) NOT NULL,
  max_kg DECIMAL(6,2) NOT NULL,
  customer_charge INT NOT NULL,
  courier_cost INT NOT NULL,
  UNIQUE KEY uq_zone_slab (zone_id, max_kg),
  CONSTRAINT fk_slabs_zone FOREIGN KEY (zone_id) REFERENCES delivery_zones(id) ON DELETE CASCADE
);

-- Seed margin-safe default zones & slabs (Steadfast Dec 2026 cost + buffer)
INSERT IGNORE INTO delivery_zones (id, label_en, label_bn, eta_en, eta_bn, extra_per_kg_customer, extra_per_kg_courier) VALUES
  ('inside_dhaka', 'Inside Dhaka City', 'ঢাকার ভিতরে', '24 hours', '২৪ ঘণ্টা', 25, 20),
  ('dhaka_suburb', 'Dhaka Suburb', 'ঢাকা সাব-আর্ব', '24–48 hours', '২৪–৪৮ ঘণ্টা', 25, 20),
  ('outside_dhaka', 'Outside Dhaka', 'ঢাকার বাইরে', '48–72 hours', '৪৮–৭২ ঘণ্টা', 25, 20);

INSERT IGNORE INTO delivery_slabs (id, zone_id, max_kg, customer_charge, courier_cost) VALUES
  ('id-05', 'inside_dhaka', 0.50, 70, 65),
  ('id-1',  'inside_dhaka', 1.00, 85, 75),
  ('id-2',  'inside_dhaka', 2.00, 105, 95),
  ('id-3',  'inside_dhaka', 3.00, 125, 115),
  ('id-5',  'inside_dhaka', 5.00, 170, 155),
  ('sub-05', 'dhaka_suburb', 0.50, 115, 105),
  ('sub-1',  'dhaka_suburb', 1.00, 115, 105),
  ('sub-2',  'dhaka_suburb', 2.00, 135, 125),
  ('sub-3',  'dhaka_suburb', 3.00, 155, 145),
  ('sub-5',  'dhaka_suburb', 5.00, 200, 185),
  ('out-05', 'outside_dhaka', 0.50, 125, 115),
  ('out-1',  'outside_dhaka', 1.00, 145, 135),
  ('out-2',  'outside_dhaka', 2.00, 165, 155),
  ('out-3',  'outside_dhaka', 3.00, 185, 175),
  ('out-5',  'outside_dhaka', 5.00, 230, 215);
