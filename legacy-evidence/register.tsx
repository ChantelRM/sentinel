import { useState } from 'react';
import { Icon } from './icons';
import { Button, Sheet, Switch } from './ui';
import { evHash, getIncident, personName, shortHash, type Evidence } from './data';
import type { WalletState } from './wallet';

/** Simulated registration review. No transaction is sent and no wallet is contacted. */
export function RegisterSheet({ evidence: e, wallet, online, onClose, onConnect, onSign }: {
  evidence: Evidence; wallet: WalletState; online: boolean; onClose: () => void; onConnect: () => void; onSign: (fail: boolean) => void;
}) {
  const [fail, setFail] = useState(false);
  const inc = getIncident(e.incidentId);
  const connected = wallet.status === 'connected';
  const busy = !!e.stage && e.stage !== 'failed';
  const can = online && connected && e.registration === 'ready' && !busy;
  return (
    <Sheet title="Register evidence" onClose={onClose}>
      <div className="note note-amber"><Icon name="info" size={17} /><span><b>Simulated.</b> This shows the registration steps. No transaction is sent and nothing is confirmed on-chain.</span></div>
      <div className="card">
        <div className="kv"><span>Evidence</span><b className="wrap"><span className="mono">{e.id}</span> · {e.fileName}</b></div>
        <div className="kv"><span>Incident</span><b className="wrap"><span className="mono">{e.incidentId}</span>{inc ? ` · ${inc.title}` : ''}</b></div>
        <div className="kv"><span>{e.hash ? 'SHA-256 (real)' : 'SHA-256 (sample)'}</span><b className="mono">{shortHash(evHash(e))}</b></div>
        <div className="kv"><span>Custodian</span><b>{personName(e.custodianId)}</b></div>
        <div className="kv"><span>Network</span><b>Devnet (simulated)</b></div>
        <div className="kv"><span>Wallet</span><b>{connected ? `${wallet.name} (simulated)` : 'Not connected'}</b></div>
      </div>
      {!connected && (
        <div className="note note-steel"><Icon name="wallet" size={17} /><span>Registration is signed with your wallet. Connect one to continue. Connecting does not give you extra permissions.</span></div>
      )}
      {!online && <div className="note note-amber"><Icon name="wifiOff" size={17} /><span>You are offline. Go back online to register.</span></div>}
      {e.registration !== 'ready' && <div className="note note-amber"><Icon name="clock" size={17} /><span>This file has not finished uploading to the server yet.</span></div>}
      <div className="row"><span className="row-main"><b>Simulate a failed signature</b><small>For review only. Shows how a failure and retry look.</small></span><Switch on={fail} onChange={setFail} label="Simulate a failed signature" /></div>
      <div className="stack">
        {connected
          ? <Button icon="link" disabled={!can} onClick={() => { onSign(fail); onClose(); }}>Sign and register (simulated)</Button>
          : <Button icon="wallet" onClick={onConnect}>Connect wallet</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
      </div>
      <p className="fine">The reference you receive is a simulated record, not a real signature or explorer link.</p>
    </Sheet>
  );
}
