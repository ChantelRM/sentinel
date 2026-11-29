//! Sentinel: evidence commitments and custody transfers on Solana.
//!
//! The program stores hashes and identifiers only. Files, names, locations and narratives stay off-chain.
//! Wallet ownership is not permission: every instruction checks the signer's `Member` account for the organisation.
//! The rules live in `logic.rs`; the functions below only load accounts, call them and emit events.
use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod logic;
pub mod state;

use errors::SentinelError;
use events::*;
use state::*;

// Placeholder id. `anchor build` creates the real program keypair; run `anchor keys sync` to copy its address here.
declare_id!("9fiaxaFAnbRrtaFUEKxr5ttuX8wv3Djm2gofThCZ6rN6");

#[program]
pub mod sentinel {
    use super::*;

    /// Creates an organisation. The signer becomes its authority and its first Supervisor.
    pub fn create_organisation(ctx: Context<CreateOrganisation>, org_id: Uid) -> Result<()> {
        logic::check_id(&org_id)?;
        let authority = ctx.accounts.authority.key();
        let org = &mut ctx.accounts.organisation;
        org.authority = authority;
        org.org_id = org_id;
        org.active = true;
        org.bump = ctx.bumps.organisation;
        let org_key = org.key();
        let member = &mut ctx.accounts.member;
        member.organisation = org_key;
        member.wallet = authority;
        member.role = Role::Supervisor;
        member.active = true;
        member.bump = ctx.bumps.member;
        Ok(())
    }

    /// The organisation authority grants a wallet a role.
    pub fn add_member(ctx: Context<AddMember>, role: Role) -> Result<()> {
        let member = &mut ctx.accounts.member;
        member.organisation = ctx.accounts.organisation.key();
        member.wallet = ctx.accounts.wallet.key();
        member.role = role;
        member.active = true;
        member.bump = ctx.bumps.member;
        Ok(())
    }

    /// The organisation authority switches a member on or off. Off means no action is accepted from that wallet.
    pub fn set_member_active(ctx: Context<SetMemberActive>, active: bool) -> Result<()> {
        ctx.accounts.member.active = active;
        Ok(())
    }

    pub fn create_incident(ctx: Context<CreateIncident>, incident_id: Uid, commitment: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let incident = logic::create_incident(
            &ctx.accounts.organisation, &ctx.accounts.member, incident_id, commitment, now, ctx.bumps.incident,
        )?;
        let (creator, org) = (incident.creator, incident.organisation);
        ctx.accounts.incident.set_inner(incident);
        emit!(IncidentCreated { incident: ctx.accounts.incident.key(), organisation: org, creator, created_at: now });
        Ok(())
    }

    pub fn register_evidence(ctx: Context<RegisterEvidence>, evidence_id: Uid, hash: [u8; 32], hash_algo: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let incident_key = ctx.accounts.incident.key();
        let evidence = logic::register_evidence(
            &ctx.accounts.organisation, &ctx.accounts.member, &mut ctx.accounts.incident, incident_key,
            evidence_id, hash, hash_algo, now, ctx.bumps.evidence,
        )?;
        let registered_by = evidence.registered_by;
        ctx.accounts.evidence.set_inner(evidence);
        emit!(EvidenceRegistered { evidence: ctx.accounts.evidence.key(), incident: incident_key, hash, registered_by, registered_at: now });
        Ok(())
    }

