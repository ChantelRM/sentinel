import { useState } from 'react';
import { Icon } from './icons';
import { Avatar, Button, Empty, HandoverChip, IconButton, ScreenHeader, Sheet, Switch } from './ui';
import {
  PEOPLE, eligibleRecipients, firearmsFor, fmtShort, getFirearm, getHandover, handoverBlockReason, incomingHandovers, me, orgHandovers, pendingHandovers, personName,
  type Handover,
} from './data';
import { Select } from './select';
import { requestHandoverA, resolveHandoverA, switchTo } from './actions';
import { backendOn, simNote } from './api';
import type { Nav } from './nav';

type TabId = 'mine' | 'all' | 'history';

function HandoverCard({ h, nav }: { h: Handover; nav: Nav }) {
  const f = getFirearm(h.firearmId);
  const pending = h.state === 'Awaiting acceptance';
  const mineIn = pending && h.toId === me().id;
  const canCancel = pending && (h.fromId === me().id || h.requestedBy === me().id || me().role === 'Supervisor');
  const canReject = pending && (h.toId === me().id || me().role === 'Supervisor');
  const recipient = PEOPLE[h.toId];
  return (
    <div className="card xfer">
      <button className="xfer-head" onClick={() => nav.openFirearm(h.firearmId, 'custody')} aria-label={`Open ${h.firearmId}`}>
        <span className="xfer-main"><b><span className="mono">{h.firearmId}</span> {f ? `${f.make} ${f.model}` : ''}</b><small className="mono">{h.id}</small></span>
        <HandoverChip state={h.state} />
      </button>
      <div className="xfer-route" aria-label={`From ${personName(h.fromId)} to ${personName(h.toId)}`}>
        <Avatar initials={PEOPLE[h.fromId].initials} size={30} /><span>{h.fromId === me().id ? 'You' : personName(h.fromId)}</span>
        <Icon name="arrowR" size={16} />
        <Avatar initials={recipient.initials} size={30} /><span>{h.toId === me().id ? 'You' : personName(h.toId)}</span>
      </div>
      <p className="body">{h.reason}</p>
      <small className="fine">Requested {fmtShort(h.requestedAt)}{h.respondedAt ? ` · ${h.state.toLowerCase()} ${fmtShort(h.respondedAt)}` : ''}{h.rejectReason ? `. Reason: ${h.rejectReason}` : ''}{h.failReason ? `. ${h.failReason}` : ''}</small>
      {mineIn && (
        <div className="btn-pair">
          <Button icon="check" onClick={() => nav.openSheet({ k: 'handover', mode: 'accept', id: h.id })}>Accept</Button>
          <Button variant="danger" icon="x" onClick={() => nav.openSheet({ k: 'handover', mode: 'reject', id: h.id })}>Reject</Button>
        </div>
      )}
      {pending && !mineIn && (
        <div className="stack">
          <p className="fine">Custody stays with {personName(h.fromId)} until {personName(h.toId)} accepts.</p>
          {canReject && h.toId !== me().id && me().role === 'Supervisor' && <Button variant="secondary" onClick={() => nav.openSheet({ k: 'handover', mode: 'reject', id: h.id })}>Reject on behalf (supervisor)</Button>}
          {canCancel && <Button variant="secondary" onClick={() => nav.openSheet({ k: 'handover', mode: 'cancel', id: h.id })}>Cancel request</Button>}
          <button className="link-btn sm demo-switch" onClick={() => switchTo(nav, h.toId)}>Demo: continue as {personName(h.toId)} to accept</button>
        </div>
      )}
    </div>
  );
}

