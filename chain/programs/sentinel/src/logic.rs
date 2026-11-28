//! The rules, with no Anchor account plumbing, so they can be tested with plain `cargo test`.
//! Every function checks its inputs and the current state first and changes state only if all checks pass.
use anchor_lang::prelude::*;

use crate::errors::SentinelError;
use crate::state::*;

pub fn check_id(id: &Uid) -> Result<()> {
    require!(id.iter().any(|b| *b != 0), SentinelError::InvalidIdentifier);
    Ok(())
}

pub fn check_commitment(hash: &[u8; 32]) -> Result<()> {
    require!(hash.iter().any(|b| *b != 0), SentinelError::InvalidHash);
    Ok(())
}

pub fn check_hash(hash: &[u8; 32], algo: u8) -> Result<()> {
    require!(algo == HASH_SHA256, SentinelError::UnsupportedHashAlgorithm);
    check_commitment(hash)
}

fn require_active(org: &Organisation, member: &Member) -> Result<()> {
    require!(org.active, SentinelError::OrganisationInactive);
    require!(member.active, SentinelError::MemberInactive);
    Ok(())
}

fn require_open(incident: &Incident) -> Result<()> {
    require!(incident.status == IncidentStatus::Open, SentinelError::IncidentClosed);
    Ok(())
}

fn inc(n: u16) -> Result<u16> { n.checked_add(1).ok_or_else(|| error!(SentinelError::CounterError)) }
fn dec(n: u16) -> Result<u16> { n.checked_sub(1).ok_or_else(|| error!(SentinelError::CounterError)) }

pub fn create_incident(
    org: &Organisation, member: &Member, incident_id: Uid, commitment: [u8; 32], now: i64, bump: u8,
) -> Result<Incident> {
    require_active(org, member)?;
    require!(member.role.can_report(), SentinelError::NotAuthorised);
    check_id(&incident_id)?;
    check_commitment(&commitment)?;
    Ok(Incident {
        organisation: member.organisation, incident_id, creator: member.wallet, commitment,
        status: IncidentStatus::Open, created_at: now, closed_at: 0, evidence_count: 0, pending_transfers: 0, bump,
    })
}

pub fn register_evidence(
    org: &Organisation, member: &Member, incident: &mut Incident, incident_key: Pubkey,
    evidence_id: Uid, hash: [u8; 32], hash_algo: u8, now: i64, bump: u8,
) -> Result<Evidence> {
    require_active(org, member)?;
    require!(member.role.can_register_evidence(), SentinelError::NotAuthorised);
    require_open(incident)?;
    check_id(&evidence_id)?;
    check_hash(&hash, hash_algo)?;
    let count = inc(incident.evidence_count)?;
    incident.evidence_count = count;
    Ok(Evidence {
        incident: incident_key, evidence_id, hash, hash_algo, registered_by: member.wallet, custodian: member.wallet,
        registered_at: now, pending_transfer: None, bump,
    })
}

pub fn request_transfer(
    org: &Organisation, sender: &Member, recipient: &Member, incident: &mut Incident, evidence: &mut Evidence,
    evidence_key: Pubkey, transfer_key: Pubkey, transfer_id: Uid, now: i64, bump: u8,
) -> Result<Transfer> {
    require_active(org, sender)?;
    require_open(incident)?;
    check_id(&transfer_id)?;
    require!(sender.wallet == evidence.custodian, SentinelError::NotCustodian);
    require!(evidence.pending_transfer.is_none(), SentinelError::TransferAlreadyPending);
    require!(recipient.wallet != sender.wallet, SentinelError::RecipientIsSender);
    require!(recipient.active && recipient.role.can_hold_custody(), SentinelError::InvalidRecipient);
    let pending = inc(incident.pending_transfers)?;
    incident.pending_transfers = pending;
    evidence.pending_transfer = Some(transfer_key);
    Ok(Transfer {
        evidence: evidence_key, transfer_id, sender: sender.wallet, recipient: recipient.wallet,
        status: TransferStatus::Pending, requested_at: now, resolved_at: 0, bump,
    })
}

