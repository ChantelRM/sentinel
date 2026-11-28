//! Read-only tools for the Operations Agent. This is the ONLY surface the agent can reach.
//! There is deliberately no write, approve, reject or delete tool, and serial numbers are always masked here.
use axum::{extract::{Path, State}, Json};
use serde_json::{json, Value};

use crate::{auth::AgentCaller, error::{ApiError, ApiResult}, queries as q, AppState};

pub const TOOLS: [&str; 9] = ["get_firearm_records", "get_firearm_details", "get_pending_handovers", "get_custody_history", "get_inspection_status",
    "get_expiring_documents", "get_missing_documents", "generate_audit_summary", "draft_discrepancy_report"];

fn s<'a>(a: &'a Value, k: &str) -> Option<&'a str> { a.get(k).and_then(Value::as_str).filter(|v| !v.trim().is_empty()) }
fn need_id(a: &Value) -> ApiResult<&str> { s(a, "firearm_id").ok_or_else(|| ApiError::BadRequest("firearm_id is required.".into())) }

pub async fn list_tools(_: AgentCaller) -> Json<Value> { Json(json!({ "tools": TOOLS, "read_only": true })) }

pub async fn run_tool(State(st): State<AppState>, AgentCaller(u): AgentCaller, Path(name): Path<String>, args: Option<Json<Value>>) -> ApiResult<Json<Value>> {
    let a = args.map(|j| j.0).unwrap_or_else(|| json!({}));
    let (pool, org) = (&st.pool, u.org_id.as_str());
    let out = match name.as_str() {
        "get_firearm_records" => json!({ "firearms": q::firearms(pool, org, false, s(&a, "status"), s(&a, "query"), s(&a, "custodian_id")).await? }),
        "get_firearm_details" => q::firearm_detail(pool, org, need_id(&a)?, false).await?,
        "get_pending_handovers" => json!({ "handovers": q::handovers(pool, org, None, Some("Awaiting acceptance")).await? }),
        "get_custody_history" => {
            let id = need_id(&a)?;
            q::firearm_one(pool, org, id, false).await?.ok_or(ApiError::NotFound)?;
            json!({ "firearm_id": id, "handovers": q::handovers(pool, org, Some(id), None).await?, "audit": q::audit(pool, org, None, Some(id), None, None, 500, true).await? })
        }
        "get_inspection_status" => {
            let filter = match s(&a, "filter") { Some(f @ ("all" | "overdue" | "incomplete")) => f, None => "all", _ => return Err(ApiError::BadRequest("filter must be all, overdue or incomplete.".into())) };
            let fid = s(&a, "firearm_id");
            if let Some(id) = fid { q::firearm_one(pool, org, id, false).await?.ok_or(ApiError::NotFound)?; }
            json!({ "filter": filter, "statuses": q::inspection_status(pool, org, fid, filter).await?, "incomplete_inspection_records": if filter == "all" { Value::Null } else { q::inspections(pool, org, fid).await?.as_array().map(|v| Value::Array(v.iter().filter(|i| i["status"] == "Incomplete").cloned().collect())).unwrap_or(Value::Null) } })
        }
        "get_expiring_documents" => {
            let days = a.get("within_days").and_then(Value::as_i64).unwrap_or(60).clamp(1, 365) as i32;
            json!({ "within_days": days, "documents": q::expiring_documents(pool, org, days).await? })
        }
        "get_missing_documents" => json!({ "firearms": q::missing_documents(pool, org, None).await?, "inspections_without_report": q::inspections_without_report(pool, org).await? }),
        "generate_audit_summary" => {
            let p = match s(&a, "period") { Some(p @ ("month" | "7d" | "all")) => p, None => "month", _ => return Err(ApiError::BadRequest("period must be month, 7d or all.".into())) };
            let mut v = q::audit_summary(pool, org, p).await?;
            v["chain"] = q::audit_verify(pool, org).await?;
            v
        }
        "draft_discrepancy_report" => {
            let items = q::discrepancies(pool, org).await?;
            let list = items.as_array().cloned().unwrap_or_default();
            let text = list.iter().enumerate().map(|(i, d)| format!("{}. [{}] {}", i + 1, d["kind"].as_str().unwrap_or(""), d["text"].as_str().unwrap_or(""))).collect::<Vec<_>>().join("\n");
            json!({ "draft_only": true, "stored": false, "note": "Possible administrative discrepancies for human review. These are not findings of misconduct.", "count": list.len(), "items": items, "text": text })
        }
        _ => return Err(ApiError::NotFound),
    };
    Ok(Json(out))
}
