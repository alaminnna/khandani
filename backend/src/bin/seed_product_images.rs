use std::fs;
use std::path::Path;
use serde_json::json;
use sqlx::mysql::MySqlPoolOptions;

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();
    let db_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set in .env");
    let media_base = std::env::var("B2_PUBLIC_CDN_BASE")
        .unwrap_or_else(|_| "https://khandani.onrender.com/api/v1/media".to_string());
    let base = media_base.trim_end_matches('/');

    let pool = MySqlPoolOptions::new()
        .max_connections(2)
        .connect(&db_url)
        .await
        .expect("Failed to connect to TiDB");

    // 1. Register the 4 new product images in `media` table
    let files = [
        ("oil-all-variants.webp", "খানদানী সরিষার তেল — ১ লিটার, ২ লিটার ও ৫ লিটার প্যাক (Khandani Mustard Oil all variants)"),
        ("oil-1l.webp", "খানদানী খাঁটি সরিষার তেল ১ লিটার বোতল (Khandani Mustard Oil 1L bottle)"),
        ("oil-2l.webp", "খানদানী খাঁটি সরিষার তেল ২ লিটার বোতল (Khandani Mustard Oil 2L bottle)"),
        ("oil-5l.webp", "খানদানী খাঁটি সরিষার তেল ৫ লিটার জার (Khandani Mustard Oil 5L jar)"),
    ];

    for (fname, alt) in files {
        let path = Path::new("../user/public/images").join(fname);
        let size_bytes = fs::metadata(&path).map(|m| m.len() as i64).unwrap_or(0);
        let url = format!("{base}/{fname}");
        let exists: Option<(String,)> =
            sqlx::query_as("SELECT id FROM media WHERE filename = ? LIMIT 1")
                .bind(fname)
                .fetch_optional(&pool)
                .await
                .unwrap_or(None);
        if let Some((id,)) = exists {
            sqlx::query("UPDATE media SET url=?, size_bytes=?, alt=? WHERE id=?")
                .bind(&url)
                .bind(size_bytes)
                .bind(alt)
                .bind(&id)
                .execute(&pool)
                .await
                .expect("Failed updating media row");
            println!("MEDIA_UPDATED {fname} ({size_bytes} B)");
        } else {
            let id = format!("media-{}", uuid::Uuid::new_v4().simple());
            sqlx::query(
                "INSERT INTO media (id, filename, url, size_bytes, width, height, mime_type, alt) VALUES (?, ?, ?, ?, 1200, 1200, 'image/webp', ?)",
            )
            .bind(&id)
            .bind(fname)
            .bind(&url)
            .bind(size_bytes)
            .bind(alt)
            .execute(&pool)
            .await
            .expect("Failed inserting media row");
            println!("MEDIA_INSERTED {fname} ({size_bytes} B)");
        }
    }

    // 2. Update product gallery: all-variants, 1L, 2L, 5L
    let gallery = json!([
        format!("{base}/oil-all-variants.webp"),
        format!("{base}/oil-1l.webp"),
        format!("{base}/oil-2l.webp"),
        format!("{base}/oil-5l.webp"),
    ]);
    sqlx::query("UPDATE products SET images_json = ? WHERE id = 'prod-oil' OR slug = 'khandani-mustard-oil'")
        .bind(gallery.to_string())
        .execute(&pool)
        .await
        .expect("Failed updating prod-oil images_json");
    println!("PRODUCT_GALLERY_UPDATED={gallery}");

    // 3. Update exact variant images
    for (vid, fname) in [
        ("var-oil-1l", "oil-1l.webp"),
        ("var-oil-2l", "oil-2l.webp"),
        ("var-oil-5l", "oil-5l.webp"),
    ] {
        let u = format!("{base}/{fname}");
        sqlx::query("UPDATE product_variants SET image = ? WHERE id = ?")
            .bind(&u)
            .bind(vid)
            .execute(&pool)
            .await
            .expect("Failed updating variant image");
        println!("VARIANT_UPDATED {vid} -> {u}");
    }

    // 4. Update category image
    let cat_img = format!("{base}/oil-all-variants.webp");
    sqlx::query("UPDATE categories SET image = ? WHERE id = 'cat-oil' OR slug = 'mustard-oil'")
        .bind(&cat_img)
        .execute(&pool)
        .await
        .expect("Failed updating cat-oil image");
    println!("CATEGORY_UPDATED cat-oil -> {cat_img}");

    println!("SEED_PRODUCT_IMAGES_DONE");
}
