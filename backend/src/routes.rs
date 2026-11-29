use axum::{extract::{Path, Query, State}, http::StatusCode, Json};
use chrono::{DateTime, Duration, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{Postgres, Transaction};

use crate::{auth::{issue_token, AuthUser}, error::{ApiError, ApiResult}, queries as q, rules, AppState};

type J = ApiResult<Json<Value>>;
type Tx<'a> = Transaction<'a, Postgres>;

pub async fn health(State(st): State<AppState>) -> J {
    sqlx::query("SELECT 1").execute(&st.pool).await?;
    Ok(Json(json!({ "status": "ok" })))
}

/* ---------------------------------------------------------------- sign-in (demo) */
#[derive(Deserialize)] pub struct DemoLogin { user_id: String }

/// DEMO ONLY. Lets a judge switch between the fictional staff. A real deployment would put company SSO here.
pub async fn demo_login(State(st): State<AppState>, Json(b): Json<DemoLogin>) -> J {
    if !st.cfg.demo_auth { return Err(ApiError::NotFound); }
    let found: Option<(String,)> = sqlx::query_as("SELECT id FROM users WHERE id = $1").bind(&b.user_id).fetch_optional(&st.pool).await?;
    let (id,) = found.ok_or_else(|| ApiError::BadRequest("Unknown demo user.".into()))?;
    Ok(Json(json!({ "token": issue_token(&st.cfg.jwt_secret, &id)?, "demo": true })))
}
pub async fn demo_users(State(st): State<AppState>) -> J {
    if !st.cfg.demo_auth { return Err(ApiError::NotFound); }
    let v: Value = sqlx::query_scalar("SELECT coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'role', u.role, 'org', o.name) ORDER BY u.id), '[]'::jsonb) FROM users u JOIN orgs o ON o.id = u.org_id").fetch_one(&st.pool).await?;
    Ok(Json(v))
}
pub async fn me(State(st): State<AppState>, u: AuthUser) -> J {
    let org: Value = sqlx::query_scalar("SELECT to_jsonb(o) FROM orgs o WHERE id = $1").bind(&u.org_id).fetch_one(&st.pool).await?;
    Ok(Json(json!({ "user": u, "organisation": org, "can_view_serial": rules::can_view_serial(&u.role), "can_manage": rules::can_manage(&u.role), "can_inspect": rules::can_inspect(&u.role) })))
}
/// Everything the signed-in user's organisation can see, in one call. The web app loads this after sign-in and after each change.
pub async fn snapshot(State(st): State<AppState>, u: AuthUser) -> J {
    let (pool, org) = (&st.pool, u.org_id.as_str());
    let organisation: Value = sqlx::query_scalar("SELECT to_jsonb(o) FROM orgs o WHERE id = $1").bind(org).fetch_one(pool).await?;
    Ok(Json(json!({
        "organisation": organisation, "user": u,
        "users": q::users(pool, org).await?,
        "firearms": q::firearms(pool, org, rules::can_view_serial(&u.role), None, None, None).await?,
        "documents": q::documents_all(pool, org).await?,
        "handovers": q::handovers(pool, org, None, None).await?,
        "inspections": q::inspections(pool, org, None).await?,
        "audit": q::audit(pool, org, None, None, None, None, 1000, true).await?,
    })))
}
pub async fn org_users(State(st): State<AppState>, u: AuthUser) -> J { Ok(Json(q::users(&st.pool, &u.org_id).await?)) }

/* ---------------------------------------------------------------- reads */
#[derive(Deserialize)] pub struct FirearmQuery { status: Option<String>, q: Option<String> }
pub async fn list_firearms(State(st): State<AppState>, u: AuthUser, Query(p): Query<FirearmQuery>) -> J {
    Ok(Json(q::firearms(&st.pool, &u.org_id, rules::can_view_serial(&u.role), p.status.as_deref(), p.q.as_deref(), None).await?))
}
pub async fn get_firearm(State(st): State<AppState>, u: AuthUser, Path(id): Path<String>) -> J {
    Ok(Json(q::firearm_detail(&st.pool, &u.org_id, &id, rules::can_view_serial(&u.role)).await?))
}
pub async fn firearm_custody(State(st): State<AppState>, u: AuthUser, Path(id): Path<String>) -> J {
    q::firearm_one(&st.pool, &u.org_id, &id, false).await?.ok_or(ApiError::NotFound)?;
    Ok(Json(json!({ "handovers": q::handovers(&st.pool, &u.org_id, Some(&id), None).await?, "audit": q::audit(&st.pool, &u.org_id, None, Some(&id), None, None, 500, true).await? })))
}
#[derive(Deserialize)] pub struct HandoverQuery { state: Option<String> }
pub async fn list_handovers(State(st): State<AppState>, u: AuthUser, Query(p): Query<HandoverQuery>) -> J {
    Ok(Json(q::handovers(&st.pool, &u.org_id, None, p.state.as_deref()).await?))
}
pub async fn list_inspections(State(st): State<AppState>, u: AuthUser) -> J { Ok(Json(q::inspections(&st.pool, &u.org_id, None).await?)) }
pub async fn inspections_status(State(st): State<AppState>, u: AuthUser) -> J { Ok(Json(q::inspection_status(&st.pool, &u.org_id, None, "all").await?)) }
#[derive(Deserialize)] pub struct ExpQuery { days: Option<i32> }
pub async fn docs_expiring(State(st): State<AppState>, u: AuthUser, Query(p): Query<ExpQuery>) -> J {
    Ok(Json(q::expiring_documents(&st.pool, &u.org_id, p.days.unwrap_or(60).clamp(1, 365)).await?))
}
pub async fn docs_missing(State(st): State<AppState>, u: AuthUser) -> J {
    Ok(Json(json!({ "firearms": q::missing_documents(&st.pool, &u.org_id, None).await?, "inspections_without_report": q::inspections_without_report(&st.pool, &u.org_id).await? })))
}
#[derive(Deserialize)] pub struct AuditQuery { entity_type: Option<String>, firearm_id: Option<String>, q: Option<String>, limit: Option<i64> }
pub async fn list_audit(State(st): State<AppState>, u: AuthUser, Query(p): Query<AuditQuery>) -> J {
    Ok(Json(q::audit(&st.pool, &u.org_id, p.entity_type.as_deref(), p.firearm_id.as_deref(), p.q.as_deref(), None, p.limit.unwrap_or(200).clamp(1, 500), false).await?))
}
#[derive(Deserialize)] pub struct SummaryQuery { period: Option<String> }
pub async fn audit_summary(State(st): State<AppState>, u: AuthUser, Query(p): Query<SummaryQuery>) -> J {
    let period = p.period.unwrap_or_else(|| "month".into());
    if !matches!(period.as_str(), "month" | "7d" | "all") { return Err(ApiError::BadRequest("period must be month, 7d or all.".into())); }
    Ok(Json(q::audit_summary(&st.pool, &u.org_id, &period).await?))
}
pub async fn audit_verify(State(st): State<AppState>, u: AuthUser) -> J { Ok(Json(q::audit_verify(&st.pool, &u.org_id).await?)) }
pub async fn discrepancies(State(st): State<AppState>, u: AuthUser) -> J { Ok(Json(q::discrepancies(&st.pool, &u.org_id).await?)) }

/* ---------------------------------------------------------------- writes */
#[allow(clippy::too_many_arguments)]
async fn audit(tx: &mut Tx<'_>, org: &str, actor: &str, action: &str, entity_type: &str, entity_id: &str, firearm_id: Option<&str>, detail: &str, tone: &str, prev: Option<&str>, next: Option<&str>) -> Result<(), sqlx::Error> {
    // seq, id and the hash chain are filled in by a database trigger.
    sqlx::query("INSERT INTO audit_events (org_id, at, actor_id, action, entity_type, entity_id, firearm_id, prev_state, next_state, detail, tone, seq, id, prev_hash, hash)
                 VALUES ($1, now(), $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, '', '', '')")
        .bind(org).bind(actor).bind(action).bind(entity_type).bind(entity_id).bind(firearm_id).bind(prev).bind(next).bind(detail).bind(tone)
        .execute(&mut **tx).await?;
    Ok(())
}
fn bad<T>(m: &str) -> ApiResult<T> { Err(ApiError::BadRequest(m.into())) }

#[derive(Deserialize)] pub struct NewFirearm { make: String, model: String, serial: String, calibre: String, licence_ref: Option<String>, status: String, custodian_id: String }
pub async fn register_firearm(State(st): State<AppState>, u: AuthUser, Json(b): Json<NewFirearm>) -> ApiResult<(StatusCode, Json<Value>)> {
    if !rules::can_manage(&u.role) { return Err(ApiError::Forbidden("Only a supervisor or armourer can register a firearm.".into())); }
    let (Some(make), Some(model), Some(serial), Some(calibre)) = (rules::clean(&b.make, 60), rules::clean(&b.model, 60), rules::clean(&b.serial, 40), rules::clean(&b.calibre, 40)) else { return bad("Make, model, serial number and calibre are required.") };
    if !rules::STATUSES.contains(&b.status.as_str()) { return bad("Unknown status."); }
    let licence = rules::clean(b.licence_ref.as_deref().unwrap_or(""), 60).unwrap_or_else(|| "Pending".into());
    let mut tx = st.pool.begin().await?;
    let cust: Option<(String, String)> = sqlx::query_as("SELECT role, name FROM users WHERE id = $1 AND org_id = $2").bind(&b.custodian_id).bind(&u.org_id).fetch_optional(&mut *tx).await?;
    match cust { Some((role, _)) if rules::can_hold_custody(&role) => {}, _ => return bad("Choose a custodian from your organisation who can hold custody.") }
    let id: String = sqlx::query_scalar("SELECT 'F-' || lpad(nextval('firearm_seq')::text, 4, '0')").fetch_one(&mut *tx).await?;
    let ins = sqlx::query("INSERT INTO firearms (id, org_id, make, model, serial, calibre, licence_ref, status, custodian_id, registered_at, updated_at, registered_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),now(),$10)")
        .bind(&id).bind(&u.org_id).bind(&make).bind(&model).bind(&serial).bind(&calibre).bind(&licence).bind(&b.status).bind(&b.custodian_id).bind(&u.id).execute(&mut *tx).await;
    if let Err(sqlx::Error::Database(e)) = &ins { if e.is_unique_violation() { return Err(ApiError::Conflict("That serial number is already registered in your organisation.".into())); } }
    ins?;
    audit(&mut tx, &u.org_id, &u.id, "Firearm record created", "firearm", &id, Some(&id), &format!("{make} {model} registered to the organisation"), "sage", None, Some("Registered")).await?;
    tx.commit().await?;
    let f = q::firearm_one(&st.pool, &u.org_id, &id, rules::can_view_serial(&u.role)).await?;
    Ok((StatusCode::CREATED, Json(json!({ "firearm": f }))))
}

#[derive(Deserialize)] pub struct NewDoc { kind: String, name: String, size: Option<String>, sha256: String, expires_at: Option<DateTime<Utc>> }
pub async fn add_document(State(st): State<AppState>, u: AuthUser, Path(fid): Path<String>, Json(b): Json<NewDoc>) -> ApiResult<(StatusCode, Json<Value>)> {
    if !rules::can_add_document(&u.role) { return Err(ApiError::Forbidden("Your role cannot add documents.".into())); }
    if !rules::DOC_KINDS.contains(&b.kind.as_str()) { return bad("Unknown document type."); }
    let Some(name) = rules::clean(&b.name, 200) else { return bad("A document name is required.") };
    let hash = b.sha256.to_lowercase();
    if !rules::valid_sha256(&hash) { return bad("sha256 must be 64 lowercase hex characters."); }
    let mut tx = st.pool.begin().await?;
    sqlx::query_scalar::<_, String>("SELECT id FROM firearms WHERE id = $1 AND org_id = $2 FOR UPDATE").bind(&fid).bind(&u.org_id).fetch_optional(&mut *tx).await?.ok_or(ApiError::NotFound)?;
    let id: String = sqlx::query_scalar("SELECT 'DOC-' || lpad(nextval('document_seq')::text, 4, '0')").fetch_one(&mut *tx).await?;
    sqlx::query("INSERT INTO documents (id, firearm_id, name, kind, size, uploaded_by, uploaded_at, expires_at, sha256) VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8)")
        .bind(&id).bind(&fid).bind(&name).bind(&b.kind).bind(b.size.as_deref().unwrap_or("")).bind(&u.id).bind(b.expires_at).bind(&hash).execute(&mut *tx).await?;
    sqlx::query("UPDATE firearms SET updated_at = now() WHERE id = $1").bind(&fid).execute(&mut *tx).await?;
    audit(&mut tx, &u.org_id, &u.id, "Supporting document added", "document", &id, Some(&fid), &format!("{name} ({}), hash {}…{}", b.kind, &hash[..6], &hash[58..]), "steel", None, None).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(json!({ "id": id }))))
}

