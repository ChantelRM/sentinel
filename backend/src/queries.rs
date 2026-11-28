//! Read queries. Every query is filtered by organisation, so one company can never see another's records.
//! Results come back from Postgres as JSON, which keeps this layer small.
use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::PgPool;

use crate::error::{ApiError, ApiResult};

type R = Result<Value, sqlx::Error>;
const AGG: &str = "coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.sort_key), '[]'::jsonb)";

pub async fn firearms(pool: &PgPool, org: &str, show_serial: bool, status: Option<&str>, q: Option<&str>, custodian: Option<&str>) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT {FIREARM_COLS}, f.id AS sort_key FROM firearms f JOIN users u ON u.id = f.custodian_id
        WHERE f.org_id = $1 AND ($3::text IS NULL OR f.status = $3) AND ($5::text IS NULL OR f.custodian_id = $5)
          AND ($4::text IS NULL OR strpos(lower(f.id || ' ' || f.make || ' ' || f.model || ' ' || u.name), lower($4)) > 0)) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).bind(show_serial).bind(status).bind(q).bind(custodian).fetch_one(pool).await
}

const FIREARM_COLS: &str = "f.id, f.make, f.model, f.calibre, f.licence_ref, f.status, f.custodian_id, u.name AS custodian_name,
    f.registered_at, f.updated_at, f.registered_by,
    CASE WHEN $2 THEN f.serial ELSE repeat('•', greatest(length(f.serial) - 3, 0)) || right(f.serial, 3) END AS serial";

pub async fn firearm_one(pool: &PgPool, org: &str, id: &str, show_serial: bool) -> Result<Option<Value>, sqlx::Error> {
    let sql = format!("SELECT to_jsonb(t) FROM (SELECT {FIREARM_COLS} FROM firearms f JOIN users u ON u.id = f.custodian_id WHERE f.org_id = $1 AND f.id = $3) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).bind(show_serial).bind(id).fetch_optional(pool).await
}

pub async fn documents(pool: &PgPool, firearm_id: &str) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT d.id, d.firearm_id, d.name, d.kind, d.size, d.uploaded_by, u.name AS uploaded_by_name, d.uploaded_at, d.expires_at, d.sha256,
        d.last_verified_at, d.last_verified_by, d.last_verified_result, d.commit_state, d.commit_ref, d.commit_at, d.commit_error, d.uploaded_at AS sort_key
        FROM documents d JOIN users u ON u.id = d.uploaded_by WHERE d.firearm_id = $1) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(firearm_id).fetch_one(pool).await
}

pub async fn handovers(pool: &PgPool, org: &str, firearm_id: Option<&str>, state: Option<&str>) -> R {
    let sql = "SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.requested_at DESC), '[]'::jsonb) FROM (
        SELECT h.id, h.firearm_id, h.from_id, fu.name AS from_name, h.to_id, tu.name AS to_name, h.requested_by, h.reason, h.requested_at, h.state,
               h.responded_at, h.responded_by, h.reject_reason, h.fail_reason,
               round(extract(epoch FROM (now() - h.requested_at)) / 3600)::int AS hours_since_request
        FROM handovers h JOIN firearms f ON f.id = h.firearm_id JOIN users fu ON fu.id = h.from_id JOIN users tu ON tu.id = h.to_id
        WHERE f.org_id = $1 AND ($2::text IS NULL OR h.firearm_id = $2) AND ($3::text IS NULL OR h.state = $3)) t";
    sqlx::query_scalar(sql).bind(org).bind(firearm_id).bind(state).fetch_one(pool).await
}

pub async fn inspections(pool: &PgPool, org: &str, firearm_id: Option<&str>) -> R {
    let sql = "SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.at DESC), '[]'::jsonb) FROM (
        SELECT i.id, i.firearm_id, i.inspector_id, u.name AS inspector_name, i.at, i.outcome, i.notes, i.status, i.next_due,
               coalesce((SELECT jsonb_agg(x.doc_id) FROM inspection_docs x WHERE x.inspection_id = i.id), '[]'::jsonb) AS doc_ids
        FROM inspections i JOIN firearms f ON f.id = i.firearm_id JOIN users u ON u.id = i.inspector_id
        WHERE f.org_id = $1 AND ($2::text IS NULL OR i.firearm_id = $2)) t";
    sqlx::query_scalar(sql).bind(org).bind(firearm_id).fetch_one(pool).await
}