fn require_linked(evidence: &Evidence, transfer: &Transfer, transfer_key: Pubkey) -> Result<()> {
    require!(transfer.status == TransferStatus::Pending, SentinelError::TransferNotPending);
    require!(evidence.pending_transfer == Some(transfer_key), SentinelError::TransferMismatch);
    Ok(())
}

/// Only the intended recipient can accept. This is the only way custody changes.
pub fn accept_transfer(
    org: &Organisation, member: &Member, incident: &mut Incident, evidence: &mut Evidence,
    transfer: &mut Transfer, transfer_key: Pubkey, now: i64,
) -> Result<()> {
    require_active(org, member)?;
    require!(transfer.status == TransferStatus::Pending, SentinelError::TransferNotPending);
    require!(member.wallet == transfer.recipient, SentinelError::WrongRecipient);
    require_open(incident)?;
    require_linked(evidence, transfer, transfer_key)?;
    require!(evidence.custodian == transfer.sender, SentinelError::SenderNotCurrentCustodian);
    let pending = dec(incident.pending_transfers)?;
    incident.pending_transfers = pending;
    evidence.custodian = transfer.recipient;
    evidence.pending_transfer = None;
    transfer.status = TransferStatus::Accepted;
    transfer.resolved_at = now;
    Ok(())
}

/// The recipient can decline, and so can a supervisor. Custody stays where it was.
pub fn reject_transfer(
    org: &Organisation, member: &Member, incident: &mut Incident, evidence: &mut Evidence,
    transfer: &mut Transfer, transfer_key: Pubkey, now: i64,
) -> Result<()> {
    require_active(org, member)?;
    require_linked(evidence, transfer, transfer_key)?;
    require!(member.wallet == transfer.recipient || member.role == Role::Supervisor, SentinelError::NotAllowedToResolve);
    let pending = dec(incident.pending_transfers)?;
    incident.pending_transfers = pending;
    evidence.pending_transfer = None;
    transfer.status = TransferStatus::Rejected;
    transfer.resolved_at = now;
    Ok(())
}

/// The sender can withdraw, and so can a supervisor.
pub fn cancel_transfer(
    org: &Organisation, member: &Member, incident: &mut Incident, evidence: &mut Evidence,
    transfer: &mut Transfer, transfer_key: Pubkey, now: i64,
) -> Result<()> {
    require_active(org, member)?;
    require_linked(evidence, transfer, transfer_key)?;
    require!(member.wallet == transfer.sender || member.role == Role::Supervisor, SentinelError::NotAllowedToResolve);
    let pending = dec(incident.pending_transfers)?;
    incident.pending_transfers = pending;
    evidence.pending_transfer = None;
    transfer.status = TransferStatus::Cancelled;
    transfer.resolved_at = now;
    Ok(())
}

