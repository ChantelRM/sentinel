import { useRef, useState } from 'react';
import { Icon } from './icons';
import { backendHost, backendOn } from './api';
import { Avatar, Button, Chip, IconButton, Row, ScreenHeader } from './ui';
import { PEOPLE, ORGS, attention, diverse, demoUsers, fmtAgo, me, orgAudit, orgId0, incomingHandovers, type Person } from './data';
import { TAGS } from './bits';
import { agentAllowed, SUGGESTIONS } from './agent';
import type { Nav } from './nav';
import { Logo } from './logos';
import { HomeWave } from './wave';
import { useWaveField } from './splash';

/* ------------------------------------------------------------------ Welcome */
const SLIDES = [
  { h: 'Evidence. Accounted for.', p: 'Firearm accountability for private security companies. Know who holds what, and be able to prove it.' },
  { h: 'Custody changes only when accepted.', p: 'A handover moves a firearm only when the named recipient accepts it. Every step is recorded in the audit history.' },
  { h: 'Records stay private.', p: 'Only a fingerprint of a document is ever committed to Solana. Serial numbers and personal details stay with your organisation.' },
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
        <div className="wordmark-sub">FIREARM ACCOUNTABILITY</div>
      </div>
      <div className="welcome-bottom">
        <h2 key={i} className="slide-h">{SLIDES[i].h}</h2>
        <p key={`p${i}`} className="slide-p">{SLIDES[i].p}</p>
        <div className="dots" role="tablist" aria-label="Introduction slides">
          {SLIDES.map((_, n) => <button key={n} role="tab" aria-selected={n === i} aria-label={`Slide ${n + 1}`} className={n === i ? 'on' : ''} onClick={() => go(n)} />)}
        </div>
        <Button onClick={onStart} icon="arrowR">Get Started</Button>
        <button className="link-btn" onClick={onSignIn}>Sign In</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Sign in */
export function SignIn({ onBack, onDone }: { onBack: () => void; onDone: (userId: string) => void | Promise<void> }) {
  const [email, setEmail] = useState('mokoena@metroarmedresponse.example');
  const [pw, setPw] = useState('prototype');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<{ email?: string; pw?: string }>({});
  const [busy, setBusy] = useState(false);
  const [srvErr, setSrvErr] = useState('');
  const go = async (id: string) => {
    setBusy(true); setSrvErr('');
    try { if (!backendOn()) await new Promise((r) => setTimeout(r, 600)); await onDone(id); }
    catch (e) { setSrvErr(e instanceof Error ? e.message : 'Could not sign in.'); setBusy(false); }
  };
  const submit = () => {
    const e: { email?: string; pw?: string } = {};
    if (!email.trim()) e.email = 'Enter your work email.';
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'That does not look like an email address.';
    if (!pw) e.pw = 'Enter your password.';
    setErr(e);
    if (e.email || e.pw) return;
    void go('mokoena');
  };
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Sign in to Sentinel" onBack={onBack} sub="Access your organisation's firearm register." />
      <form className="screen pad" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <div className="note note-amber"><Icon name="info" size={17} />{backendOn()
          ? <span><b>Demo sign-in.</b> Connected to the Sentinel server ({backendHost()}). Real company sign-in is not built yet, so this only picks a fictional user.</span>
          : <span><b>Prototype sign-in.</b> Simulated. This is not real authentication. Real sign-in and permissions are enforced by the backend.</span>}</div>
        {srvErr && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span>{srvErr}</span></div>}
        <label className="field" htmlFor="si-email"><span>Work email</span>
          <input id="si-email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!err.email} />
          {err.email && <em className="err">{err.email}</em>}
        </label>
        <label className="field" htmlFor="si-pw"><span>Password</span>
          <div className="input-wrap">
            <input id="si-pw" type={show ? 'text' : 'password'} autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!err.pw} />
            <button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}><Icon name={show ? 'eyeOff' : 'eye'} size={19} /></button>
          </div>
          {err.pw && <em className="err">{err.pw}</em>}
        </label>
        <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</Button>

        <div className="demo-box">
          <h4><Icon name="user" size={16} />Demo access</h4>
          <p className="fine">Explore Metro Armed Response, a fictional company, with fictional records. No account or wallet needed. Pick who to explore as. You can switch later from Profile.</p>
          <div className="list group">
            {demoUsers().map((p) => <DemoUserRow key={p.id} p={p} onPick={() => void go(p.id)} />)}
          </div>
        </div>
        <p className="fine center">Connecting a Solana wallet is separate. A wallet is not a login.</p>
      </form>
    </div>
  );
}
const ROLE_NOTE: Record<string, string> = {
  Supervisor: 'Operations Agent, closing the loop on everything', Armourer: 'Registers firearms, issues custody', 'Response Officer': 'Receives and hands over firearms', Inspector: 'Records inspections',
};
function DemoUserRow({ p, onPick }: { p: Person; onPick: () => void }) {
  return <Row icon="user" title={p.name} sub={`${p.role} · ${ROLE_NOTE[p.role]}`} onClick={onPick} />;
}

