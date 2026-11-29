import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, ScreenHeader } from './ui';
import { ask, type AgentReply, type Block, type ToolCall } from './agent';
import { openRef } from './bits';
import { clock, fmtDateTime, me, type Role } from './data';
import { decideProposalA } from './actions';
import { backendOn } from './api';
import { Loader } from './logos';
import { canDecide, propose, PROFILES, TOOL_SENTENCE, type Proposal } from './proposals';
import type { Nav } from './nav';

/**
 * One run = plan, investigate, propose, review, done.
 * The agent only reads records and proposes. A person approves or rejects each proposal, and only then is anything recorded.
 */
interface Run { id: number; userId: string; role: Role; task: string; started: Date; calls: ToolCall[]; reply?: AgentReply; proposals: Proposal[]; error?: string }
// Runs live here so they survive moving between screens.
let RUNS: Run[] = [];
let SEQ = 0;

const STEPS = ['Plan', 'Investigate', 'Propose', 'Review', 'Done'];
function stageOf(r: Run): number {
  if (r.error) return 1;
  if (!r.reply) return r.calls.length ? 1 : 0;
  if (r.reply.refused || r.proposals.length === 0) return 4;
  return r.proposals.every((p) => p.decision) ? 4 : 3;
}

function Stepper({ stage, failed }: { stage: number; failed: boolean }) {
  return (
    <ol className="stepper" aria-label="Run progress">
      {STEPS.map((s, i) => {
        const state = failed && i === stage ? 'fail' : i < stage || stage === 4 ? 'done' : i === stage ? 'now' : 'next';
        return (
          <li key={s} className={`step step-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <i className="step-dot">{state === 'done' ? <Icon name="check" size={12} /> : state === 'fail' ? <Icon name="alert" size={12} /> : i + 1}</i>
            <span>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Investigation({ calls, live }: { calls: ToolCall[]; live: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!calls.length) return live ? <div className="stage-row" role="status"><Loader size={16} />Planning which records to check…</div> : null;
  return (
    <ul className="inv" aria-label="What the agent did">
      {calls.map((c) => (
        <li key={c.id} className={`inv-row inv-${c.status}`}>
          <span className="inv-ico">{c.status === 'running' ? <Loader size={16} /> : <Icon name={c.status === 'error' ? 'alert' : 'check'} size={16} />}</span>
          <span className="inv-main">
            <b>{TOOL_SENTENCE[c.name] ?? c.name}</b>
            <small>{c.status === 'running' ? 'Reading…' : c.summary}<code className="mono"> · {c.name}</code></small>
            {open === c.id && <pre className="mono tool-json">{JSON.stringify({ args: c.args, result: c.result }, null, 1).slice(0, 1400)}</pre>}
          </span>
          {c.status !== 'running' && <button type="button" className="link-btn sm" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Hide' : 'Details'}</button>}
        </li>
      ))}
    </ul>
  );
}

function Blocks({ blocks, nav }: { blocks: Block[]; nav: Nav }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.t === 'h') return <h4 key={i} className="ag-h">{b.text}</h4>;
        if (b.t === 'p') return <p key={i} className="body">{b.text}</p>;
        if (b.t === 'note') return <div key={i} className={`note note-${b.tone === 'red' ? 'red' : b.tone === 'steel' ? 'steel' : 'amber'}`} role="status"><Icon name="info" size={17} /><span>{b.text}</span></div>;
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

function ProposalCard({ p, role, onDecide }: { p: Proposal; role: Role; onDecide: (d: 'approved' | 'rejected') => void }) {
  const allowed = canDecide(role, p.kind);
  return (
    <li className={`prop${p.decision ? ` prop-${p.decision}` : ''}`}>
      <div className="prop-top">
        <b>{p.title}</b>
        {p.decision ? <Chip tone={p.decision === 'approved' ? 'sage' : 'muted'} icon={p.decision === 'approved' ? 'check' : 'x'}>{p.decision === 'approved' ? 'Approved' : 'Rejected'}</Chip> : <Chip tone="amber" icon="clock">Needs your decision</Chip>}
      </div>
      <p className="prop-why">{p.why}</p>
      <small className="prop-meta"><Icon name="tool" size={12} /> Based on <code className="mono">{p.evidence}</code></small>
      <small className="prop-effect"><Icon name="info" size={12} /> {p.decision ? (p.decision === 'approved' ? 'Recorded in the audit trail.' : 'Rejected. The decision is recorded in the audit trail and nothing else changed.') : `If you approve: ${p.effect}`}</small>
      {p.error && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span>{p.error}</span></div>}
      {!p.decision && (
        <div className="prop-actions">
          <button type="button" className="btn btn-primary" disabled={p.busy || !allowed} aria-label={`Approve: ${p.title}`} onClick={() => onDecide('approved')}>{p.busy ? <Loader size={16} /> : <Icon name="check" size={18} />}Approve</button>
          <button type="button" className="btn btn-secondary" disabled={p.busy || !allowed} aria-label={`Reject: ${p.title}`} onClick={() => onDecide('rejected')}><Icon name="x" size={18} />Reject</button>
        </div>
      )}
      {!p.decision && !allowed && <small className="fine">Your role cannot decide this kind of proposal.</small>}
    </li>
  );
}

function RunCard({ run, nav, tick, first }: { run: Run; nav: Nav; tick: () => void; first: boolean }) {
  const stage = stageOf(run);
  const [showFind, setShowFind] = useState(first);
  const pending = run.proposals.filter((p) => !p.decision).length;
  const approved = run.proposals.filter((p) => p.decision === 'approved').length;
  const rejected = run.proposals.filter((p) => p.decision === 'rejected').length;

  const decide = async (p: Proposal, d: 'approved' | 'rejected') => {
    p.busy = true; p.error = undefined; tick();
    try { await decideProposalA({ id: p.id, kind: p.kind, firearmId: p.firearmId, title: p.title }, d); p.decision = d; p.decidedAt = clock(); }
    catch (e) { p.error = e instanceof Error ? e.message : 'That could not be recorded. Nothing was changed.'; }
    p.busy = false; tick();
  };

  return (
    <section className="run" aria-label={`Run: ${run.task}`}>
      <header className="run-h">
        <div><b>{run.task}</b><small>{fmtDateTime(run.started)}{run.reply?.source ? ` · ${run.reply.source === 'grok' ? 'Grok (xAI) chose the checks' : 'Built-in planner chose the checks'}` : ''}</small></div>
      </header>
      <Stepper stage={stage} failed={!!run.error} />

      <div className="run-sec" aria-live="polite">
        <h4 className="run-t"><Icon name="tool" size={14} />What the agent did</h4>
        <Investigation calls={run.calls} live={!run.reply && !run.error} />
        {!run.reply && !run.error && run.calls.length > 0 && <div className="stage-row" role="status"><Loader size={16} />Working out what it found…</div>}
        {run.error && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span><b>Could not finish.</b> {run.error}</span></div>}
      </div>

      {run.reply && (
        <div className="run-sec">
          <button type="button" className="run-toggle" aria-expanded={showFind} onClick={() => setShowFind(!showFind)}>
            <h4 className="run-t"><Icon name="doc" size={14} />Findings</h4><Icon name="chevD" size={16} className={`chev${showFind ? ' up' : ''}`} />
          </button>
          {showFind && <div className="run-find"><Blocks blocks={run.reply.blocks} nav={nav} /></div>}
        </div>
      )}

      {run.reply && !run.reply.refused && (
        <div className="run-sec">
          <h4 className="run-t"><Icon name="shieldCheck" size={14} />Proposed actions{run.proposals.length > 0 && <span className="cnt-badge">{run.proposals.length}</span>}</h4>
          {run.proposals.length === 0 ? <p className="fine">Nothing to propose. Everything the agent checked is in order, so no action is needed.</p> : (
            <>
              <p className="fine">The agent has not done any of these. Each one waits for you.</p>
              <ul className="props">{run.proposals.map((p) => <ProposalCard key={p.id} p={p} role={run.role} onDecide={(d) => void decide(p, d)} />)}</ul>
            </>
          )}
        </div>
      )}

      {run.reply && stage === 4 && (
        <div className="run-done" role="status">
          <Icon name="shieldCheck" size={18} />
          <span><b>{run.proposals.length ? 'Review complete' : 'Run complete'}.</b> {run.proposals.length ? `${approved} approved, ${rejected} rejected. Each decision is in the audit trail.` : 'No changes were made.'}</span>
          {run.proposals.length > 0 && <button type="button" className="link-btn sm" onClick={() => nav.goTab('audit')}>View audit</button>}
        </div>
      )}
      {run.reply && stage === 3 && <p className="fine run-wait" role="status">{pending} of {run.proposals.length} still waiting for your decision.</p>}
      {run.reply && !run.reply.refused && run.calls.length > 0 && <p className="fine">{run.reply.source === 'grok' ? 'Findings written by Grok (xAI) from the records above.' : 'Findings built only from the records above, read just now.'} Drafts need human review before use.</p>}
    </section>
  );
}

export function AgentScreen({ nav }: { nav: Nav }) {
  const [, setN] = useState(0);
  const tick = () => setN((n) => n + 1);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const user = me();
  const prof = PROFILES[user.role];
  const runs = RUNS.filter((r) => r.userId === user.id);
  useEffect(() => { document.title = 'Operations Agent · Sentinel'; }, []);

  const start = async (label: string, question: string) => {
    if (busy || !question.trim()) return;
    setBusy(true); setText('');
    const run: Run = { id: ++SEQ, userId: user.id, role: user.role, task: label, started: clock(), calls: [], proposals: [] };
    RUNS = [run, ...RUNS]; tick();
    try {
      const reply = await ask(question, (calls) => { run.calls = calls; tick(); });
      run.calls = reply.calls; run.reply = reply;
      run.proposals = reply.refused ? [] : propose(run.id, reply.calls, user.role);
    } catch (e) { run.error = e instanceof Error ? e.message : 'The agent could not finish. Nothing was changed.'; }
    setBusy(false); tick();
  };

  return (
    <div className="screen-wrap agent">
      <ScreenHeader title="Operations Agent" onBack={nav.wide ? undefined : () => nav.goTab('home')} right={<Chip tone="sage" icon="lock">You decide</Chip>} />
      <div className="screen pad agent-body">
        <div className="role-card">
          <div className="agent-id">
            <span className="agent-ico"><Icon name="spark" size={22} /></span>
            <div><b>{prof.title}</b><p>{prof.blurb}</p></div>
          </div>
          <dl className="scope">
            <div><dt>Signed in as</dt><dd>{user.name} · {user.role}</dd></div>
            <div><dt>Can see</dt><dd>{prof.scope}</dd></div>
          </dl>
          <div className="can-cols">
            <div><small className="cap">Can do</small><ul>{prof.can.map((c) => <li key={c}><Icon name="check" size={14} />{c}</li>)}</ul></div>
            <div><small className="cap">Can never do</small><ul className="never">{prof.cannot.map((c) => <li key={c}><Icon name="lock" size={14} />{c}</li>)}</ul></div>
          </div>
        </div>

        <h3 className="sec-h">Start a run</h3>
        <div className="task-grid">
          {prof.tasks.map((t) => (
            <button key={t.label} type="button" className="task-btn" disabled={busy} onClick={() => void start(t.label, t.question)}>
              <span className="task-ico"><Icon name={t.icon} size={20} /></span>
              <span><b>{t.label}</b><small>{t.desc}</small></span>
            </button>
          ))}
        </div>
        <form className="custom-task" onSubmit={(e) => { e.preventDefault(); void start(text.trim().slice(0, 60), text); }}>
          <label htmlFor="ag-in" className="sr-only">Describe a custom task</label>
          <input id="ag-in" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or describe a task, e.g. show the custody history of F-0012" disabled={busy} autoComplete="off" maxLength={300} />
          <Button type="submit" icon="send" disabled={busy || !text.trim()} full={false}>Run</Button>
        </form>

        {runs.length > 0 && <h3 className="sec-h">Runs</h3>}
        {runs.map((r, i) => <RunCard key={r.id} run={r} nav={nav} tick={tick} first={i === 0} />)}
        {!backendOn() && <p className="fine proto-note"><Icon name="info" size={14} /> Prototype: the checks are chosen in this browser. With the server connected, Grok (xAI) chooses them for supervisors, with the key kept on the server. Proposals, approvals and the audit trail work the same way.</p>}
      </div>
    </div>
  );
}
