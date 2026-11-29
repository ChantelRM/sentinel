pub mod agent;
pub mod auth;
pub mod config;
pub mod error;
pub mod queries;
pub mod routes;
pub mod rules;

use std::sync::Arc;
use axum::{extract::DefaultBodyLimit, http::{header, HeaderValue, Method}, routing::{get, post}, Router};
use sqlx::PgPool;
use tower_http::{cors::CorsLayer, trace::TraceLayer};

#[derive(Clone)]
pub struct AppState { pub pool: PgPool, pub cfg: Arc<config::Config> }

pub fn router(state: AppState) -> Router {
    use routes::*;
    let mut app = Router::new()
        .route("/health", get(health))
        .route("/v1/auth/demo", post(demo_login))
        .route("/v1/auth/demo-users", get(demo_users))
        .route("/v1/me", get(me))
        .route("/v1/snapshot", get(snapshot))
        .route("/v1/users", get(org_users))
        .route("/v1/firearms", get(list_firearms).post(register_firearm))
        .route("/v1/firearms/{id}", get(get_firearm))
        .route("/v1/firearms/{id}/custody", get(firearm_custody))
        .route("/v1/firearms/{id}/documents", post(add_document))
        .route("/v1/handovers", get(list_handovers).post(request_handover))
        .route("/v1/handovers/{id}/accept", post(accept_handover))
        .route("/v1/handovers/{id}/reject", post(reject_handover))
        .route("/v1/handovers/{id}/cancel", post(cancel_handover))
        .route("/v1/inspections", get(list_inspections).post(record_inspection))
        .route("/v1/inspections/status", get(inspections_status))
        .route("/v1/documents/expiring", get(docs_expiring))
        .route("/v1/documents/missing", get(docs_missing))
        .route("/v1/documents/{id}/verify", post(verify_document))
        .route("/v1/documents/{id}/commitment", post(record_commitment))
        .route("/v1/audit", get(list_audit))
        .route("/v1/audit/summary", get(audit_summary))
        .route("/v1/audit/verify", get(audit_verify))
        .route("/v1/discrepancies", get(discrepancies))
        .route("/v1/agent/decisions", post(agent_decision))
        .route("/v1/agent/tools", get(agent::list_tools))
        .route("/v1/agent/tools/{name}", post(agent::run_tool))
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(TraceLayer::new_for_http())
        .with_state(state.clone());
    if let Some(origin) = state.cfg.allowed_origin.as_deref().and_then(|o| o.trim_end_matches('/').parse::<HeaderValue>().ok()) {
        app = app.layer(CorsLayer::new().allow_origin(origin).allow_methods([Method::GET, Method::POST]).allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]));
    }
    app
}

/// Runs migrations and, for the demo, loads the fictional sample data into an empty database.
pub async fn prepare_db(pool: &PgPool, cfg: &config::Config) -> Result<(), sqlx::Error> {
    sqlx::migrate!("./migrations").run(pool).await?;
    if cfg.seed_demo {
        let empty: bool = sqlx::query_scalar("SELECT NOT EXISTS (SELECT 1 FROM orgs)").fetch_one(pool).await?;
        if empty { sqlx::raw_sql(include_str!("../seed/seed.sql")).execute(pool).await?; tracing::info!("loaded fictional demo data"); }
    }
    Ok(())
}
