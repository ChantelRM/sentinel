import { useState } from 'react';
import { Icon } from './icons';
import { Avatar, Button, Chip, Empty, ScreenHeader, Sheet, Switch } from './ui';
import { Loader } from './logos';
import type { Nav } from './nav';
import type { WalletState } from './wallet';
import {
  EVIDENCE, ME, PEOPLE, TRANSFERS, fmtShort, getIncident, incomingTransfers, outgoingTransfers, personName, requestTransfer, resolveTransfer,
  type Evidence, type Transfer,
} from './data';

const TONE = { 'Pending Acceptance': 'amber', Accepted: 'sage', Rejected: 'red', Cancelled: 'steel' } as const;
const ICON = { 'Pending Acceptance': 'clock', Accepted: 'check', Rejected: 'x', Cancelled: 'x' } as const;
export const TransferChip = ({ status }: { status: Transfer['status'] }) => <Chip tone={TONE[status]} icon={ICON[status]}>{status === 'Pending Acceptance' ? 'Pending acceptance' : status}</Chip>;

type TabId = 'incoming' | 'outgoing' | 'history';

function TransferCard({ x, nav }: { x: Transfer; nav: Nav }) {
  const e = EVIDENCE.find((v) => v.id === x.evidenceId);
  const inc = getIncident(x.incidentId);
  const pending = x.status === 'Pending Acceptance';
  return (
    <div className="card xfer">
      <button className="xfer-head" onClick={() => nav.openIncident(x.incidentId, 'evidence')} aria-label={`Open ${x.evidenceId} in ${x.incidentId}`}>
        <span className="xfer-main"><b><span className="mono">{x.evidenceId}</span> {e ? e.fileName : ''}</b><small><span className="mono">{x.incidentId}</span>{inc ? ` · ${inc.title}` : ''}</small></span>
        <TransferChip status={x.status} />
      </button>
      <div className="xfer-route" aria-label={`From ${personName(x.fromId)} to ${personName(x.toId)}`}>
        <Avatar initials={PEOPLE[x.fromId].initials} size={30} /><span>{x.fromId === ME ? 'You' : personName(x.fromId)}</span>
        <Icon name="arrowR" size={16} />
        <Avatar initials={PEOPLE[x.toId].initials} size={30} /><span>{x.toId === ME ? 'You' : personName(x.toId)}</span>
      </div>
      <p className="body">{x.reason}</p>
      <small className="fine">
        Requested {fmtShort(x.requestedAt)}{x.respondedAt ? ` · ${x.status} ${fmtShort(x.respondedAt)}` : ''}
        {x.rejectReason ? `. Reason: ${x.rejectReason}` : ''}
      </small>
      {pending && x.toId === ME && (
        <div className="btn-pair">
          <Button icon="check" onClick={() => nav.openSheet({ k: 'transfer', mode: 'accept', transferId: x.id })}>Accept</Button>
          <Button variant="danger" icon="x" onClick={() => nav.openSheet({ k: 'transfer', mode: 'reject', transferId: x.id })}>Reject</Button>
        </div>
      )}
      {pending && x.fromId === ME && <Button variant="secondary" onClick={() => nav.openSheet({ k: 'transfer', mode: 'cancel', transferId: x.id })}>Cancel request</Button>}
      {pending && x.toId === ME && <p className="fine">Custody stays with {personName(x.fromId)} until you accept.</p>}
    </div>
  );
}

