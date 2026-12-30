use std::fs;
use std::path::Path;
use serde_json::{json, Value};
use sqlx::mysql::MySqlPoolOptions;

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();
    let db_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set in .env");

    let pool = MySqlPoolOptions::new()
        .max_connections(2)
        .connect(&db_url)
        .await
        .expect("Failed to connect to TiDB");

    // 1. Check orders count BEFORE cleanup (must NEVER change!)
    let (orders_before,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM orders")
        .fetch_one(&pool)
        .await
        .unwrap_or((0,));
    let (order_items_before,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM order_items")
        .fetch_one(&pool)
        .await
        .unwrap_or((0,));

    // 2. Export full backup JSON before deleting anything
    let cats: Vec<(String, String, String, String, Option<String>, i32, bool)> = sqlx::query_as(
        "SELECT id, name, name_bn, slug, image, sort, show_on_website FROM categories ORDER BY sort ASC",
    )
    .fetch_all(&pool)
    .await
    .expect("Failed reading categories");

    let prods: Vec<(String, String, String, String, String, Option<String>, i32, String, String)> = sqlx::query_as(
        "SELECT id, name, name_bn, slug, sku, category_id, base_price_bdt, status, CAST(images_json AS CHAR) FROM products ORDER BY id ASC",
    )
    .fetch_all(&pool)
    .await
    .expect("Failed reading products");

    let vars: Vec<(String, String, String, i32, Option<i32>, i32, String, Option<String>)> = sqlx::query_as(
        "SELECT id, product_id, size, price_bdt, compare_at_bdt, stock, sku, image FROM product_variants ORDER BY product_id ASC, price_bdt ASC",
    )
    .fetch_all(&pool)
    .await
    .expect("Failed reading product_variants");

    let backup = json!({
        "exported_at": chrono::Utc::now().to_rfc3339(),
        "categories": cats.iter().map(|(id, name, name_bn, slug, image, sort, show)| json!({
            "id": id, "name": name, "name_bn": name_bn, "slug": slug, "image": image, "sort": sort, "show_on_website": show
        })).collect::<Vec<Value>>(),
        "products": prods.iter().map(|(id, name, name_bn, slug, sku, cat_id, price, status, images)| json!({
            "id": id, "name": name, "name_bn": name_bn, "slug": slug, "sku": sku, "category_id": cat_id,
            "base_price_bdt": price, "status": status, "images": serde_json::from_str::<Value>(images).unwrap_or(json!([]))
        })).collect::<Vec<Value>>(),
        "product_variants": vars.iter().map(|(id, pid, size, price, cmp, stock, sku, img)| json!({
            "id": id, "product_id": pid, "size": size, "price_bdt": price, "compare_at_bdt": cmp,
            "stock": stock, "sku": sku, "image": img
        })).collect::<Vec<Value>>(),
        "orders_count": orders_before,
        "order_items_count": order_items_before,
    });

    let backup_dir = Path::new("../backups");
    fs::create_dir_all(backup_dir).expect("Failed creating backups dir");
    let backup_path = backup_dir.join("catalog-before-oil-only-20261230.json");
    fs::write(&backup_path, serde_json::to_string_pretty(&backup).unwrap())
        .expect("Failed writing backup JSON");
    println!("BACKUP_WRITTEN={} (cats={} prods={} vars={})", backup_path.display(), cats.len(), prods.len(), vars.len());

    // 3. Delete non-oil variants first, then non-oil products, then non-oil categories
    let del_vars = sqlx::query(
        "DELETE FROM product_variants WHERE product_id NOT IN (SELECT id FROM products WHERE slug = 'khandani-mustard-oil' OR id = 'prod-oil')",
    )
    .execute(&pool)
    .await
    .expect("Failed deleting non-oil variants");
    println!("DELETED_VARIANTS={}", del_vars.rows_affected());

    let del_prods = sqlx::query(
        "DELETE FROM products WHERE slug != 'khandani-mustard-oil' AND id != 'prod-oil'",
    )
    .execute(&pool)
    .await
    .expect("Failed deleting non-oil products");
    println!("DELETED_PRODUCTS={}", del_prods.rows_affected());

    let del_cats = sqlx::query(
        "DELETE FROM categories WHERE slug != 'mustard-oil' AND id != 'cat-oil'",
    )
    .execute(&pool)
    .await
    .expect("Failed deleting non-oil categories");
    println!("DELETED_CATEGORIES={}", del_cats.rows_affected());

    // 4. Verify AFTER state
    let (orders_after,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM orders")
        .fetch_one(&pool)
        .await
        .unwrap_or((0,));
    let (order_items_after,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM order_items")
        .fetch_one(&pool)
        .await
        .unwrap_or((0,));

    let rem_cats: Vec<(String, String)> = sqlx::query_as("SELECT id, slug FROM categories")
        .fetch_all(&pool)
        .await
        .unwrap_or_default();
    let rem_prods: Vec<(String, String)> = sqlx::query_as("SELECT id, slug FROM products")
        .fetch_all(&pool)
        .await
        .unwrap_or_default();
    let rem_vars: Vec<(String, String, i32, i32)> =
        sqlx::query_as("SELECT id, size, price_bdt, stock FROM product_variants ORDER BY price_bdt ASC")
            .fetch_all(&pool)
            .await
            .unwrap_or_default();

    println!("ORDERS_PRESERVED={orders_before}->{orders_after} ITEMS={order_items_before}->{order_items_after}");
    println!("REMAINING_CATEGORIES={:?}", rem_cats);
    println!("REMAINING_PRODUCTS={:?}", rem_prods);
    println!("REMAINING_VARIANTS={:?}", rem_vars);
}
