use argon2::{
    password_hash::{rand_core::OsRng, PasswordHasher, SaltString},
    Argon2,
};
use sqlx::MySqlPool;
use tracing::{info, warn};

/// Idempotent owner account seed (reads ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD from env).
pub async fn ensure_admin_user(pool: &MySqlPool) {
    let _ = sqlx::query(
        "ALTER TABLE admin_users ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE",
    )
    .execute(pool)
    .await;
    let _ = sqlx::query(
        "ALTER TABLE admin_users ADD COLUMN token_version INT NOT NULL DEFAULT 1",
    )
    .execute(pool)
    .await;

    let exists: Result<(i64,), _> = sqlx::query_as("SELECT COUNT(*) FROM admin_users")
        .fetch_one(pool)
        .await;
    if matches!(exists, Ok((n,)) if n > 0) {
        return;
    }

    let email = std::env::var("ADMIN_SEED_EMAIL")
        .unwrap_or_else(|_| "owner@khandanifood.bd".to_string());
    let password = std::env::var("ADMIN_SEED_PASSWORD")
        .unwrap_or_else(|_| "Khandani@2026".to_string());

    let salt = SaltString::generate(&mut OsRng);
    let Ok(hash) = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
    else {
        warn!("Failed to hash seed admin password");
        return;
    };

    if let Err(e) = sqlx::query(
        "INSERT IGNORE INTO admin_users (id, name, email, password_hash, role, permissions_json) \
         VALUES ('usr-owner', 'Khandani Owner', ?, ?, 'owner', '{}')",
    )
    .bind(&email)
    .bind(&hash)
    .execute(pool)
    .await
    {
        warn!("Admin user seed warning: {e}");
    } else {
        info!("Seeded initial owner admin account ({email})");
    }
}

/// Idempotent repair: rewrite any legacy api.khandanifood.{bd,com} media URLs
/// to the live Cloudflare CDN proxy (https://cdn.khandanifood.bd/api/v1/media/...).
pub async fn migrate_media_urls_to_cdn(pool: &MySqlPool) {
    let repairs = [
        "UPDATE media SET url = REPLACE(REPLACE(url, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'http://api.khandanifood.bd', 'https://cdn.khandanifood.bd') WHERE url LIKE '%api.khandanifood.bd%'",
        "UPDATE media SET url = REPLACE(REPLACE(url, 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd'), 'http://api.khandanifood.com', 'https://cdn.khandanifood.bd') WHERE url LIKE '%api.khandanifood.com%'",
        "UPDATE products SET images_json = REPLACE(REPLACE(CAST(images_json AS CHAR), 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd') WHERE CAST(images_json AS CHAR) LIKE '%api.khandanifood.%'",
        "UPDATE product_variants SET image = REPLACE(REPLACE(image, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd') WHERE image LIKE '%api.khandanifood.%'",
        "UPDATE categories SET image = REPLACE(REPLACE(image, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd') WHERE image LIKE '%api.khandanifood.%'",
        "UPDATE hero_slides SET image = REPLACE(REPLACE(image, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd') WHERE image LIKE '%api.khandanifood.%'",
        "UPDATE media SET url = REPLACE(url, '/api/v1/media/images/', '/api/v1/media/') WHERE url LIKE '%/api/v1/media/images/%'",
        "UPDATE products SET images_json = REPLACE(CAST(images_json AS CHAR), '/api/v1/media/images/', '/api/v1/media/') WHERE CAST(images_json AS CHAR) LIKE '%/api/v1/media/images/%'",
        "UPDATE product_variants SET image = REPLACE(image, '/api/v1/media/images/', '/api/v1/media/') WHERE image LIKE '%/api/v1/media/images/%'",
        "UPDATE categories SET image = REPLACE(image, '/api/v1/media/images/', '/api/v1/media/') WHERE image LIKE '%/api/v1/media/images/%'",
        "UPDATE hero_slides SET image = REPLACE(image, '/api/v1/media/images/', '/api/v1/media/') WHERE image LIKE '%/api/v1/media/images/%'",
    ];
    for q in repairs {
        match sqlx::query(q).execute(pool).await {
            Ok(res) if res.rows_affected() > 0 => {
                info!("Migrated {} row(s) from api.khandanifood.* to cdn.khandanifood.bd", res.rows_affected());
            }
            Err(e) => warn!("Media URL migration skipped: {e}"),
            _ => {}
        }
    }
}

