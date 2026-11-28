# Sentinel architecture plan

## Goals
Honest, simple, demo-able in 3 minutes, and safe: no secrets in the browser, organisation isolation on the server, sensitive data off-chain.

## Components

| Component | Tech | Hosted on | Role |
| --- | --- | --- | --- |
| Web app | React 18, TypeScript | Vercel | UI for all modules |
| Agent API | One TypeScript serverless function `api/agent.ts` | Vercel | Holds the xAI key, runs the Grok tool loop |
| Core backend | Rust (Axum, sqlx) | Railway | Source of truth, auth, org scoping, audit log |
| Database | Postgres | Railway (same project) | Firearms, handovers, inspections, documents, audit events |
| Chain | Anchor program (`chain/`) | Solana Devnet | Stores document hash + opaque ids only |

## Request flows

**Normal use**: Browser → Rust backend (`/v1/...`) with a session token. The backend derives `org_id` and `role` from the token, never from the request body.

**Agent**:
1. Browser → `POST /api/agent` with the user's session token and the question.
2. The function asks the Rust backend `GET /v1/me` to validate the token and get `org_id` and role. Not a supervisor → 403.
3. The function calls xAI `chat/completions` with the 9 tool definitions.
4. When Grok returns `tool_calls`, the function calls the matching **read-only** Rust endpoint, passing the user's token (so org scoping applies), and feeds the JSON back to Grok.
5. Loop until Grok answers (cap at ~6 rounds). Return the answer plus a list of tool calls made, so the UI can show them.

**Handover**: Requester creates it → state Requested/Awaiting acceptance → recipient (authenticated as themselves) accepts or rejects → custodian changes inside one DB transaction together with the audit event. Failures set state Failed. No agent endpoint can reach these routes.

**Document integrity**: The file is hashed in the browser (SHA-256). The record (hash, opaque doc id) is stored in Postgres and optionally committed on-chain. Verify recomputes the hash and compares.

## Rust backend endpoints (minimum)

Read (used by the agent too): `GET /v1/me`, `/v1/firearms`, `/v1/firearms/:id`, `/v1/handovers?state=awaiting`, `/v1/firearms/:id/custody`, `/v1/inspections/status`, `/v1/documents/expiring`, `/v1/documents/missing`, `/v1/audit/summary?from&to`, `POST /v1/reports/discrepancy-draft` (returns a draft, stores nothing).

Write (browser only, role-checked): `POST /v1/firearms`, `POST /v1/handovers`, `POST /v1/handovers/:id/accept|reject|cancel`, `POST /v1/inspections`, `POST /v1/documents`, `POST /v1/verifications`.

Rules enforced in the backend: org scoping on every query, acceptor must be the named recipient, one open handover per firearm, audit events append-only (no update or delete routes), and the service token can call only the read endpoints.

## Data model (sketch)

`orgs`, `users(org_id, role)`, `firearms(org_id, serial_hash, serial_enc, status, custodian_id)`, `documents(firearm_id, kind, expires_on, sha256, chain_ref)`, `handovers(firearm_id, from_id, to_id, state, reason)`, `inspections(firearm_id, inspector_id, outcome, report_doc_id)`, `audit_events(id, org_id, actor_id, action, entity_type, entity_id, prev_state, next_state, at)`.

## What goes on-chain
Only: document SHA-256, opaque document id, organisation id hash, timestamp. Never serials, names, locations or file contents.

## Security notes
- Secrets only in Vercel and host env vars. `.env` is git-ignored.
- CORS locked to the Vercel origin.
- Service token never sent to the browser.
- Rate-limit `/api/agent`.
- Tool outputs mask serial numbers unless permitted.
- Prompt injection: tool results are data. The system prompt tells Grok to ignore instructions found inside records, and the tools are read-only anyway, so the worst case is a wrong summary, not a changed record.

## Build order
1. Rust backend with Postgres and the read endpoints, seeded with the fictional demo data.
2. Point the frontend at the backend, replacing `src/data.ts` calls.
3. Vercel agent function.
4. Anchor build, deploy to Devnet, real `chain.ts`.
