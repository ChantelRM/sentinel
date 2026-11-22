import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './icons';
import { Button, Chip, Empty, Sheet, Switch, Toast, Row } from './ui';
import { CreateIncident, type Draft } from './create';
import { AddEvidence } from './addev';
import { RegisterSheet } from './register';
import { TransferSheet, TransfersScreen } from './transfers';
import { AccessibilityScreen, ThemeControl, useA11y, type Theme } from './a11y';
import { WalletPicker, WalletScreen, useWallet, walletLabel, type WalletState } from './wallet';
import { Welcome, SignIn, Home, Incidents, IncidentDetail, Verify, Profile, DesignSystem } from './screens';
import type { IncTab, ListFilter, Nav, SheetState, StatusFilter, Tab } from './nav';
import { EVIDENCE, TRANSFERS, INCIDENTS, INCIDENT_TYPES, PEOPLE, SEVERITIES, addEvidence, addIncident, pendingUploads, allActivity, allAttention, evidenceFor, fmtAgo, fmtShort, getIncident, localQueue, ME, type Evidence, type Incident } from './data';

type Overlay = { k: 'incident'; id: string; tab: IncTab } | { k: 'design' } | { k: 'create' } | { k: 'a11y' } | { k: 'addev'; incidentId?: string } | { k: 'transfers'; tab?: 'incoming' | 'outgoing' | 'history' };
type Sync = 'offline' | 'uploading' | 'uploaded';

const EMPTY_FILTER: ListFilter = { status: 'all', severities: [], types: [], query: '' };

const DRAFT_KEY = 'sentinel-draft';
const loadDraft = (): Draft | null => { try { const v = localStorage.getItem(DRAFT_KEY); return v ? (JSON.parse(v) as Draft) : null; } catch { return null; } };
const storeDraft = (d: Draft | null) => { try { if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); else localStorage.removeItem(DRAFT_KEY); } catch { /* storage may be blocked */ } };

const TABS: { k: Tab; label: string; icon: IconName }[] = [
  { k: 'home', label: 'Home', icon: 'home' },
  { k: 'incidents', label: 'Incidents', icon: 'folder' },
  { k: 'verify', label: 'Verify', icon: 'shieldCheck' },
  { k: 'profile', label: 'Profile', icon: 'user' },
];

