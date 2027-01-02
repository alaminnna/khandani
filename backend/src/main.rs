mod config;
mod routes;
mod services;
mod state;

use std::net::SocketAddr;
use std::sync::{atomic::AtomicUsize, Arc};
use std::time::Instant;
use axum::{
    http::{HeaderValue, Method},
    routing::{get, post},
    Router,
};
use sqlx::mysql::MySqlPoolOptions;
use tower_http::{
    compression::CompressionLayer,
    cors::{Any, CorsLayer},
    trace::TraceLayer,
};
use tracing::info;

use crate::config::Config;
use crate::state::AppState;

async fn public_cache_headers(
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let is_get = req.method() == Method::GET;
    let path = req.uri().path().to_string();
    let mut res = next.run(req).await;
    if is_get && res.status().is_success() {
        let is_public_read = matches!(
            path.as_str(),
            "/api/v1/bootstrap"
                | "/api/v1/settings"
                | "/api/v1/settings/public"
                | "/api/v1/settings/delivery"
                | "/api/v1/categories"
                | "/api/v1/products"
                | "/api/v1/hero-slides"
        ) || path.starts_with("/api/v1/products/")
            || path.starts_with("/api/v1/pages/");
        if is_public_read && !res.headers().contains_key(axum::http::header::CACHE_CONTROL) {
            res.headers_mut().insert(
                axum::http::header::CACHE_CONTROL,
                HeaderValue::from_static("public, max-age=0, s-maxage=5, must-revalidate"),
            );
        }
    }
    res
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "khandani_backend=info,tower_http=info".into()),
        )
        .init();

    let cfg = Config::from_env();

    let wa_engine = Arc::new(services::wa_engine::WaEngineManager::new());

    let pool = match MySqlPoolOptions::new()
        .max_connections(cfg.db_max_connections)
        .connect_lazy(&cfg.database_url)
    {
        Ok(p) => {
            info!("Configured TiDB/MySQL lazy pool (max {} connections)", cfg.db_max_connections);
            let p_seed = p.clone();
            let wa_boot = wa_engine.clone();
            let cfg_boot = cfg.clone();
            tokio::spawn(async move {
                services::seed::run_seed_if_connected(&p_seed).await;
                wa_boot.try_auto_restore_on_boot(p_seed, cfg_boot).await;
            });
            services::jobs::spawn_jobs_worker(p.clone());
            Some(p)
        }
        Err(e) => {
            tracing::warn!("Database pool skipped (check DATABASE_URL): {e}");
            None
        }
    };

    let shutdown_pool = pool.clone();
    let shutdown_wa = wa_engine.clone();
    let shutdown_instance = cfg.instance_id.clone();

    let state = AppState {
        config: cfg.clone(),
        pool,
        started_at: Instant::now(),
        active_ws: Arc::new(AtomicUsize::new(0)),
        http_client: reqwest::Client::new(),
        b2_auth_cache: Arc::new(tokio::sync::RwLock::new(None)),
        bootstrap_cache: Arc::new(tokio::sync::RwLock::new(None)),
        wa_engine,
    };

    let origins: Vec<HeaderValue> = cfg
        .allowed_origins
        .iter()
        .filter_map(|o| o.parse::<HeaderValue>().ok())
        .collect();

    let cors = if origins.is_empty() {
        CorsLayer::new()
            .allow_origin(Any)
            .allow_methods([
                Method::GET,
                Method::POST,
                Method::PUT,
                Method::PATCH,
                Method::DELETE,
                Method::OPTIONS,
            ])
            .allow_headers(Any)
    } else {
        CorsLayer::new()
            .allow_origin(origins)
            .allow_methods([
                Method::GET,
                Method::POST,
                Method::PUT,
                Method::PATCH,
                Method::DELETE,
                Method::OPTIONS,
            ])
            .allow_headers(Any)
    };

    let api = Router::new()
        .route("/bootstrap", get(routes::public::get_bootstrap))
        .route("/settings", get(routes::public::get_settings))
        .route("/settings/public", get(routes::public::get_settings))
        .route("/settings/delivery", get(routes::public::get_delivery_settings))
        .route("/categories", get(routes::public::get_categories))
        .route("/products", get(routes::public::get_products))
        .route("/products/{slug}/packet", get(routes::public::get_product_packet))
        .route(
            "/products/{slug}/reviews",
            get(routes::public::get_product_reviews).post(routes::public::submit_product_review),
        )
        .route("/products/{slug}", get(routes::public::get_product_by_slug))
        .route("/hero-slides", get(routes::public::get_hero_slides))
        .route("/media/{filename}", get(routes::public::get_media_proxy))
        .route("/media/images/{filename}", get(routes::public::get_media_proxy))
        .route("/pages/{slug}", get(routes::public::get_page_by_slug))
        .route("/delivery/quote", post(routes::public::quote_delivery))
        .route("/coupons/validate", post(routes::public::validate_coupon))
        .route("/orders", post(routes::public::create_order))
        .route("/orders/track", get(routes::public::track_order))
        .route("/webhooks/steadfast", post(routes::public::webhook_steadfast))
        .route("/events", post(routes::public::forward_capi_event))
        // Admin Auth & Full CRUD (JWT + Owner 403 enforcement)
        .route("/admin/login", post(routes::admin::login))
        .route("/admin/auth/refresh", post(routes::admin::refresh_token))
        .route("/admin/auth/change-password", post(routes::admin::change_password))
        .route("/admin/dashboard", get(routes::admin::get_dashboard))
        .route("/admin/orders/counts", get(routes::admin::get_order_counts))
        .route("/admin/orders/export", get(routes::admin::export_orders_csv))
        .route("/admin/orders", get(routes::admin::get_orders).post(routes::admin::create_admin_order))
        .route(
            "/admin/orders/{id}",
            get(routes::admin::get_order_by_id).patch(routes::admin::update_admin_order),
        )
        .route("/admin/orders/{id}/confirm", post(routes::admin::confirm_order))
        .route("/admin/orders/{id}/cancel", post(routes::admin::cancel_order))
        .route("/admin/orders/{id}/status", post(routes::admin::set_order_status))
        .route("/admin/orders/{id}/refund", post(routes::admin::refund_order))
        .route("/admin/orders/{id}/notes", post(routes::admin::add_order_note))
        .route("/admin/inventory", get(routes::admin::get_inventory))
        .route("/admin/inventory/adjust", post(routes::admin::adjust_inventory))
        .route("/admin/customers", get(routes::admin::get_customers))
        .route("/admin/customers/export", get(routes::admin::export_customers_csv))
        .route("/admin/customers/merge", post(routes::admin::merge_customers))
        .route(
            "/admin/customers/{id}",
            get(routes::admin::get_customer_by_id)
                .patch(routes::admin::update_customer)
                .delete(routes::admin::delete_customer),
        )
        .route("/admin/customers/{id}/restore", post(routes::admin::restore_customer))
        // WhatsApp Operations (separate oxidezap/whatsapp-rust engine bridge)
        .route("/admin/whatsapp/summary", get(routes::whatsapp::get_summary))
        .route("/admin/whatsapp/events", get(routes::whatsapp::stream_events))
        .route("/admin/whatsapp/session", get(routes::whatsapp::get_session))
        .route("/admin/whatsapp/session/qr", post(routes::whatsapp::request_qr))
        .route("/admin/whatsapp/session/pairing-code", post(routes::whatsapp::request_pairing_code))
        .route("/admin/whatsapp/session/reconnect", post(routes::whatsapp::reconnect_session))
        .route("/admin/whatsapp/session/sync", post(routes::whatsapp::sync_session))
        .route("/admin/whatsapp/session/logout", post(routes::whatsapp::logout_session))
        .route("/admin/whatsapp/secrets/rotate", post(routes::whatsapp::rotate_secret))
        .route("/admin/whatsapp/conversations", get(routes::whatsapp::list_conversations))
        .route("/admin/whatsapp/conversations/{id}/messages", get(routes::whatsapp::get_conversation_messages))
        .route("/admin/whatsapp/conversations/{id}/read", post(routes::whatsapp::mark_conversation_read))
        .route("/admin/whatsapp/conversations/{id}/resolve", post(routes::whatsapp::resolve_conversation))
        .route("/admin/whatsapp/conversations/{id}/assign", post(routes::whatsapp::assign_conversation))
        .route("/admin/whatsapp/send", post(routes::whatsapp::send_message))
        .route("/admin/whatsapp/templates", get(routes::whatsapp::list_templates))
        .route("/admin/whatsapp/templates/preview", post(routes::whatsapp::preview_template))
        .route("/admin/whatsapp/templates/{event_key}", axum::routing::patch(routes::whatsapp::patch_template))
        .route(
            "/admin/whatsapp/rules",
            get(routes::whatsapp::get_settings).patch(routes::whatsapp::patch_settings),
        )
        .route("/admin/whatsapp/queue", get(routes::whatsapp::list_queue))
        .route("/admin/whatsapp/queue/{id}/retry", post(routes::whatsapp::retry_message))
        .route("/admin/whatsapp/health", get(routes::whatsapp::get_health))
        .route("/admin/whatsapp/suppressions", post(routes::whatsapp::add_suppression))
        .route("/admin/whatsapp/suppressions/{phone}", axum::routing::delete(routes::whatsapp::delete_suppression))
        .route("/admin/whatsapp/context/order/{id}", get(routes::whatsapp::get_order_context))
        .route("/admin/whatsapp/context/customer/{id}", get(routes::whatsapp::get_customer_context))
        .route("/whatsapp/engine/webhook", post(routes::whatsapp::engine_webhook))
        .route("/admin/courier/status", get(routes::admin::get_courier_status))
        .route("/admin/reports/summary", get(routes::admin::get_reports_summary))
        .route(
            "/admin/settings/integrations",
            get(routes::admin::get_integrations_settings).patch(routes::admin::patch_integrations_settings),
        )
        .route("/admin/integrations/{name}/test", post(routes::admin::test_integration))
        .route("/admin/integrations/{provider}/regenerate-token", post(routes::admin::regenerate_webhook_token))
        .route("/admin/products", get(routes::admin::list_products).post(routes::admin::create_product))
        .route(
            "/admin/products/{id}",
            axum::routing::patch(routes::admin::patch_product).delete(routes::admin::delete_product),
        )
        .route("/admin/categories", get(routes::admin::list_categories).post(routes::admin::create_category))
        .route(
            "/admin/categories/{id}",
            axum::routing::patch(routes::admin::patch_category).delete(routes::admin::delete_category),
        )
        .route("/admin/coupons", get(routes::admin::list_coupons).post(routes::admin::create_coupon))
        .route(
            "/admin/coupons/{id}",
            axum::routing::patch(routes::admin::patch_coupon)
                .put(routes::admin::patch_coupon)
                .delete(routes::admin::delete_coupon),
        )
        .route("/admin/reviews", get(routes::admin::list_reviews))
        .route(
            "/admin/reviews/{id}",
            axum::routing::patch(routes::admin::patch_review).delete(routes::admin::delete_review),
        )
        .route("/admin/pages/{slug}", axum::routing::patch(routes::admin::upsert_page))
        .route("/admin/hero-slides", get(routes::admin::list_hero_slides))
        .route("/admin/hero-slides/{id}", axum::routing::patch(routes::admin::patch_hero_slide))
        .route("/admin/settings", get(routes::admin::get_admin_settings).patch(routes::admin::patch_settings))
        .route("/admin/delivery/settings", axum::routing::patch(routes::admin::patch_delivery_settings))
        .route(
            "/admin/media",
            get(routes::admin::list_media)
                .post(routes::admin::upload_media)
                .layer(axum::extract::DefaultBodyLimit::max(15 * 1024 * 1024)),
        )
        .route("/admin/media/{id}", axum::routing::patch(routes::admin::patch_media).delete(routes::admin::delete_media))
        .route("/admin/media/{id}/preview", get(routes::admin::preview_media))
        .route("/admin/servers", get(routes::admin::get_configured_servers))
        .route("/version", get(routes::admin::get_version))
        .route("/admin/jobs", get(routes::admin::get_jobs))
        .route("/admin/audit-log", get(routes::admin::get_audit_log))
        .route(
            "/admin/users",
            get(routes::admin::list_users).post(routes::admin::create_user),
        )
        .route(
            "/admin/users/{id}",
            axum::routing::patch(routes::admin::update_user).delete(routes::admin::delete_user),
        )
        .route(
            "/admin/users/{id}/reset-password",
            post(routes::admin::reset_user_password),
        )
        .route(
            "/admin/users/{id}/revoke-sessions",
            post(routes::admin::revoke_user_sessions),
        );

    let app = Router::new()
        .route("/health", get(routes::health::health_check))
        .route("/ws/monitor", get(routes::monitor::ws_monitor))
        .nest("/api/v1", api)
        .layer(axum::middleware::from_fn(public_cache_headers))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state);

    let addr: SocketAddr = format!("{}:{}", cfg.host, cfg.port)
        .parse()
        .expect("Valid HOST:PORT address");
    info!(
        "Khandani Foods Backend [{}] listening on http://{} (servers: {})",
        cfg.instance_id,
        addr,
        cfg.server_urls.len()
    );

    let listener = tokio::net::TcpListener::bind(addr).await.expect("Bind failed");
    axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            let ctrl_c = async {
                let _ = tokio::signal::ctrl_c().await;
            };
            #[cfg(unix)]
            let terminate = async {
                if let Ok(mut sig) =
                    tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
                {
                    sig.recv().await;
                } else {
                    std::future::pending::<()>().await;
                }
            };
            #[cfg(not(unix))]
            let terminate = std::future::pending::<()>();

            tokio::select! {
                _ = ctrl_c => {},
                _ = terminate => {},
            }

            if let Some(p) = shutdown_pool {
                shutdown_wa.graceful_shutdown(&p, &shutdown_instance).await;
            }
        })
        .await
        .expect("Server error");
}
