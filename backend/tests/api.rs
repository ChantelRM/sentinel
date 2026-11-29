//! End-to-end test against a real Postgres. Skipped unless TEST_DATABASE_URL is set.
//! WARNING: it wipes the public schema of that database. Use a throwaway database.
use std::sync::Arc;
use axum::{body::Body, http::{Request, StatusCode}};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sentinel_backend::{config::Config, prepare_db, router, AppState};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;

const SVC: &str = "test-service-token-0123456789abcdef";

async fn call(app: &axum::Router, method: &str, path: &str, token: Option<&str>, svc: bool, body: Option<Value>) -> (StatusCode, Value) {
    let mut r = Request::builder().method(method).uri(path);
    if let Some(t) = token { r = r.header("authorization", format!("Bearer {t}")); }
    if svc { r = r.header("x-service-token", SVC); }
    let req = match body { Some(b) => r.header("content-type", "application/json").body(Body::from(b.to_string())), None => r.body(Body::empty()) }.unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}
async fn login(app: &axum::Router, user: &str) -> String {
    let (s, v) = call(app, "POST", "/v1/auth/demo", None, false, Some(json!({ "user_id": user }))).await;
    assert_eq!(s, 200, "login {user}");
    v["token"].as_str().unwrap().to_string()
}
fn len(v: &Value) -> usize { v.as_array().map(|a| a.len()).unwrap_or(0) }

