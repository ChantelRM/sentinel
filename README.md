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

**Agent used:** one agent, the *Sentinel Operations Agent*, with a separate **role profile** for each of the four roles. For supervisors, xAI Grok chooses the read-only checks through function calling (`api/agent.ts`, `server/agent-core.ts`). For other roles, and whenever Grok is not configured or fails, a built-in planner chooses the checks and the screen says so. There is no second model.

**A run has five steps: Plan, Investigate, Propose, Review, Done.**

1. **Investigate.** The agent reads records through read-only tools. The screen lists every check it made and what it returned.
2. **Propose.** Plain rules turn the tool results into proposed actions (request an inspection, remind a recipient, start a licence renewal, obtain a missing document, review a discrepancy). Each proposal names the evidence it came from.
3. **Review.** Nothing has happened yet. A person **approves or rejects each proposal**. Only then is anything recorded: the decision goes into the append-only audit trail (`POST /v1/agent/decisions`), and approving an inspection request also starts a Pending inspection record, but only for roles that may record inspections.
4. **Done.** The run shows how many were approved and rejected.

The agent cannot approve anything. The decision endpoint needs a normal signed-in session, and the server (not the model) decides which roles may decide which kinds of proposal.

### What each role's agent is for

| Role | Sees | Used for | Cannot do |
| --- | --- | --- | --- |
| Supervisor | Whole organisation | Daily briefing, chasing waiting handovers, overdue inspections, discrepancy review, audit summaries | Anything the agent proposes still needs their approval |
| Response Officer | Only the firearms they hold and their own handovers | Pre-shift readiness check, own handovers, own inspections and licences, requesting an inspection | See other officers' firearms, audit summaries, discrepancy reports |
| Armourer | Whole organisation, read-only | Missing paperwork, expiring licences, handovers in progress, requesting inspections | Audit summaries and discrepancy reports |
| Inspector | Whole organisation, read-only | Inspection worklist, expiring and missing documents, discrepancy review, audit summaries | See handover requests |

Tool access per role is enforced in code (`ROLE_TOOLS` in `src/agent.ts`), not by the model. Officer runs read only the records already visible to that officer.

### Responsibilities

- Summarise the state of the records a role may see (briefings).
- Find outstanding handovers, overdue or incomplete inspections, missing and expiring documents.
- Explain a firearm's custody history from the audit trail.
- Prepare an audit summary for a period, and draft a discrepancy report for a human to review.
- Propose next steps, and wait for a person to decide.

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

- **Read-only tools, human-approved actions.** No tool can create, edit, approve, reject, cancel or delete anything. Proposals are only suggestions until a person approves them. Requests like "approve this handover" are refused and the person is pointed to the handover screen.
- **Cannot approve handovers.** Only the recipient accepts a handover.
- **Organisation-scoped.** Every tool call is filtered to the signed-in user's organisation on the server. The model never chooses the organisation.
- **Role-scoped.** Each role has its own tool list and its own view of the records.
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
