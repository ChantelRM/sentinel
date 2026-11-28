# Sentinel backend (Rust)

Axum + Postgres. Source of truth for firearms, custody handovers, inspections, documents and the audit history. All data in the demo seed is fictional.

## Run locally
```bash
export DATABASE_URL=postgres://user:pass@localhost:5432/sentinel
export SESSION_JWT_SECRET=$(openssl rand -hex 32)
export BACKEND_SERVICE_TOKEN=$(openssl rand -hex 24)
export ALLOWED_ORIGIN=http://localhost:5173
cargo run          # migrates the database and loads the demo data into an empty one
```
`GET /health` should answer `{"status":"ok"}`.

## Tests
```bash
cargo test                                   # unit tests for the rules, no database needed
TEST_DATABASE_URL=postgres://... cargo test  # also runs the end-to-end test. It WIPES that database.
```
The end-to-end test checks organisation isolation, serial masking, the handover rules (only the recipient accepts, custody moves only then, one open handover per firearm), server-side hash verification, the read-only agent surface, and that audit tampering is detected.

## Seed data
`seed/seed.sql` is generated from the prototype's sample data so both share one source: `node backend/scripts/gen-seed.mjs` (from the repo root). Dates are relative to when the seed runs.

## Security model
- The user's role and organisation come from the database on every request, never from the token.
- Every query is filtered by organisation. Another company's records return 404.
- Serial numbers are masked for roles that may not see them, and always masked for the agent.
- `audit_events` is append-only (triggers block UPDATE, DELETE and TRUNCATE). Each event is chained to the previous one with SHA-256, and `GET /v1/audit/verify` re-computes the chain. Someone with raw superuser access could still disable the triggers. The chain is how that gets noticed.
- Agent routes (`/v1/agent/tools/{name}`) need a supervisor session AND the shared `x-service-token`. They expose 9 read-only tools and nothing that writes.
- Demo sign-in (`POST /v1/auth/demo`) is for the hackathon only. Set `DEMO_AUTH=false` to turn it off. A real deployment needs company SSO.
- Solana commitments are recorded as reported by the client. This build does not check signatures against a Solana node.

## API
Public: `GET /health`, `POST /v1/auth/demo`, `GET /v1/auth/demo-users` (demo only).
Signed in: `GET /v1/me`, `/v1/users`, `/v1/firearms[?status&q]`, `/v1/firearms/{id}`, `/v1/firearms/{id}/custody`, `/v1/handovers[?state]`, `/v1/inspections`, `/v1/inspections/status`, `/v1/documents/expiring[?days]`, `/v1/documents/missing`, `/v1/audit[?entity_type&firearm_id&q&limit]`, `/v1/audit/summary[?period]`, `/v1/audit/verify`, `/v1/discrepancies`.
Writes: `POST /v1/firearms`, `/v1/firearms/{id}/documents`, `/v1/handovers`, `/v1/handovers/{id}/accept|reject|cancel`, `/v1/inspections`, `/v1/documents/{id}/verify`, `/v1/documents/{id}/commitment`.
Agent (service token + supervisor): `GET /v1/agent/tools`, `POST /v1/agent/tools/{name}`.

Responses use snake_case JSON.
