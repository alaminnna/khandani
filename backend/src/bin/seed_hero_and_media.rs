use std::fs;
use std::path::Path;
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

    // 1. Register ALL real images in user/public/images into `media` table (idempotent)
    let img_dir = Path::new("../user/public/images");
    let mut registered = 0usize;
    if let Ok(entries) = fs::read_dir(img_dir) {
        let mut files: Vec<_> = entries
            .filter_map(|e| e.ok())
            .filter(|e| e.path().is_file())
            .collect();
        files.sort_by_key(|e| e.file_name());
        for entry in files {
            let path = entry.path();
            let fname = entry.file_name().to_string_lossy().to_string();
            let lower = fname.to_lowercase();
            let mime = if lower.ends_with(".webp") {
                "image/webp"
            } else if lower.ends_with(".png") {
                "image/png"
            } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
                "image/jpeg"
            } else if lower.ends_with(".svg") {
                "image/svg+xml"
            } else {
                continue;
            };
            let size_bytes = fs::metadata(&path).map(|m| m.len() as i64).unwrap_or(0);
            let exists: Option<(String,)> =
                sqlx::query_as("SELECT id FROM media WHERE filename = ? LIMIT 1")
                    .bind(&fname)
                    .fetch_optional(&pool)
                    .await
                    .unwrap_or(None);
            if exists.is_some() {
                continue;
            }
            let id = format!("media-{}", uuid::Uuid::new_v4().simple());
            let url = format!("{base}/{fname}");
            let (w, h): (Option<i32>, Option<i32>) = if fname.starts_with("hero-") {
                (Some(1440), Some(811))
            } else {
                (None, None)
            };
            let alt = match fname.as_str() {
                "hero-1.webp" => "Farmer holding Khandani mustard oil in golden mustard field",
                "hero-2.webp" => "Khandani mustard oil bottle with traditional beef curry on banana leaf",
                "hero-3.webp" => "Khandani 5L mustard oil jar with wooden ghani in mustard field",
                "hero-4.webp" => "Woman cooking in kitchen pouring pure Khandani mustard oil",
                "hero-5.webp" => "Khandani mustard oil bottle flat lay on fresh mustard seeds",
                "khandani-logo.webp" => "Khandani Foods logo",
                _ => "",
            };
            sqlx::query(
                "INSERT INTO media (id, filename, url, size_bytes, width, height, mime_type, alt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(&id)
            .bind(&fname)
            .bind(&url)
            .bind(size_bytes)
            .bind(w)
            .bind(h)
            .bind(mime)
            .bind(alt)
            .execute(&pool)
            .await
            .expect("Failed inserting media row");
            registered += 1;
        }
    }
    let (total_media,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM media")
        .fetch_one(&pool)
        .await
        .unwrap_or((0,));
    println!("MEDIA_REGISTERED_NEW={registered} TOTAL_MEDIA_ROWS={total_media}");

    // 2. Remove old `slide-1` so CMS has ONLY the 5 new active hero slides
    let del_old = sqlx::query("DELETE FROM hero_slides WHERE id = 'slide-1'")
        .execute(&pool)
        .await
        .expect("Failed deleting old slide-1");
    println!("DELETED_OLD_SLIDE_1 rows={}", del_old.rows_affected());

    // 3. Upsert the 5 supplied hero slides in exact order 1–5
    let slides = [
        (
            "slide-hero-1",
            "মাঠ থেকে সরাসরি খাঁটি",
            "Direct From Mustard Fields",
            "আসল ঝাঁজের খাঁটি সরিষার তেল",
            "Pure Mustard Oil With Real ঝাঁজ",
            "বাছাইকৃত দেশি সরিষা ও কৃষকের যত্নে তৈরি — কোনো কেমিক্যাল বা কৃত্রিম ঘ্রাণ নেই।",
            "Pressed from selected local mustard seeds — zero chemicals, pure natural aroma.",
            "এখনই অর্ডার করুন",
            "Order Now",
            "/products/khandani-mustard-oil",
            "hero-1.webp",
            1,
        ),
        (
            "slide-hero-2",
            "রান্নার আসল স্বাদ",
            "Authentic Kitchen Flavor",
            "প্রতিটি পদে খাঁটি ঝাঁজের জাদু",
            "Authentic Flavor In Every Dish",
            "ভর্তা, ভাজি বা গরুর মাংসের ভুনা — খাঁটি সরিষার তেলেই ফুটে ওঠে ঘরোয়া ঐতিহ্য।",
            "From bhorta to rich beef curry, pure cold-pressed mustard oil elevates every meal.",
            "সরিষার তেল দেখুন",
            "Shop Mustard Oil",
            "/products/khandani-mustard-oil",
            "hero-2.webp",
            2,
        ),
        (
            "slide-hero-3",
            "ঐতিহ্যবাহী কাঠের ঘানি",
            "Traditional Wooden Ghani",
            "৫ লিটার ফ্যামিলি প্যাক — সাশ্রয়ী ও খাঁটি",
            "5L Family Jar — Pure & Value Packed",
            "কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা ১০০% খাঁটি সরিষার তেল এখন পরিবারের জন্য বড় প্যাকে।",
            "Cold-pressed in a traditional wooden ghani — 100% pure 5L jar for the whole family.",
            "৫ লিটার অর্ডার করুন",
            "Order 5L Jar",
            "/products/khandani-mustard-oil",
            "hero-3.webp",
            3,
        ),
        (
            "slide-hero-4",
            "পরিবারের সুস্থতায় বিশ্বস্ত",
            "Trusted By Families",
            "প্রতিদিনের রান্নায় নির্ভেজাল আস্থা",
            "Everyday Trust In Every Drop",
            "স্বাস্থ্যসম্মতভাবে প্যাক করা ও সারা বাংলাদেশে ক্যাশ অন ডেলিভারিতে আপনার দোরগোড়ায়।",
            "Hygienically bottled and delivered nationwide with Cash on Delivery.",
            "সব পণ্য দেখুন",
            "Browse Products",
            "/products",
            "hero-4.webp",
            4,
        ),
        (
            "slide-hero-5",
            "১০০% খাঁটি দেশি সরিষা",
            "100% Pure Local Seeds",
            "প্রথম ফোঁটা থেকে শেষ ফোঁটা পর্যন্ত খাঁটি",
            "Pure From First Drop To Last",
            "দেখে নিন, ঘ্রাণ নিন, তারপর মূল্য পরিশোধ করুন — মানের প্রশ্নে কোনো আপস নয়।",
            "Inspect, smell the real pungency, and pay on delivery — zero compromise on purity.",
            "অর্ডার করুন",
            "Order Now",
            "/products/khandani-mustard-oil",
            "hero-5.webp",
            5,
        ),
    ];

    for (id, badge_bn, badge_en, title_bn, title_en, sub_bn, sub_en, btn_bn, btn_en, link, img, order) in slides {
        let img_url = format!("{base}/{img}");
        sqlx::query(
            "INSERT INTO hero_slides \
             (id, badge_bn, badge_en, title_bn, title_en, subtitle_bn, subtitle_en, \
              button_text_bn, button_text_en, button_link, secondary_button_text_bn, \
              secondary_button_text_en, secondary_button_link, text_align, overlay_opacity, \
              image, sort_order, active) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'অর্ডার ট্র্যাক', 'Track Order', '/track', 'left', 0.45, ?, ?, TRUE) \
             ON DUPLICATE KEY UPDATE \
              badge_bn=VALUES(badge_bn), badge_en=VALUES(badge_en), \
              title_bn=VALUES(title_bn), title_en=VALUES(title_en), \
              subtitle_bn=VALUES(subtitle_bn), subtitle_en=VALUES(subtitle_en), \
              button_text_bn=VALUES(button_text_bn), button_text_en=VALUES(button_text_en), \
              button_link=VALUES(button_link), image=VALUES(image), \
              sort_order=VALUES(sort_order), active=TRUE",
        )
        .bind(id)
        .bind(badge_bn)
        .bind(badge_en)
        .bind(title_bn)
        .bind(title_en)
        .bind(sub_bn)
        .bind(sub_en)
        .bind(btn_bn)
        .bind(btn_en)
        .bind(link)
        .bind(&img_url)
        .bind(order)
        .execute(&pool)
        .await
        .expect("Failed upserting hero slide");
        println!("  HERO_SLIDE_OK order={order} id={id} img={img}");
    }
    println!("SEED_HERO_AND_MEDIA_DONE");
}
