import { useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import {
  Avatar, Button, Chip, Empty, IconButton, RegChip, Row, ScreenHeader, SeverityChip, StatusChip, Switch, copyText, sevTone, sourceMeta,
} from './ui';
import {
  ME, PEOPLE, INCIDENTS, EVIDENCE, TRANSFERS, allActivity, allAttention, attentionFor, buildTimeline, evidenceFor, fmtAgo, fmtDate, fmtDateTime,
  fmtShort, fmtTime, getIncident, hasPending, evHash, isActive, isClosedGroup, kindLabel, pendingTransfersFor, personName, shortHash,
  transfersFor, incomingTransfers, pendingTransferForEvidence, transferBlockReason, type Evidence, type EvidenceKind, type Incident, type Tone,
} from './data';
import { OPS, describe, summary } from './queue';
import type { IncTab, ListFilter, Nav, StatusFilter, Tab } from './nav';
import { Logo, Loader, AppIcon } from './logos';
import { HomeWave } from './wave';
import { useWaveField } from './splash';

/* ------------------------------------------------------------------ Welcome */

const SLIDES = [
  { h: 'Evidence. Accounted for.', p: 'Secure incident records. Verified custody. Trusted handovers.' },
  { h: 'Originals stay private.', p: 'Only a fingerprint of each file is recorded for later checks. The file itself stays with your organisation.' },
  { h: 'Works without signal.', p: 'Capture and save on your device. Sentinel syncs when you are back online and tells you what is still waiting.' },
];

export function Welcome({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  const [i, setI] = useState(0);
  const x0 = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const markRef = useRef<HTMLSpanElement>(null);
  useWaveField(rootRef, canvasRef, markRef);
  const go = (n: number) => setI(Math.max(0, Math.min(SLIDES.length - 1, n)));
  return (
    <div className="welcome" ref={rootRef}
      onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (x0.current === null) return;
        const dx = e.changedTouches[0].clientX - x0.current;
        if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1));
        x0.current = null;
      }}>
      <canvas ref={canvasRef} className="field-canvas" aria-hidden="true" />
      <div className="welcome-mid">
        <span className="welcome-mark" ref={markRef}><Logo size={76} /></span>
        <div className="wordmark">SENTINEL</div>
        <div className="wordmark-sub">INCIDENT INTEGRITY SYSTEM</div>
      </div>
      <div className="welcome-bottom">
        <h2 key={i} className="slide-h">{SLIDES[i].h}</h2>
        <p key={`p${i}`} className="slide-p">{SLIDES[i].p}</p>
        <div className="dots" role="tablist" aria-label="Introduction slides">
          {SLIDES.map((_, n) => (
            <button key={n} role="tab" aria-selected={n === i} aria-label={`Slide ${n + 1}`} className={n === i ? 'on' : ''} onClick={() => go(n)} />
          ))}
        </div>
        <Button onClick={onStart} icon="arrowR">Get Started</Button>
        <button className="link-btn" onClick={onSignIn}>Sign In</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Sign in */

