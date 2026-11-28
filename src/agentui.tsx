import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, ScreenHeader } from './ui';
import { agentAllowed, ask, SUGGESTIONS, type AgentReply, type Block, type ToolCall } from './agent';
import { openRef } from './bits';
import { me } from './data';
import { switchTo } from './actions';
import { backendOn } from './api';
import { Loader } from './logos';
import type { Nav } from './nav';

interface Turn { id: number; q: string; calls: ToolCall[]; reply?: AgentReply; error?: string }
// The conversation lives here so it survives moving between screens.
let TURNS: Turn[] = [];
let SEQ = 0;

function ToolActivity({ calls, live }: { calls: ToolCall[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (!calls.length) return null;
  return (
    <div className="tools">
      <button className="tools-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="tool" size={14} />{live ? 'Reading your records…' : `Read ${calls.length} source${calls.length === 1 ? '' : 's'}`}<Icon name="chevD" size={14} className={`chev${open ? ' up' : ''}`} />
      </button>
      <ul className="tool-list">
        {calls.map((c) => (
          <li key={c.id} className={`tool tool-${c.status}`}>
            {c.status === 'running' ? <Loader size={14} /> : <Icon name={c.status === 'error' ? 'alert' : 'check'} size={14} />}
            <code className="mono">{c.name}</code><span>{c.status === 'running' ? 'running' : c.summary}</span>
            {open && <pre className="mono tool-json">{JSON.stringify({ args: c.args, result: c.result }, null, 1).slice(0, 1400)}</pre>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Blocks({ blocks, nav }: { blocks: Block[]; nav: Nav }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.t === 'h') return <h4 key={i} className="ag-h">{b.text}</h4>;
        if (b.t === 'p') return <p key={i} className="body">{b.text}</p>;
        if (b.t === 'note') return <div key={i} className={`note note-${b.tone === 'red' ? 'red' : 'amber'}`} role="status"><Icon name="info" size={17} /><span>{b.text}</span></div>;
        return (
          <div key={i} className="list ag-list">
            {b.items.map((it, n) => {
              const inner = (<><i className={`dot dot-${it.tone ?? 'steel'}`} aria-hidden="true" /><span className="act-main"><b>{it.text}</b>{it.sub && <small>{it.sub}</small>}</span>{it.ref && <Icon name="chevR" size={16} />}</>);
              return it.ref ? <button key={n} className="act-row" onClick={() => openRef(nav, it.ref!)}>{inner}</button> : <div key={n} className="act-row">{inner}</div>;
            })}
          </div>
        );
      })}
    </>
  );
}

export function AgentScreen({ nav }: { nav: Nav }) {
  const [, tick] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const allowed = agentAllowed();
  const user = me();
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); });

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText(''); setBusy(true);
    const t: Turn = { id: ++SEQ, q: question, calls: [] };
    TURNS = [...TURNS, t]; tick((n) => n + 1);
    try {
      const history = TURNS.slice(0, -1).filter((x) => x.reply).slice(-3).flatMap((x) => [{ role: 'user' as const, text: x.q }, { role: 'assistant' as const, text: x.reply!.blocks.map((b) => (b.t === 'items' ? b.items.map((i) => i.text).join('; ') : b.text)).join(' ') }]);
      t.reply = await ask(question, (calls) => { t.calls = calls; tick((n) => n + 1); }, history);
      t.calls = t.reply.calls;
    } catch (e) { t.error = e instanceof Error ? e.message : 'The agent could not answer. Nothing was changed.'; }
    setBusy(false); tick((n) => n + 1);
  };

  return (
    <div className="screen-wrap agent">
      <ScreenHeader title="Operations Agent" onBack={nav.wide ? undefined : () => nav.goTab('home')} right={<Chip tone="sage" icon="lock">Read-only</Chip>} />
      <div className="screen pad agent-body">
        <div className="agent-id">
          <span className="agent-ico"><Icon name="spark" size={22} /></span>
          <div><b>Sentinel Operations Agent</b><p>Helps supervisors retrieve records, find outstanding actions, flag discrepancies for review and prepare reports. It reads your organisation's live records and cannot change them.</p></div>
        </div>

        {!allowed ? (
          <div className="note note-amber"><Icon name="lock" size={17} /><span><b>Supervisors only.</b> You are signed in as {user.name} ({user.role}). The backend refuses agent access for this role.</span></div>
        ) : TURNS.length === 0 && (
          <>
            <small className="cap">Try asking</small>
            <div className="sugg">{SUGGESTIONS.map((s) => <button key={s} className="sugg-btn" onClick={() => void send(s)} disabled={busy}><Icon name="spark" size={14} />{s}</button>)}</div>
          </>
        )}
        {!allowed && <Button icon="user" onClick={() => switchTo(nav, 'mokoena')}>Demo: continue as Supervisor Mokoena</Button>}

        {TURNS.map((t, i) => (
          <div key={t.id} className="turn">
            <div className="bubble-q">{t.q}</div>
            <div className="bubble-a" aria-live="polite">
              <ToolActivity calls={t.calls} live={!t.reply && !t.error} />
              {!t.reply && !t.error && <div className="stage-row" role="status"><Loader size={16} />Preparing the answer…</div>}
              {t.error && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span><b>Could not answer.</b> {t.error}</span></div>}
              {t.reply && <Blocks blocks={t.reply.blocks} nav={nav} />}
              {t.reply && !t.reply.refused && t.reply.calls.length > 0 && <p className="fine">{t.reply.source === 'grok' ? 'Answered by Grok (xAI) using only the records above. Drafts need human review before use.' : 'Built only from the records above, read just now. Drafts need human review before use.'}</p>}
              {i === TURNS.length - 1 && t.reply && <div className="sugg inline">{SUGGESTIONS.filter((s) => s !== t.q).slice(0, 3).map((s) => <button key={s} className="sugg-btn" onClick={() => void send(s)} disabled={busy}>{s}</button>)}</div>}
            </div>
          </div>
        ))}
        <div ref={endRef} />
        {!backendOn() && <p className="fine proto-note"><Icon name="info" size={14} /> Prototype: tool selection runs in this browser. In production, Grok (xAI) chooses the tools on a server, with the API key never in the app, and the tools call the Rust backend. The tools and records are the same ones used here.</p>}
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <label htmlFor="ag-in" className="sr-only">Ask the Operations Agent</label>
        <input id="ag-in" value={text} onChange={(e) => setText(e.target.value)} placeholder={allowed ? 'Ask about handovers, inspections, records…' : 'Supervisors only'} disabled={!allowed || busy} autoComplete="off" />
        <button type="submit" className="send" aria-label="Send" disabled={!allowed || busy || !text.trim()}><Icon name="send" size={20} /></button>
      </form>
    </div>
  );
}
