// Vercel serverless function: POST /api/agent
import { agentStatus, runAgent } from '../server/agent-core';

interface Req { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown }
interface Res { status(code: number): Res; setHeader(k: string, v: string): void; json(b: unknown): void }

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ configured: agentStatus(process.env) });
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Use POST.' }); }
  const auth = Array.isArray(req.headers.authorization) ? req.headers.authorization[0] : req.headers.authorization;
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const out = await runAgent({ question: body.question, history: body.history }, auth, process.env);
  res.status(out.status).json(out.body);
}