#[derive(Deserialize)] pub struct NewHandover { firearm_id: String, to_id: String, reason: String }
pub async fn request_handover(State(st): State<AppState>, u: AuthUser, Json(b): Json<NewHandover>) -> ApiResult<(StatusCode, Json<Value>)> {
    let Some(reason) = rules::clean(&b.reason, 300) else { return bad("Give a short reason for the handover.") };
    let mut tx = st.pool.begin().await?;
    let f: Option<(String, String, String)> = sqlx::query_as("SELECT f.status, f.custodian_id, c.name FROM firearms f JOIN users c ON c.id = f.custodian_id WHERE f.id = $1 AND f.org_id = $2 FOR UPDATE OF f")
        .bind(&b.firearm_id).bind(&u.org_id).fetch_optional(&mut *tx).await?;
    let (status, custodian, custodian_name) = f.ok_or(ApiError::NotFound)?;
    let open: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM handovers WHERE firearm_id = $1 AND state = 'Awaiting acceptance')").bind(&b.firearm_id).fetch_one(&mut *tx).await?;
    if let Some(why) = rules::handover_start_block(&status, open, &custodian, &custodian_name, &u.id, &u.role) { return Err(ApiError::Conflict(why)); }
    let to: Option<(String, String)> = sqlx::query_as("SELECT role, name FROM users WHERE id = $1 AND org_id = $2").bind(&b.to_id).bind(&u.org_id).fetch_optional(&mut *tx).await?;
    let (to_role, to_name) = match to { Some(t) if rules::can_hold_custody(&t.0) && b.to_id != custodian => t, _ => return bad("That person cannot receive custody of this firearm.") };
    let id: String = sqlx::query_scalar("SELECT 'HND-' || lpad(nextval('handover_seq')::text, 4, '0')").fetch_one(&mut *tx).await?;
    let _ = to_role;
    sqlx::query("INSERT INTO handovers (id, firearm_id, from_id, to_id, requested_by, reason, requested_at, state) VALUES ($1,$2,$3,$4,$5,$6,now(),'Awaiting acceptance')")
        .bind(&id).bind(&b.firearm_id).bind(&custodian).bind(&b.to_id).bind(&u.id).bind(&reason).execute(&mut *tx).await?;
    audit(&mut tx, &u.org_id, &u.id, "Handover requested", "handover", &id, Some(&b.firearm_id), &format!("{} from {custodian_name} to {to_name}", b.firearm_id), "amber", Some("Requested"), Some("Awaiting acceptance")).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(json!({ "id": id, "state": "Awaiting acceptance" }))))
}