/// filter: "all", "overdue" (overdue or never inspected) or "incomplete".
pub async fn inspection_status(pool: &PgPool, org: &str, firearm_id: Option<&str>, filter: &str) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT * FROM (
        SELECT f.id AS firearm_id, f.make, f.model,
          CASE WHEN done.id IS NULL THEN CASE WHEN inc.id IS NULL THEN 'never' ELSE 'incomplete' END
               WHEN done.next_due < now() THEN 'overdue'
               WHEN inc.at > done.at THEN 'incomplete'
               WHEN done.next_due < now() + interval '14 days' THEN 'due_soon'
               ELSE 'current' END AS state,
          done.at AS last_inspected_at, done.next_due AS due,
          CASE WHEN done.next_due < now() THEN floor(extract(epoch FROM (now() - done.next_due)) / 86400)::int END AS days_overdue,
          f.id AS sort_key
        FROM firearms f
        LEFT JOIN LATERAL (SELECT * FROM inspections i WHERE i.firearm_id = f.id AND i.status = 'Completed' ORDER BY i.at DESC LIMIT 1) done ON true
        LEFT JOIN LATERAL (SELECT * FROM inspections i WHERE i.firearm_id = f.id AND i.status = 'Incomplete' ORDER BY i.at DESC LIMIT 1) inc ON true
        WHERE f.org_id = $1 AND ($2::text IS NULL OR f.id = $2)) s
        WHERE $3 = 'all' OR ($3 = 'overdue' AND s.state IN ('overdue', 'never')) OR ($3 = 'incomplete' AND s.state = 'incomplete')) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).bind(firearm_id).bind(filter).fetch_one(pool).await
}

pub async fn missing_documents(pool: &PgPool, org: &str, firearm_id: Option<&str>) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT * FROM (SELECT f.id AS firearm_id, f.make, f.model, f.id AS sort_key, array_remove(ARRAY[
          CASE WHEN NOT EXISTS (SELECT 1 FROM documents d WHERE d.firearm_id = f.id AND d.kind = 'Licence') THEN 'Licence' END,
          CASE WHEN NOT EXISTS (SELECT 1 FROM documents d WHERE d.firearm_id = f.id AND d.kind = 'Purchase record') THEN 'Purchase record' END], NULL) AS missing
        FROM firearms f WHERE f.org_id = $1 AND ($2::text IS NULL OR f.id = $2)) s WHERE cardinality(s.missing) > 0) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).bind(firearm_id).fetch_one(pool).await
}

pub async fn inspections_without_report(pool: &PgPool, org: &str) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT i.id, i.firearm_id, i.at, i.at AS sort_key FROM inspections i JOIN firearms f ON f.id = i.firearm_id
        WHERE f.org_id = $1 AND i.status = 'Completed' AND NOT EXISTS (SELECT 1 FROM inspection_docs x WHERE x.inspection_id = i.id)) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).fetch_one(pool).await
}

pub async fn expiring_documents(pool: &PgPool, org: &str, within_days: i32) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT d.id, d.firearm_id, d.name, d.kind, d.expires_at,
          ceil(extract(epoch FROM (d.expires_at - now())) / 86400)::int AS days_left,
          CASE WHEN d.expires_at < now() THEN 'expired' ELSE 'soon' END AS state, d.expires_at AS sort_key
        FROM documents d JOIN firearms f ON f.id = d.firearm_id
        WHERE f.org_id = $1 AND d.expires_at IS NOT NULL AND d.expires_at <= now() + make_interval(days => $2)) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).bind(within_days).fetch_one(pool).await
}

