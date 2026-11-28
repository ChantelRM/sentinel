import { useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, CommitChip, Row, ScreenHeader, Sheet, Switch } from './ui';
import { DOCS, fmtDateTime, getDoc, getFirearm, shortHash } from './data';
import { chain, ChainError, getChainMode } from './chain';
import { recordCommitA } from './actions';
import { DEMO_ADDR, type WalletState } from './wallet';
import type { Nav } from './nav';

export const netLabel = () => chain().network;

export function ChainScreen({ nav, wallet }: { nav: Nav; wallet: WalletState }) {
  const svc = chain();
  const docs = DOCS.filter((d) => getFirearm(d.firearmId));
  const counts = { 'not-submitted': 0, submitted: 0, confirmed: 0, failed: 0 };
  docs.forEach((d) => counts[d.commit.state]++);
  const connected = wallet.status === 'connected';
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Solana status" sub="Integrity commitments only. No firearm data on-chain." onBack={nav.wide ? undefined : () => nav.goTab('home')} />
      <div className="screen pad">
        <div className="card">
          <h4>Network and wallet</h4>
          <div className="kv"><span>Network</span><b>{svc.network}</b></div>
          <div className="kv"><span>Intended test network</span><b>Solana Devnet</b></div>
          <div className="kv"><span>Wallet</span><b>{connected ? `${wallet.name} (simulated)` : 'Not connected'}</b></div>
          {connected && <div className="kv"><span>Public address</span><b className="mono">{DEMO_ADDR} (simulated)</b></div>}
          <div className="chips-wrap">{connected ? <Chip tone="sage" dot>Wallet connected</Chip> : <Chip tone="amber" dot>No wallet</Chip>}<Chip tone="steel" dot>Simulated chain</Chip></div>
          <Button variant="secondary" icon="wallet" onClick={() => nav.openSheet({ k: 'wallet' })}>{connected ? 'Manage wallet' : 'Connect wallet'}</Button>
          <p className="fine">A wallet is not a login and gives no permissions. Roles are decided by Sentinel, not by who owns a wallet.</p>
        </div>

        <div className="card">
          <h4>What goes on-chain</h4>
          <p className="body"><b>Committed:</b> the SHA-256 fingerprint of a supporting document and an opaque record ID.</p>
          <p className="body"><b>Never on-chain:</b> serial numbers, names or personal information, document contents, the firearm register and custody records.</p>
          <p className="fine">A calculated hash is not an on-chain commitment. Each document below shows its true state.</p>
        </div>

        <div className="card">
          <h4>Commitments ({docs.length} documents)</h4>
          <div className="kv"><span>Not submitted</span><b>{counts['not-submitted']}</b></div>
          <div className="kv"><span>Submitted (simulated)</span><b>{counts.submitted}</b></div>
          <div className="kv"><span>Confirmed (simulated)</span><b>{counts.confirmed}</b></div>
          <div className="kv"><span>Failed (simulated)</span><b>{counts.failed}</b></div>
          <p className="fine">Nothing here is a real transaction. There are no signatures or explorer links until the Anchor program in chain/ is deployed to Devnet.</p>
        </div>

        <div className="list group">
          {docs.filter((d) => d.commit.state !== 'not-submitted').concat(docs.filter((d) => d.commit.state === 'not-submitted').slice(0, 5)).map((d) => (
            <Row key={d.id} icon="doc" title={`${d.firearmId} · ${d.kind}`} sub={`${d.id} · ${shortHash(d.hash)}`} right={<CommitChip state={d.commit.state} />} onClick={() => nav.openSheet({ k: 'commit', docId: d.id })} />
          ))}
        </div>

        <div className="card">
          <h4>Fund a Devnet wallet</h4>
          <ol className="steps">
            <li>Create or open a Solana wallet (for example Phantom, Solflare or Backpack).</li>
            <li>Switch the wallet's network to <b>Devnet</b>.</li>
            <li>Copy your public wallet address.</li>
            <li>Request Devnet SOL from a Solana faucet, using your own wallet.</li>
            <li>Confirm the test SOL has arrived in your wallet.</li>
            <li>Use that funded wallet for the commitment transactions.</li>
          </ol>
          <p className="fine">Never share a seed phrase or private key. Sentinel never asks for one and never requests faucet funds for you.</p>
        </div>
      </div>
    </div>
  );
}