#[derive(Deserialize, Default)] pub struct Resolve { reason: Option<String> }
async fn resolve(st: AppState, u: AuthUser, id: String, action: rules::HandoverAction, body: Resolve) -> J {
    let mut tx = st.pool.begin().await?;
    let row: Option<(String, String, String, String, String, String, String)> = sqlx::query_as(
        "SELECT h.state, h.from_id, h.to_id, h.requested_by, h.firearm_id, f.custodian_id, tu.name FROM handovers h
         JOIN firearms f ON f.id = h.firearm_id JOIN users tu ON tu.id = h.to_id WHERE h.id = $1 AND f.org_id = $2 FOR UPDATE OF h, f")
        .bind(&id).bind(&u.org_id).fetch_optional(&mut *tx).await?;
    let (state, from, to, req_by, fid, custodian, to_name) = row.ok_or(ApiError::NotFound)?;
    let ctx = rules::HandoverCtx { state: &state, from_id: &from, to_id: &to, requested_by: &req_by, firearm_custodian: &custodian };
    rules::authorize_handover_action(action, &u.id, &u.role, &ctx).map_err(|m| if state != "Awaiting acceptance" || m.starts_with("The recorded") { ApiError::Conflict(m.into()) } else { ApiError::Forbidden(m.into()) })?;
    let (new_state, label, tone) = match action {
        rules::HandoverAction::Accept => ("Accepted", "Handover accepted", "sage"),
        rules::HandoverAction::Reject => ("Rejected", "Handover rejected", "red"),
        rules::HandoverAction::Cancel => ("Cancelled", "Handover cancelled", "steel"),
    };
    let reason = body.reason.as_deref().and_then(|r| rules::clean(r, 300));
    sqlx::query("UPDATE handovers SET state = $2, responded_at = now(), responded_by = $3, reject_reason = $4 WHERE id = $1")
        .bind(&id).bind(new_state).bind(&u.id).bind(if action == rules::HandoverAction::Reject { reason } else { None }).execute(&mut *tx).await?;
    if action == rules::HandoverAction::Accept {
        sqlx::query("UPDATE firearms SET custodian_id = $2, updated_at = now() WHERE id = $1").bind(&fid).bind(&to).execute(&mut *tx).await?;
    }
    let from_name: String = sqlx::query_scalar("SELECT name FROM users WHERE id = $1").bind(&from).fetch_one(&mut *tx).await?;
    let detail = if action == rules::HandoverAction::Accept { format!("{fid} now held by {to_name}") } else { format!("{fid} stays with {from_name}") };
    audit(&mut tx, &u.org_id, &u.id, label, "handover", &id, Some(&fid), &detail, tone, Some("Awaiting acceptance"), Some(new_state)).await?;
    tx.commit().await?;
    Ok(Json(json!({ "id": id, "state": new_state })))
}
pub async fn accept_handover(State(st): State<AppState>, u: AuthUser, Path(id): Path<String>) -> J { resolve(st, u, id, rules::HandoverAction::Accept, Resolve::default()).await }
pub async fn reject_handover(State(st): State<AppState>, u: AuthUser, Path(id): Path<String>, body: Option<Json<Resolve>>) -> J { resolve(st, u, id, rules::HandoverAction::Reject, body.map(|b| b.0).unwrap_or_default()).await }
pub async fn cancel_handover(State(st): State<AppState>, u: AuthUser, Path(id): Path<String>) -> J { resolve(st, u, id, rules::HandoverAction::Cancel, Resolve::default()).await }

#[derive(Deserialize)] pub struct NewInspection { firearm_id: String, outcome: String, notes: Option<String>, doc_id: Option<String>, at: Option<DateTime<Utc>> }
pub async fn record_inspection(State(st): State<AppState>, u: AuthUser, Json(b): Json<NewInspection>) -> ApiResult<(StatusCode, Json<Value>)> {
    if !rules::can_inspect(&u.role) { return Err(ApiError::Forbidden("Only an inspector or supervisor can record an inspection.".into())); }
    if !rules::OUTCOMES.contains(&b.outcome.as_str()) { return bad("Unknown inspection outcome."); }
    let notes = b.notes.as_deref().unwrap_or("").trim().to_string();
    if notes.chars().count() > 1000 { return bad("Notes are too long."); }
    let at = b.at.unwrap_or_else(Utc::now);
    if at > Utc::now() + Duration::minutes(5) { return bad("An inspection cannot be dated in the future."); }
    let complete = rules::inspection_is_complete(&b.outcome, &notes);
    let status = if complete { "Completed" } else { "Incomplete" };
    let next_due = if complete { Some(at + Duration::days(rules::INSPECTION_INTERVAL_DAYS)) } else { None };
    let mut tx = st.pool.begin().await?;
    sqlx::query_scalar::<_, String>("SELECT id FROM firearms WHERE id = $1 AND org_id = $2 FOR UPDATE").bind(&b.firearm_id).bind(&u.org_id).fetch_optional(&mut *tx).await?.ok_or(ApiError::NotFound)?;
    if let Some(d) = &b.doc_id {
        let ok: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM documents WHERE id = $1 AND firearm_id = $2)").bind(d).bind(&b.firearm_id).fetch_one(&mut *tx).await?;
        if !ok { return bad("That report does not belong to this firearm."); }
    }
    let id: String = sqlx::query_scalar("SELECT 'INS-' || lpad(nextval('inspection_seq')::text, 4, '0')").fetch_one(&mut *tx).await?;
    sqlx::query("INSERT INTO inspections (id, firearm_id, inspector_id, at, outcome, notes, status, next_due) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)")
        .bind(&id).bind(&b.firearm_id).bind(&u.id).bind(at).bind(&b.outcome).bind(&notes).bind(status).bind(next_due).execute(&mut *tx).await?;
    if let Some(d) = &b.doc_id { sqlx::query("INSERT INTO inspection_docs VALUES ($1,$2)").bind(&id).bind(d).execute(&mut *tx).await?; }
    sqlx::query("UPDATE firearms SET updated_at = now() WHERE id = $1").bind(&b.firearm_id).execute(&mut *tx).await?;
    audit(&mut tx, &u.org_id, &u.id, if complete { "Inspection recorded" } else { "Inspection started" }, "inspection", &id, Some(&b.firearm_id), &format!("{}: {}", b.firearm_id, b.outcome), if complete { "sage" } else { "amber" }, None, Some(status)).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(json!({ "id": id, "status": status }))))
}

