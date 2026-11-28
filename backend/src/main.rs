use std::sync::Arc;
use sentinel_backend::{config::Config, prepare_db, router, AppState};
use sqlx::postgres::PgPoolOptions;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt().with_env_filter(tracing_subscriber::EnvFilter::new(std::env::var("RUST_LOG").unwrap_or_else(|_| "info,tower_http=info".into()))).init();
    let cfg = match Config::from_env() { Ok(c) => c, Err(e) => { eprintln!("Configuration error: {e}"); std::process::exit(1); } };
    let pool = PgPoolOptions::new().max_connections(10).connect(&cfg.database_url).await.expect("could not connect to Postgres");
    prepare_db(&pool, &cfg).await.expect("database setup failed");
    let addr = format!("0.0.0.0:{}", cfg.port);
    let app = router(AppState { pool, cfg: Arc::new(cfg) });
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("could not bind");
    tracing::info!("sentinel-backend listening on {addr}");
    axum::serve(listener, app).with_graceful_shutdown(async { let _ = tokio::signal::ctrl_c().await; }).await.unwrap();
}