export function SignIn({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [email, setEmail] = useState('naledi@metrosecurity.co.za');
  const [pw, setPw] = useState('prototype');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<{ email?: string; pw?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = () => {
    const e: { email?: string; pw?: string } = {};
    if (!email.trim()) e.email = 'Enter your work email.';
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'That does not look like an email address.';
    if (!pw) e.pw = 'Enter your password.';
    setErr(e);
    if (e.email || e.pw) return;
    setBusy(true);
    setTimeout(onDone, 700);
  };

  return (
    <div className="screen-wrap">
      <ScreenHeader title="Sign in to Sentinel" onBack={onBack} sub="Access your secure incident workspace." />
      <form className="screen pad" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <div className="note note-amber">
          <Icon name="info" size={17} />
          <span><b>Prototype sign-in.</b> Simulated. Any valid-looking email and a password will work. This is not real authentication.</span>
        </div>
        <label className="field" htmlFor="si-email">
          <span>Work email</span>
          <input id="si-email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!err.email} />
          {err.email && <em className="err">{err.email}</em>}
        </label>
        <label className="field" htmlFor="si-pw">
          <span>Password</span>
          <div className="input-wrap">
            <input id="si-pw" type={show ? 'text' : 'password'} autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!err.pw} />
            <button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={19} />
            </button>
          </div>
          {err.pw && <em className="err">{err.pw}</em>}
        </label>
        <div style={{ height: 8 }} />
        <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</Button>
        <p className="fine center">Connecting a Solana wallet is a separate step, available from Profile. A wallet is not a login.</p>
      </form>
    </div>
  );
}

/* --------------------------------------------------------------------- Home */

const TAGS: Record<string, { label: string; icon: IconName }> = {
  red: { label: 'Urgent', icon: 'alert' },
  amber: { label: 'Action needed', icon: 'clock' },
  steel: { label: 'Update', icon: 'info' },
  sage: { label: 'Done', icon: 'check' },
};

export function Home({ nav, openList, onSync }: { nav: Nav; openList: (s: StatusFilter) => void; onSync: () => void }) {
  const attention = allAttention();
  const activity = allActivity().slice(0, 5);
  const sum = summary();

  return (
    <div className="screen-wrap">
      <header className="hdr home-hdr">
        <div className="hdr-row">
          <Logo size={30} />
          <div className="brand"><b>SENTINEL</b><small>Incident Integrity System</small></div>
          <div className="hdr-right">
            <button className={`conn${nav.online ? '' : ' off'}`} aria-label={nav.online ? 'Online. Tap to simulate offline mode' : 'Offline. Tap to go back online'} onClick={() => nav.setOnline(!nav.online)}>
              <Icon name={nav.online ? 'wifi' : 'wifiOff'} size={14} />{nav.online ? 'Online' : 'Offline'}
            </button>
            <IconButton icon="bell" label="Needs attention" badge={attention.length} onClick={() => nav.openSheet({ k: 'notif' })} />
            <IconButton icon="access" label="Accessibility settings" onClick={nav.openAccessibility} />
          </div>
        </div>
      </header>
      <div className="screen pad home">
        <HomeWave />
        <div className="greet">
          <small>Good morning,</small>
          <h1>Officer Naledi</h1>
          <p>Command Unit · JHB<span aria-hidden="true"> · </span><span className="org">Metro Security Services</span></p>
          <Chip tone="steel" icon="shield">Custodian</Chip>
        </div>

        {(!nav.online || sum.attention > 0) && (
          <button className={`queue-card${nav.online ? ' bad' : ''}`} onClick={() => nav.openSheet({ k: 'queue' })}>
            <Icon name={nav.online ? 'alert' : 'wifiOff'} size={20} />
            <span>
              <b>{nav.online ? 'Sync needs attention' : 'Working offline'}</b>
              <small>{nav.online ? `${sum.attention} item${sum.attention > 1 ? 's' : ''} to review${sum.held ? `, ${sum.held} waiting behind ${sum.attention > 1 ? 'them' : 'it'}` : ''}. Tap to see what to do.` : sum.open ? `${sum.open} item${sum.open > 1 ? 's' : ''} saved here, waiting to sync` : 'Nothing waiting. New changes are saved here.'}</small>
            </span>
            <Icon name="chevR" size={18} />
          </button>
        )}

        <div className="ws-actions" role="group" aria-label="Quick actions">
          <button onClick={() => nav.openCreate()}><span><Icon name="plus" size={28} /></span>New incident</button>
          <button onClick={() => nav.openAddEvidence()}><span><Icon name="image" size={28} /></span>Add evidence</button>
          <button onClick={() => nav.goTab('verify')}><span><Icon name="shieldCheck" size={28} /></span>Verify</button>
          <button onClick={() => nav.openTransfers(incomingTransfers().length ? 'incoming' : 'outgoing')}><span><Icon name="transfer" size={28} /></span><span className="lbl">Transfers{incomingTransfers().length > 0 && <span className="cnt-badge" aria-label={`${incomingTransfers().length} waiting for you`}>{incomingTransfers().length}</span>}</span></button>
        </div>

        {attention.length > 0 && (
          <section aria-labelledby="h-attn">
            <div className="sec-head">
              <h3 id="h-attn">Needs your attention <span className="cnt-badge">{attention.length}</span></h3>
              <button className="link-btn sm" onClick={() => openList('attention')}>View all</button>
            </div>
            <div className="list attn">
              {attention.slice(0, 3).map((a) => {
                const t = TAGS[a.tone] ?? TAGS.steel;
                return (
                  <button key={a.incidentId + a.text} className="act-row" onClick={() => a.text.includes('waiting for your acceptance') ? nav.openTransfers('incoming') : nav.openIncident(a.incidentId, a.text.includes('transfer') ? 'overview' : 'evidence')}>
                    <i className={`dot dot-${a.tone}`} aria-hidden="true" />
                    <span className="act-main"><b>{a.incidentId}<span className={`act-tag t-${a.tone}`}><Icon name={t.icon} size={12} />{t.label}</span></b><small>{a.text}</small></span>
                    <time>{fmtAgo(a.at)}</time>
                    <Icon name="chevR" size={16} />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section aria-labelledby="h-act">
          <div className="sec-head">
            <h3 id="h-act">Recent activity</h3>
            <button className="link-btn sm" onClick={() => nav.openSheet({ k: 'activity' })}>View all</button>
          </div>
          <div className="list rail">
            {activity.map((e) => (
              <button key={e.id} className="act-row" onClick={() => nav.openIncident(e.incidentId, 'timeline')}>
                <i className={`dot dot-${e.tone}`} aria-hidden="true" />
                <span className="act-main"><b>{e.evidenceId ?? e.incidentId}</b><small>{e.title}</small></span>
                <time>{fmtAgo(e.at)}</time>
              </button>
            ))}
          </div>
        </section>
        <button className="fine-btn" onClick={onSync}>Sync status</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Incidents */

export function matchesFilter(i: Incident, f: ListFilter): boolean {
  if (f.status === 'active' && !isActive(i)) return false;
  if (f.status === 'closed' && !isClosedGroup(i)) return false;
  if (f.status === 'pending' && !hasPending(i)) return false;
  if (f.status === 'attention' && attentionFor(i).length === 0) return false;
  if (f.severities.length && !f.severities.includes(i.severity)) return false;
  if (f.types.length && !f.types.includes(i.type)) return false;
  const q = f.query.trim().toLowerCase();
  if (q && !`${i.id} ${i.title} ${i.type} ${i.location}`.toLowerCase().includes(q)) return false;
  return true;
}

function IncidentCard({ i, onOpen, selected }: { i: Incident; onOpen: () => void; selected?: boolean }) {
  const pend = pendingTransfersFor(i.id).length;
  const att = attentionFor(i).length;
  return (
    <button className={`inc-card sev-${sevTone[i.severity]}${selected ? ' sel' : ''}`} aria-current={selected ? 'true' : undefined} onClick={onOpen}>
      <div className="inc-top">
        <span className="mono id">{i.id}</span>
        <StatusChip status={i.status} />
      </div>
      <b className="inc-title">{i.title}</b>
      <span className="inc-meta">{i.type} · {i.location.split(',')[0]}</span>
      <div className="inc-foot">
        <time>{fmtShort(i.createdAt)}</time>
        <span className="inc-flags">
          {i.localSync === 'saved-local' && <Chip tone="steel" icon="device">On device</Chip>}
          {i.localSync === 'syncing' && <Chip tone="steel" icon="refresh">Syncing</Chip>}
          {i.localSync === 'failed' && <Chip tone="red" icon="alert">Sync failed</Chip>}
          {i.localSync === 'conflict' && <Chip tone="amber" icon="alert">Conflict</Chip>}
          {pend > 0 && <Chip tone="amber" icon="transfer">{pend} transfer</Chip>}
          {att > 0 && pend === 0 && !i.localSync && <Chip tone="amber" icon="alert">Attention</Chip>}
          <SeverityChip severity={i.severity} />
        </span>
      </div>
    </button>
  );
}

const FILTERS: { k: StatusFilter; label: string }[] = [
  { k: 'all', label: 'All' }, { k: 'active', label: 'Active' }, { k: 'pending', label: 'Pending' },
  { k: 'closed', label: 'Closed' }, { k: 'attention', label: 'Attention' },
];

export function Incidents({ nav, filter, setFilter, draftTitle, discardDraft, selectedId }: { nav: Nav; filter: ListFilter; setFilter: (f: ListFilter) => void; draftTitle: string | null; discardDraft: () => void; selectedId?: string }) {
  const rows = INCIDENTS.filter((i) => matchesFilter(i, filter));
  const countFor = (k: StatusFilter) => INCIDENTS.filter((i) => matchesFilter(i, { ...filter, status: k })).length;
  const extra = filter.severities.length + filter.types.length;
  const reset = () => setFilter({ status: 'all', severities: [], types: [], query: '' });

  return (
    <div className="screen-wrap">
      <ScreenHeader title="Incidents" right={<IconButton icon="sliders" label="Filter by severity and type" onClick={() => nav.openSheet({ k: 'filter' })} badge={extra || undefined} />} />
      <div className="search-row">
        <label className="search" htmlFor="inc-search">
          <Icon name="search" size={18} />
          <input id="inc-search" type="search" placeholder="Search by ID, location or type" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} />
          {filter.query && <button className="icon-btn sm" aria-label="Clear search" onClick={() => setFilter({ ...filter, query: '' })}><Icon name="x" size={16} /></button>}
        </label>
      </div>
      <div className="chips-row" role="tablist" aria-label="Status filter">
        {FILTERS.map((f) => (
          <button key={f.k} role="tab" aria-selected={filter.status === f.k} className={`fchip${filter.status === f.k ? ' on' : ''}`} onClick={() => setFilter({ ...filter, status: f.k })}>
            {f.label}<small>{countFor(f.k)}</small>
          </button>
        ))}
      </div>
      <div className="screen pad list-pad">
        {draftTitle !== null && (
          <div className="draft-card">
            <Icon name="doc" size={20} />
            <span><b>Draft in progress</b><small>{draftTitle || 'Untitled incident'}</small></span>
            <button className="link-btn sm" onClick={() => nav.openCreate()}>Continue</button>
            <button className="icon-btn sm" aria-label="Discard draft" onClick={discardDraft}><Icon name="x" size={16} /></button>
          </div>
        )}
        {rows.length === 0 ? (
          <div>
            <Empty icon="search" title="No incidents match" text="Try a different search or clear the filters to see every incident." />
            <Button variant="secondary" onClick={reset}>Clear filters</Button>
          </div>
        ) : (
          <>
            <p className="count">{rows.length} of {INCIDENTS.length} incidents</p>
            <div className="cards">{rows.map((i) => <IncidentCard key={i.id} i={i} selected={i.id === selectedId} onOpen={() => nav.openIncident(i.id)} />)}</div>
          </>
        )}
      </div>
      <button className="fab" aria-label="Create incident" onClick={() => nav.openCreate()}>
        <Icon name="plus" size={24} />
      </button>
    </div>
  );
}

/* ---------------------------------------------------------- Incident detail */

function KindIcon({ kind }: { kind: EvidenceKind }) {
  const n: IconName = kind === 'Video' ? 'video' : kind === 'Audio' ? 'mic' : kind === 'Photograph' ? 'image' : 'doc';
  return <span className="kind-ico"><Icon name={n} size={20} /></span>;
}

export function IncidentDetail({ id, tab, setTab, onBack, nav, embedded }: { id: string; tab: IncTab; setTab: (t: IncTab) => void; onBack: () => void; nav: Nav; /** Shown beside the list, so there is nothing to go back to. */ embedded?: boolean }) {
  const inc = getIncident(id);
  if (!inc) return <div className="screen-wrap"><ScreenHeader title="Incident" onBack={onBack} /><Empty icon="alert" title="Incident not found" text="This record is not in the prototype data." /></div>;
  const ev = evidenceFor(inc.id);
  const pend = pendingTransfersFor(inc.id);
  const tabs: { k: IncTab; label: string }[] = [
    { k: 'overview', label: 'Overview' }, { k: 'evidence', label: `Evidence (${ev.length})` }, { k: 'timeline', label: 'Timeline' },
  ];

  return (
    <div className="screen-wrap">
      <ScreenHeader title={inc.id} onBack={embedded ? undefined : onBack} right={<StatusChip status={inc.status} />} />
      <div className="detail-title">
        <h2>{inc.title}</h2>
        <p>{inc.type} · <SeverityChip severity={inc.severity} /></p>
      </div>
      <div className="tabs" role="tablist">
        {tabs.map((t) => <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>{t.label}</button>)}
      </div>
      <div className="screen pad">
        {tab === 'overview' && <Overview inc={inc} nav={nav} pendCount={pend.length} />}
        {tab === 'evidence' && <EvidenceTab inc={inc} nav={nav} />}
        {tab === 'timeline' && <TimelineTab incidentId={inc.id} />}
      </div>
    </div>
  );
}

function Fact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <div className="fact"><Icon name={icon} size={17} /><span>{children}</span></div>;
}

function Overview({ inc, nav, pendCount }: { inc: Incident; nav: Nav; pendCount: number }) {
  const ev = evidenceFor(inc.id);
  const registered = ev.filter((e) => e.registration === 'registered').length;
  const custodians = [...new Set(ev.map((e) => e.custodianId))];
  const pend = pendingTransfersFor(inc.id);
  return (
    <>
      <div className="card facts">
        <Fact icon="pin">{inc.location}</Fact>
        <Fact icon="calendar">Occurred {fmtDateTime(inc.occurredAt)}</Fact>
        <Fact icon="user">Reported by {personName(inc.reporterId)}</Fact>
        {inc.closedAt && <Fact icon="lock">Closed {fmtDateTime(inc.closedAt)} by {personName(inc.closedBy!)}</Fact>}
      </div>
      <div className="card">
        <h4>Summary</h4>
        <p className="body">{inc.description}</p>
      </div>
      <div className="card">
        <h4>Current custody</h4>
        {ev.length === 0 ? <p className="body muted">No evidence has been added to this incident.</p> : (
          <div className="list tight">
            {custodians.map((c) => (
              <div key={c} className="cust">
                <Avatar initials={PEOPLE[c].initials} size={36} />
                <span><b>{PEOPLE[c].name}</b><small>{PEOPLE[c].unit}</small></span>
                <Chip tone="steel">{ev.filter((e) => e.custodianId === c).map((e) => e.id).join(', ')}</Chip>
              </div>
            ))}
          </div>
        )}
        {pendCount > 0 && (
          <div className="pend">
            {pend.map((x) => (
              <div key={x.id} className="pend-row">
                <Chip tone="amber" icon="transfer">Pending acceptance</Chip>
                <p><b>{x.evidenceId}</b> is still held by <b>{personName(x.fromId)}</b>. Intended recipient: <b>{personName(x.toId)}</b>{x.toId === ME ? ' (you)' : ''}.</p>
                <small>Requested {fmtShort(x.requestedAt)}. Custody changes only when the recipient accepts.</small>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="card">
        <h4>Records</h4>
        <div className="kv"><span>Evidence files</span><b>{ev.length}</b></div>
        <div className="kv"><span>Registered (simulated)</span><b>{registered} of {ev.length}</b></div>
        {inc.localSync && <div className="kv"><span>Server sync</span><b>{{ synced: 'Synced (simulated)', syncing: 'Syncing (simulated)', failed: 'Failed. Not on the server', conflict: 'Conflict. Needs a decision', 'saved-local': 'Saved on this device' }[inc.localSync]}</b></div>}
        {inc.renumberedFrom && <div className="kv"><span>Number</span><b className="wrap">Was {inc.renumberedFrom}</b></div>}
        {(inc.localSync === 'failed' || inc.localSync === 'conflict') && <Button variant="secondary" icon="refresh" onClick={() => nav.openSheet({ k: 'queue' })}>Open sync status</Button>}
        <div className="kv"><span>Network</span><b>Mock · no blockchain</b></div>
        <p className="fine">Registration is simulated in this prototype. No wallet, transaction or explorer link is real.</p>
      </div>
      {ev.length > 0 && <Button variant="secondary" icon="shieldCheck" onClick={() => nav.goTab('verify')}>Open Verify</Button>}
    </>
  );
}

function TransferAction({ e, nav }: { e: Evidence; nav: Nav }) {
  if (e.registration !== 'registered') return null;
  const p = pendingTransferForEvidence(e.id);
  if (p) {
    return (
      <div className="stage-row" role="status"><Icon name="transfer" size={18} />
        <span>Transfer to {personName(p.toId)}{p.toId === ME ? ' (you)' : ''} is pending. Custody stays with {personName(p.fromId)} until it is accepted.</span>
      </div>
    );
  }
  const why = transferBlockReason(e);
  if (why) return <p className="fine">{why}</p>;
  return <Button variant="secondary" icon="transfer" onClick={() => nav.openSheet({ k: 'transfer', mode: 'request', evidenceId: e.id })}>Request transfer</Button>;
}

function RegStatus({ e, nav }: { e: Evidence; nav: Nav }) {
  if (e.registration === 'registered') {
    if (!e.receipt) return null;
    const r = e.receipt;
    return (
      <div className="receipt">
        <h4><Icon name="shieldCheck" size={16} />Registration receipt (simulated)</h4>
        <div className="kv"><span>Reference</span><b className="mono">{r.ref}</b></div>
        <div className="kv"><span>Network</span><b>{r.network}</b></div>
        <div className="kv"><span>Registered</span><b>{fmtDateTime(r.at)}</b></div>
        <div className="kv"><span>Signed by</span><b className="wrap">{r.by}</b></div>
        <div className="kv"><span>Hash</span><b className="mono">{shortHash(evHash(e))}</b></div>
        <p className="fine">A simulated record. No real transaction was sent, so there is no signature or explorer link.</p>
      </div>
    );
  }
  if (e.stage === 'uploading') return <div className="stage-row" role="status"><Loader size={18} />Uploading to the server (simulated)…</div>;
  if (e.stage === 'awaiting-signature') return <div className="stage-row" role="status"><Loader size={18} />Waiting for wallet signature (simulated)…</div>;
  if (e.stage === 'submitting') return <div className="stage-row" role="status"><Loader size={18} />Submitted (simulated). Waiting for confirmation…</div>;
  if (e.stage === 'failed') return (
    <>
      <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span><b>Registration failed.</b> {e.stageError}</span></div>
      <Button icon="refresh" onClick={() => nav.openSheet({ k: 'register', evidenceId: e.id })}>Try again</Button>
    </>
  );
  if (e.stage === 'upload-failed') return (
    <>
      <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span><b>Upload failed.</b> {e.stageError} The file and its hash are safe on this device.</span></div>
      <Button icon="refresh" onClick={() => nav.retry(e.id)}>Retry upload</Button>
    </>
  );
  if (e.registration === 'saved-local') {
    const op = OPS.find((o) => o.entityId === e.id);
    const v = op ? describe(op, nav.online) : null;
    return (
      <>
        <p className="fine amber-t">Saved and hashed on this device. {v ? `${v.label}${v.detail ? `. ${v.detail}` : ''}.` : ''} Registration comes after the upload.</p>
        <button className="link-btn sm" onClick={() => nav.openSheet({ k: 'queue' })}>View sync status</button>
      </>
    );
  }
  return (
    <>
      <p className="fine amber-t">Uploaded and hashed. Not registered yet. Registration needs your wallet signature (simulated).</p>
      <Button icon="link" onClick={() => nav.openSheet({ k: 'register', evidenceId: e.id })}>Register on Solana (simulated)</Button>
    </>
  );
}

function EvidenceTab({ inc, nav }: { inc: Incident; nav: Nav }) {
  const ev = evidenceFor(inc.id);
  const [open, setOpen] = useState<string | null>(ev[0]?.id ?? null);
  const canAdd = isActive(inc);
  if (ev.length === 0) return (
    <>
      <Empty brand icon="layers" title="No evidence yet" text="Evidence added to this incident will appear here with its hash and custody." />
      {canAdd && <Button icon="plus" onClick={() => nav.openAddEvidence(inc.id)}>Add evidence</Button>}
    </>
  );
  return (
    <div className="cards">
      {canAdd && <Button variant="secondary" icon="plus" onClick={() => nav.openAddEvidence(inc.id)}>Add evidence</Button>}
      {ev.map((e) => {
        const isOpen = open === e.id;
        const h = evHash(e);
        const xs = transfersFor(inc.id).filter((x) => x.evidenceId === e.id);
        return (
          <div key={e.id} className="card ev">
            <button className="ev-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)}>
              <KindIcon kind={e.kind} />
              <span className="ev-main"><b>{e.fileName}</b><small><span className="mono">{e.id}</span> · {e.size}</small></span>
              <Icon name="chevD" size={18} className={`chev${isOpen ? ' up' : ''}`} />
            </button>
            <div className="ev-chips"><RegChip reg={e.registration} stage={e.stage} />{pendingTransferForEvidence(e.id) && <Chip tone="amber" icon="transfer">Transfer pending</Chip>}{e.verifiedAt && <Chip tone="sage" dot>Hash match (simulated)</Chip>}</div>
            {isOpen && (
              <div className="ev-body">
                {e.previewUrl && e.mime?.startsWith('image/') && <img className="ev-thumb" src={e.previewUrl} alt={`Preview of ${e.fileName}`} />}
                {e.previewUrl && e.mime?.startsWith('video/') && <video className="ev-thumb" src={e.previewUrl} controls preload="metadata" />}
                <p className="body">{e.description}</p>
                <div className="kv"><span>Type</span><b>{kindLabel[e.kind]}</b></div>
                <div className="kv"><span>Captured</span><b>{fmtDateTime(e.capturedAt)}</b></div>
                <div className="kv"><span>Registered</span><b>{e.registeredAt ? fmtDateTime(e.registeredAt) : 'Not yet'}</b></div>
                <div className="kv"><span>Current custodian</span><b>{personName(e.custodianId)}</b></div>
                <div className="kv"><span>Integrity</span><b>{e.verifiedAt ? `Match (simulated), ${fmtDate(e.verifiedAt)}` : 'Not verified'}</b></div>
                <div className="kv"><span>Reference</span><b className="mono">{e.registeredAt ? `SIM-REG-${e.id.slice(4)}` : 'None yet'}</b></div>
                <div className="hash-box">
                  <small>{e.hash ? 'SHA-256 of the original file (real)' : 'SHA-256 (sample value)'}</small>
                  <code className="mono">{h}</code>
                  <button className="copy" onClick={async () => nav.toast((await copyText(h)) ? 'Hash copied' : 'Copy is blocked here. Select the hash to copy it.')}><Icon name="copy" size={15} />Copy hash</button>
                </div>
                {xs.length > 0 && (
                  <div className="hist">
                    <small className="cap">Custody history</small>
                    {xs.map((x) => (
                      <p key={x.id}>{personName(x.fromId)} to {personName(x.toId)}: <b>{x.status}</b>{x.respondedAt ? `, ${fmtShort(x.respondedAt)}` : `, requested ${fmtShort(x.requestedAt)}`}</p>
                    ))}
                  </div>
                )}
                <RegStatus e={e} nav={nav} />
                <TransferAction e={e} nav={nav} />
                <Button variant="secondary" icon="shieldCheck" onClick={() => nav.goTab('verify')}>Verify this file</Button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TimelineTab({ incidentId }: { incidentId: string }) {
  const events = buildTimeline(incidentId);
  return (
    <>
      <div className="legend">
        {(['local', 'backend', 'chain'] as const).map((s) => (
          <span key={s}><Icon name={sourceMeta[s].icon} size={14} />{sourceMeta[s].label}</span>
        ))}
      </div>
      <ol className="timeline">
        {events.map((e) => (
          <li key={e.id} className={`tl tl-${e.tone}`}>
            <i className="tl-dot" />
            <div className="tl-body">
              <b>{e.title}</b>
              <span>{e.detail}</span>
              <small>{e.actor} · {fmtDate(e.at)}, {fmtTime(e.at)}</small>
              <span className="tl-src"><Icon name={sourceMeta[e.source].icon} size={12} />{sourceMeta[e.source].label}</span>
            </div>
          </li>
        ))}
      </ol>
      <p className="fine">Server and Solana events are simulated here. A local event is never shown as chain-confirmed.</p>
    </>
  );
}

/* ------------------------------------------------------------------- Verify */

export async function sha256Hex(file: File): Promise<string> {
  if (!window.crypto?.subtle) throw new Error('unavailable');
  const buf = await file.arrayBuffer();
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export function Verify({ nav, goIncident }: { nav: Nav; goIncident: (id: string) => void }) {
  const [mode, setMode] = useState<'file' | 'id'>('file');
  const [file, setFile] = useState<{ name: string; size: number; hash: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<string | 'none' | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);

  const run = async (f: File) => {
    setBusy(true); setError(null); setFile(null);
    try {
      const hash = await sha256Hex(f);
      setFile({ name: f.name, size: f.size, hash });
    } catch {
      setError('This browser cannot calculate a hash here. Open the prototype in a current browser over HTTPS.');
    } finally { setBusy(false); }
  };

  const lookup = () => {
    const id = q.trim().toUpperCase();
    if (!/^EVD-\d{5}$/.test(id)) { setQErr('Use the format EVD-00281.'); setFound(null); return; }
    setQErr(null);
    setFound(EVIDENCE.some((e) => e.id === id) ? id : 'none');
  };
  const rec = found && found !== 'none' ? EVIDENCE.find((e) => e.id === found) : null;

  return (
    <div className="screen-wrap">
      <ScreenHeader title="Verify Evidence" sub="Check a file against the registered record." />
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={mode === 'file'} className={mode === 'file' ? 'on' : ''} onClick={() => setMode('file')}>Upload file</button>
        <button role="tab" aria-selected={mode === 'id'} className={mode === 'id' ? 'on' : ''} onClick={() => setMode('id')}>Evidence ID</button>
      </div>
      <div className="screen pad">
        {mode === 'file' ? (
          <>
            <label className={`drop${over ? ' over' : ''}`} htmlFor="vf"
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void run(f); }}>
              {busy ? <Loader size={30} /> : <Icon name="upload" size={26} />}
              <b>{busy ? 'Calculating hash…' : 'Choose the original file'}</b>
              <small>Drop a file here or tap to browse. The file is read on this device and is never uploaded.</small>
              <input id="vf" type="file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f); e.target.value = ''; }} />
            </label>
            {error && <div className="note note-red"><Icon name="alert" size={17} /><span>{error}</span></div>}
            {file && (
              <>
                <div className="card">
                  <h4 className="seal"><Logo size={18} />Calculated hash</h4>
                  <div className="kv"><span>File</span><b className="wrap">{file.name}</b></div>
                  <div className="kv"><span>Size</span><b>{fmtBytes(file.size)}</b></div>
                  <div className="hash-box">
                    <small>SHA-256 of the exact file bytes (real)</small>
                    <code className="mono">{file.hash}</code>
                    <button className="copy" onClick={async () => nav.toast((await copyText(file.hash)) ? 'Hash copied' : 'Copy is blocked here. Select the hash to copy it.')}><Icon name="copy" size={15} />Copy hash</button>
                  </div>
                </div>
                <div className="result result-muted">
                  <Chip tone="amber" dot>Not Registered</Chip>
                  <p>No registered record is selected, so there is nothing to compare this hash with. Pick an evidence record on the Evidence ID tab to see what is registered.</p>
                  <small>Prototype note: comparing a file against a record arrives in Milestone 4. Match and Mismatch results will only appear once a real comparison has run.</small>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <form className="lookup" onSubmit={(e) => { e.preventDefault(); lookup(); }}>
              <label className="field" htmlFor="vq">
                <span>Evidence ID</span>
                <input id="vq" placeholder="EVD-00281" value={q} onChange={(e) => setQ(e.target.value)} aria-invalid={!!qErr} autoComplete="off" />
                {qErr && <em className="err">{qErr}</em>}
              </label>
              <Button type="submit">Look up record</Button>
            </form>
            <div className="chips-wrap">
              <small className="cap">Sample IDs</small>
              {['EVD-00281', 'EVD-00283', 'EVD-00285'].map((s) => <button key={s} className="fchip" onClick={() => { setQ(s); setQErr(null); setFound(s); }}>{s}</button>)}
            </div>
            {found === 'none' && <Empty icon="search" title="No record found" text={`${q.trim().toUpperCase()} is not in the prototype data.`} />}
            {rec && (
              <div className="card">
                <div className="ev-head static"><KindIcon kind={rec.kind} /><span className="ev-main"><b>{rec.fileName}</b><small><span className="mono">{rec.id}</span> · {rec.incidentId}</small></span></div>
                <div className="ev-chips"><RegChip reg={rec.registration} /></div>
                <div className="kv"><span>Custodian</span><b>{personName(rec.custodianId)}</b></div>
                <div className="kv"><span>Registered</span><b>{rec.registeredAt ? fmtDateTime(rec.registeredAt) : 'Not yet'}</b></div>
                <div className="hash-box"><small>{rec.registeredAt ? 'Registered hash (sample value)' : 'Local hash (sample value)'}</small><code className="mono">{shortHash(evHash(rec))}</code></div>
                <Button variant="secondary" onClick={() => goIncident(rec.incidentId)}>View incident</Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Profile */

export function Profile({ nav, walletLabel, openDesign, a11ySummary }: { nav: Nav; walletLabel: string; openDesign: () => void; a11ySummary: string }) {
  const me = PEOPLE[ME];
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Profile" right={<IconButton icon="gear" label="App settings" onClick={() => nav.openSheet({ k: 'settings' })} />} />
      <div className="screen pad">
        <div className="profile-card">
          <Avatar initials={me.initials} size={60} />
          <div><h2>{me.name}</h2><p>{me.unit}</p><Chip tone="steel">{me.role}</Chip></div>
        </div>
        <div className="list group">
          <Row icon="wallet" title="My wallet" sub={walletLabel} onClick={() => nav.openSheet({ k: 'wallet' })} />
          <Row icon="building" title="Organisation" sub="Metro Security Services" onClick={() => nav.openSheet({ k: 'org' })} />
          <Row icon="shield" title="Role and permissions" sub={me.role} onClick={() => nav.openSheet({ k: 'role' })} />
        </div>
        <div className="list group">
          <Row icon="eye" title="Accessibility" sub={a11ySummary} onClick={nav.openAccessibility} />
          <Row icon="gear" title="App settings" sub={nav.online ? 'Online' : 'Offline mode on'} onClick={() => nav.openSheet({ k: 'settings' })} />
          <Row icon="palette" title="Design system" sub="Prototype reference" onClick={openDesign} />
        </div>
        <div className="list group">
          <Row icon="logout" title="Sign out" onClick={() => nav.openSheet({ k: 'signout' })} />
        </div>
        <p className="fine center">Sentinel prototype · Milestone 1 · simulated data</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Design system */

const SWATCHES: { n: string; v: string; use: string }[] = [
  { n: 'Graphite', v: '#171C20', use: 'App background' },
  { n: 'Surface', v: '#20272B', use: 'Cards, rows' },
  { n: 'Surface raised', v: '#252E33', use: 'Inputs, sheets' },
  { n: 'Sage, completed', v: '#8FC9A8', use: 'Verified, accepted, integrity passed. Also the accent' },
  { n: 'Steel, information', v: '#70B9D8', use: 'Evidence captured, records created, neutral events' },
  { n: 'Amber, pending', v: '#F2BE63', use: 'Waiting, awaiting acceptance, unsynchronised' },
  { n: 'Signal red, critical', v: '#F07878', use: 'Failed, rejected, compromised, urgent' },
  { n: 'Muted sage', v: '#B9D6C2', use: 'Decoration only. Never a status' },
];

export function DesignSystem({ onBack, nav }: { onBack: () => void; nav: Nav }) {
  const [on, setOn] = useState(true);
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Design system" onBack={onBack} sub="Shared by mobile, tablet and desktop." />
      <div className="screen pad ds">
        <section><h3>Colour</h3>
          <div className="swatches">{SWATCHES.map((s) => (
            <div key={s.n} className="sw"><i style={{ background: s.v }} /><span><b>{s.n}</b><small>{s.use}</small></span><code className="mono">{s.v}</code></div>
          ))}</div>
        </section>
        <section><h3>Logo</h3>
          <div className="card">
            <div className="logo-hero"><Logo size={84} /></div>
            <div className="logo-sizes">
              <div><AppIcon size={64} /><small>App icon</small></div>
              <div><Logo size={32} /><small>32</small></div>
              <div><Logo size={20} /><small>20</small></div>
              <div><Logo size={14} /><small>14</small></div>
            </div>
            <p className="fine">Flow S: a continuous double line fading from muted to vibrant sage. Used on the splash, header, app icon, loading and empty states.</p>
          </div>
        </section>
        <section><h3>Type</h3>
          <div className="card">
            <div className="t-h1">Warehouse break-in</div>
            <div className="t-h2">Current custody</div>
            <p className="body">Body text for descriptions and notes. Readable in daylight and in dim control rooms.</p>
            <p className="t-small">Secondary detail, timestamps and captions</p>
            <code className="mono">a3f9d27e4c8b1a60d2e5f7b3c9a1e8d4</code>
          </div>
        </section>
        <section><h3>Buttons</h3>
          <div className="stack">
            <Button icon="shieldCheck" onClick={() => nav.toast('Primary action')}>Verify Integrity</Button>
            <Button variant="secondary" icon="transfer" onClick={() => nav.toast('Secondary action')}>Request transfer</Button>
            <Button variant="danger" icon="x" onClick={() => nav.toast('Destructive action')}>Decline</Button>
            <Button variant="primary" disabled>Disabled</Button>
          </div>
        </section>
        <section><h3>Status</h3>
          <p className="fine">Colour always comes with a word. Status is never colour alone.</p>
          <div className="chips-wrap">
            <Chip tone="steel" dot>Open</Chip><Chip tone="amber" dot>Under Review</Chip><Chip tone="sage" dot>Closed</Chip>
            <Chip tone="amber" icon="transfer">Pending acceptance</Chip><Chip tone="red" icon="alert">Mismatch</Chip>
            <Chip tone="sage" dot>Registered (simulated)</Chip><Chip tone="steel" dot>Saved on device</Chip>
          </div>
        </section>
        <section><h3>Sync and chain states</h3>
          <p className="fine">Each state keeps its own label. None collapses into a generic success.</p>
          <div className="chips-wrap">
            {['Local draft', 'Saved locally', 'Pending sync', 'Syncing', 'Synced', 'Pending wallet signature', 'Submitted', 'Confirmed on-chain', 'Failed', 'Conflict'].map((s, n) => (
              <Chip key={s} tone={(['muted', 'steel', 'amber', 'steel', 'sage', 'amber', 'steel', 'sage', 'red', 'red'] as Tone[])[n]} dot>{s}</Chip>
            ))}
          </div>
          <p className="fine">Confirmed on-chain appears only for a real transaction. It never appears in this prototype.</p>
        </section>
        <section><h3>Inputs and controls</h3>
          <div className="stack">
            <label className="field" htmlFor="ds-i"><span>Incident title</span><input id="ds-i" defaultValue="Warehouse break-in" /></label>
            <label className="field" htmlFor="ds-e"><span>With error</span><input id="ds-e" defaultValue="" aria-invalid="true" /><em className="err">Enter a title for this incident.</em></label>
            <div className="row"><span className="row-main"><b>Offline mode</b><small>Toggle</small></span><Switch on={on} onChange={setOn} label="Example switch" /></div>
          </div>
        </section>
        <section><h3>Dialogs and notes</h3>
          <div className="stack">
            <div className="note note-steel"><Icon name="info" size={17} /><span>Registration creates an integrity record. Original files stay off-chain.</span></div>
            <div className="note note-amber"><Icon name="wifiOff" size={17} /><span>You are offline. Changes are saved on this device.</span></div>
            <Button variant="secondary" onClick={() => nav.openSheet({ k: 'planned', title: 'Sheet example', lead: 'Sheets hold secondary tasks without leaving the current screen.', items: ['Slides up from the bottom', 'Closes with the X, the dim area or Escape'] })}>Open example sheet</Button>
          </div>
        </section>
      </div>
    </div>
  );
}