#[derive(Deserialize)] pub struct Verify { sha256: String }
/// The server compares the hash itself. The browser never gets to say "match".
pub async fn verify_document(State(st): State<AppState>, u: AuthUser, Path(id): Path<String>, Json(b): Json<Verify>) -> J {
    let given = b.sha256.to_lowercase();
    if !rules::valid_sha256(&given) { return bad("sha256 must be 64 hex characters."); }
    let mut tx = st.pool.begin().await?;
    let d: Option<(String, String, String)> = sqlx::query_as("SELECT d.sha256, d.name, d.firearm_id FROM documents d JOIN firearms f ON f.id = d.firearm_id WHERE d.id = $1 AND f.org_id = $2 FOR UPDATE OF d")
        .bind(&id).bind(&u.org_id).fetch_optional(&mut *tx).await?;
    let (stored, name, fid) = d.ok_or(ApiError::NotFound)?;
    let result = if stored == given { "match" } else { "mismatch" };
    sqlx::query("UPDATE documents SET last_verified_at = now(), last_verified_by = $2, last_verified_result = $3 WHERE id = $1").bind(&id).bind(&u.id).bind(result).execute(&mut *tx).await?;
    audit(&mut tx, &u.org_id, &u.id, "Integrity verification performed", "verification", &id, Some(&fid), &format!("{name}: {}", if result == "match" { "hash match" } else { "HASH MISMATCH" }), if result == "match" { "sage" } else { "red" }, None, Some(if result == "match" { "Match" } else { "Mismatch" })).await?;
    tx.commit().await?;
    Ok(Json(json!({ "result": result, "recorded_hash": stored, "given_hash": given })))
}