export function HandoversScreen({ nav }: { nav: Nav }) {
  const [tab, setTab] = useState<TabId>(incomingHandovers().length ? 'mine' : 'all');
  const mine = incomingHandovers();
  const all = pendingHandovers();
  const hist = orgHandovers().filter((h) => h.state !== 'Awaiting acceptance');
  const rows = tab === 'mine' ? mine : tab === 'all' ? all : hist;
  const tabs: { k: TabId; label: string }[] = [{ k: 'mine', label: `For me (${mine.length})` }, { k: 'all', label: `Awaiting (${all.length})` }, { k: 'history', label: `History (${hist.length})` }];
  const empty = { mine: ['Nothing waiting for you', 'Handovers sent to you will appear here to accept or reject.'], all: ['No handovers awaiting acceptance', 'Every requested handover has been answered.'], history: ['No history yet', 'Accepted, rejected and cancelled handovers appear here.'] }[tab];
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Handovers" sub="Custody changes only when the recipient accepts." onBack={nav.wide ? undefined : () => nav.goTab('home')}
        right={<IconButton icon="plus" label="Record a handover" onClick={() => nav.openSheet({ k: 'handover', mode: 'request' })} />} />
      <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>{t.label}</button>)}</div>
      <div className="screen pad">
        {rows.length === 0 ? <Empty brand icon="transfer" title={empty[0]} text={empty[1]} /> : <div className="cards">{rows.map((h) => <HandoverCard key={h.id} h={h} nav={nav} />)}</div>}
        <p className="fine">Handovers are recorded on the Sentinel server{backendOn() ? '' : ' (simulated here)'}. Nothing about custody is written to Solana.</p>
      </div>
    </div>
  );
}

