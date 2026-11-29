//! Business rules as plain functions, so they can be unit-tested without a database.

pub const STATUSES: [&str; 5] = ["Active", "In armoury", "Under inspection", "Awaiting documentation", "Withdrawn"];
pub const DOC_KINDS: [&str; 4] = ["Licence", "Purchase record", "Inspection report", "Other"];
pub const OUTCOMES: [&str; 4] = ["Satisfactory", "Follow-up required", "Failed", "Pending"];
pub const INSPECTION_INTERVAL_DAYS: i64 = 90;

pub fn can_manage(role: &str) -> bool { matches!(role, "Supervisor" | "Armourer") }
pub fn can_view_serial(role: &str) -> bool { matches!(role, "Supervisor" | "Armourer" | "Inspector") }
pub fn can_inspect(role: &str) -> bool { matches!(role, "Inspector" | "Supervisor") }
pub fn can_add_document(role: &str) -> bool { matches!(role, "Supervisor" | "Armourer" | "Inspector") }
pub fn can_hold_custody(role: &str) -> bool { role != "Inspector" }

/// What a human may be asked to approve after an agent run. The agent itself can approve nothing.
pub const AGENT_KINDS: [&str; 5] = ["request_inspection", "chase_handover", "renew_document", "upload_document", "review_discrepancy"];
pub fn can_decide_agent_kind(role: &str, kind: &str) -> bool {
    match kind {
        "chase_handover" => matches!(role, "Supervisor" | "Armourer"),
        "review_discrepancy" => matches!(role, "Supervisor" | "Inspector"),
        k => AGENT_KINDS.contains(&k),
    }
}

pub fn mask_serial(s: &str) -> String {
    let n = s.chars().count();
    let tail: String = s.chars().skip(n.saturating_sub(3)).collect();
    format!("{}{}", "•".repeat(n.saturating_sub(3)), tail)
}

pub fn valid_sha256(s: &str) -> bool { s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) }

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum HandoverAction { Accept, Reject, Cancel }

pub struct HandoverCtx<'a> { pub state: &'a str, pub from_id: &'a str, pub to_id: &'a str, pub requested_by: &'a str, pub firearm_custodian: &'a str }

/// Who may do what to an open handover. Custody changes only when the named recipient accepts.
pub fn authorize_handover_action(action: HandoverAction, actor_id: &str, actor_role: &str, c: &HandoverCtx) -> Result<(), &'static str> {
    if c.state != "Awaiting acceptance" { return Err("This handover is no longer awaiting acceptance."); }
    match action {
        HandoverAction::Accept => {
            if c.to_id != actor_id { return Err("Only the intended recipient can accept this handover."); }
            if c.firearm_custodian != c.from_id { return Err("The recorded custodian has changed since this request was made."); }
        }
        HandoverAction::Reject => {
            if c.to_id != actor_id && actor_role != "Supervisor" { return Err("Only the intended recipient or a supervisor can reject this handover."); }
        }
        HandoverAction::Cancel => {
            if c.from_id != actor_id && c.requested_by != actor_id && actor_role != "Supervisor" { return Err("Only the sender or a supervisor can cancel this handover."); }
        }
    }
    Ok(())
}

pub fn handover_start_block(status: &str, has_open: bool, custodian_id: &str, custodian_name: &str, actor_id: &str, actor_role: &str) -> Option<String> {
    if status == "Withdrawn" { return Some("This firearm is withdrawn, so custody cannot change.".into()); }
    if has_open { return Some("A handover is already awaiting acceptance for this firearm.".into()); }
    if custodian_id != actor_id && actor_role != "Supervisor" {
        return Some(format!("Only the current custodian ({custodian_name}) or a supervisor can start a handover."));
    }
    None
}

/// An inspection counts as completed only with an outcome and notes. Otherwise it is saved as incomplete.
pub fn inspection_is_complete(outcome: &str, notes: &str) -> bool { outcome != "Pending" && !notes.trim().is_empty() }