#[derive(Deserialize)] pub struct Commitment { state: String, reference: Option<String>, error: Option<String>, simulated: bool }
/// Records what the wallet or RPC reported. This build does not check signatures against a Solana node yet.
pub async fn record_commitment(State(st): State<AppState>, u: AuthUser, Path(id): Path<String>, Json(b): Json<Commitment>) -> J {
    if !rules::can_manage(&u.role) { return Err(ApiError::Forbidden("Only a supervisor or armourer can record a commitment.".into())); }
    if !matches!(b.state.as_str(), "not-submitted" | "submitted" | "confirmed" | "failed") { return bad("Unknown commitment state."); }
    let reference = b.reference.as_deref().and_then(|r| rules::clean(r, 120));
    let error = b.error.as_deref().and_then(|r| rules::clean(r, 300));
    let mut tx = st.pool.begin().await?;
    let d: Option<(String, String)> = sqlx::query_as("SELECT d.name, d.firearm_id FROM documents d JOIN firearms f ON f.id = d.firearm_id WHERE d.id = $1 AND f.org_id = $2 FOR UPDATE OF d").bind(&id).bind(&u.org_id).fetch_optional(&mut *tx).await?;
    let (name, fid) = d.ok_or(ApiError::NotFound)?;
    sqlx::query("UPDATE documents SET commit_state = $2, commit_ref = coalesce($3, commit_ref), commit_at = now(), commit_error = $4 WHERE id = $1").bind(&id).bind(&b.state).bind(&reference).bind(&error).execute(&mut *tx).await?;
    let tag = if b.simulated { " (simulated)" } else { "" };
    let label = match b.state.as_str() { "submitted" => "Integrity commitment submitted", "confirmed" => "Integrity commitment confirmed", "failed" => "Integrity commitment failed", _ => "Integrity commitment reset" };
    audit(&mut tx, &u.org_id, &u.id, &format!("{label}{tag}"), "commitment", &id, Some(&fid), &format!("{name}{}", reference.map(|r| format!(", ref {r}")).unwrap_or_default()), if b.state == "failed" { "red" } else if b.state == "confirmed" { "sage" } else { "steel" }, None, Some(&b.state)).await?;
    tx.commit().await?;
    Ok(Json(json!({ "id": id, "state": b.state })))
}

