# Sentinel on-chain program (Anchor)

Stores only **hashes and identifiers**: files, names, locations and narratives stay off-chain.

## What it enforces
- Organisations with member roles (Reporter, Custodian, Investigator, Supervisor). A wallet is not permission; the signer must hold an active `Member` account.
- Incidents (a commitment hash), evidence (SHA-256 hash, one custodian), custody transfers.
- Custody changes **only** when the named recipient accepts. Sender or supervisor can cancel; recipient or supervisor can reject.
- Closing an incident (supervisor only, no pending transfers) freezes it.
- Identifiers are fixed 16-byte ids (e.g. a UUID). PDAs: organisation → member / incident → evidence → transfer.

All rules are plain functions in `programs/sentinel/src/logic.rs`.

## Status (be honest)
| Check | State |
|---|---|
| `cargo test --lib` (16 rule tests) | passes |
| IDL generation on host (`--features idl-build`) | works |
| `anchor build` (BPF), validator, `tests/sentinel.ts` | **not run yet**, needs the Solana toolchain |
| Devnet deploy | not done; program id in `lib.rs` is a placeholder |

## Workflow
```
cd chain
yarn install
anchor build
anchor keys sync     # puts the real program id into lib.rs and Anchor.toml
anchor test          # starts a local validator and runs tests/sentinel.ts
anchor deploy --provider.cluster devnet
```
