# Sentinel

**Evidence. Accounted for.**

Sentinel is a firearm accountability and custody management platform for private security companies. It keeps a register of firearms, records custody handovers that only take effect when the recipient accepts, tracks inspections and documents, and writes a tamper-evident audit history. A read-only Operations Agent (Grok) helps supervisors find discrepancies. Solana is used to anchor document hashes, never personal or sensitive data.

> Sentinel is an administrative record-keeping tool. It does not certify legal compliance, does not track firearm locations, and never accuses anyone of misconduct. Discrepancies are flagged for human review.

Built for the Dev3pack Solana hackathon (AI agent track). Open source under the MIT licence.

## Status: what is real and what is simulated

| Area | Status |
| --- | --- |
| UI, themes (light/dark/system), accessibility, responsive layouts | Real |
| Firearm register, handovers, inspections, documents, audit history | Two modes. **Prototype mode** (default): in-memory sample data in `src/data.ts`, resets on reload. **Server mode**: set `SENTINEL_API_URL` at build time and every read and change goes to the Rust backend and Postgres |
| Handover rules (recipient must accept; custodian changes only then; agent can never approve) | Real, enforced in `src/data.ts` |
| SHA-256 document verification | Real, computed in the browser |
| Operations Agent | Tools and guardrails are real (in server mode they read the server's records). In server mode with `XAI_API_KEY` set, **Grok** chooses the tools through the Vercel function `api/agent.ts`. Without a key, a **keyword planner stand-in** runs in the browser and the screen says so. The Grok integration is described in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| Solana wallet, network, commitments | **Simulated** and labelled "(simulated)". No real transaction, signature or explorer link is ever shown |
| Anchor program (`chain/`) | Written, 16 host tests pass. Not yet built to BPF or run on a validator |
| Rust backend and Postgres (`backend/`) | Built and tested locally against Postgres 16. Not deployed yet. See [backend/README.md](backend/README.md) |

All data is fictional.

## Modules

1. **Firearm register**: add and search firearms. Serial numbers are masked unless the viewer is allowed to see them.
2. **Custody handovers**: Draft, Requested, Awaiting acceptance, Accepted, Rejected, Cancelled, Failed. Custody changes only after the recipient accepts.
3. **Inspections and documents**: flags overdue and incomplete inspections, missing documents and expiring documents.
4. **Audit history and integrity**: every event has an id, actor, action, related record, timestamp and previous/next state. Documents are hashed with SHA-256 and can be re-verified.
5. **Operations Agent**: read-only assistant for supervisors (see below).
6. **Solana status**: network, wallet, and an honest transaction lifecycle (Not submitted, Submitted, Confirmed, Failed).

## Operations Agent

**Agent used:** one agent, the *Sentinel Operations Agent*, powered by xAI Grok through function calling (`api/agent.ts`, `server/agent-core.ts`). There is no second agent. Keeping a single read-only agent keeps accountability simple: one set of tools, one set of rules.

**Who can use it:** Supervisors only.

### Responsibilities

- Summarise the state of the organisation's records (briefings).
- Find outstanding handovers, overdue or incomplete inspections, missing and expiring documents.
- Explain a firearm's custody history from the audit trail.
- Prepare an audit summary for a period.
- Draft a discrepancy report for a human to review.

### Tools (all read-only)

| Tool | Purpose |
| --- | --- |
| `get_firearm_records` | List firearms, optionally filtered |
| `get_firearm_details` | One firearm's record |
| `get_pending_handovers` | Handovers awaiting acceptance |
| `get_custody_history` | Custody chain for a firearm |
| `get_inspection_status` | Overdue, incomplete, never inspected |
| `get_expiring_documents` | Documents expired or expiring soon |
| `get_missing_documents` | Required documents not on file |
| `generate_audit_summary` | Counts and notable events for a period |
| `draft_discrepancy_report` | A draft for human review, not saved or sent |

### Guardrails

- **Read-only.** No tool can create, edit, approve, reject, cancel or delete anything. Requests like "approve this handover" are refused and the person is pointed to the handover screen.
- **Cannot approve handovers.** Only the recipient accepts a handover.
- **Organisation-scoped.** Every tool call is filtered to the signed-in user's organisation on the server. The model never chooses the organisation.
- **Role-gated.** Non-supervisors cannot call the agent.
- **Grounded.** Answers are built only from tool results. If a tool returns nothing, the agent says so instead of guessing.
- **Neutral wording.** Findings are "discrepancies for human review", never accusations of theft or misconduct.
- **No legal claims.** It never says a company is compliant or non-compliant with any law.
- **No secrets in the browser.** The xAI key lives only in a server function. The function also needs a shared service token to reach the agent routes on the backend, and refuses non-supervisors before the model is ever called.
- **Bounded.** At most 6 model rounds and 12 tool calls per question, short questions only, and a per-user rate limit.
- **Visible activity.** The UI shows each tool the agent called and what it returned.
- **Sensitive data minimised.** Serial numbers are masked in tool output unless the caller may view them.

## Architecture (summary)

Browser (React) → Vercel serverless `/api/agent` → xAI Grok (tool calls) → Rust backend (org-scoped, read-only endpoints) → Postgres. Hashes of documents are committed to Solana Devnet by the user's wallet via the Anchor program. Full detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Getting started (prototype)

Requirements: Node.js 18+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # single self-contained dist.html (prototype mode)
SENTINEL_API_URL=http://localhost:8080 npm run build   # server mode, see backend/README.md
npm run typecheck
```

Demo tips: open Profile → *Switch demo user*. Request a handover as the Supervisor, switch to the recipient, and accept it. The agent only works as a Supervisor.

## Wallet and Devnet faucet

1. Install a Solana wallet (Phantom, Solflare or Backpack) and switch it to **Devnet** in its settings.
2. Copy your address and request test SOL from the official faucet at https://faucet.solana.com (or `solana airdrop 2` with the CLI).
3. Devnet SOL has no value. Never use a mainnet wallet seed for demos.

## Deployment

Vercel hosts the website and the Grok agent function. Railway hosts the Rust backend and Postgres. Step-by-step: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Copy `.env.example` and fill in your own values. Never commit secrets.

## Known limitations

- Planner stand-in instead of live Grok (until the Vercel agent function is added).
- In-memory data in the prototype. Offline queue and persistence from the earlier evidence app are parked in `legacy-evidence/`.
- Chain activity is simulated. Anchor program is host-tested only.
- Not a compliance product and not legal advice.

## Licence

MIT, see [LICENSE](LICENSE).