/// Idempotent real catalog + settings seed (never inserts fake orders or reviews).
/// Runs safely on every boot against TiDB Cloud / MySQL 8.
pub async fn run_seed_if_connected(pool: &MySqlPool) {
    ensure_admin_user(pool).await;
    migrate_media_urls_to_cdn(pool).await;
    crate::services::whatsapp::ensure_wa_schema_and_seed(pool).await;
    // Ensure inventory_adjustments tracks before/after stock snapshots
    let _ = sqlx::query("ALTER TABLE inventory_adjustments ADD COLUMN previous_stock INT NULL").execute(pool).await;
    let _ = sqlx::query("ALTER TABLE inventory_adjustments ADD COLUMN new_stock INT NULL").execute(pool).await;
    // Ensure customers supports editable profile, notes, tags, soft-delete, and fast pagination
    let _ = sqlx::query("ALTER TABLE customers ADD COLUMN email VARCHAR(180) NULL").execute(pool).await;
    let _ = sqlx::query("ALTER TABLE customers ADD COLUMN area VARCHAR(32) NULL").execute(pool).await;
    let _ = sqlx::query("ALTER TABLE customers ADD COLUMN notes TEXT NULL").execute(pool).await;
    let _ = sqlx::query("ALTER TABLE customers ADD COLUMN tags VARCHAR(255) NULL").execute(pool).await;
    let _ = sqlx::query("ALTER TABLE customers ADD COLUMN deleted_at TIMESTAMP NULL").execute(pool).await;
    let _ = sqlx::query("ALTER TABLE customers ADD COLUMN updated_at TIMESTAMP NULL").execute(pool).await;
    let _ = sqlx::query("CREATE INDEX idx_customers_deleted ON customers (deleted_at)").execute(pool).await;
    let _ = sqlx::query("CREATE INDEX idx_orders_phone_created ON orders (phone, created_at)").execute(pool).await;
    let _ = sqlx::query("CREATE INDEX idx_orders_status_created ON orders (status, created_at)").execute(pool).await;
    // Backfill customers rows for any order phones not yet present (idempotent, stable non-PII ID)
    let _ = sqlx::query(
        "INSERT IGNORE INTO customers (id, phone, name, address, area, created_at) \
         SELECT CONCAT('cust-', SUBSTRING(SHA2(o.phone, 256), 1, 16)), o.phone, o.customer_name, o.address, o.area, o.created_at \
         FROM ( \
           SELECT phone, customer_name, address, area, created_at, \
                  ROW_NUMBER() OVER (PARTITION BY phone ORDER BY created_at DESC, id DESC) AS rn \
           FROM orders \
           WHERE phone IS NOT NULL AND phone != '' \
         ) o WHERE o.rn = 1",
    )
    .execute(pool)
    .await;
    let cat_count: Result<(i64,), _> = sqlx::query_as("SELECT COUNT(*) FROM categories")
        .fetch_one(pool)
        .await;

    match cat_count {
        Ok((n,)) if n > 0 => {
            info!("Seed skipped — categories already populated ({n} rows)");
            return;
        }
        Ok(_) => info!("Empty database detected — running idempotent Khandani seed..."),
        Err(e) => {
            warn!("Seed skipped (run migrations 0001..0005 first): {e}");
            return;
        }
    }

    let queries = [
        r#"INSERT IGNORE INTO categories (id, name, name_bn, slug, image, sort, show_on_website) VALUES
          ('cat-oil', 'Mustard Oil', 'সরিষার তেল', 'mustard-oil', '/images/202611181035_product-1l-card.png', 1, TRUE),
          ('cat-dates', 'Dates', 'খেজুর', 'dates', '/images/202611170946_premiumDates.jpg', 2, TRUE),
          ('cat-honey', 'Pure Honey', 'খাঁটি মধু', 'pure-honey', NULL, 3, TRUE),
          ('cat-ghee', 'Ghee', 'ঘি', 'ghee', NULL, 4, TRUE),
          ('cat-spices', 'Natural Spices', 'প্রাকৃতিক মসলা', 'natural-spices', NULL, 5, TRUE)"#,
        r#"INSERT IGNORE INTO products (id, name, name_bn, slug, sku, category_id, description_en, description_bn, base_price_bdt, compare_at_price_bdt, unit, featured, new_arrival, status, images_json) VALUES
          ('prod-oil', 'Khandani Mustard Oil', 'খানদানী সরিষার তেল', 'khandani-mustard-oil', 'KF-OIL', 'cat-oil',
           'Cold-pressed mustard oil with authentic natural aroma and jhaanj.',
           'ঐতিহ্যবাহী ঘানিতে ভাঙা ১০০% খাঁটি ও কেমিক্যালমুক্ত সরিষার তেল — প্রাকৃতিক ঝাঁজ ও ঘ্রাণ অটুট।',
           300, 340, 'L', TRUE, FALSE, 'Active',
           '["/images/202611181035_product-1l-card.png","/images/202611181036_product-5l-card.png"]'),
          ('prod-dates', 'Premium Dates', 'প্রিমিয়াম খেজুর', 'premium-dates', 'SKU-DATES', 'cat-dates',
           'Carefully handpicked soft and rich premium dates.',
           'বাছাইকৃত নরম ও রসালো প্রিমিয়াম খেজুর — পরিবারের সবার জন্য স্বাস্থ্যকর।',
           1000, 1200, 'kg', TRUE, TRUE, 'Active',
           '["/images/202611170946_premiumDates.jpg"]'),
          ('prod-honey', 'Khandani Honey', 'খানদানী মধু', 'khandani-honey', 'KF-HONEY', 'cat-honey',
           'Pure natural honey (archived — admin only).',
           'খাঁটি প্রাকৃতিক মধু (আর্কাইভড)।',
           650, NULL, 'jar', FALSE, FALSE, 'Archived',
           '[]')"#,
        r#"INSERT IGNORE INTO product_variants (id, product_id, size, price_bdt, compare_at_bdt, stock, sku, weight_kg, image) VALUES
          ('var-oil-1l', 'prod-oil', '1L', 300, 340, 120, 'KF-OIL-1L', 0.92, '/images/202611181035_product-1l-card.png'),
          ('var-oil-2l', 'prod-oil', '2L', 600, 680, 80, 'KF-OIL-2L', 1.84, '/images/202611181035_product-1l-card.png'),
          ('var-oil-5l', 'prod-oil', '5L', 1450, 1700, 45, 'KF-OIL-5L', 4.60, '/images/202611181036_product-5l-card.png'),
          ('var-dates-1k', 'prod-dates', '1kg', 1000, 1200, 100, 'SKU-DATES-1K', 1.00, '/images/202611170946_premiumDates.jpg'),
          ('var-dates-2k', 'prod-dates', '2kg', 1900, 2400, 60, 'SKU-DATES-2K', 2.00, '/images/202611170946_premiumDates.jpg'),
          ('var-dates-3k', 'prod-dates', '3kg', 2800, 3600, 40, 'SKU-DATES-3K', 3.00, '/images/202611170946_premiumDates.jpg'),
          ('var-dates-4k', 'prod-dates', '4kg', 3700, 4800, 30, 'SKU-DATES-4K', 4.00, '/images/202611170946_premiumDates.jpg'),
          ('var-dates-5k', 'prod-dates', '5kg', 4600, 6000, 25, 'SKU-DATES-5K', 5.00, '/images/202611170946_premiumDates.jpg'),
          ('var-dates-10k', 'prod-dates', '10kg', 9000, 12000, 15, 'SKU-DATES-10K', 10.00, '/images/202611170946_premiumDates.jpg')"#,
        r#"INSERT IGNORE INTO hero_slides (id, badge_en, badge_bn, title_en, title_bn, subtitle_en, subtitle_bn, button_text_en, button_text_bn, button_link, image, sort_order, active) VALUES
          ('slide-1', 'Pure Bengali Tradition', 'ঘানি ভাঙা খাঁটি সরিষার তেল',
           'Mustard oil you can trust, with the ঝাঁজ you remember',
           'খাঁটি সরিষার তেল, সেই চেনা ঝাঁজ',
           '100% pure cold-pressed mustard oil & premium dates — Cash on Delivery nationwide.',
           'ঘানিতে ভাঙা ১০০% প্রাকৃতিক সরিষার তেল ও প্রিমিয়াম খেজুর — সারাদেশে ক্যাশ অন ডেলিভারি।',
           'Shop Now', 'এখনই অর্ডার করুন', '/products',
           '/images/202612291111_hero-banner_optimized.jpg', 1, TRUE)"#,
        r#"INSERT IGNORE INTO settings (`key`, value_json) VALUES
          ('store', '{"site_name":"Khandani Foods","site_name_bn":"খানদানী ফুডস","phone":"+880 18 9631 5082","address":"Dhaka, Bangladesh","address_bn":"ঢাকা, বাংলাদেশ","facebook":"https://www.facebook.com/food.khandani","gtm_id":"GTM-KMHWLN56","ga4_id":"G-CY0C2YLGVD","free_delivery_threshold_bdt":3000,"free_delivery_max_weight_kg":5}')"#,
    ];

    for q in queries {
        if let Err(e) = sqlx::query(q).execute(pool).await {
            warn!("Seed statement warning: {e}");
        }
    }
    info!("Khandani idempotent seed completed.");
}