pub fn clean(s: &str, max: usize) -> Option<String> {
    let t = s.trim();
    if t.is_empty() || t.chars().count() > max { None } else { Some(t.to_string()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ctx<'a>(state: &'a str, custodian: &'a str) -> HandoverCtx<'a> { HandoverCtx { state, from_id: "ndlovu", to_id: "naledi", requested_by: "ndlovu", firearm_custodian: custodian } }

    #[test] fn agent_proposals_are_role_limited() {
        assert!(can_decide_agent_kind("Supervisor", "chase_handover"));
        assert!(!can_decide_agent_kind("Response Officer", "chase_handover"));
        assert!(!can_decide_agent_kind("Response Officer", "review_discrepancy"));
        assert!(can_decide_agent_kind("Inspector", "review_discrepancy"));
        assert!(can_decide_agent_kind("Response Officer", "request_inspection"));
        assert!(!can_decide_agent_kind("Supervisor", "make_me_admin"), "unknown kinds are refused");
    }

    #[test] fn only_recipient_accepts() {
        assert!(authorize_handover_action(HandoverAction::Accept, "naledi", "Response Officer", &ctx("Awaiting acceptance", "ndlovu")).is_ok());
        assert!(authorize_handover_action(HandoverAction::Accept, "mokoena", "Supervisor", &ctx("Awaiting acceptance", "ndlovu")).is_err(), "even a supervisor cannot accept for someone else");
        assert!(authorize_handover_action(HandoverAction::Accept, "ndlovu", "Armourer", &ctx("Awaiting acceptance", "ndlovu")).is_err(), "the sender cannot accept");
    }
    #[test] fn accept_fails_if_custodian_changed() {
        assert!(authorize_handover_action(HandoverAction::Accept, "naledi", "Response Officer", &ctx("Awaiting acceptance", "khumalo")).is_err());
    }
    #[test] fn closed_handovers_cannot_change() {
        for s in ["Accepted", "Rejected", "Cancelled", "Failed", "Draft"] {
            assert!(authorize_handover_action(HandoverAction::Cancel, "mokoena", "Supervisor", &ctx(s, "ndlovu")).is_err());
        }
    }
    #[test] fn reject_and_cancel_permissions() {
        let c = ctx("Awaiting acceptance", "ndlovu");
        assert!(authorize_handover_action(HandoverAction::Reject, "naledi", "Response Officer", &c).is_ok());
        assert!(authorize_handover_action(HandoverAction::Reject, "mokoena", "Supervisor", &c).is_ok());
        assert!(authorize_handover_action(HandoverAction::Reject, "dube", "Response Officer", &c).is_err());
        assert!(authorize_handover_action(HandoverAction::Cancel, "ndlovu", "Armourer", &c).is_ok());
        assert!(authorize_handover_action(HandoverAction::Cancel, "dube", "Response Officer", &c).is_err());
    }
    #[test] fn start_rules() {
        assert!(handover_start_block("Withdrawn", false, "a", "A", "a", "Armourer").is_some());
        assert!(handover_start_block("Active", true, "a", "A", "a", "Armourer").is_some());
        assert!(handover_start_block("Active", false, "a", "A", "b", "Response Officer").is_some());
        assert!(handover_start_block("Active", false, "a", "A", "b", "Supervisor").is_none());
        assert!(handover_start_block("Active", false, "a", "A", "a", "Armourer").is_none());
    }
    #[test] fn roles() {
        assert!(can_manage("Armourer") && !can_manage("Inspector") && !can_manage("Response Officer"));
        assert!(can_inspect("Inspector") && can_inspect("Supervisor") && !can_inspect("Armourer"));
        assert!(!can_hold_custody("Inspector") && can_hold_custody("Response Officer"));
        assert!(!can_view_serial("Response Officer"));
    }
    #[test] fn masks_and_hashes() {
        assert_eq!(mask_serial("DEMO-SN-00731"), "••••••••••731");
        assert_eq!(mask_serial("ab"), "ab");
        assert!(valid_sha256(&"a".repeat(64)));
        assert!(!valid_sha256(&"A".repeat(64)) && !valid_sha256("abc"));
    }
    #[test] fn completeness() {
        assert!(inspection_is_complete("Satisfactory", "Records match."));
        assert!(!inspection_is_complete("Pending", "notes"));
        assert!(!inspection_is_complete("Satisfactory", "   "));
    }
}