export default function App() {
  const [phase, setPhase] = useState<'welcome' | 'signin' | 'wallet' | 'app'>('welcome');
  const { a: a11y, update: setA11y, reset: resetA11y } = useA11y();
  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const [draft, setDraftState] = useState<Draft | null>(loadDraft);
  const setDraft = (d: Draft | null) => { setDraftState(d); storeDraft(d); };
  const [tab, setTab] = useState<Tab>('home');
  const [stack, setStack] = useState<Overlay[]>([]);
  const [online, setOnline] = useState(true);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [filter, setFilter] = useState<ListFilter>(EMPTY_FILTER);
  const [toastText, setToastText] = useState<string | null>(null);
  const { state: wallet, connect, disconnect } = useWallet();
  const [sync, setSync] = useState<Sync>('offline');
  const timers = useRef<number[]>([]);

  const toast = useCallback((s: string) => {
    setToastText(s);
    timers.current.push(window.setTimeout(() => setToastText(null), 2400));
  }, []);

  // Deep links for review: #home, #incidents, #incident, #timeline, #verify, #profile, #design-system
  useEffect(() => {
    const h = window.location.hash.replace('#', '');
    if (!h) return;
    const open = (o: Overlay) => setStack([o]);
    setPhase('app');
    if (h === 'incidents' || h === 'verify' || h === 'profile') setTab(h);
    else if (h === 'incident') open({ k: 'incident', id: 'INC-0147', tab: 'overview' });
    else if (h === 'evidence') open({ k: 'incident', id: 'INC-0147', tab: 'evidence' });
    else if (h === 'timeline') open({ k: 'incident', id: 'INC-0147', tab: 'timeline' });
    else if (h === 'design-system') open({ k: 'design' });
    else if (h === 'create') open({ k: 'create' });
    else if (h === 'accessibility') open({ k: 'a11y' });
    else if (h === 'addevidence') open({ k: 'addev' });
    else if (h === 'transfers') open({ k: 'transfers' });
    else if (h === 'wallet') setPhase('wallet');
    else if (h !== 'home') setPhase('welcome');
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const simulateSync = (id: string) => {
    const inc = getIncident(id);
    if (!inc) return;
    inc.localSync = 'syncing'; refresh();
    timers.current.push(window.setTimeout(() => {
      inc.localSync = 'synced'; inc.syncedAt = new Date();
      EVIDENCE.filter((e) => e.incidentId === id && e.registration === 'saved-local').forEach((e) => { e.registration = 'ready'; });
      refresh();
    }, 1800));
  };
  const find = (id: string) => EVIDENCE.find((e) => e.id === id);
  const simulateUpload = (ids: string[]) => {
    ids.forEach((id) => { const e = find(id); if (e) e.stage = 'uploading'; });
    refresh();
    timers.current.push(window.setTimeout(() => {
      ids.forEach((id) => { const e = find(id); if (e) { e.registration = 'ready'; e.stage = undefined; } });
      refresh();
    }, 1700));
  };
  const onSaveEvidence = (ev: Evidence[]) => {
    addEvidence(ev);
    if (online) simulateUpload(ev.map((e) => e.id)); else refresh();
  };
  /** Simulated registration: wallet signature, submission, receipt. No real transaction. */
  const registerEvidence = (id: string, fail: boolean) => {
    const e = find(id);
    if (!e || e.registration !== 'ready' || (e.stage && e.stage !== 'failed')) return;
    e.stage = 'awaiting-signature'; e.stageError = undefined; refresh();
    timers.current.push(window.setTimeout(() => {
      if (fail) { e.stage = 'failed'; e.stageError = 'The wallet request was rejected (simulated). Nothing was submitted.'; refresh(); toast('Registration failed (simulated)'); return; }
      e.stage = 'submitting'; refresh();
      timers.current.push(window.setTimeout(() => {
        const at = new Date();
        e.registration = 'registered'; e.registeredAt = at; e.stage = undefined;
        e.receipt = { ref: `SIM-REG-${e.id.slice(4)}`, at, by: `${PEOPLE[ME].name} via ${wallet.name || 'wallet'} (simulated)`, network: 'Devnet (simulated)' };
        refresh(); toast('Registered (simulated)');
      }, 1500));
    }, 1300));
  };
  const onSave = (inc: Incident, ev: Evidence[]) => {
    addIncident(inc, ev);
    setTab('incidents'); setFilter(EMPTY_FILTER);
    if (online) simulateSync(inc.id); else refresh();
  };

  const setOnlineState = (v: boolean) => {
    if (v === online) return;
    setOnline(v);
    if (!v) { setSync('offline'); toast('Offline mode. Changes are saved on this device.'); return; }
    const waiting = localQueue().filter((i) => i.localSync === 'saved-local');
    waiting.forEach((i) => simulateSync(i.id));
    const ups = pendingUploads().filter((e) => !e.stage).map((e) => e.id);
    if (ups.length) simulateUpload(ups);
    const total = waiting.length + ups.length;
    setSync('uploading');
    toast(total ? `Back online. Syncing ${total} saved item${total > 1 ? 's' : ''} (simulated).` : 'Back online. Syncing 2 example items (simulated).');
    timers.current.push(window.setTimeout(() => setSync('uploaded'), 2200));
  };

  const nav: Nav = {
    online,
    setOnline: setOnlineState,
    openAccessibility: () => { setSheet(null); setStack((s) => [...s, { k: 'a11y' }]); },
    openTransfers: (tab) => { setSheet(null); setStack((s) => [...s, { k: 'transfers', tab }]); },
    openAddEvidence: (incidentId) => { setSheet(null); setStack((s) => [...s, { k: 'addev', incidentId }]); },
    openCreate: () => { setSheet(null); setStack((s) => [...s, { k: 'create' }]); },
    openIncident: (id, t = 'overview') => { setSheet(null); setStack((s) => [...s, { k: 'incident', id, tab: t }]); },
    goTab: (t) => { setSheet(null); setStack([]); setTab(t); },
    openSheet: setSheet,
    toast,
  };
  const openList = (status: StatusFilter) => { setFilter({ ...EMPTY_FILTER, status }); nav.goTab('incidents'); };
  const top = stack[stack.length - 1];
  const back = () => setStack((s) => s.slice(0, -1));

  let body;
  if (phase === 'welcome') body = <Welcome onStart={() => setPhase('signin')} onSignIn={() => setPhase('signin')} />;
  else if (phase === 'signin') body = <SignIn onBack={() => setPhase('welcome')} onDone={() => setPhase('wallet')} />;
  else if (phase === 'wallet') body = <WalletScreen wallet={wallet} connect={connect} disconnect={disconnect} onBack={() => setPhase('signin')} onSkip={() => { setPhase('app'); setTab('home'); }} onContinue={() => { setPhase('app'); setTab('home'); }} />;
  else if (top?.k === 'design') body = <DesignSystem onBack={back} nav={nav} />;
  else if (top?.k === 'a11y') body = <AccessibilityScreen nav={nav} state={a11y} update={setA11y} reset={resetA11y} onBack={back} />;
  else if (top?.k === 'transfers') body = <TransfersScreen key="transfers" nav={nav} initialTab={top.tab} onBack={back} />;
  else if (top?.k === 'addev') {
    body = <AddEvidence key="addev" online={online} incidentId={top.incidentId} onClose={back} onSave={onSaveEvidence}
      onOpen={(id) => setStack((s) => [...s.slice(0, -1), { k: 'incident', id, tab: 'evidence' }])} />;
  } else if (top?.k === 'create') {
    body = <CreateIncident key="create" online={online} draft={draft} onDraft={setDraft} onClose={back} onSave={onSave}
      onOpen={(id) => setStack((s) => [...s.slice(0, -1), { k: 'incident', id, tab: 'overview' }])} />;
  }
  else if (top?.k === 'incident') {
    body = <IncidentDetail key={top.id} id={top.id} tab={top.tab} onBack={back} nav={nav}
      setTab={(t) => setStack((s) => s.map((o, n) => (n === s.length - 1 && o.k === 'incident' ? { ...o, tab: t } : o)))} />;
  } else if (tab === 'home') body = <Home nav={nav} openList={openList} onSync={() => setSheet({ k: 'queue' })} />;
  else if (tab === 'incidents') body = <Incidents nav={nav} filter={filter} setFilter={setFilter} draftTitle={draft ? draft.title : null} discardDraft={() => setDraft(null)} />;
  else if (tab === 'verify') body = <Verify nav={nav} goIncident={(id) => nav.openIncident(id, 'evidence')} />;
  else body = <Profile nav={nav} a11ySummary={`Text ${a11y.text === 'xl' ? 'extra large' : a11y.text}${a11y.contrast ? ' · High contrast' : ''}${a11y.motion ? ' · Reduced motion' : ''}`} walletLabel={walletLabel(wallet)} openDesign={() => setStack([{ k: 'design' }])} />;

  const showTabs = phase === 'app' && !top;

  return (
    <div className={`stage${phase === 'welcome' ? ' splash' : ''}`}>
      <div className="device">
        {phase === 'app' && !online && (
          <div className="offline-bar" role="status"><Icon name="wifiOff" size={15} />Offline. Changes are saved on this device.</div>
        )}
        {phase === 'app' && online && sync === 'uploading' && (
          <div className="offline-bar sync" role="status"><Icon name="refresh" size={15} className="spin" />Syncing (simulated)…</div>
        )}
        {body}
        {showTabs && (
          <nav className="tabbar" aria-label="Main">
            {TABS.map((t) => (
              <button key={t.k} className={tab === t.k ? 'on' : ''} aria-current={tab === t.k ? 'page' : undefined} onClick={() => nav.goTab(t.k)}>
                <Icon name={t.icon} size={22} /><span>{t.label}</span>
              </button>
            ))}
          </nav>
        )}
        {sheet && <SheetHost sheet={sheet} onClose={() => setSheet(null)} nav={nav} filter={filter} setFilter={setFilter}
          online={online} setOnline={setOnlineState} wallet={wallet} sync={sync} connect={connect} disconnect={disconnect} register={registerEvidence} done={(m) => { refresh(); toast(m); }} theme={a11y.theme} setTheme={(t) => setA11y({ theme: t })}
          signOut={() => { setSheet(null); setStack([]); setPhase('welcome'); setTab('home'); setFilter(EMPTY_FILTER); }} />}
        <Toast text={toastText} />
      </div>
      <p className="caption">Sentinel prototype · Milestone 1 · all data and statuses are simulated</p>
    </div>
  );
}

/* ------------------------------------------------------------------- Sheets */

interface HostProps {
  sheet: NonNullable<SheetState>; onClose: () => void; nav: Nav; filter: ListFilter; setFilter: (f: ListFilter) => void;
  online: boolean; setOnline: (v: boolean) => void; wallet: WalletState; sync: Sync; register: (id: string, fail: boolean) => void; done: (m: string) => void; theme: Theme; setTheme: (t: Theme) => void;
  connect: (n: string) => void; disconnect: () => void; signOut: () => void;
}

function toggle(list: string[], v: string) { return list.includes(v) ? list.filter((x) => x !== v) : [...list, v]; }

function SheetHost(p: HostProps) {
  const { sheet, onClose, nav } = p;

  if (sheet.k === 'notif') {
    const items = allAttention();
    return (
      <Sheet title="Needs your attention" onClose={onClose}>
        {items.length === 0 ? <Empty brand icon="check" title="Nothing waiting" text="No transfers or evidence need action right now." /> : (
          <div className="list">
            {items.map((a) => (
              <button key={a.incidentId + a.text} className="act-row" onClick={() => nav.openIncident(a.incidentId)}>
                <i className={`dot dot-${a.tone}`} />
                <span className="act-main"><b>{a.incidentId}</b><small>{a.text}</small></span>
                <time>{fmtAgo(a.at)}</time>
              </button>
            ))}
          </div>
        )}
      </Sheet>
    );
  }

  if (sheet.k === 'activity') {
    return (
      <Sheet title="All recent activity" onClose={onClose}>
        <div className="list">
          {allActivity().slice(0, 20).map((e) => (
            <button key={e.id} className="act-row" onClick={() => nav.openIncident(e.incidentId, 'timeline')}>
              <i className={`dot dot-${e.tone}`} />
              <span className="act-main"><b>{e.evidenceId ?? e.incidentId}</b><small>{e.title} · {e.actor}</small></span>
              <time>{fmtShort(e.at)}</time>
            </button>
          ))}
        </div>
      </Sheet>
    );
  }

  if (sheet.k === 'filter') {
    const { filter, setFilter } = p;
    return (
      <Sheet title="Filter incidents" onClose={onClose}>
        <h4 className="sh">Severity</h4>
        <div className="chips-wrap">
          {SEVERITIES.map((s) => <button key={s} className={`fchip${filter.severities.includes(s) ? ' on' : ''}`} aria-pressed={filter.severities.includes(s)}
            onClick={() => setFilter({ ...filter, severities: toggle(filter.severities, s) })}>{s}</button>)}
        </div>
        <h4 className="sh">Type</h4>
        <div className="chips-wrap">
          {INCIDENT_TYPES.map((s) => <button key={s} className={`fchip${filter.types.includes(s) ? ' on' : ''}`} aria-pressed={filter.types.includes(s)}
            onClick={() => setFilter({ ...filter, types: toggle(filter.types, s) })}>{s}</button>)}
        </div>
        <div className="btn-pair">
          <Button variant="secondary" onClick={() => setFilter({ ...filter, severities: [], types: [] })}>Clear</Button>
          <Button onClick={onClose}>Show results</Button>
        </div>
      </Sheet>
    );
  }

  if (sheet.k === 'queue') {
    const s = p.sync;
    const real = localQueue();
    const uploads = pendingUploads();
    const sessionCount = INCIDENTS.filter((i) => i.localSync).length;
    const stateOf = (v?: string) => (v === 'syncing' ? { t: 'Uploading…', tone: 'steel' as const } : { t: p.online ? 'Waiting to sync' : 'Waiting for connection', tone: 'amber' as const });
    const first = p.online && s === 'uploaded' ? { t: 'Uploaded (simulated)', tone: 'sage' as const } : p.online && s === 'uploading' ? { t: 'Uploading…', tone: 'steel' as const } : { t: 'Waiting for connection', tone: 'amber' as const };
    const second = p.online && s === 'uploaded' ? { t: 'Ready. Needs your approval', tone: 'amber' as const } : { t: 'Blocked until upload finishes', tone: 'amber' as const };
    return (
      <Sheet title="Sync status" onClose={onClose}>
        <div className={`note ${p.online ? 'note-steel' : 'note-amber'}`}>
          <Icon name={p.online ? 'wifi' : 'wifiOff'} size={17} />
          <span>{p.online ? 'Online.' : 'Offline.'} {real.length ? 'Incidents saved on this device sync in order. The sync itself is simulated; real queueing arrives in Milestone 5.' : 'Sync is simulated in this prototype. Real queueing arrives in Milestone 5.'}</span>
        </div>
        {real.length > 0 || uploads.length > 0 ? (
          <div className="list">
            {uploads.map((e) => {
              const st = e.stage === 'uploading' ? { t: 'Uploading…', tone: 'steel' as const } : stateOf();
              return <div key={e.id} className="q-row"><Icon name="upload" size={19} /><span><b>Upload evidence {e.id}</b><small>{e.fileName} · {e.size} · {e.incidentId}</small></span><Chip tone={st.tone} dot>{st.t}</Chip></div>;
            })}
            {real.flatMap((inc) => {
              const st = stateOf(inc.localSync);
              return [
                <div key={inc.id} className="q-row"><Icon name="folder" size={19} /><span><b>Sync incident {inc.id}</b><small>{inc.title}</small></span><Chip tone={st.tone} dot>{st.t}</Chip></div>,
                ...evidenceFor(inc.id).map((e) => (
                  <div key={e.id} className="q-row"><Icon name="upload" size={19} /><span><b>Upload evidence {e.id}</b><small>{e.fileName} · {e.size}. Waits for the incident.</small></span><Chip tone={st.tone} dot>{st.t}</Chip></div>
                )),
              ];
            })}
          </div>
        ) : sessionCount > 0 ? (
          <Empty brand icon="check" title="Nothing waiting" text="Everything saved on this device has synced (simulated). Registration on Solana is still a separate step." />
        ) : (
          <div className="list">
            <div className="q-row"><Icon name="upload" size={19} /><span><b>Upload evidence EVD-00285</b><small>Lab2_Scene.jpg · 3.1 MB</small></span><Chip tone={first.tone} dot>{first.t}</Chip></div>
            <div className="q-row"><Icon name="link" size={19} /><span><b>Register EVD-00285</b><small>Waits for the upload. Needs a wallet signature.</small></span><Chip tone={second.tone} dot>{second.t}</Chip></div>
          </div>
        )}
        <p className="fine">Nothing is called synchronised until the server confirms it, and nothing is called confirmed on-chain without a real transaction.</p>
        <Button variant="secondary" icon={p.online ? 'wifiOff' : 'wifi'} onClick={() => p.setOnline(!p.online)}>{p.online ? 'Go offline (simulated)' : 'Go online (simulated)'}</Button>
      </Sheet>
    );
  }

  if (sheet.k === 'transfer') {
    const common = { wallet: p.wallet, online: p.online, onClose, onConnect: () => nav.openSheet({ k: 'wallet' }), onDone: p.done };
    if (sheet.mode === 'request') {
      const ev = EVIDENCE.find((x) => x.id === sheet.evidenceId);
      return ev ? <TransferSheet spec={{ mode: 'request', evidence: ev }} {...common} /> : null;
    }
    const tr = TRANSFERS.find((x) => x.id === sheet.transferId);
    return tr ? <TransferSheet spec={{ mode: sheet.mode, transfer: tr }} {...common} /> : null;
  }

  if (sheet.k === 'register') {
    const ev = EVIDENCE.find((x) => x.id === sheet.evidenceId);
    if (!ev) return null;
    return <RegisterSheet evidence={ev} wallet={p.wallet} online={p.online} onClose={onClose}
      onConnect={() => nav.openSheet({ k: 'wallet' })} onSign={(fail) => p.register(ev.id, fail)} />;
  }

  if (sheet.k === 'wallet') {
    return (
      <Sheet title="My wallet" onClose={onClose}>
        <div className="note note-amber"><Icon name="info" size={17} /><span><b>Simulated wallet.</b> No real wallet is contacted. Solflare shows a wrong-network message first, and Backpack fails.</span></div>
        <WalletPicker wallet={p.wallet} connect={p.connect} disconnect={p.disconnect} />
      </Sheet>
    );
  }

  if (sheet.k === 'org') {
    const members = Object.values(PEOPLE);
    return (
      <Sheet title="Organisation" onClose={onClose}>
        <div>
          <div className="kv"><span>Name</span><b>Metro Security Services</b></div>
          <div className="kv"><span>Type</span><b>Private security</b></div>
          <div className="kv"><span>Region</span><b>Gauteng</b></div>
        </div>
        <div className="roster-head"><h4 className="sh">Members</h4><small>{members.length} people</small></div>
        <ul className="roster">
          {members.map((m) => (
            <li key={m.id} className="roster-row">
              <span className="avatar">{m.initials}</span>
              <span className="roster-main">
                <b>{m.name}{m.id === ME ? <> <em>(you)</em></> : null}</b>
                <small>{m.unit}</small>
              </span>
              <span className="role-badge">{m.role}</span>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }

  if (sheet.k === 'role') {
    return (
      <Sheet title="Role and permissions" onClose={onClose}>
        <div className="kv"><span>Your role</span><b>Custodian</b></div>
        <h4 className="sh">You can</h4>
        <ul className="ticks">
          <li>View evidence assigned to you</li><li>Accept custody sent to you</li><li>Start authorised transfers</li><li>View custody history</li>
        </ul>
        <h4 className="sh">You cannot</h4>
        <ul className="ticks no">
          <li>Close incidents (Supervisor)</li><li>Change organisation members</li>
        </ul>
        <p className="fine">Roles are simulated here. Real permissions are enforced by the backend and the Solana program, never by this screen alone.</p>
      </Sheet>
    );
  }

  if (sheet.k === 'settings') {
    return (
      <Sheet title="App settings" onClose={onClose}>
        <div className="row"><span className="row-main"><b>Offline mode</b><small>Simulates having no connection</small></span><Switch on={!p.online} onChange={(v) => p.setOnline(!v)} label="Offline mode" /></div>
        <div className="a-main"><b>Theme</b></div>
        <ThemeControl value={p.theme} onChange={p.setTheme} />
        <div className="kv"><span>Network</span><b>Mock (no blockchain)</b></div>
        <div className="kv"><span>Storage</span><b>Prototype data in memory</b></div>
        <div className="kv"><span>Sync</span><b>{p.online ? 'Online' : 'Offline, saving locally'}</b></div>
        <Button variant="secondary" onClick={() => nav.openSheet({ k: 'queue' })}>View sync status</Button>
        <p className="fine">Devnet and real storage arrive with later milestones. Mainnet is never used in development.</p>
      </Sheet>
    );
  }

  if (sheet.k === 'signout') {
    return (
      <Sheet title="Sign out?" onClose={onClose}>
        <p className="body">You will return to the welcome screen. Prototype data resets.</p>
        <div className="btn-pair">
          <Button variant="secondary" onClick={onClose}>Stay signed in</Button>
          <Button variant="danger" onClick={p.signOut}>Sign out</Button>
        </div>
      </Sheet>
    );
  }

  // planned
  return (
    <Sheet title={sheet.title} onClose={onClose}>
      <div className="note note-steel"><Icon name="info" size={17} /><span>{sheet.lead}</span></div>
      <ul className="ticks">{sheet.items.map((i) => <li key={i}>{i}</li>)}</ul>
      <Button variant="secondary" onClick={onClose}>Got it</Button>
    </Sheet>
  );
}
