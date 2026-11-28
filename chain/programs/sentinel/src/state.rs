use anchor_lang::prelude::*;

/// Identifiers are 16 bytes (a UUID's bytes). Short enough to use in PDA seeds, long enough to be unguessable.
pub const ID_LEN: usize = 16;
pub type Uid = [u8; ID_LEN];
// Account fields spell the array out ([u8; 16]) because the InitSpace derive does not follow type aliases.
pub const HASH_SHA256: u8 = 1;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Role { Reporter, Custodian, Investigator, Supervisor }

impl Role {
    pub fn can_report(self) -> bool { matches!(self, Role::Reporter | Role::Custodian | Role::Supervisor) }
    pub fn can_register_evidence(self) -> bool { matches!(self, Role::Reporter | Role::Custodian) }
    pub fn can_hold_custody(self) -> bool { matches!(self, Role::Custodian | Role::Investigator | Role::Supervisor) }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum IncidentStatus { Open, Closed }

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum TransferStatus { Pending, Accepted, Rejected, Cancelled }

/// Seeds: ["organisation", org_id]
#[account]
#[derive(InitSpace)]
pub struct Organisation {
    pub authority: Pubkey,
    pub org_id: [u8; 16],
    pub active: bool,
    pub bump: u8,
}

/// A wallet's membership and role in one organisation. Owning a wallet is not permission; this account is.
/// Seeds: ["member", organisation, wallet]
#[account]
#[derive(InitSpace)]
pub struct Member {
    pub organisation: Pubkey,
    pub wallet: Pubkey,
    pub role: Role,
    pub active: bool,
    pub bump: u8,
}

/// Seeds: ["incident", organisation, incident_id]
#[account]
#[derive(InitSpace)]
pub struct Incident {
    pub organisation: Pubkey,
    pub incident_id: [u8; 16],
    pub creator: Pubkey,
    /// SHA-256 of the off-chain incident record, so later edits to it can be detected. Holds no details itself.
    pub commitment: [u8; 32],
    pub status: IncidentStatus,
    pub created_at: i64,
    /// 0 while open.
    pub closed_at: i64,
    pub evidence_count: u16,
    pub pending_transfers: u16,
    pub bump: u8,
}

/// Seeds: ["evidence", incident, evidence_id]
#[account]
#[derive(InitSpace)]
pub struct Evidence {
    pub incident: Pubkey,
    pub evidence_id: [u8; 16],
    /// Hash of the original file's bytes. The file itself never goes on-chain.
    pub hash: [u8; 32],
    pub hash_algo: u8,
    pub registered_by: Pubkey,
    pub custodian: Pubkey,
    pub registered_at: i64,
    /// The one transfer that is waiting on a response, if any. At most one at a time.
    pub pending_transfer: Option<Pubkey>,
    pub bump: u8,
}

/// Seeds: ["transfer", evidence, transfer_id]
#[account]
#[derive(InitSpace)]
pub struct Transfer {
    pub evidence: Pubkey,
    pub transfer_id: [u8; 16],
    pub sender: Pubkey,
    pub recipient: Pubkey,
    pub status: TransferStatus,
    pub requested_at: i64,
    /// 0 while pending.
    pub resolved_at: i64,
    pub bump: u8,
}
