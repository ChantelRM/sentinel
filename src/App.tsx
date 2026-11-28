import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './icons';
import { Button, Empty, Row, Sheet, Switch, Toast } from './ui';
import { SideNav } from './shell';
import { useLayout } from './layout';
import { AccessibilityScreen, ThemeControl, useA11y, type Theme } from './a11y';
import { WalletPicker, WalletScreen, useWallet, walletLabel, type WalletState } from './wallet';
import { Welcome, SignIn, Home, Profile } from './screens';
import { FirearmsScreen, FirearmDetail, RegisterFirearm, AddDocSheet } from './firearms';
import { HandoversScreen, HandoverSheet } from './handovers';
import { InspectionsScreen, InspectSheet, InspectionDetailSheet } from './inspections';
import { AuditScreen } from './audit';
import { Verify } from './verify';
import { ChainScreen, CommitSheet, netLabel } from './chainui';
import { AgentScreen } from './agentui';
import { chain, getChainMode, setChainMode, type ChainMode } from './chain';
import { ORGS, attention, fmtAgo, me, orgMembers, incomingHandovers, type Person } from './data';
import { refreshFromServer, signOutUser, switchTo, switchUser } from './actions';
import { backendHost, backendOn, hasToken } from './api';
import type { FirearmTab, Nav, SheetState, Tab } from './nav';
import { TAGS } from './bits';

type Overlay = { k: 'firearm'; id: string; tab: FirearmTab } | { k: 'register' } | { k: 'a11y' };

const TABS: { k: Tab; label: string; icon: IconName }[] = [
  { k: 'home', label: 'Home', icon: 'home' },
  { k: 'firearms', label: 'Firearms', icon: 'gun' },
  { k: 'handovers', label: 'Handovers', icon: 'transfer' },
  { k: 'profile', label: 'Profile', icon: 'user' },
];
const ALL_TABS: Tab[] = ['home', 'firearms', 'handovers', 'inspections', 'audit', 'verify', 'agent', 'chain', 'profile'];