    pub fn request_custody_transfer(ctx: Context<RequestTransfer>, transfer_id: Uid) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let evidence_key = ctx.accounts.evidence.key();
        let transfer_key = ctx.accounts.transfer.key();
        let transfer = logic::request_transfer(
            &ctx.accounts.organisation, &ctx.accounts.sender_member, &ctx.accounts.recipient_member,
            &mut ctx.accounts.incident, &mut ctx.accounts.evidence, evidence_key, transfer_key, transfer_id, now, ctx.bumps.transfer,
        )?;
        let (sender, recipient) = (transfer.sender, transfer.recipient);
        ctx.accounts.transfer.set_inner(transfer);
        emit!(CustodyTransferRequested { transfer: transfer_key, evidence: evidence_key, sender, recipient, requested_at: now });
        Ok(())
    }

    pub fn accept_custody_transfer(ctx: Context<ResolveTransfer>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (transfer_key, evidence_key) = (ctx.accounts.transfer.key(), ctx.accounts.evidence.key());
        logic::accept_transfer(
            &ctx.accounts.organisation, &ctx.accounts.member, &mut ctx.accounts.incident, &mut ctx.accounts.evidence,
            &mut ctx.accounts.transfer, transfer_key, now,
        )?;
        emit!(CustodyTransferAccepted { transfer: transfer_key, evidence: evidence_key, new_custodian: ctx.accounts.evidence.custodian, accepted_at: now });
        Ok(())
    }

    pub fn reject_custody_transfer(ctx: Context<ResolveTransfer>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (transfer_key, evidence_key) = (ctx.accounts.transfer.key(), ctx.accounts.evidence.key());
        logic::reject_transfer(
            &ctx.accounts.organisation, &ctx.accounts.member, &mut ctx.accounts.incident, &mut ctx.accounts.evidence,
            &mut ctx.accounts.transfer, transfer_key, now,
        )?;
        emit!(CustodyTransferRejected { transfer: transfer_key, evidence: evidence_key, rejected_by: ctx.accounts.signer.key(), rejected_at: now });
        Ok(())
    }

    pub fn cancel_custody_transfer(ctx: Context<ResolveTransfer>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (transfer_key, evidence_key) = (ctx.accounts.transfer.key(), ctx.accounts.evidence.key());
        logic::cancel_transfer(
            &ctx.accounts.organisation, &ctx.accounts.member, &mut ctx.accounts.incident, &mut ctx.accounts.evidence,
            &mut ctx.accounts.transfer, transfer_key, now,
        )?;
        emit!(CustodyTransferCancelled { transfer: transfer_key, evidence: evidence_key, cancelled_by: ctx.accounts.signer.key(), cancelled_at: now });
        Ok(())
    }

    pub fn close_incident(ctx: Context<CloseIncident>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        logic::close_incident(&ctx.accounts.organisation, &ctx.accounts.member, &mut ctx.accounts.incident, now)?;
        emit!(IncidentClosed { incident: ctx.accounts.incident.key(), closed_by: ctx.accounts.signer.key(), closed_at: now });
        Ok(())
    }
}

/* ------------------------------------------------------------------ accounts */

#[derive(Accounts)]
#[instruction(org_id: Uid)]
pub struct CreateOrganisation<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = 8 + Organisation::INIT_SPACE, seeds = [b"organisation", org_id.as_ref()], bump)]
    pub organisation: Account<'info, Organisation>,
    #[account(init, payer = authority, space = 8 + Member::INIT_SPACE, seeds = [b"member", organisation.key().as_ref(), authority.key().as_ref()], bump)]
    pub member: Account<'info, Member>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AddMember<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [b"organisation", organisation.org_id.as_ref()], bump = organisation.bump, has_one = authority @ SentinelError::NotAuthorised)]
    pub organisation: Account<'info, Organisation>,
    /// CHECK: only its address is used, as the wallet being granted a role. It does not need to sign.
    pub wallet: UncheckedAccount<'info>,
    #[account(init, payer = authority, space = 8 + Member::INIT_SPACE, seeds = [b"member", organisation.key().as_ref(), wallet.key().as_ref()], bump)]
    pub member: Account<'info, Member>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetMemberActive<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [b"organisation", organisation.org_id.as_ref()], bump = organisation.bump, has_one = authority @ SentinelError::NotAuthorised)]
    pub organisation: Account<'info, Organisation>,
    #[account(mut, has_one = organisation @ SentinelError::WrongParent, seeds = [b"member", organisation.key().as_ref(), member.wallet.as_ref()], bump = member.bump)]
    pub member: Account<'info, Member>,
}

#[derive(Accounts)]
#[instruction(incident_id: Uid)]
pub struct CreateIncident<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,
    #[account(seeds = [b"organisation", organisation.org_id.as_ref()], bump = organisation.bump)]
    pub organisation: Account<'info, Organisation>,
    #[account(has_one = organisation @ SentinelError::WrongParent, seeds = [b"member", organisation.key().as_ref(), signer.key().as_ref()], bump = member.bump)]
    pub member: Account<'info, Member>,
    #[account(init, payer = signer, space = 8 + Incident::INIT_SPACE, seeds = [b"incident", organisation.key().as_ref(), incident_id.as_ref()], bump)]
    pub incident: Account<'info, Incident>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(evidence_id: Uid)]