/// Closing freezes the incident: nothing can be registered or transferred afterwards.
pub fn close_incident(org: &Organisation, member: &Member, incident: &mut Incident, now: i64) -> Result<()> {
    require_active(org, member)?;
    require!(member.role == Role::Supervisor, SentinelError::NotAuthorised);
    require_open(incident)?;
    require!(incident.pending_transfers == 0, SentinelError::IncidentHasPendingTransfers);
    incident.status = IncidentStatus::Closed;
    incident.closed_at = now;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: i64 = 1_000;
    const HASH: [u8; 32] = [7; 32];

    fn key(n: u8) -> Pubkey { Pubkey::new_from_array([n; 32]) }
    fn id(n: u8) -> Uid { [n; ID_LEN] }
    fn org() -> Organisation { Organisation { authority: key(1), org_id: id(1), active: true, bump: 0 } }
    fn member(wallet: u8, role: Role) -> Member { Member { organisation: key(100), wallet: key(wallet), role, active: true, bump: 0 } }

    // Wallets: 10 reporter, 11 custodian A, 12 custodian B, 13 investigator, 14 supervisor.
    fn reporter() -> Member { member(10, Role::Reporter) }
    fn cust_a() -> Member { member(11, Role::Custodian) }
    fn cust_b() -> Member { member(12, Role::Custodian) }
    fn investigator() -> Member { member(13, Role::Investigator) }
    fn supervisor() -> Member { member(14, Role::Supervisor) }

    fn code<T>(r: Result<T>) -> u32 {
        match r {
            Ok(_) => panic!("expected an error"),
            Err(anchor_lang::error::Error::AnchorError(e)) => e.error_code_number,
            Err(other) => panic!("not an anchor error: {other:?}"),
        }
    }
    fn is<T>(r: Result<T>, e: SentinelError) { assert_eq!(code(r), 6000 + e as u32, "wrong error"); }

    fn incident() -> Incident { create_incident(&org(), &cust_a(), id(2), HASH, T0, 0).unwrap() }
    fn evidence(inc: &mut Incident) -> Evidence { register_evidence(&org(), &cust_a(), inc, key(101), id(3), HASH, HASH_SHA256, T0, 0).unwrap() }
    fn request(inc: &mut Incident, ev: &mut Evidence, to: &Member) -> Result<Transfer> {
        request_transfer(&org(), &cust_a(), to, inc, ev, key(102), key(103), id(4), T0 + 1, 0)
    }
    /// An incident, one piece of evidence held by custodian A, and a pending transfer to custodian B.
    fn pending() -> (Incident, Evidence, Transfer) {
        let mut inc = incident(); let mut ev = evidence(&mut inc);
        let tr = request(&mut inc, &mut ev, &cust_b()).unwrap();
        (inc, ev, tr)
    }

    #[test]
    fn registers_evidence_with_a_valid_hash() {
        let mut inc = incident();
        let ev = evidence(&mut inc);
        assert_eq!(ev.custodian, key(11));
        assert_eq!(ev.hash, HASH);
        assert_eq!(inc.evidence_count, 1);
        assert!(ev.pending_transfer.is_none());
    }

    #[test]
    fn rejects_malformed_hash_and_unknown_algorithm() {
        let mut inc = incident();
        is(register_evidence(&org(), &cust_a(), &mut inc, key(101), id(3), [0; 32], HASH_SHA256, T0, 0), SentinelError::InvalidHash);
        is(register_evidence(&org(), &cust_a(), &mut inc, key(101), id(3), HASH, 2, T0, 0), SentinelError::UnsupportedHashAlgorithm);
        assert_eq!(inc.evidence_count, 0, "a failed registration must not change the count");
    }

    #[test]
    fn rejects_zero_identifiers() {
        is(create_incident(&org(), &cust_a(), [0; ID_LEN], HASH, T0, 0), SentinelError::InvalidIdentifier);
        is(create_incident(&org(), &cust_a(), id(2), [0; 32], T0, 0), SentinelError::InvalidHash);
        let mut inc = incident();
        is(register_evidence(&org(), &cust_a(), &mut inc, key(101), [0; ID_LEN], HASH, HASH_SHA256, T0, 0), SentinelError::InvalidIdentifier);
    }

    #[test]
    fn only_the_right_roles_can_act() {
        is(create_incident(&org(), &investigator(), id(2), HASH, T0, 0), SentinelError::NotAuthorised);
        let mut inc = incident();
        is(register_evidence(&org(), &investigator(), &mut inc, key(101), id(3), HASH, HASH_SHA256, T0, 0), SentinelError::NotAuthorised);
        is(register_evidence(&org(), &supervisor(), &mut inc, key(101), id(3), HASH, HASH_SHA256, T0, 0), SentinelError::NotAuthorised);
        assert!(register_evidence(&org(), &reporter(), &mut inc, key(101), id(3), HASH, HASH_SHA256, T0, 0).is_ok());
    }

    #[test]
    fn inactive_member_or_organisation_is_refused() {
        let mut gone = cust_a(); gone.active = false;
        is(create_incident(&org(), &gone, id(2), HASH, T0, 0), SentinelError::MemberInactive);
        let mut closed_org = org(); closed_org.active = false;
        is(create_incident(&closed_org, &cust_a(), id(2), HASH, T0, 0), SentinelError::OrganisationInactive);
    }

    #[test]
    fn requests_a_transfer() {
        let (inc, ev, tr) = pending();
        assert_eq!(tr.status, TransferStatus::Pending);
        assert_eq!((tr.sender, tr.recipient), (key(11), key(12)));
        assert_eq!(ev.pending_transfer, Some(key(103)));
        assert_eq!(ev.custodian, key(11), "custody must not move on a request");
        assert_eq!(inc.pending_transfers, 1);
    }

    #[test]
    fn transfer_request_checks() {
        let mut inc = incident(); let mut ev = evidence(&mut inc);
        // someone who is not the custodian
        is(request_transfer(&org(), &cust_b(), &investigator(), &mut inc, &mut ev, key(102), key(103), id(4), T0, 0), SentinelError::NotCustodian);
        // to themselves
        is(request(&mut inc, &mut ev, &cust_a()), SentinelError::RecipientIsSender);
        // to someone who cannot hold custody
        is(request(&mut inc, &mut ev, &reporter()), SentinelError::InvalidRecipient);
        let mut gone = cust_b(); gone.active = false;
        is(request(&mut inc, &mut ev, &gone), SentinelError::InvalidRecipient);
        assert_eq!(inc.pending_transfers, 0, "failed requests must leave no trace");
        assert!(ev.pending_transfer.is_none());
        // one pending at a time
        request(&mut inc, &mut ev, &cust_b()).unwrap();
        is(request(&mut inc, &mut ev, &investigator()), SentinelError::TransferAlreadyPending);
        assert_eq!(inc.pending_transfers, 1);
    }

    #[test]
    fn recipient_accepts_and_custody_moves() {
        let (mut inc, mut ev, mut tr) = pending();
        accept_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0 + 5).unwrap();
        assert_eq!(ev.custodian, key(12));
        assert!(ev.pending_transfer.is_none());
        assert_eq!(tr.status, TransferStatus::Accepted);
        assert_eq!(tr.resolved_at, T0 + 5);
        assert_eq!(inc.pending_transfers, 0);
    }

    #[test]
    fn wrong_recipient_cannot_accept() {
        let (mut inc, mut ev, mut tr) = pending();
        is(accept_transfer(&org(), &investigator(), &mut inc, &mut ev, &mut tr, key(103), T0), SentinelError::WrongRecipient);
        is(accept_transfer(&org(), &cust_a(), &mut inc, &mut ev, &mut tr, key(103), T0), SentinelError::WrongRecipient);
        is(accept_transfer(&org(), &supervisor(), &mut inc, &mut ev, &mut tr, key(103), T0), SentinelError::WrongRecipient);
        assert_eq!(ev.custodian, key(11));
        assert_eq!(tr.status, TransferStatus::Pending);
    }

    #[test]
    fn a_transfer_cannot_be_accepted_twice() {
        let (mut inc, mut ev, mut tr) = pending();
        accept_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0).unwrap();
        is(accept_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0 + 9), SentinelError::TransferNotPending);
        assert_eq!(tr.resolved_at, T0, "a repeat must not rewrite history");
        assert_eq!(inc.pending_transfers, 0, "a repeat must not underflow the counter");
    }

    #[test]
    fn sender_or_supervisor_can_cancel_and_a_cancelled_transfer_cannot_be_accepted() {
        let (mut inc, mut ev, mut tr) = pending();
        is(cancel_transfer(&org(), &investigator(), &mut inc, &mut ev, &mut tr, key(103), T0), SentinelError::NotAllowedToResolve);
        is(cancel_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0), SentinelError::NotAllowedToResolve);
        cancel_transfer(&org(), &cust_a(), &mut inc, &mut ev, &mut tr, key(103), T0 + 2).unwrap();
        assert_eq!(tr.status, TransferStatus::Cancelled);
        assert_eq!(ev.custodian, key(11));
        assert!(ev.pending_transfer.is_none());
        is(accept_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0 + 3), SentinelError::TransferNotPending);
        assert_eq!(ev.custodian, key(11));

        let (mut inc, mut ev, mut tr) = pending();
        cancel_transfer(&org(), &supervisor(), &mut inc, &mut ev, &mut tr, key(103), T0).unwrap();
        assert_eq!(tr.status, TransferStatus::Cancelled);
    }

    #[test]
    fn rejection_keeps_the_previous_custodian() {
        let (mut inc, mut ev, mut tr) = pending();
        is(reject_transfer(&org(), &investigator(), &mut inc, &mut ev, &mut tr, key(103), T0), SentinelError::NotAllowedToResolve);
        is(reject_transfer(&org(), &cust_a(), &mut inc, &mut ev, &mut tr, key(103), T0), SentinelError::NotAllowedToResolve);
        reject_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0 + 2).unwrap();
        assert_eq!(tr.status, TransferStatus::Rejected);
        assert_eq!(ev.custodian, key(11));
        assert_eq!(inc.pending_transfers, 0);
        is(reject_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0 + 3), SentinelError::TransferNotPending);
        is(accept_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(103), T0 + 3), SentinelError::TransferNotPending);
        // after a rejection a new request is allowed again
        assert!(request_transfer(&org(), &cust_a(), &investigator(), &mut inc, &mut ev, key(102), key(104), id(5), T0 + 4, 0).is_ok());
    }

    #[test]
    fn a_transfer_must_be_the_one_linked_to_the_evidence() {
        let (mut inc, mut ev, mut tr) = pending();
        is(accept_transfer(&org(), &cust_b(), &mut inc, &mut ev, &mut tr, key(200), T0), SentinelError::TransferMismatch);
    }

    #[test]
    fn closing_an_incident() {
        let mut inc = incident();
        is(close_incident(&org(), &cust_a(), &mut inc, T0), SentinelError::NotAuthorised);
        let mut ev = evidence(&mut inc);
        request(&mut inc, &mut ev, &cust_b()).unwrap();
        is(close_incident(&org(), &supervisor(), &mut inc, T0), SentinelError::IncidentHasPendingTransfers);
        assert_eq!(inc.status, IncidentStatus::Open);
    }

    #[test]
    fn a_closed_incident_cannot_change() {
        let mut inc = incident(); let mut ev = evidence(&mut inc);
        close_incident(&org(), &supervisor(), &mut inc, T0 + 9).unwrap();
        assert_eq!((inc.status, inc.closed_at), (IncidentStatus::Closed, T0 + 9));
        is(close_incident(&org(), &supervisor(), &mut inc, T0 + 10), SentinelError::IncidentClosed);
        is(register_evidence(&org(), &cust_a(), &mut inc, key(101), id(8), HASH, HASH_SHA256, T0, 0), SentinelError::IncidentClosed);
        is(request(&mut inc, &mut ev, &cust_b()), SentinelError::IncidentClosed);
        assert_eq!(inc.closed_at, T0 + 9, "closing twice must not rewrite the time");
    }

    #[test]
    fn account_sizes_are_small() {
        assert!(Organisation::INIT_SPACE < 100);
        assert!(Member::INIT_SPACE < 100);
        assert!(Incident::INIT_SPACE < 200);
        assert!(Evidence::INIT_SPACE < 220);
        assert!(Transfer::INIT_SPACE < 150);
    }
}
