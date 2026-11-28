use std::env;

#[derive(Clone)]
pub struct Config {
    pub database_url: String,
    pub port: u16,
    pub allowed_origin: Option<String>,
    pub jwt_secret: String,
    pub service_token: String,
    pub demo_auth: bool,
    pub seed_demo: bool,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let need = |k: &str| env::var(k).ok().filter(|v| !v.trim().is_empty()).ok_or_else(|| format!("{k} is not set"));
        let jwt_secret = need("SESSION_JWT_SECRET")?;
        let service_token = need("BACKEND_SERVICE_TOKEN")?;
        if jwt_secret.len() < 32 { return Err("SESSION_JWT_SECRET must be at least 32 characters".into()); }
        if service_token.len() < 24 { return Err("BACKEND_SERVICE_TOKEN must be at least 24 characters".into()); }
        let flag = |k: &str, d: bool| env::var(k).map(|v| v == "true" || v == "1").unwrap_or(d);
        Ok(Self {
            database_url: need("DATABASE_URL")?,
            port: env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080),
            allowed_origin: env::var("ALLOWED_ORIGIN").ok().filter(|v| !v.trim().is_empty()),
            jwt_secret, service_token,
            demo_auth: flag("DEMO_AUTH", true),
            seed_demo: flag("SEED_DEMO", true),
        })
    }
}
