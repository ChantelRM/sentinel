# Deployment: Railway (backend and database) and Vercel (website and Grok agent)

You need accounts on: GitHub, Railway, Vercel, and xAI (console.x.ai).

## Step 0. Prepare the repo
1. Check for secrets: `git grep -nE "xai-[A-Za-z0-9]{20,}|BEGIN (RSA )?PRIVATE KEY" -- . ':!docs'` must print nothing.
2. Push the repo to a public GitHub repository. `.env` is git-ignored, `.env.example` is committed.

## Step 1. Railway: Postgres and the Rust backend
1. Make two secrets on your computer and keep them: `openssl rand -hex 32` (session secret) and `openssl rand -hex 24` (service token).
2. railway.app → New Project → **Provision PostgreSQL**.
3. In the same project: New → **GitHub Repo** → pick this repo. In the service's Settings set **Root Directory** to `backend`. Railway finds `backend/Dockerfile` and builds it.
4. Service → Variables:
   - `DATABASE_URL` → add a reference to the Postgres service's `DATABASE_URL`.
   - `SESSION_JWT_SECRET` → the 64-character secret.
   - `BACKEND_SERVICE_TOKEN` → the 48-character token (you need the same value in Vercel).
   - `DEMO_AUTH` → `true` and `SEED_DEMO` → `true` (demo only).
   - `ALLOWED_ORIGIN` → leave empty for now.
5. Settings → Networking → **Generate Domain**. Copy the URL.
6. Open `https://<your-domain>/health`. It should show `{"status":"ok"}`. The first start creates the tables and loads the fictional demo data.

## Step 2. Vercel: website
1. vercel.com → Add New → Project → import the GitHub repo.
2. The repo's `vercel.json` already sets the build command (`npm run build`) and output folder (`public`). Leave the framework as "Other".
3. Settings → Environment Variables (all environments):
   - `SENTINEL_API_URL` → the Railway URL from Step 1.5, with no trailing slash. The website reads it **at build time**, so after changing it you must redeploy.
   - `RUST_BACKEND_URL` → the same Railway URL (used by the agent function later).
   - `BACKEND_SERVICE_TOKEN` → same value as Railway.
   - `XAI_API_KEY` and `XAI_MODEL` → see Step 3.
4. Deploy and copy the Vercel URL.
5. Back in Railway, set `ALLOWED_ORIGIN` to the Vercel URL (no trailing slash) and let the service redeploy.
6. Open the Vercel URL, sign in as a demo user. The sign-in note should say "Connected to the Sentinel server". If it shows a red error, check `SENTINEL_API_URL`, `ALLOWED_ORIGIN`, and that `<railway-url>/health` works.

## Step 3. Grok agent (already in the repo)
The agent function is `api/agent.ts` (logic in `server/agent-core.ts`). Vercel deploys it automatically with the website. It only needs three variables.
1. console.x.ai → create an API key, and pick a Grok model that supports tool calling.
2. In Vercel add `XAI_API_KEY`, `XAI_MODEL` (the model id exactly as the xAI console shows it), and check `RUST_BACKEND_URL` and `BACKEND_SERVICE_TOKEN` from Step 2 are set. `BACKEND_SERVICE_TOKEN` must equal the Railway value.
3. Redeploy. Open the Operations Agent as Supervisor Mokoena and ask for a briefing. The answer footer should read "Answered by Grok (xAI)".
4. Until those variables exist the agent says "Grok is not connected yet" and uses the built-in prototype planner, so nothing breaks.

How it stays safe: the function checks with the backend that you are a signed-in supervisor, asks Grok which of the 9 read-only tools to use, runs them on the backend with your own session (so another company's records stay invisible), and lets Grok write the answer from those results only. The xAI key lives only in Vercel. Nothing the agent can reach writes data.

Try it without a key: `npm run test:agent` runs the function against a fake model and a fake backend.

## Step 4. Test
- A briefing makes several tool calls.
- "Approve the handover for F-0012" is refused.
- Asking about F-0101 (other organisation) returns not found.
- A non-supervisor gets 403.
- Browser dev tools (Network tab) show no xAI key anywhere.

## Step 5. Solana Devnet (later)
`anchor build`, `anchor test`, `anchor deploy --provider.cluster devnet`, set `SENTINEL_PROGRAM_ID`, then replace the simulated mock in `src/chain.ts`.
