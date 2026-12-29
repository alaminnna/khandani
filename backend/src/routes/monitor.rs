use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::IntoResponse,
};
use serde_json::json;
use tokio::time::interval;
use crate::state::AppState;

/// Owner WebSocket monitoring stream (/ws/monitor)
/// Broadcasts instance_id, uptime, active WS clients, and live TiDB latency every 5s.
pub async fn ws_monitor(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, state))
}

async fn handle_socket(mut socket: WebSocket, state: AppState) {
    state.active_ws.fetch_add(1, Ordering::Relaxed);
    let mut tick = interval(Duration::from_secs(5));

    loop {
        tokio::select! {
            _ = tick.tick() => {
                let db_ms = if let Some(pool) = &state.pool {
                    let t0 = Instant::now();
                    let ok = sqlx::query("SELECT 1").fetch_one(pool).await.is_ok();
                    if ok { Some(t0.elapsed().as_millis() as u64) } else { None }
                } else {
                    None
                };

                let payload = json!({
                    "instance_id": state.config.instance_id,
                    "uptime_sec": state.uptime_sec(),
                    "active_ws": state.active_ws_count(),
                    "db_latency_ms": db_ms,
                    "version": env!("CARGO_PKG_VERSION"),
                    "server_urls": state.config.server_urls,
                });

                if socket.send(Message::Text(payload.to_string().into())).await.is_err() {
                    break;
                }
            }
            msg = socket.recv() => {
                match msg {
                    Some(Ok(Message::Ping(bytes))) => {
                        if socket.send(Message::Pong(bytes)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    _ => {}
                }
            }
        }
    }

    state.active_ws.fetch_sub(1, Ordering::Relaxed);
}