#[derive(Deserialize)] pub struct NewDecision { proposal_id: String, kind: String, firearm_id: Option<String>, title: String, decision: String }
/// A person approves or rejects something the agent proposed. The decision itself goes into the audit trail.
/// The agent can never call this: it needs a normal signed-in session, and the role comes from the database.
pub async fn agent_decision(State(st): State<AppState>, u: AuthUser, Json(b): Json<NewDecision>) -> ApiResult<(StatusCode, Json<Value>)> {
    if !rules::AGENT_KINDS.contains(&b.kind.as_str()) { return bad("Unknown proposal type."); }
    if !rules::can_decide_agent_kind(&u.role, &b.kind) { return Err(ApiError::Forbidden("Your role cannot decide this kind of proposal.".into())); }
    if b.decision != "approved" && b.decision != "rejected" { return bad("Decision must be approved or rejected."); }
    let pid = b.proposal_id.trim().to_string();
    if pid.is_empty() || pid.len() > 40 || !pid.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') { return bad("Invalid proposal id."); }
    let Some(title) = rules::clean(&b.title, 160) else { return bad("A proposal needs a title.") };
    let mut tx = st.pool.begin().await?;
    if let Some(f) = &b.firearm_id {
        sqlx::query_scalar::<_, String>("SELECT id FROM firearms WHERE id = $1 AND org_id = $2").bind(f).bind(&u.org_id).fetch_optional(&mut *tx).await?.ok_or(ApiError::NotFound)?;
    }
    let approved = b.decision == "approved";
    audit(&mut tx, &u.org_id, &u.id, if approved { "Agent proposal approved" } else { "Agent proposal rejected" }, "agent", &pid, b.firearm_id.as_deref(), &title, if approved { "sage" } else { "muted" }, Some("Proposed"), Some(if approved { "Approved" } else { "Rejected" })).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(json!({ "ok": true, "decision": b.decision }))))
}