/* --------------------------------------------------------------------- Home */
export function Home({ nav }: { nav: Nav }) {
  const user = me();
  const attn = attention();
  const activity = orgAudit().slice(0, 5);
  const incoming = incomingHandovers().length;
  const canAgent = agentAllowed();
  return (
    <div className="screen-wrap">
      <header className="hdr home-hdr">
        <div className="hdr-row">
          <button className="brand-link" onClick={() => { nav.goTab('home'); document.querySelector('.screen.home')?.scrollTo({ top: 0, behavior: 'smooth' }); }} aria-label="Sentinel, go to Home">
            <Logo size={30} />
            <div className="brand"><b>SENTINEL</b><small>Firearm accountability</small></div>
          </button>
          <div className="hdr-right">
            <button className={`conn${nav.online ? '' : ' off'}`} aria-label={nav.online ? 'Online. Tap to simulate offline mode' : 'Offline. Tap to go back online'} onClick={() => nav.setOnline(!nav.online)}>
              <Icon name={nav.online ? 'wifi' : 'wifiOff'} size={14} />{nav.online ? 'Online' : 'Offline'}
            </button>
            <IconButton icon="bell" label="Needs attention" badge={attn.length} onClick={() => nav.openSheet({ k: 'notif' })} />
            <IconButton icon="access" label="Accessibility settings" onClick={nav.openAccessibility} />
          </div>
        </div>
      </header>
      <div className="screen pad home">
        <HomeWave />
        <div className="greet">
          <small>Good morning,</small>
          <h1>{user.name}</h1>
          <p>{user.unit}<span aria-hidden="true"> · </span><span className="org">{ORGS[orgId0()].name}</span></p>
          <Chip tone="steel" icon="shield">{user.role}</Chip>
        </div>

        {!nav.online && <div className="note note-amber"><Icon name="wifiOff" size={17} /><span><b>Offline (simulated).</b> Changes cannot be recorded until you are back online. Nothing is queued in this prototype.</span></div>}

        <div className="ws-actions" role="group" aria-label="Quick actions">
          <button onClick={() => nav.openRegister()}><span><Icon name="gun" size={28} /></span>Register Firearm</button>
          <button onClick={() => nav.openSheet({ k: 'handover', mode: 'request' })}><span><Icon name="transfer" size={28} /></span><span className="lbl">Record Handover{incoming > 0 && <span className="cnt-badge" aria-label={`${incoming} waiting for you`}>{incoming}</span>}</span></button>
          <button onClick={() => nav.openSheet({ k: 'inspect' })}><span><Icon name="clipboard" size={28} /></span>Log Inspection</button>
          <button onClick={() => nav.goTab('verify')}><span><Icon name="shieldCheck" size={28} /></span>Verify Record</button>
        </div>

        <div className="agent-block">
          <button className="agent-card" onClick={() => nav.goTab('agent')}>
            <span className="agent-ico"><Icon name="spark" size={22} /></span>
            <span><b>Sentinel Operations Agent</b><small>{canAgent ? 'Ask for a briefing, outstanding handovers, overdue inspections or an audit draft.' : 'Available to supervisors. Switch demo user to try it.'}</small></span>
            <Icon name="chevR" size={18} />
          </button>
          {canAgent && (
            <div className="agent-try">
              <small className="cap">Try asking</small>
              <div className="chips-wrap">
                {SUGGESTIONS.slice(0, 2).map((s) => <button key={s} className="fchip wrap" onClick={() => nav.goTab('agent')}>{s}</button>)}
              </div>
            </div>
          )}
        </div>

        <section aria-labelledby="h-attn">
          <div className="sec-head">
            <h3 id="h-attn">Needs your attention {attn.length > 0 && <span className="cnt-badge">{attn.length}</span>}</h3>
            {attn.length > 4 && <button className="link-btn sm" onClick={() => nav.openSheet({ k: 'notif' })}>View all</button>}
          </div>
          {attn.length === 0 ? <p className="fine">Nothing needs attention right now.</p> : (
            <div className="list attn">
              {diverse(attn, 4).map((a) => {
                const t = TAGS[a.tone] ?? TAGS.steel;
                return (
                  <button key={a.id} className="act-row" onClick={() => (a.go.k === 'handovers' ? nav.goTab('handovers') : a.go.k === 'inspections' ? nav.goTab('inspections') : nav.openFirearm(a.go.id, (a.go.tab as never) ?? 'overview'))}>
                    <i className={`dot dot-${a.tone}`} aria-hidden="true" />
                    <span className="act-main"><b>{a.sub}<span className={`act-tag t-${a.tone}`}><Icon name={t.icon} size={12} />{t.label}</span></b><small>{a.text}</small></span>
                    <time>{fmtAgo(a.at)}</time>
                    <Icon name="chevR" size={16} />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="h-act">
          <div className="sec-head"><h3 id="h-act">Recent activity</h3><button className="link-btn sm" onClick={() => nav.goTab('audit')}>Audit history</button></div>
          <div className="list rail">
            {activity.map((e) => (
              <button key={e.id} className="act-row" onClick={() => (e.firearmId ? nav.openFirearm(e.firearmId, 'audit') : nav.goTab('audit'))}>
                <i className={`dot dot-${e.tone}`} aria-hidden="true" />
                <span className="act-main"><b>{e.firearmId ?? e.entityId}</b><small>{e.action}</small></span>
                <time>{fmtAgo(e.at)}</time>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Profile */
export function Profile({ nav, walletLabel, a11ySummary }: { nav: Nav; walletLabel: string; a11ySummary: string }) {
  const user = me();
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Profile" right={<IconButton icon="gear" label="App settings" onClick={() => nav.openSheet({ k: 'settings' })} />} />
      <div className="screen pad">
        <div className="profile-card">
          <Avatar initials={user.initials} size={60} />
          <div><h2>{user.name}</h2><p>{user.unit}</p><Chip tone="steel">{user.role}</Chip></div>
        </div>
        <div className="list group">
          <Row icon="user" title="Switch demo user" sub={`Signed in as ${user.role}`} onClick={() => nav.openSheet({ k: 'user' })} />
          <Row icon="wallet" title="My wallet" sub={walletLabel} onClick={() => nav.openSheet({ k: 'wallet' })} />
          <Row icon="building" title="Organisation and staff" sub={ORGS[user.orgId].name} onClick={() => nav.openSheet({ k: 'org' })} />
          <Row icon="shield" title="Role and permissions" sub={user.role} onClick={() => nav.openSheet({ k: 'role' })} />
        </div>
        <div className="list group">
          <Row icon="clipboard" title="Inspections" onClick={() => nav.goTab('inspections')} />
          <Row icon="history" title="Audit history" onClick={() => nav.goTab('audit')} />
          <Row icon="shieldCheck" title="Verify record" onClick={() => nav.goTab('verify')} />
          <Row icon="spark" title="Operations Agent" sub={agentAllowed() ? 'Ask about your records' : 'Supervisors only'} onClick={() => nav.goTab('agent')} />
          <Row icon="link" title="Solana status" sub="Network, wallet and commitments" onClick={() => nav.goTab('chain')} />
        </div>
        <div className="list group">
          <Row icon="eye" title="Accessibility" sub={a11ySummary} onClick={nav.openAccessibility} />
          <Row icon="gear" title="App settings" sub={nav.online ? 'Online' : 'Offline mode on'} onClick={() => nav.openSheet({ k: 'settings' })} />
          <Row icon="logout" title="Sign out" onClick={() => nav.openSheet({ k: 'signout' })} />
        </div>
        <p className="fine center">Sentinel prototype · fictional data only · {Object.keys(PEOPLE).length} demo users</p>
      </div>
    </div>
  );
}
