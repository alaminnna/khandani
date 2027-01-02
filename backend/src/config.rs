use std::env;

#[derive(Clone, Debug)]
pub struct Config {
    pub instance_id: String,
    pub host: String,
    pub port: u16,
    pub site_id: String,
    pub allowed_origins: Vec<String>,
    pub server_urls: Vec<String>,
    pub database_url: String,
    pub db_max_connections: u32,
    pub jwt_secret: String,
    pub jwt_ttl_hours: i64,
    pub next_revalidate_url: String,
    pub next_revalidate_secret: String,
    pub b2_bucket: String,
    pub b2_bucket_id: String,
    pub b2_key_id: String,
    pub b2_application_key: String,
    pub b2_public_cdn_base: String,
    pub mail_from: String,
    pub mail_from_name: String,
    pub wa_engine_url: String,
    pub wa_engine_secret: String,
    pub wa_session_key: String,
}

impl Config {
    pub fn from_env() -> Self {
        let _ = dotenvy::dotenv();

        let split_csv = |key: &str, default: &str| -> Vec<String> {
            env::var(key)
                .unwrap_or_else(|_| default.to_string())
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        };

        Self {
            instance_id: env::var("INSTANCE_ID").unwrap_or_else(|_| "api-1".to_string()),
            host: env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string()),
            port: env::var("PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8080),
            site_id: env::var("SITE_ID").unwrap_or_else(|_| "khandani-foods-bd".to_string()),
            allowed_origins: split_csv(
                "ALLOWED_ORIGINS",
                "http://localhost:3000,http://localhost:5174",
            ),
            // Supports 1 to 4 configurable URLs (starts with 1 primary free-tier Render instance)
            server_urls: split_csv("API_SERVER_URLS", "http://localhost:8080")
                .into_iter()
                .take(4)
                .collect(),
            database_url: env::var("DATABASE_URL")
                .unwrap_or_else(|_| "mysql://root:root@127.0.0.1:3306/khandani".to_string()),
            db_max_connections: env::var("DB_MAX_CONNECTIONS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(5),
            jwt_secret: env::var("JWT_SECRET")
                .unwrap_or_else(|_| "dev-only-change-jwt-secret-in-production".to_string()),
            jwt_ttl_hours: env::var("JWT_TTL_HOURS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(24),
            next_revalidate_url: env::var("NEXT_REVALIDATE_URL").unwrap_or_default(),
            next_revalidate_secret: env::var("NEXT_REVALIDATE_SECRET").unwrap_or_default(),
            b2_bucket: env::var("B2_BUCKET").unwrap_or_default(),
            b2_bucket_id: env::var("B2_BUCKET_ID").unwrap_or_default(),
            b2_key_id: env::var("B2_KEY_ID").unwrap_or_default(),
            b2_application_key: env::var("B2_APPLICATION_KEY").unwrap_or_default(),
            b2_public_cdn_base: env::var("B2_PUBLIC_CDN_BASE")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "https://cdn.khandanifood.bd".to_string()),
            mail_from: env::var("MAIL_FROM")
                .unwrap_or_else(|_| "info@khandanifood.bd".to_string()),
            mail_from_name: env::var("MAIL_FROM_NAME")
                .unwrap_or_else(|_| "Khandani Food".to_string()),
            wa_engine_url: env::var("WA_ENGINE_URL").unwrap_or_default().trim().to_string(),
            wa_engine_secret: env::var("WA_ENGINE_SECRET").unwrap_or_default(),
            wa_session_key: env::var("WA_SESSION_KEY")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| {
                    env::var("JWT_SECRET")
                        .unwrap_or_else(|_| "dev-only-change-jwt-secret-in-production".to_string())
                }),
        }
    }
}
