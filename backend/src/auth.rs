use axum::{extract::FromRequestParts, http::request::Parts};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use subtle::ConstantTimeEq;

use crate::{error::ApiError, AppState};

#[derive(Serialize, Deserialize)]
struct Claims { sub: String, exp: usize }

#[derive(Clone, Debug, Serialize)]
pub struct AuthUser { pub id: String, pub org_id: String, pub role: String, pub name: String }

pub fn issue_token(secret: &str, user_id: &str) -> Result<String, ApiError> {
    let exp = (chrono::Utc::now() + chrono::Duration::hours(12)).timestamp() as usize;
    encode(&Header::default(), &Claims { sub: user_id.into(), exp }, &EncodingKey::from_secret(secret.as_bytes()).map_err(|_| ApiError::Internal)?).map_err(|_| ApiError::Internal)
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = ApiError;
    async fn from_request_parts(parts: &mut Parts, st: &AppState) -> Result<Self, ApiError> {
        let token = parts.headers.get("authorization").and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer ")).ok_or(ApiError::Unauthorized)?;
        let claims = decode::<Claims>(token, &DecodingKey::from_secret(st.cfg.jwt_secret.as_bytes()).map_err(|_| ApiError::Internal)?, &Validation::default()).map_err(|_| ApiError::Unauthorized)?.claims;
        // The role and organisation always come from the database, never from the token.
        let row: Option<(String, String, String, String)> = sqlx::query_as("SELECT id, org_id, role, name FROM users WHERE id = $1").bind(&claims.sub).fetch_optional(&st.pool).await?;
        let (id, org_id, role, name) = row.ok_or(ApiError::Unauthorized)?;
        Ok(AuthUser { id, org_id, role, name })
    }
}

/// A call from the agent function. It needs a valid supervisor session AND the shared service token,
/// so the browser alone can never reach the agent routes.
pub struct AgentCaller(pub AuthUser);

impl FromRequestParts<AppState> for AgentCaller {
    type Rejection = ApiError;
    async fn from_request_parts(parts: &mut Parts, st: &AppState) -> Result<Self, ApiError> {
        let given = parts.headers.get("x-service-token").and_then(|v| v.to_str().ok()).unwrap_or("");
        if !bool::from(given.as_bytes().ct_eq(st.cfg.service_token.as_bytes())) { return Err(ApiError::Unauthorized); }
        let user = AuthUser::from_request_parts(parts, st).await?;
        if user.role != "Supervisor" { return Err(ApiError::Forbidden("The Operations Agent is available to supervisors only.".into())); }
        Ok(AgentCaller(user))
    }
}
