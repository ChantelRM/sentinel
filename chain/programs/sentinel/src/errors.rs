use anchor_lang::prelude::*;

#[error_code]
pub enum SentinelError {
    #[msg("The organisation is not active")]
    OrganisationInactive,
    #[msg("This member is not active")]
    MemberInactive,
    #[msg("This member's role does not allow this action")]
    NotAuthorised,
    #[msg("Identifiers must not be all zero")]
    InvalidIdentifier,
    #[msg("A hash commitment must not be all zero")]
    InvalidHash,
    #[msg("Only SHA-256 (algorithm id 1) is supported")]
    UnsupportedHashAlgorithm,
    #[msg("The incident is closed, so it can no longer change")]
    IncidentClosed,
    #[msg("The incident still has pending custody transfers")]
    IncidentHasPendingTransfers,
    #[msg("Only the current custodian can start a transfer")]
    NotCustodian,
    #[msg("This evidence already has a pending transfer")]
    TransferAlreadyPending,
    #[msg("The recipient cannot be the current custodian")]
    RecipientIsSender,
    #[msg("The recipient must be an active member who can hold custody")]
    InvalidRecipient,
    #[msg("The transfer is not pending")]
    TransferNotPending,
    #[msg("Only the intended recipient can accept this transfer")]
    WrongRecipient,
    #[msg("The sender no longer holds this evidence")]
    SenderNotCurrentCustodian,
    #[msg("Only the allowed parties can reject or cancel this transfer")]
    NotAllowedToResolve,
    #[msg("This transfer is not the one linked to the evidence")]
    TransferMismatch,
    #[msg("A counter overflowed or underflowed")]
    CounterError,
    #[msg("This account belongs to a different organisation or incident")]
    WrongParent,
}