export function CommitSheet({ docId, wallet, onClose, nav }: { docId: string; wallet: WalletState; onClose: () => void; nav: Nav }) {
  const d = getDoc(docId);
  const [fail, setFail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!d) return null;
  const connected = wallet.status === 'connected';
  const svc = chain();
  const st = d.commit.state;
  const go = async () => {
    setErr(''); setBusy(true);
    try {
      let queued: Promise<void> = Promise.resolve();
      const r = await svc.commitDocument({ docId: d.id, hash: d.hash, wallet: wallet.name, simulateFail: fail }, () => { queued = queued.then(() => recordCommitA(d.id, 'submitted', undefined, undefined, getChainMode() === 'mock')).then(() => nav.changed()); });
      await queued;
      await recordCommitA(d.id, 'confirmed', r.ref, undefined, r.simulated); nav.changed(); nav.toast(r.simulated ? 'Commitment confirmed (simulated). Not a real transaction.' : 'Commitment confirmed');
    } catch (e) {
      const m = e instanceof ChainError || e instanceof Error ? e.message : 'Failed.';
      if (!(e instanceof ChainError && e.kind === 'unavailable')) await recordCommitA(d.id, 'failed', undefined, m, getChainMode() === 'mock').catch(() => undefined);
      setErr(m); nav.changed();
    } finally { setBusy(false); }
  };
  return (
    <Sheet title="Integrity commitment" onClose={onClose}>
      <div className="card">
        <div className="kv"><span>Document</span><b className="wrap">{d.name}</b></div>
        <div className="kv"><span>Firearm</span><b className="mono">{d.firearmId}</b></div>
        <div className="kv"><span>State</span><b><CommitChip state={st} /></b></div>
        {d.commit.ref && <div className="kv"><span>Reference</span><b className="mono">{d.commit.ref}</b></div>}
        {d.commit.at && <div className="kv"><span>Updated</span><b>{fmtDateTime(d.commit.at)}</b></div>}
      </div>
      <div className="card"><h4>What would be sent</h4>
        <div className="kv"><span>Fingerprint</span><b className="mono">{shortHash(d.hash)}</b></div>
        <div className="kv"><span>Record ID</span><b className="mono">{d.id}</b></div>
        <p className="fine"><b>Not sent:</b> serial number, names, document contents, custody records.</p></div>
      {d.commit.error && st === 'failed' && <div className="note note-red"><Icon name="alert" size={17} /><span>{d.commit.error}</span></div>}
      {st === 'confirmed' && <div className="note note-amber"><Icon name="info" size={17} /><span><b>Simulated.</b> This is a prototype record. No real transaction was sent, so there is no signature or explorer link.</span></div>}
      {!connected && <div className="note note-steel"><Icon name="wallet" size={17} /><span>Connect a wallet to sign this commitment.</span></div>}
      {err && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span><b>Not submitted.</b> {err}</span></div>}
      <div className="row"><span className="row-main"><b>Simulate a failure</b><small>For review only.</small></span><Switch on={fail} onChange={setFail} label="Simulate a failure" /></div>
      <div className="stack">
        {!connected ? <Button icon="wallet" onClick={() => nav.openSheet({ k: 'wallet' })}>Connect wallet</Button>
          : <Button icon="link" disabled={busy || !nav.online || st === 'confirmed' || st === 'submitted'} onClick={go}>{busy ? 'Waiting…' : st === 'failed' ? 'Try again (simulated)' : st === 'confirmed' ? 'Already committed' : 'Sign and commit (simulated)'}</Button>}
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </div>
    </Sheet>
  );
}
