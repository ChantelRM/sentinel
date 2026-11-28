// Talks to the Vercel agent function (/api/agent). Grok runs there, so no key is ever in the browser.
import type { AgentReply, Block, ToolCall } from './agent';
import type { ToolName } from './toolDefs';
import { authHeader } from './api';

export const planFallbackNote = 'Grok is not connected yet, so this answer came from the built-in prototype planner. It reads the same records through the same read-only tools.';

/** Turns the model's plain text into the blocks the screen renders. Headings, bullets and paragraphs only. */
export function textToBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let items: { text: string }[] = [];
  const flush = () => { if (items.length) { blocks.push({ t: 'items', items }); items = []; } };
  const clean = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const head = /^#{1,4}\s+(.*)$/.exec(line);
    const bullet = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (head) { flush(); blocks.push({ t: 'h', text: clean(head[1]) }); }
    else if (bullet) items.push({ text: clean(bullet[1]) });
    else { flush(); blocks.push({ t: 'p', text: clean(line) }); }
  }
  flush();
  return blocks;
}

interface Remote { answer: string; calls: { id: number; name: string; args: Record<string, unknown>; status: 'done' | 'error'; summary: string; result?: unknown }[] }

/** Returns null when the agent function is not set up (so the caller can fall back). Throws a readable error for real failures. */
export async function askGrok(question: string, history: { role: 'user' | 'assistant'; text: string }[], onUpdate: (c: ToolCall[]) => void): Promise<AgentReply | null> {
  let res: Response;
  try {
    res = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json', ...(authHeader() ? { authorization: authHeader() as string } : {}) }, body: JSON.stringify({ question, history: history.slice(-6) }) });
  } catch { throw new Error('Could not reach the agent. Check your connection. Nothing was changed.'); }
  const data = await res.json().catch(() => null);
  if (res.status === 404 || (res.status === 503 && data?.error === 'agent_not_configured')) return null;
  if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'The agent could not answer. Nothing was changed.');
  const r = data as Remote;
  const calls: ToolCall[] = r.calls.map((c) => ({ id: c.id, name: c.name as ToolName, args: c.args, status: c.status, summary: c.summary, result: c.result }));
  onUpdate(calls);
  return { calls, blocks: textToBlocks(r.answer), source: 'grok' };
}