export function TransfersScreen({ nav, initialTab = 'incoming', onBack }: { nav: Nav; initialTab?: TabId; onBack: () => void }) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const incoming = incomingTransfers();
  const outgoing = outgoingTransfers();
  const history = TRANSFERS.filter((x) => x.status !== 'Pending Acceptance').sort((a, b) => (b.respondedAt?.getTime() ?? 0) - (a.respondedAt?.getTime() ?? 0));
  const tabs: { k: TabId; label: string }[] = [
    { k: 'incoming', label: `Incoming (${incoming.length})` }, { k: 'outgoing', label: `Sent (${outgoing.length})` }, { k: 'history', label: 'History' },
  ];
  const rows = tab === 'incoming' ? incoming : tab === 'outgoing' ? outgoing : history;
  const empty = {
    incoming: ['Nothing waiting for you', 'Transfers sent to you will appear here for you to accept or reject.'],
    outgoing: ['No transfers sent', 'Open registered evidence you hold and choose Request transfer.'],
    history: ['No history yet', 'Accepted, rejected and cancelled transfers will appear here.'],
  }[tab];
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Custody transfers" onBack={onBack} sub="Custody changes only when the recipient accepts." />
      <div className="tabs" role="tablist">
        {tabs.map((t) => <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>{t.label}</button>)}
      </div>
      <div className="screen pad">
        {rows.length === 0 ? <Empty brand icon="transfer" title={empty[0]} text={empty[1]} /> : <div className="cards">{rows.map((x) => <TransferCard key={x.id} x={x} nav={nav} />)}</div>}
        <p className="fine">Transfers are simulated in this prototype. Nothing is recorded on Solana.</p>
      </div>
    </div>
  );
}

