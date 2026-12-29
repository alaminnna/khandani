use std::fs;
use sqlx::mysql::MySqlPoolOptions;

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();
    let db_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set in .env");

    // 1. Ensure `khandani` database exists by connecting to `/sys` first if needed
    let sys_url = db_url.replace("/khandani", "/sys");
    println!("Connecting to TiDB Cloud (/sys) to ensure `khandani` database exists...");
    let sys_pool = MySqlPoolOptions::new()
        .max_connections(1)
        .connect(&sys_url)
        .await
        .expect("Failed to connect to TiDB Cloud /sys");

    sqlx::raw_sql("CREATE DATABASE IF NOT EXISTS khandani;")
        .execute(&sys_pool)
        .await
        .expect("Failed to create database khandani");
    println!("Database `khandani` ready.");
    drop(sys_pool);

    // 2. Connect to `khandani` and execute migrations 0001..0005 sequentially
    let pool = MySqlPoolOptions::new()
        .max_connections(2)
        .connect(&db_url)
        .await
        .expect("Failed to connect to TiDB Cloud /khandani");

    let files = [
        "migrations/0001_core_catalog.sql",
        "migrations/0002_geo_delivery.sql",
        "migrations/0003_orders_customers.sql",
        "migrations/0004_cms_settings.sql",
        "migrations/0005_auth_jobs_audit.sql",
    ];

    for file in files {
        println!("Running {file}...");
        let sql = fs::read_to_string(file).unwrap_or_else(|_| panic!("Missing {file}"));
        sqlx::raw_sql(&sql)
            .execute(&pool)
            .await
            .unwrap_or_else(|e| panic!("Migration {file} failed: {e}"));
        println!("  OK: {file}");
    }

    let tables: Vec<(String,)> = sqlx::query_as("SHOW TABLES")
        .fetch_all(&pool)
        .await
        .expect("SHOW TABLES failed");
    println!("Total tables in `khandani`: {}", tables.len());
    for (t,) in tables {
        println!("  - {t}");
    }
}