pub struct RegisterEvidence<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,
    #[account(seeds = [b"organisation", organisation.org_id.as_ref()], bump = organisation.bump)]
    pub organisation: Account<'info, Organisation>,
    #[account(has_one = organisation @ SentinelError::WrongParent, seeds = [b"member", organisation.key().as_ref(), signer.key().as_ref()], bump = member.bump)]
    pub member: Account<'info, Member>,
    #[account(mut, has_one = organisation @ SentinelError::WrongParent, seeds = [b"incident", organisation.key().as_ref(), incident.incident_id.as_ref()], bump = incident.bump)]
    pub incident: Account<'info, Incident>,
    #[account(init, payer = signer, space = 8 + Evidence::INIT_SPACE, seeds = [b"evidence", incident.key().as_ref(), evidence_id.as_ref()], bump)]
    pub evidence: Account<'info, Evidence>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(transfer_id: Uid)]
pub struct RequestTransfer<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,
    #[account(seeds = [b"organisation", organisation.org_id.as_ref()], bump = organisation.bump)]
    pub organisation: Account<'info, Organisation>,
    #[account(has_one = organisation @ SentinelError::WrongParent, seeds = [b"member", organisation.key().as_ref(), signer.key().as_ref()], bump = sender_member.bump)]
    pub sender_member: Account<'info, Member>,
    #[account(has_one = organisation @ SentinelError::WrongParent, seeds = [b"member", organisation.key().as_ref(), recipient_member.wallet.as_ref()], bump = recipient_member.bump)]
    pub recipient_member: Account<'info, Member>,
    #[account(mut, has_one = organisation @ SentinelError::WrongParent, seeds = [b"incident", organisation.key().as_ref(), incident.incident_id.as_ref()], bump = incident.bump)]
    pub incident: Account<'info, Incident>,
    #[account(mut, has_one = incident @ SentinelError::WrongParent, seeds = [b"evidence", incident.key().as_ref(), evidence.evidence_id.as_ref()], bump = evidence.bump)]
    pub evidence: Account<'info, Evidence>,
    #[account(init, payer = signer, space = 8 + Transfer::INIT_SPACE, seeds = [b"transfer", evidence.key().as_ref(), transfer_id.as_ref()], bump)]
    pub transfer: Account<'info, Transfer>,
    pub system_program: Program<'info, System>,
}

/// Shared by accept, reject and cancel. Who may do which is decided in `logic.rs`.
#[derive(Accounts)]
pub struct ResolveTransfer<'info> {
    pub signer: Signer<'info>,
    #[account(seeds = [b"organisation", organisation.org_id.as_ref()], bump = organisation.bump)]
    pub organisation: Account<'info, Organisation>,
    #[account(has_one = organisation @ SentinelError::WrongParent, seeds = [b"member", organisation.key().as_ref(), signer.key().as_ref()], bump = member.bump)]
    pub member: Account<'info, Member>,
    #[account(mut, has_one = organisation @ SentinelError::WrongParent, seeds = [b"incident", organisation.key().as_ref(), incident.incident_id.as_ref()], bump = incident.bump)]
    pub incident: Account<'info, Incident>,
    #[account(mut, has_one = incident @ SentinelError::WrongParent, seeds = [b"evidence", incident.key().as_ref(), evidence.evidence_id.as_ref()], bump = evidence.bump)]
    pub evidence: Account<'info, Evidence>,
    #[account(mut, has_one = evidence @ SentinelError::WrongParent, seeds = [b"transfer", evidence.key().as_ref(), transfer.transfer_id.as_ref()], bump = transfer.bump)]
    pub transfer: Account<'info, Transfer>,
}

#[derive(Accounts)]
pub struct CloseIncident<'info> {
    pub signer: Signer<'info>,
    #[account(seeds = [b"organisation", organisation.org_id.as_ref()], bump = organisation.bump)]
    pub organisation: Account<'info, Organisation>,
    #[account(has_one = organisation @ SentinelError::WrongParent, seeds = [b"member", organisation.key().as_ref(), signer.key().as_ref()], bump = member.bump)]
    pub member: Account<'info, Member>,
    #[account(mut, has_one = organisation @ SentinelError::WrongParent, seeds = [b"incident", organisation.key().as_ref(), incident.incident_id.as_ref()], bump = incident.bump)]
    pub incident: Account<'info, Incident>,
}