/** Request, accept, reject or cancel a transfer. Signing is simulated and no wallet is contacted. */
export function TransferSheet({ spec, wallet, online, onClose, onConnect, onDone }: {
  spec: { mode: 'request'; evidence: Evidence } | { mode: 'accept' | 'reject' | 'cancel'; transfer: Transfer };
  wallet: WalletState; online: boolean; onClose: () => void; onConnect: () => void; onDone: (msg: string) => void;
}) {
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [fail, setFail] = useState(false);
  const [signing, setSigning] = useState(false);
  const [err, setErr] = useState('');
  const [fieldErr, setFieldErr] = useState<{ to?: string; reason?: string }>({});
  const connected = wallet.status === 'connected';
  const needsWallet = spec.mode === 'request' || spec.mode === 'accept';
  const e = spec.mode === 'request' ? spec.evidence : EVIDENCE.find((v) => v.id === spec.transfer.evidenceId)!;
  const x = spec.mode === 'request' ? null : spec.transfer;
  const title = { request: 'Request transfer', accept: 'Accept transfer', reject: 'Reject transfer', cancel: 'Cancel transfer request' }[spec.mode];

  const apply = () => {
    if (spec.mode === 'request') { const t = requestTransfer(e.id, to, reason.trim()); onDone(`Transfer requested to ${personName(t.toId)} (simulated)`); }
    else if (spec.mode === 'accept') { resolveTransfer(x!.id, 'Accepted'); onDone(`You now hold ${e.id} (simulated)`); }
    else if (spec.mode === 'reject') { resolveTransfer(x!.id, 'Rejected', reason.trim() || undefined); onDone('Transfer rejected'); }
    else { resolveTransfer(x!.id, 'Cancelled'); onDone('Transfer request cancelled'); }
    onClose();
  };
  const submit = () => {
    if (spec.mode === 'request') {
      const fe: typeof fieldErr = {};
      if (!to) fe.to = 'Choose who should receive custody.';
      if (reason.trim().length < 10) fe.reason = 'Give a reason of at least 10 characters.';
      setFieldErr(fe); if (Object.keys(fe).length) return;
    }
    setErr('');
    if (!needsWallet) { apply(); return; }
    setSigning(true);
    window.setTimeout(() => {
      setSigning(false);
      if (fail) { setErr('The wallet request was rejected (simulated). Nothing was sent.'); return; }
      apply();
    }, 1300);
  };

  const blocked = !online ? 'You are offline. Go back online to continue.' : null;
  const go = { request: 'Sign and send request (simulated)', accept: 'Sign and accept (simulated)', reject: 'Reject transfer', cancel: 'Cancel request' }[spec.mode];

  return (
    <Sheet title={title} onClose={onClose}>
      {signing ? <div className="stage-row" role="status"><Loader size={18} />Waiting for wallet signature (simulated)…</div> : (
        <>
          <div className="note note-amber"><Icon name="info" size={17} /><span><b>Simulated.</b> {needsWallet ? 'This shows how signing a custody change will work. No transaction is sent.' : 'This is recorded on the server in the real system. Here it only changes the prototype.'}</span></div>
          <div className="card">
            <div className="kv"><span>Evidence</span><b className="wrap"><span className="mono">{e.id}</span> · {e.fileName}</b></div>
            <div className="kv"><span>Incident</span><b className="wrap"><span className="mono">{e.incidentId}</span></b></div>
            {x && <div className="kv"><span>From</span><b>{personName(x.fromId)}</b></div>}
            {x && <div className="kv"><span>To</span><b>{personName(x.toId)}{x.toId === ME ? ' (you)' : ''}</b></div>}
            {x && <div className="kv"><span>Reason</span><b className="wrap">{x.reason}</b></div>}
            {!x && <div className="kv"><span>Current custodian</span><b>You</b></div>}
          </div>

          {spec.mode === 'request' && (
            <>
              <div role="radiogroup" aria-label="Recipient" className="pick-list">
                {Object.values(PEOPLE).filter((p) => p.id !== ME).map((p) => (
                  <button key={p.id} role="radio" aria-checked={to === p.id} className={`pick${to === p.id ? ' on' : ''}`} onClick={() => { setTo(p.id); setFieldErr((f) => ({ ...f, to: undefined })); }}>
                    <Avatar initials={p.initials} size={36} />
                    <span className="pick-main"><b>{p.name}</b><small>{p.role} · {p.unit}</small></span>
                  </button>
                ))}
                {fieldErr.to && <em className="err" role="alert">{fieldErr.to}</em>}
              </div>
              <div className="field">
                <label htmlFor="t-reason"><span>Reason</span></label>
                <textarea id="t-reason" value={reason} maxLength={200} rows={3} placeholder="Why is custody changing?" aria-invalid={!!fieldErr.reason}
                  onChange={(ev) => { setReason(ev.target.value); setFieldErr((f) => ({ ...f, reason: undefined })); }} />
                {fieldErr.reason && <em className="err" role="alert">{fieldErr.reason}</em>}
              </div>
              <p className="fine">Evidence stays with you until the recipient accepts.</p>
            </>
          )}
          {spec.mode === 'accept' && <p className="body">Accepting makes you the custodian of this evidence. Until you accept, it stays with {personName(x!.fromId)}.</p>}
          {spec.mode === 'reject' && (
            <div className="field">
              <label htmlFor="t-rej"><span>Reason (optional)</span></label>
              <textarea id="t-rej" value={reason} maxLength={200} rows={3} placeholder="Tell the sender why" onChange={(ev) => setReason(ev.target.value)} />
              <p className="fine">The evidence stays with {personName(x!.fromId)}.</p>
            </div>
          )}
          {spec.mode === 'cancel' && <p className="body">The evidence stays with you and {personName(x!.toId)} will no longer see this request.</p>}

          {needsWallet && !connected && <div className="note note-steel"><Icon name="wallet" size={17} /><span>This is signed with your wallet. Connect one to continue.</span></div>}
          {blocked && <div className="note note-amber"><Icon name="wifiOff" size={17} /><span>{blocked}</span></div>}
          {err && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span><b>Not sent.</b> {err}</span></div>}
          {needsWallet && <div className="row"><span className="row-main"><b>Simulate a failed signature</b><small>For review only.</small></span><Switch on={fail} onChange={setFail} label="Simulate a failed signature" /></div>}
          <div className="stack">
            {needsWallet && !connected
              ? <Button icon="wallet" onClick={onConnect}>Connect wallet</Button>
              : <Button icon={spec.mode === 'reject' || spec.mode === 'cancel' ? 'x' : 'link'} variant={spec.mode === 'reject' ? 'danger' : 'primary'} disabled={!!blocked} onClick={submit}>{go}</Button>}
            <Button variant="secondary" onClick={onClose}>Keep as is</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