pub async fn audit(pool: &PgPool, org: &str, entity_type: Option<&str>, firearm_id: Option<&str>, q: Option<&str>, since: Option<DateTime<Utc>>, limit: i64, ascending: bool) -> R {
    let dir = if ascending { "ASC" } else { "DESC" };
    let sql = format!("SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.seq {dir}), '[]'::jsonb) FROM (
        SELECT a.seq, a.id, a.at, a.actor_id, u.name AS actor_name, a.action, a.entity_type, a.entity_id, a.firearm_id, a.prev_state, a.next_state, a.detail, a.tone, a.prev_hash, a.hash
        FROM audit_events a JOIN users u ON u.id = a.actor_id
        WHERE a.org_id = $1 AND ($2::text IS NULL OR a.entity_type = $2) AND ($3::text IS NULL OR a.firearm_id = $3)
          AND ($4::text IS NULL OR strpos(lower(a.action || ' ' || a.detail || ' ' || a.entity_id || ' ' || u.name), lower($4)) > 0)
          AND ($5::timestamptz IS NULL OR a.at >= $5)
        ORDER BY a.seq {dir} LIMIT $6) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).bind(entity_type).bind(firearm_id).bind(q).bind(since).bind(limit).fetch_one(pool).await
}

/// period: "month" (calendar month, Johannesburg time), "7d" or "all".
pub async fn audit_summary(pool: &PgPool, org: &str, period: &str) -> R {
    let sql = "WITH p AS (SELECT CASE $2 WHEN 'month' THEN date_trunc('month', now() AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'Africa/Johannesburg'
                                         WHEN '7d' THEN now() - interval '7 days' END AS since),
        ev AS (SELECT a.* FROM audit_events a, p WHERE a.org_id = $1 AND (p.since IS NULL OR a.at >= p.since))
      SELECT jsonb_build_object('period', $2, 'since', (SELECT since FROM p), 'total_events', (SELECT count(*) FROM ev),
        'by_action', coalesce((SELECT jsonb_object_agg(action, n) FROM (SELECT action, count(*) AS n FROM ev GROUP BY action) x), '{}'::jsonb),
        'first_event_at', (SELECT min(at) FROM ev), 'last_event_at', (SELECT max(at) FROM ev))";
    sqlx::query_scalar(sql).bind(org).bind(period).fetch_one(pool).await
}

/// Re-computes the hash chain. Any edited or removed event breaks the chain from that point on.
pub async fn audit_verify(pool: &PgPool, org: &str) -> R {
    let sql = "WITH c AS (SELECT a.id, a.seq, a.hash, a.prev_hash, lag(a.hash) OVER (ORDER BY a.seq) AS lh, audit_event_hash(a.prev_hash, a) AS calc
                          FROM audit_events a WHERE a.org_id = $1),
        bad AS (SELECT * FROM c WHERE prev_hash IS DISTINCT FROM coalesce(lh, 'GENESIS') OR hash <> calc)
      SELECT jsonb_build_object('events_checked', (SELECT count(*) FROM c), 'intact', NOT EXISTS (SELECT 1 FROM bad),
        'first_broken_event', (SELECT id FROM bad ORDER BY seq LIMIT 1), 'algorithm', 'SHA-256 chain (prev_hash, event fields)')";
    sqlx::query_scalar(sql).bind(org).fetch_one(pool).await
}

