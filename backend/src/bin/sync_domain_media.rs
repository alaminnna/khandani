use sqlx::mysql::MySqlPoolOptions;

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();
    let db_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set in .env");
    let media_base = std::env::var("B2_PUBLIC_CDN_BASE")
        .unwrap_or_else(|_| "http://localhost:8080/api/v1/media".to_string());
    let base = media_base.trim_end_matches('/');

    let pool = MySqlPoolOptions::new()
        .max_connections(2)
        .connect(&db_url)
        .await
        .expect("Failed to connect to TiDB");

    // 1. Update owner email khandanifoods.com -> khandanifood.bd
    let r_owner = sqlx::query(
        "UPDATE admin_users SET email = 'owner@khandanifood.bd' WHERE email = 'owner@khandanifoods.com'",
    )
    .execute(&pool)
    .await
    .expect("Failed updating admin_users email");
    println!("OWNER_EMAIL_UPDATED rows={}", r_owner.rows_affected());

    let owners: Vec<(String, String)> =
        sqlx::query_as("SELECT email, role FROM admin_users LIMIT 10")
            .fetch_all(&pool)
            .await
            .expect("Failed reading admin_users");
    for (email, role) in owners {
        println!("  admin_user: {email} ({role})");
    }

    // 2. Map oversized PNG/JPG filenames to their optimized WebP equivalents uploaded to B2
    let webp_map = [
        ("khandani-logo.png", "khandani-logo.webp"),
        ("202612291111_hero-banner_optimized.jpg", "202612291111_hero-banner_optimized.webp"),
        ("202611151133_dates-pack.png", "202611151133_dates-pack.webp"),
        ("202611181035_product-1l-card.png", "202611181035_product-1l-card.webp"),
        ("202611181036_product-2l-card.png", "202611181036_product-2l-card.webp"),
        ("202611181036_product-5l-card.png", "202611181036_product-5l-card.webp"),
        ("202611221738_khandani-oil-1L.png", "202611221738_khandani-oil-1L.webp"),
        ("202611221738_khandani-oil-5L.png", "202611221738_khandani-oil-5L.webp"),
        ("202610071021_bottle-2l.png", "202610071021_bottle-2l.webp"),
        ("202610071021_bottle-5l.png", "202610071021_bottle-5l.webp"),
    ];

    // Update hero_slides.image
    let heroes: Vec<(String, String)> = sqlx::query_as("SELECT id, image FROM hero_slides")
        .fetch_all(&pool)
        .await
        .unwrap_or_default();
    for (id, img) in heroes {
        let mut fname = img.split('/').last().unwrap_or(&img).to_string();
        for (old, new) in webp_map {
            if fname == old {
                fname = new.to_string();
            }
        }
        let next_url = format!("{base}/{fname}");
        sqlx::query("UPDATE hero_slides SET image = ? WHERE id = ?")
            .bind(&next_url)
            .bind(&id)
            .execute(&pool)
            .await
            .expect("Failed updating hero_slides");
        println!("  hero_slide {id}: {next_url}");
    }

    // Update product_variants.image
    let vars: Vec<(String, Option<String>)> =
        sqlx::query_as("SELECT id, image FROM product_variants")
            .fetch_all(&pool)
            .await
            .unwrap_or_default();
    for (id, img_opt) in vars {
        if let Some(img) = img_opt {
            if img.trim().is_empty() {
                continue;
            }
            let mut fname = img.split('/').last().unwrap_or(&img).to_string();
            for (old, new) in webp_map {
                if fname == old {
                    fname = new.to_string();
                }
            }
            let next_url = format!("{base}/{fname}");
            sqlx::query("UPDATE product_variants SET image = ? WHERE id = ?")
                .bind(&next_url)
                .bind(&id)
                .execute(&pool)
                .await
                .expect("Failed updating product_variants");
            println!("  variant {id}: {next_url}");
        }
    }

    // Update products.images_json
    let prods: Vec<(String, String)> =
        sqlx::query_as("SELECT id, CAST(images_json AS CHAR) FROM products")
            .fetch_all(&pool)
            .await
            .unwrap_or_default();
    for (id, raw_json) in prods {
        if let Ok(arr) = serde_json::from_str::<Vec<String>>(&raw_json) {
            let next_arr: Vec<String> = arr
                .into_iter()
                .map(|img| {
                    let mut fname = img.split('/').last().unwrap_or(&img).to_string();
                    for (old, new) in webp_map {
                        if fname == old {
                            fname = new.to_string();
                        }
                    }
                    format!("{base}/{fname}")
                })
                .collect();
            let serialized = serde_json::to_string(&next_arr).unwrap();
            sqlx::query("UPDATE products SET images_json = ? WHERE id = ?")
                .bind(&serialized)
                .bind(&id)
                .execute(&pool)
                .await
                .expect("Failed updating products.images_json");
            println!("  product {id}: {serialized}");
        }
    }

    // Update categories.image
    let cats: Vec<(String, Option<String>)> = sqlx::query_as("SELECT id, image FROM categories")
        .fetch_all(&pool)
        .await
        .unwrap_or_default();
    for (id, img_opt) in cats {
        if let Some(img) = img_opt {
            if img.trim().is_empty() {
                continue;
            }
            let mut fname = img.split('/').last().unwrap_or(&img).to_string();
            for (old, new) in webp_map {
                if fname == old {
                    fname = new.to_string();
                }
            }
            let next_url = format!("{base}/{fname}");
            sqlx::query("UPDATE categories SET image = ? WHERE id = ?")
                .bind(&next_url)
                .bind(&id)
                .execute(&pool)
                .await
                .expect("Failed updating categories.image");
            println!("  category {id}: {next_url}");
        }
    }

    println!("SYNC_DOMAIN_MEDIA_DONE base={base}");
}
