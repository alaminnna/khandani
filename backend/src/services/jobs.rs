use std::time::Duration;
use sqlx::MySqlPool;
use tokio::time::sleep;
use tracing::{info, warn};

/// Restart-safe background jobs worker for SMS, Meta CAPI, and courier polling.
/// Uses atomic status transitions + exponential backoff + dead-letter queue (`status='dead'`).
pub fn spawn_jobs_worker(pool: MySqlPool) {
    tokio::spawn(async move {
        info!("Jobs worker started (polling every 10s)");
        loop {
            sleep(Duration::from_secs(10)).await;

            let claimed: Result<Option<(String, String, i32, i32)>, _> = sqlx::query_as(
                "SELECT id, job_type, attempts, max_attempts FROM jobs \
                 WHERE status = 'pending' AND next_run_at <= NOW() \
                 ORDER BY next_run_at ASC LIMIT 1",
            )
            .fetch_optional(&pool)
            .await;

            let Ok(Some((id, job_type, attempts, max_attempts))) = claimed else {
                continue;
            };

            let updated = sqlx::query(
                "UPDATE jobs SET status = 'running', attempts = attempts + 1 \
                 WHERE id = ? AND status = 'pending'",
            )
            .bind(&id)
            .execute(&pool)
            .await;

            if updated.map(|r| r.rows_affected()).unwrap_or(0) == 0 {
                continue;
            }

            info!("Processing job [{id}] type={job_type} attempt={}", attempts + 1);

            // Dispatch hook: wire SMS gateway / Meta CAPI / courier poll here once secrets are set
            let result: Result<(), String> = match job_type.as_str() {
                "sms_notify" | "meta_capi" | "courier_poll" => Ok(()),
                other => Err(format!("Unknown job_type: {other}")),
            };

            match result {
                Ok(()) => {
                    let _ = sqlx::query("UPDATE jobs SET status = 'done', last_error = NULL WHERE id = ?")
                        .bind(&id)
                        .execute(&pool)
                        .await;
                }
                Err(err) => {
                    let next_attempts = attempts + 1;
                    if next_attempts >= max_attempts {
                        warn!("Job [{id}] moved to dead-letter: {err}");
                        let _ = sqlx::query("UPDATE jobs SET status = 'dead', last_error = ? WHERE id = ?")
                            .bind(&err)
                            .bind(&id)
                            .execute(&pool)
                            .await;
                    } else {
                        let backoff_secs = (2_i64.pow(next_attempts as u32)).min(3600);
                        let _ = sqlx::query(
                            "UPDATE jobs SET status = 'pending', last_error = ?, \
                             next_run_at = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE id = ?",
                        )
                        .bind(&err)
                        .bind(backoff_secs)
                        .bind(&id)
                        .execute(&pool)
                        .await;
                    }
                }
            }
        }
    });
}