/// Possible administrative inconsistencies for human review. None of these is a finding of misconduct.
pub async fn discrepancies(pool: &PgPool, org: &str) -> R {
    let sql = format!("SELECT {AGG} FROM (
      SELECT 'Missing acknowledgement' AS kind, h.firearm_id AS firearm_id, 'amber' AS tone,
        format('%s: %s has not responded to a handover requested %s hours ago. %s is still recorded with %s.', h.id, tu.name, round(extract(epoch FROM now() - h.requested_at) / 3600)::int, h.firearm_id, fu.name) AS text,
        jsonb_build_array(h.id, h.firearm_id) AS refs, 1 AS sort_key
      FROM handovers h JOIN firearms f ON f.id = h.firearm_id JOIN users tu ON tu.id = h.to_id JOIN users fu ON fu.id = h.from_id
      WHERE f.org_id = $1 AND h.state = 'Awaiting acceptance' AND h.requested_at < now() - interval '24 hours'
      UNION ALL
      SELECT 'Inconsistent custody record', f.id, 'red',
        format('%s is recorded with %s, but its last accepted handover (%s) was to %s.', f.id, cu.name, lh.id, lu.name), jsonb_build_array(f.id, lh.id), 2
      FROM firearms f JOIN users cu ON cu.id = f.custodian_id
      JOIN LATERAL (SELECT h.* FROM handovers h WHERE h.firearm_id = f.id AND h.state = 'Accepted' ORDER BY h.responded_at DESC LIMIT 1) lh ON true
      JOIN users lu ON lu.id = lh.to_id
      WHERE f.org_id = $1 AND lh.to_id <> f.custodian_id
      UNION ALL
      SELECT 'Duplicate administrative event', coalesce(d.firearm_id, ''), 'amber',
        format('%s and %s both record \"%s\" for %s by %s within two minutes.', d.prev_id, d.id, d.action, d.entity_id, d.actor_name), jsonb_build_array(d.prev_id, d.id, d.entity_id), 3
      FROM (SELECT a.id, a.firearm_id, a.action, a.entity_id, u.name AS actor_name, a.at - lag(a.at) OVER w AS gap, lag(a.id) OVER w AS prev_id
            FROM audit_events a JOIN users u ON u.id = a.actor_id
            WHERE a.org_id = $1 AND a.action <> 'Integrity verification performed'
            WINDOW w AS (PARTITION BY a.action, a.entity_id, a.actor_id ORDER BY a.at)) d
      WHERE d.gap IS NOT NULL AND d.gap < interval '2 minutes'
      UNION ALL
      SELECT 'Missing inspection documentation', i.firearm_id, 'amber',
        format('%s for %s is recorded as completed but has no supporting report attached.', i.id, i.firearm_id), jsonb_build_array(i.id, i.firearm_id), 4
      FROM inspections i JOIN firearms f ON f.id = i.firearm_id
      WHERE f.org_id = $1 AND i.status = 'Completed' AND NOT EXISTS (SELECT 1 FROM inspection_docs x WHERE x.inspection_id = i.id)
      UNION ALL
      SELECT 'Incomplete inspection record', i.firearm_id, 'amber',
        format('%s for %s was started %s and has no outcome or notes yet.', i.id, i.firearm_id, to_char(i.at AT TIME ZONE 'Africa/Johannesburg', 'FMDD Mon YYYY')), jsonb_build_array(i.id, i.firearm_id), 5
      FROM inspections i JOIN firearms f ON f.id = i.firearm_id WHERE f.org_id = $1 AND i.status = 'Incomplete'
      UNION ALL
      SELECT 'Integrity verification issue', d.firearm_id, 'red',
        format('%s (%s) failed its last integrity check on %s. The file no longer matches the recorded hash.', d.name, d.firearm_id, to_char(d.last_verified_at AT TIME ZONE 'Africa/Johannesburg', 'FMDD Mon YYYY')), jsonb_build_array(d.id, d.firearm_id), 6
      FROM documents d JOIN firearms f ON f.id = d.firearm_id WHERE f.org_id = $1 AND d.last_verified_result = 'mismatch') t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).fetch_one(pool).await
}

pub async fn users(pool: &PgPool, org: &str) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT id, name, role, unit, initials, id AS sort_key FROM users WHERE org_id = $1) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).fetch_one(pool).await
}

/// One firearm with everything attached to it. NotFound if it belongs to another organisation.
pub async fn firearm_detail(pool: &PgPool, org: &str, id: &str, show_serial: bool) -> ApiResult<Value> {
    let f = firearm_one(pool, org, id, show_serial).await?.ok_or(ApiError::NotFound)?;
    Ok(serde_json::json!({
        "firearm": f,
        "documents": documents(pool, id).await?,
        "handovers": handovers(pool, org, Some(id), None).await?,
        "inspections": inspections(pool, org, Some(id)).await?,
        "inspection_status": inspection_status(pool, org, Some(id), "all").await?.get(0).cloned().unwrap_or(Value::Null),
        "missing_documents": missing_documents(pool, org, Some(id)).await?.get(0).and_then(|v| v.get("missing")).cloned().unwrap_or(serde_json::json!([])),
    }))
}

/// Every document of the organisation. demo_content is only set on the fictional seed documents.
pub async fn documents_all(pool: &PgPool, org: &str) -> R {
    let sql = format!("SELECT {AGG} FROM (SELECT d.id, d.firearm_id, d.name, d.kind, d.size, d.uploaded_by, d.uploaded_at, d.expires_at, d.sha256, d.demo_content,
        d.last_verified_at, d.last_verified_by, d.last_verified_result, d.commit_state, d.commit_ref, d.commit_at, d.commit_error, d.id AS sort_key
        FROM documents d JOIN firearms f ON f.id = d.firearm_id WHERE f.org_id = $1) t");
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(org).fetch_one(pool).await
}