#[tokio::test]
async fn full_flow() {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else { eprintln!("TEST_DATABASE_URL not set, skipping"); return };
    let pool = PgPoolOptions::new().max_connections(5).connect(&url).await.unwrap();
    sqlx::raw_sql("DROP SCHEMA public CASCADE; CREATE SCHEMA public;").execute(&pool).await.unwrap();
    let cfg = Config { database_url: url, port: 0, allowed_origin: None, jwt_secret: "x".repeat(40), service_token: SVC.into(), demo_auth: true, seed_demo: true };
    prepare_db(&pool, &cfg).await.unwrap();
    let app = router(AppState { pool: pool.clone(), cfg: Arc::new(cfg) });

    // sign-in and scoping
    let (s, _) = call(&app, "GET", "/v1/firearms", None, false, None).await;
    assert_eq!(s, 401, "no token");
    let sup = login(&app, "mokoena").await;
    let (_, me) = call(&app, "GET", "/v1/me", Some(&sup), false, None).await;
    assert_eq!(me["user"]["role"], "Supervisor");
    let (_, list) = call(&app, "GET", "/v1/firearms", Some(&sup), false, None).await;
    assert_eq!(len(&list), 12, "own organisation only");
    let (s, _) = call(&app, "GET", "/v1/firearms/F-0101", Some(&sup), false, None).await;
    assert_eq!(s, 404, "other organisation's firearm must be invisible");

    let (s, snap) = call(&app, "GET", "/v1/snapshot", Some(&sup), false, None).await;
    assert_eq!(s, 200);
    assert_eq!(len(&snap["firearms"]), 12); assert_eq!(len(&snap["handovers"]), 16); assert_eq!(len(&snap["audit"]), 94);
    assert!(snap["documents"].as_array().unwrap().iter().any(|d| d["demo_content"].is_string()), "demo documents carry their text");

    // serial masking by role
    let officer = login(&app, "naledi").await;
    let (_, f_sup) = call(&app, "GET", "/v1/firearms/F-0001", Some(&sup), false, None).await;
    let (_, f_off) = call(&app, "GET", "/v1/firearms/F-0001", Some(&officer), false, None).await;
    assert!(f_sup["firearm"]["serial"].as_str().unwrap().starts_with("DEMO-SN"));
    assert!(f_off["firearm"]["serial"].as_str().unwrap().starts_with('•'));

    // seeded demo anomalies are found
    let (_, d) = call(&app, "GET", "/v1/discrepancies", Some(&sup), false, None).await;
    let kinds: Vec<&str> = d.as_array().unwrap().iter().map(|x| x["kind"].as_str().unwrap()).collect();
    for k in ["Missing acknowledgement", "Inconsistent custody record", "Duplicate administrative event", "Missing inspection documentation", "Incomplete inspection record", "Integrity verification issue"] {
        assert!(kinds.contains(&k), "missing discrepancy kind {k}: {kinds:?}");
    }
    let (_, pend) = call(&app, "GET", "/v1/handovers?state=Awaiting%20acceptance", Some(&sup), false, None).await;
    assert_eq!(len(&pend), 3);
    let (_, st) = call(&app, "GET", "/v1/inspections/status", Some(&sup), false, None).await;
    assert!(st.as_array().unwrap().iter().any(|x| x["firearm_id"] == "F-0011" && x["state"] == "never"));
    assert!(st.as_array().unwrap().iter().any(|x| x["firearm_id"] == "F-0009" && x["state"] == "overdue"));

    // handover: custody changes only when the recipient accepts
    let (s, h) = call(&app, "POST", "/v1/handovers", Some(&sup), false, Some(json!({ "firearm_id": "F-0001", "to_id": "dube", "reason": "Cover at Centurion." }))).await;
    assert_eq!(s, 201, "{h}");
    let hid = h["id"].as_str().unwrap().to_string();
    let (s, _) = call(&app, "POST", "/v1/handovers", Some(&sup), false, Some(json!({ "firearm_id": "F-0001", "to_id": "khumalo", "reason": "again" }))).await;
    assert_eq!(s, 409, "only one open handover per firearm");
    let (_, f) = call(&app, "GET", "/v1/firearms/F-0001", Some(&sup), false, None).await;
    assert_eq!(f["firearm"]["custodian_id"], "naledi", "custody must not move before acceptance");
    let (s, _) = call(&app, "POST", &format!("/v1/handovers/{hid}/accept"), Some(&sup), false, None).await;
    assert_eq!(s, 403, "a supervisor cannot accept on someone else's behalf");
    let dube = login(&app, "dube").await;
    let (s, r) = call(&app, "POST", &format!("/v1/handovers/{hid}/accept"), Some(&dube), false, None).await;
    assert_eq!(s, 200, "{r}");
    let (_, f) = call(&app, "GET", "/v1/firearms/F-0001", Some(&sup), false, None).await;
    assert_eq!(f["firearm"]["custodian_id"], "dube");
    let (s, _) = call(&app, "POST", &format!("/v1/handovers/{hid}/accept"), Some(&dube), false, None).await;
    assert_eq!(s, 409, "already resolved");

    // documents and verification (the server compares the hash)
    let doc = f["documents"].as_array().unwrap().iter().find(|x| x["kind"] == "Licence").unwrap();
    let (did, real) = (doc["id"].as_str().unwrap().to_string(), doc["sha256"].as_str().unwrap().to_string());
    let (_, v) = call(&app, "POST", &format!("/v1/documents/{did}/verify"), Some(&sup), false, Some(json!({ "sha256": real }))).await;
    assert_eq!(v["result"], "match");
    let (_, v) = call(&app, "POST", &format!("/v1/documents/{did}/verify"), Some(&sup), false, Some(json!({ "sha256": "0".repeat(64) }))).await;
    assert_eq!(v["result"], "mismatch");
    let (s, _) = call(&app, "POST", &format!("/v1/documents/{did}/verify"), Some(&sup), false, Some(json!({ "sha256": "nope" }))).await;
    assert_eq!(s, 400);

    // registration rules
    let new_f = json!({ "make": "Glock", "model": "45", "serial": "DEMO-SN-TEST1", "calibre": "9mm Parabellum", "status": "In armoury", "custodian_id": "ndlovu" });
    let (s, _) = call(&app, "POST", "/v1/firearms", Some(&sup), false, Some(new_f.clone())).await;
    assert_eq!(s, 201);
    let (s, _) = call(&app, "POST", "/v1/firearms", Some(&sup), false, Some(new_f.clone())).await;
    assert_eq!(s, 409, "duplicate serial");
    let (s, _) = call(&app, "POST", "/v1/firearms", Some(&officer), false, Some(json!({ "make": "A", "model": "B", "serial": "Z1", "calibre": "9mm", "status": "Active", "custodian_id": "ndlovu" }))).await;
    assert_eq!(s, 403);
    let (s, _) = call(&app, "POST", "/v1/firearms", Some(&sup), false, Some(json!({ "make": "A", "model": "B", "serial": "Z2", "calibre": "9mm", "status": "Active", "custodian_id": "adams" }))).await;
    assert_eq!(s, 400, "custodian from another organisation");

    // inspections
    let inspector = login(&app, "pillay").await;
    let (s, i) = call(&app, "POST", "/v1/inspections", Some(&inspector), false, Some(json!({ "firearm_id": "F-0011", "outcome": "Satisfactory", "notes": "Records match." }))).await;
    assert_eq!(s, 201, "{i}");
    assert_eq!(i["status"], "Completed");
    let (_, i) = call(&app, "POST", "/v1/inspections", Some(&inspector), false, Some(json!({ "firearm_id": "F-0004", "outcome": "Pending" }))).await;
    assert_eq!(i["status"], "Incomplete");
    let (s, _) = call(&app, "POST", "/v1/inspections", Some(&officer), false, Some(json!({ "firearm_id": "F-0004", "outcome": "Satisfactory", "notes": "x" }))).await;
    assert_eq!(s, 403);

    // agent surface: service token + supervisor, read-only, masked, org-scoped
    let (s, _) = call(&app, "POST", "/v1/agent/tools/get_pending_handovers", Some(&sup), false, None).await;
    assert_eq!(s, 401, "browser alone cannot reach agent routes");
    let (s, _) = call(&app, "POST", "/v1/agent/tools/get_pending_handovers", Some(&officer), true, None).await;
    assert_eq!(s, 403, "non-supervisors are refused");
    let (s, t) = call(&app, "POST", "/v1/agent/tools/get_pending_handovers", Some(&sup), true, None).await;
    assert_eq!(s, 200); assert_eq!(len(&t["handovers"]), 3);
    let (s, _) = call(&app, "POST", "/v1/agent/tools/get_firearm_details", Some(&sup), true, Some(json!({ "firearm_id": "F-0101" }))).await;
    assert_eq!(s, 404, "agent cannot see another organisation");
    let (_, t) = call(&app, "POST", "/v1/agent/tools/get_firearm_details", Some(&sup), true, Some(json!({ "firearm_id": "F-0012" }))).await;
    assert!(t["firearm"]["serial"].as_str().unwrap().starts_with('•'), "agent output masks serials even for supervisors");
    let (s, _) = call(&app, "POST", "/v1/agent/tools/approve_handover", Some(&sup), true, Some(json!({ "id": "HND-0016" }))).await;
    assert_eq!(s, 404, "there is no write tool");
    let (_, t) = call(&app, "POST", "/v1/agent/tools/draft_discrepancy_report", Some(&sup), true, None).await;
    assert_eq!(t["stored"], false);
    let (_, t) = call(&app, "POST", "/v1/agent/tools/generate_audit_summary", Some(&sup), true, Some(json!({ "period": "all" }))).await;
    assert_eq!(t["chain"]["intact"], true);
    let (_, still) = call(&app, "GET", "/v1/handovers?state=Awaiting%20acceptance", Some(&sup), false, None).await;
    assert_eq!(len(&still), 3, "agent calls changed nothing");

    // agent proposals: a person decides, the decision is audited, roles are limited, other organisations stay invisible
    let dec = |kind: &str, fid: &str, d: &str| json!({ "proposal_id": "p-1", "kind": kind, "firearm_id": fid, "title": "Request inspection for F-0009", "decision": d });
    let (s, _) = call(&app, "POST", "/v1/agent/decisions", None, false, Some(dec("request_inspection", "F-0009", "approved"))).await;
    assert_eq!(s, 401, "needs a signed-in person");
    let (s, _) = call(&app, "POST", "/v1/agent/decisions", Some(&sup), true, Some(dec("request_inspection", "F-0009", "approved"))).await;
    assert_eq!(s, 201, "approving works");
    let (_, latest) = call(&app, "GET", "/v1/audit?limit=1", Some(&sup), false, None).await;
    assert_eq!(latest[0]["action"], "Agent proposal approved"); assert_eq!(latest[0]["entity_type"], "agent"); assert_eq!(latest[0]["actor_id"], "mokoena");
    let (s, _) = call(&app, "POST", "/v1/agent/decisions", Some(&officer), false, Some(dec("chase_handover", "F-0009", "approved"))).await;
    assert_eq!(s, 403, "an officer cannot decide a supervisor-only proposal");
    let (s, _) = call(&app, "POST", "/v1/agent/decisions", Some(&sup), false, Some(dec("request_inspection", "F-0009", "maybe"))).await;
    assert_eq!(s, 400, "only approved or rejected");
    let (s, _) = call(&app, "POST", "/v1/agent/decisions", Some(&sup), false, Some(dec("make_me_admin", "F-0009", "approved"))).await;
    assert_eq!(s, 400, "unknown kinds are refused");
    let (s, _) = call(&app, "POST", "/v1/agent/decisions", Some(&sup), false, Some(dec("request_inspection", "F-0101", "approved"))).await;
    assert_eq!(s, 404, "another organisation's firearm is invisible");

    // audit: append-only, hash chain detects tampering
    let (_, a) = call(&app, "GET", "/v1/audit/verify", Some(&sup), false, None).await;
    assert_eq!(a["intact"], true, "{a}");
    assert!(sqlx::query("UPDATE audit_events SET detail = 'edited' WHERE seq = 1").execute(&pool).await.is_err(), "audit rows cannot be edited");
    assert!(sqlx::query("DELETE FROM audit_events WHERE seq = 1").execute(&pool).await.is_err(), "audit rows cannot be deleted");
    sqlx::raw_sql("ALTER TABLE audit_events DISABLE TRIGGER audit_no_update; UPDATE audit_events SET detail = 'edited by someone with raw database access' WHERE seq = 5; ALTER TABLE audit_events ENABLE TRIGGER audit_no_update;").execute(&pool).await.unwrap();
    let (_, a) = call(&app, "GET", "/v1/audit/verify", Some(&sup), false, None).await;
    assert_eq!(a["intact"], false, "tampering must be detected");
    assert!(a["first_broken_event"].is_string());
}
 