export default function App() {
  const [phase, setPhase] = useState<'welcome' | 'signin' | 'wallet' | 'app'>('welcome');
  const { a: a11y, update: setA11y, reset: resetA11y } = useA11y();
  const { layout, split, compact } = useLayout();
  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const [tab, setTab] = useState<Tab>('home');
  const [stack, setStack] = useState<Overlay[]>([]);
  const [online, setOnline] = useState(true);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const { state: wallet, connect, disconnect } = useWallet();
  const timers = useRef<number[]>([]);

  const toast = useCallback((s: string) => {
    setToastText(s);
    timers.current.push(window.setTimeout(() => setToastText(null), 2600));
  }, []);

  // Deep links for review: #home #firearms #firearm #custody #handovers #inspections #audit #verify #agent #chain #profile #register #accessibility #wallet
  useEffect(() => {
    const h = window.location.hash.replace('#', '');
    if (!h) return;
    const open = () => {
    setPhase('app');
    if ((ALL_TABS as string[]).includes(h)) setTab(h as Tab);
    else if (h === 'firearm') setStack([{ k: 'firearm', id: 'F-0012', tab: 'overview' }]);
    else if (h === 'custody') setStack([{ k: 'firearm', id: 'F-0012', tab: 'custody' }]);
    else if (h === 'documents') setStack([{ k: 'firearm', id: 'F-0004', tab: 'documents' }]);
    else if (h === 'register') setStack([{ k: 'register' }]);
    else if (h === 'accessibility') setStack([{ k: 'a11y' }]);
    else if (h === 'wallet') setPhase('wallet');
    else setPhase('welcome');
    };
    // With a server, the records must be loaded first. A deep link signs in as the demo supervisor if there is no session.
    if (!backendOn()) open();
    else (hasToken() ? refreshFromServer() : switchUser('mokoena')).then(open).catch(() => setPhase('signin'));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // With a server, other people's changes (a recipient accepting a handover) show up without a manual reload.
  useEffect(() => {
    if (!backendOn() || phase !== 'app') return;
    const pull = () => { if (document.visibilityState === 'visible') refreshFromServer().then(refresh).catch(() => undefined); };
    const t = window.setInterval(pull, 20000);
    document.addEventListener('visibilitychange', pull);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', pull); };
  }, [phase, refresh]);

  const wide = phase === 'app' && layout !== 'phone';

  const nav: Nav = {
    online, wide,
    setOnline: (v) => { if (v === online) return; setOnline(v); toast(v ? 'Back online.' : 'Offline (simulated). Records cannot be changed until you reconnect.'); },
    openAccessibility: () => { setSheet(null); setStack((s) => [...s, { k: 'a11y' }]); },
    openRegister: () => { setSheet(null); setStack((s) => [...s, { k: 'register' }]); },
    openFirearm: (id, t = 'overview') => { setSheet(null); if (wide && split) { setTab('firearms'); setStack([{ k: 'firearm', id, tab: t }]); } else setStack((s) => [...s, { k: 'firearm', id, tab: t }]); },
    goTab: (t) => { setSheet(null); setStack([]); setTab(t); },
    openSheet: setSheet,
    toast,
    changed: refresh,
  };
  const top = stack[stack.length - 1];
  const back = () => setStack((s) => s.slice(0, -1));
  const setFirearmTab = (t: FirearmTab) => setStack((s) => s.map((o, n) => (n === s.length - 1 && o.k === 'firearm' ? { ...o, tab: t } : o)));
  const signOut = () => { setSheet(null); setStack([]); setPhase('welcome'); setTab('home'); signOutUser(); };

  let body;
  if (phase === 'welcome') body = <Welcome onStart={() => setPhase('signin')} onSignIn={() => setPhase('signin')} />;
  else if (phase === 'signin') body = <SignIn onBack={() => setPhase('welcome')} onDone={async (id) => { await switchUser(id); setPhase('wallet'); }} />;
  else if (phase === 'wallet') body = <WalletScreen wallet={wallet} connect={connect} disconnect={disconnect} onBack={() => setPhase('signin')} onSkip={() => { setPhase('app'); setTab('home'); }} onContinue={() => { setPhase('app'); setTab('home'); }} />;
  else if (top?.k === 'a11y') body = <AccessibilityScreen nav={nav} state={a11y} update={setA11y} reset={resetA11y} onBack={back} />;
  else if (top?.k === 'register') body = <RegisterFirearm nav={nav} onClose={back} onDone={(id) => setStack((s) => [...s.slice(0, -1), { k: 'firearm', id, tab: 'overview' }])} />;
  else if (wide && split && (top?.k === 'firearm' || (!top && tab === 'firearms'))) {
    body = (
      <div className="split">
        <div className="split-list"><FirearmsScreen nav={nav} selectedId={top?.k === 'firearm' ? top.id : undefined} /></div>
        <div className="split-detail">
          {top?.k === 'firearm'
            ? <FirearmDetail key={top.id} id={top.id} tab={top.tab} onBack={back} nav={nav} embedded setTab={setFirearmTab} />
            : <div className="split-empty"><Empty brand icon="gun" title="Select a firearm" text="Pick a firearm on the left to see its record, custody, inspections and documents." /></div>}
        </div>
      </div>
    );
  } else if (top?.k === 'firearm') body = <FirearmDetail key={top.id} id={top.id} tab={top.tab} onBack={back} nav={nav} setTab={setFirearmTab} />;
  else if (tab === 'home') body = <Home nav={nav} />;
  else if (tab === 'firearms') body = <FirearmsScreen nav={nav} />;
  else if (tab === 'handovers') body = <HandoversScreen nav={nav} />;
  else if (tab === 'inspections') body = <InspectionsScreen nav={nav} />;
  else if (tab === 'audit') body = <AuditScreen nav={nav} />;
  else if (tab === 'verify') body = <Verify nav={nav} />;
  else if (tab === 'agent') body = <AgentScreen nav={nav} />;
  else if (tab === 'chain') body = <ChainScreen nav={nav} wallet={wallet} />;
  else body = <Profile nav={nav} a11ySummary={`Text ${a11y.text === 'xl' ? 'extra large' : a11y.text}${a11y.contrast ? ' · High contrast' : ''}${a11y.motion ? ' · Reduced motion' : ''}`} walletLabel={walletLabel(wallet)} />;

  const showTabs = phase === 'app' && !top && !wide;
  const navTab: Tab = wide && split && top?.k === 'firearm' ? 'firearms' : tab;
  const incoming = incomingHandovers().length;

  return (
    <div className={`stage${phase === 'welcome' ? ' splash' : ''}${wide ? ' wide' : ''}`}>
      <div className={`device${wide ? ` wide layout-${layout}${compact ? ' compact' : ''}` : ''}`}>
        {wide && <SideNav tab={navTab} nav={nav} netLabel={netLabel()} />}
        {wide ? (
          <div className="workspace">{phase === 'app' && !online && <div className="offline-bar" role="status"><Icon name="wifiOff" size={15} />Offline (simulated). Records cannot be changed until you reconnect.</div>}{body}</div>
        ) : (
          <>{phase === 'app' && !online && <div className="offline-bar" role="status"><Icon name="wifiOff" size={15} />Offline (simulated). Records cannot be changed until you reconnect.</div>}{body}</>
        )}
        {showTabs && (
          <nav className="tabbar" aria-label="Main">
            {TABS.map((t) => (
              <button key={t.k} className={tab === t.k ? 'on' : ''} aria-current={tab === t.k ? 'page' : undefined} onClick={() => nav.goTab(t.k)}>
                <Icon name={t.icon} size={22} /><span>{t.label}</span>{t.k === 'handovers' && incoming > 0 && <em className="tab-badge" aria-label={`${incoming} waiting for you`}>{incoming}</em>}
              </button>
            ))}
          </nav>
        )}
        {sheet && <SheetHost sheet={sheet} onClose={() => setSheet(null)} nav={nav} wallet={wallet} connect={connect} disconnect={disconnect} online={online}
          theme={a11y.theme} setTheme={(t) => setA11y({ theme: t })} signOut={signOut} />}
        <Toast text={toastText} />
      </div>
      <p className="caption">Sentinel prototype · firearm accountability · {backendOn() ? 'data comes from the Sentinel server and is fictional · blockchain activity is simulated' : 'all data, statuses and blockchain activity are simulated and fictional'}</p>
    </div>
  );
}

/* ------------------------------------------------------------------- Sheets */
interface HostProps { sheet: NonNullable<SheetState>; onClose: () => void; nav: Nav; wallet: WalletState; connect: (n: string) => void; disconnect: () => void; online: boolean; theme: Theme; setTheme: (t: Theme) => void; signOut: () => void }

const CAN: Record<string, { can: string[]; cannot: string[] }> = {
  Supervisor: { can: ['Register firearms', 'Start or cancel any handover, reject on behalf', 'Record inspections', 'Use the Operations Agent', 'Verify documents'], cannot: ['Accept a handover on behalf of someone else'] },
  Armourer: { can: ['Register firearms', 'Hold custody and start handovers', 'Add supporting documents', 'Verify documents'], cannot: ['Record inspections', 'Use the Operations Agent'] },
  'Response Officer': { can: ['Hold custody', 'Start handovers for firearms you hold', 'Accept or reject handovers sent to you'], cannot: ['Register firearms', 'Record inspections', 'Use the Operations Agent'] },
  Inspector: { can: ['Record inspections', 'View serial numbers', 'Verify documents'], cannot: ['Hold custody', 'Register firearms', 'Use the Operations Agent'] },
};

function SheetHost(p: HostProps) {
  const { sheet, onClose, nav } = p;
  const user = me();

  if (sheet.k === 'notif') {
    const items = attention();
    return (
      <Sheet title="Needs your attention" onClose={onClose}>
        {items.length === 0 ? <Empty brand icon="check" title="Nothing waiting" text="No handovers, inspections or documents need action." /> : (
          <div className="list">
            {items.map((a) => {
              const t = TAGS[a.tone] ?? TAGS.steel;
              return (
                <button key={a.id} className="act-row" onClick={() => (a.go.k === 'handovers' ? nav.goTab('handovers') : a.go.k === 'inspections' ? nav.goTab('inspections') : nav.openFirearm(a.go.id, (a.go.tab as FirearmTab) ?? 'overview'))}>
                  <i className={`dot dot-${a.tone}`} />
                  <span className="act-main"><b>{a.sub}<span className={`act-tag t-${a.tone}`}><Icon name={t.icon} size={12} />{t.label}</span></b><small>{a.text}</small></span>
                  <time>{fmtAgo(a.at)}</time>
                </button>
              );
            })}
          </div>
        )}
      </Sheet>
    );
  }
  if (sheet.k === 'handover') return <HandoverSheet spec={sheet.mode === 'request' ? { mode: 'request', firearmId: sheet.firearmId } : { mode: sheet.mode, id: sheet.id }} onClose={onClose} nav={nav} />;
  if (sheet.k === 'addDoc') return <AddDocSheet firearmId={sheet.firearmId} onClose={onClose} nav={nav} />;
  if (sheet.k === 'inspect') return <InspectSheet firearmId={sheet.firearmId} onClose={onClose} nav={nav} />;
  if (sheet.k === 'inspection') return <InspectionDetailSheet id={sheet.id} onClose={onClose} nav={nav} />;
  if (sheet.k === 'commit') return <CommitSheet docId={sheet.docId} wallet={p.wallet} onClose={onClose} nav={nav} />;

  if (sheet.k === 'wallet') {
    return (
      <Sheet title="My wallet" onClose={onClose}>
        <div className="note note-amber"><Icon name="info" size={17} /><span><b>Simulated wallet.</b> No real wallet is contacted. Solflare shows a wrong-network message first, and Backpack fails.</span></div>
        <WalletPicker wallet={p.wallet} connect={p.connect} disconnect={p.disconnect} />
        <p className="fine">Network shown: {netLabel()}. Wallet connection is not proof of organisation membership or permissions.</p>
      </Sheet>
    );
  }
  if (sheet.k === 'user') {
    return (
      <Sheet title="Switch demo user" onClose={onClose}>
        <p className="fine">Demo access only. Each user has different permissions, so a handover can be requested as one person and accepted as another. Real sign-in is enforced by the backend.</p>
        <div className="list group">
          {orgMembers(user.orgId).map((m: Person) => (
            <Row key={m.id} icon="user" title={`${m.name}${m.id === user.id ? ' (current)' : ''}`} sub={`${m.role} · ${m.unit}`} onClick={() => { void switchTo(nav, m.id); onClose(); }} />
          ))}
        </div>
      </Sheet>
    );
  }
  if (sheet.k === 'org') {
    const members = orgMembers(user.orgId);
    const o = ORGS[user.orgId];
    return (
      <Sheet title="Organisation and staff" onClose={onClose}>
        <div><div className="kv"><span>Name</span><b className="wrap">{o.name}</b></div><div className="kv"><span>Type</span><b>{o.type}</b></div><div className="kv"><span>Region</span><b>{o.region}</b></div></div>
        <div className="roster-head"><h4 className="sh">Staff</h4><small>{members.length} people</small></div>
        <ul className="roster">
          {members.map((m) => (
            <li key={m.id} className="roster-row"><span className="avatar">{m.initials}</span>
              <span className="roster-main"><b>{m.name}{m.id === user.id ? <> <em>(you)</em></> : null}</b><small>{m.unit}</small></span><span className="role-badge">{m.role}</span></li>
          ))}
        </ul>
        <p className="fine">Staff belong to one organisation. You only ever see your own organisation's records.</p>
      </Sheet>
    );
  }
  if (sheet.k === 'role') {
    const c = CAN[user.role];
    return (
      <Sheet title="Role and permissions" onClose={onClose}>
        <div className="kv"><span>Your role</span><b>{user.role}</b></div>
        <h4 className="sh">You can</h4><ul className="ticks">{c.can.map((x) => <li key={x}>{x}</li>)}</ul>
        <h4 className="sh">You cannot</h4><ul className="ticks no">{c.cannot.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="fine">Roles are simulated here. Real permissions are enforced by the backend for every request, never by this screen alone.</p>
      </Sheet>
    );
  }
  if (sheet.k === 'settings') {
    const mode = getChainMode();
    const setMode = (m: ChainMode) => { setChainMode(m); nav.changed(); nav.toast(m === 'mock' ? 'Using the simulated chain' : `${chain().network} is not connected yet`); };
    return (
      <Sheet title="App settings" onClose={onClose}>
        <div className="row"><span className="row-main"><b>Offline mode</b><small>Simulates having no connection</small></span><Switch on={!p.online} onChange={(v) => nav.setOnline(!v)} label="Offline mode" /></div>
        <div className="a-main"><b>Theme</b></div>
        <ThemeControl value={p.theme} onChange={p.setTheme} />
        <div className="a-main"><b>Chain backend</b></div>
        <div className="seg three" role="tablist">
          {(['mock', 'local', 'devnet'] as ChainMode[]).map((m) => <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{{ mock: 'Simulated', local: 'Local', devnet: 'Devnet' }[m]}</button>)}
        </div>
        <p className="fine">Local and Devnet need the Anchor program in chain/ to be deployed. Until then they refuse to submit, rather than pretend.</p>
        {backendOn()
          ? <><p className="fine">Data comes from the Sentinel server ({backendHost()}).</p><Button variant="secondary" icon="refresh" onClick={() => { refreshFromServer().then(() => { nav.changed(); nav.toast('Refreshed from the server'); }).catch((e) => nav.toast(e instanceof Error ? e.message : 'Could not refresh')); }}>Refresh from server</Button></>
          : <><p className="fine">Prototype data lives in this browser tab only.</p><Button variant="secondary" icon="refresh" onClick={() => window.location.reload()}>Reset demo data</Button></>}
        <p className="fine">Mainnet is never used.</p>
      </Sheet>
    );
  }
  // signout
  return (
    <Sheet title="Sign out?" onClose={onClose}>
      <p className="body">You will return to the welcome screen.</p>
      <div className="btn-pair"><Button variant="secondary" onClick={onClose}>Stay signed in</Button><Button variant="danger" onClick={p.signOut}>Sign out</Button></div>
    </Sheet>
  );
}
