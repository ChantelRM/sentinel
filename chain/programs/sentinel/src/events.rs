use anchor_lang::prelude::*;

// Events carry identifiers and wallets only. No names, locations or descriptions ever go on-chain.

#[event]
pub struct IncidentCreated { pub incident: Pubkey, pub organisation: Pubkey, pub creator: Pubkey, pub created_at: i64 }

#[event]
pub struct EvidenceRegistered { pub evidence: Pubkey, pub incident: Pubkey, pub hash: [u8; 32], pub registered_by: Pubkey, pub registered_at: i64 }

#[event]
pub struct CustodyTransferRequested { pub transfer: Pubkey, pub evidence: Pubkey, pub sender: Pubkey, pub recipient: Pubkey, pub requested_at: i64 }

#[event]
pub struct CustodyTransferAccepted { pub transfer: Pubkey, pub evidence: Pubkey, pub new_custodian: Pubkey, pub accepted_at: i64 }

#[event]
pub struct CustodyTransferRejected { pub transfer: Pubkey, pub evidence: Pubkey, pub rejected_by: Pubkey, pub rejected_at: i64 }

#[event]
pub struct CustodyTransferCancelled { pub transfer: Pubkey, pub evidence: Pubkey, pub cancelled_by: Pubkey, pub cancelled_at: i64 }

#[event]
pub struct IncidentClosed { pub incident: Pubkey, pub closed_by: Pubkey, pub closed_at: i64 }