/** Request, accept, reject or cancel. Every state change needs a person to press the confirm button. */
export function HandoverSheet({ spec, onClose, nav }: { spec: { mode: 'request'; firearmId?: string } | { mode: 'accept' | 'reject' | 'cancel'; id: string }; onClose: () => void; nav: Nav }) {
  const h = spec.mode === 'request' ? undefined : getHandover(spec.id);
  const choices = firearmsFor().filter((f) => !handoverBlockReason(f));
  const [fid, setFid] = useState(spec.mode === 'request' ? spec.firearmId ?? '' : h?.firearmId ?? '');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [fail, setFail] = useState(false);
  const [err, setErr] = useState('');
  const [fe, setFe] = useState<{ f?: string; to?: string; reason?: string }>({});
  const f = getFirearm(fid);
  const title = { request: 'Record a handover', accept: 'Accept handover', reject: 'Reject handover', cancel: 'Cancel handover request' }[spec.mode];

  const done = (m: string) => { nav.changed(); nav.toast(m); onClose(); };
  const run = async () => {
    setErr('');
    try {
      if (spec.mode === 'request') {
        const e: typeof fe = {};
        if (!f) e.f = 'Choose a firearm.';
        if (!to) e.to = 'Choose who should receive custody.';
        if (reason.trim().length < 10) e.reason = 'Give a reason of at least 10 characters.';
        setFe(e); if (Object.keys(e).length) return;
        const x = await requestHandoverA(fid, to, reason.trim(), fail && !backendOn());
        done(x.state === 'Failed' ? 'Request failed. Nothing changed (simulated)' : `Handover ${x.id} requested. Custody has not changed.`);
      } else if (spec.mode === 'accept') { await resolveHandoverA(spec.id, 'Accepted'); done(`You now hold ${h!.firearmId}. Recorded${simNote()}`); }
      else if (spec.mode === 'reject') { await resolveHandoverA(spec.id, 'Rejected', reason.trim() || undefined); done('Handover rejected. Custody unchanged.'); }
      else { await resolveHandoverA(spec.id, 'Cancelled'); done('Handover request cancelled.'); }
    } catch (x) { setErr(x instanceof Error ? x.message : 'Could not complete this.'); }
  };
  const wrongUser = spec.mode === 'accept' && h && h.toId !== me().id;

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="note note-steel"><Icon name="info" size={17} /><span>{spec.mode === 'request' ? 'Custody does not change when you send this. It changes only after the recipient accepts.' : `This is recorded on the Sentinel server${backendOn() ? '' : ' (simulated)'} and added to the audit history.`}</span></div>
      {spec.mode === 'request' && !spec.firearmId && (
        <label className="field" htmlFor="h-f"><span>Firearm</span>
          <Select id="h-f" value={fid} placeholder="Choose a firearm…" invalid={!!fe.f} onChange={(v) => { setFid(v); setFe({ ...fe, f: undefined }); }}
            options={choices.map((c) => ({ value: c.id, label: `${c.id} · ${c.make} ${c.model}`, sub: `Held by ${personName(c.custodianId)}` }))} />{fe.f && <em className="err" role="alert">{fe.f}</em>}</label>
      )}
      {(f || h) && (
        <div className="card">
          <div className="kv"><span>Firearm</span><b className="wrap"><span className="mono">{(f ?? getFirearm(h!.firearmId))?.id}</span> · {(f ?? getFirearm(h!.firearmId))?.make} {(f ?? getFirearm(h!.firearmId))?.model}</b></div>
          <div className="kv"><span>From (recorded custodian)</span><b>{personName(h ? h.fromId : f!.custodianId)}</b></div>
          {h && <div className="kv"><span>To</span><b>{personName(h.toId)}{h.toId === me().id ? ' (you)' : ''}</b></div>}
          {h && <div className="kv"><span>Reason</span><b className="wrap">{h.reason}</b></div>}
        </div>
      )}
      {spec.mode === 'request' && f && (
        <>
          <div role="radiogroup" aria-label="Recipient" className="pick-list">
            {eligibleRecipients(f).map((p) => (
              <button key={p.id} role="radio" aria-checked={to === p.id} className={`pick${to === p.id ? ' on' : ''}`} onClick={() => { setTo(p.id); setFe({ ...fe, to: undefined }); }}>
                <Avatar initials={p.initials} size={36} /><span className="pick-main"><b>{p.name}</b><small>{p.role} · {p.unit}</small></span>
              </button>
            ))}
            {fe.to && <em className="err" role="alert">{fe.to}</em>}
          </div>
          <div className="field"><label htmlFor="h-r"><span>Reason</span></label>
            <textarea id="h-r" rows={3} maxLength={200} value={reason} placeholder="Why is custody changing?" onChange={(e) => { setReason(e.target.value); setFe({ ...fe, reason: undefined }); }} aria-invalid={!!fe.reason} />
            {fe.reason && <em className="err" role="alert">{fe.reason}</em>}</div>
          {!backendOn() && (<div className="row"><span className="row-main"><b>Simulate a server error</b><small>For review only. Shows the Failed state.</small></span><Switch on={fail} onChange={setFail} label="Simulate a server error" /></div>)}
        </>
      )}
      {spec.mode === 'accept' && <p className="body">Accepting makes you the recorded custodian. Until you accept, {h && personName(h.fromId)} remains the custodian.</p>}
      {spec.mode === 'reject' && <div className="field"><label htmlFor="h-rj"><span>Reason (optional)</span></label><textarea id="h-rj" rows={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tell the sender why" /><p className="fine">Custody stays with {h && personName(h.fromId)}.</p></div>}
      {spec.mode === 'cancel' && <p className="body">Custody stays with {h && personName(h.fromId)} and {h && personName(h.toId)} will no longer see this request.</p>}
      {wrongUser && <div className="note note-amber"><Icon name="lock" size={17} /><span><b>Only {personName(h!.toId)} can accept this.</b> Being a supervisor does not allow accepting for someone else.</span></div>}
      {!nav.online && <div className="note note-amber"><Icon name="wifiOff" size={17} /><span>You are offline. Go back online to continue.</span></div>}
      {err && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span><b>Not recorded.</b> {err}</span></div>}
      <div className="stack">
        {wrongUser ? <Button icon="user" onClick={() => switchTo(nav, h!.toId)}>Demo: continue as {personName(h!.toId)}</Button>
          : <Button icon={spec.mode === 'reject' || spec.mode === 'cancel' ? 'x' : 'check'} variant={spec.mode === 'reject' ? 'danger' : 'primary'} disabled={!nav.online || (spec.mode !== 'request' && !h)} onClick={run}>
            {{ request: 'Confirm and send request', accept: 'Confirm and accept custody', reject: 'Confirm rejection', cancel: 'Confirm cancellation' }[spec.mode]}</Button>}
        <Button variant="secondary" onClick={onClose}>Keep as is</Button>
      </div>
    </Sheet>
  );
}
