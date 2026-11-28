import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, Row, ScreenHeader } from './ui';
import { Logo } from './logos';

export type WalletStatus = 'disconnected' | 'connecting' | 'connected' | 'failed' | 'wrong-network';
export interface WalletState { status: WalletStatus; name: string; msg: string }
export const DEMO_ADDR = 'DemoWa11…7xK2';
export const WALLETS = ['Phantom', 'Solflare', 'Backpack'] as const;

/** Simulated wallet. Phantom connects. Solflare is on the wrong network the first time. Backpack declines. */
export function useWallet() {
  const [state, setState] = useState<WalletState>({ status: 'disconnected', name: '', msg: '' });
  const attempts = useRef<Record<string, number>>({});
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const connect = useCallback((name: string) => {
    const n = (attempts.current[name] = (attempts.current[name] ?? 0) + 1);
    setState({ status: 'connecting', name, msg: '' });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (name === 'Backpack') setState({ status: 'failed', name, msg: 'Backpack declined the request (simulated). Try again or choose another wallet.' });
      else if (name === 'Solflare' && n === 1) setState({ status: 'wrong-network', name, msg: 'Solflare is on Mainnet (simulated). Sentinel only uses Devnet in development. Switch the wallet network, then retry.' });
      else setState({ status: 'connected', name, msg: '' });
    }, 1100);
  }, []);
  const disconnect = useCallback(() => setState({ status: 'disconnected', name: '', msg: '' }), []);
  return { state, connect, disconnect };
}

export const walletLabel = (w: WalletState) =>
  w.status === 'connected' ? `${w.name} (simulated)` : w.status === 'connecting' ? 'Connecting…'
    : w.status === 'failed' ? 'Connection failed' : w.status === 'wrong-network' ? 'Wrong network' : 'Not connected';

export function WalletPicker({ wallet, connect, disconnect }: { wallet: WalletState; connect: (n: string) => void; disconnect: () => void }) {
  const busy = wallet.status === 'connecting';
  if (wallet.status === 'connected') {
    return (
      <div className="card">
        <div className="cust">
          <span className="row-ico"><Icon name="wallet" size={19} /></span>
          <span><b>{wallet.name}</b><small>Demo wallet, no real wallet contacted</small></span>
          <Chip tone="sage" dot>Connected</Chip>
        </div>
        <div className="kv"><span>Network</span><b>Devnet (simulated)</b></div>
        <div className="kv"><span>Public address</span><b className="mono">{DEMO_ADDR} (simulated)</b></div>
        <p className="fine">A connected wallet is not a login and does not give organisation permissions.</p>
        <Button variant="secondary" icon="x" onClick={disconnect}>Disconnect</Button>
      </div>
    );
  }
  return (
    <>
      {(wallet.status === 'failed' || wallet.status === 'wrong-network') && (
        <div className={`note ${wallet.status === 'failed' ? 'note-red' : 'note-amber'}`} role="alert">
          <Icon name="alert" size={17} /><span>{wallet.msg}</span>
        </div>
      )}
      <div className="list group">
        {WALLETS.map((n) => {
          const here = wallet.name === n;
          const sub = busy && here ? 'Connecting…' : here && wallet.status === 'failed' ? 'Failed. Tap to retry' : here && wallet.status === 'wrong-network' ? 'Wrong network. Tap to retry' : 'Connect (simulated)';
          return (
            <Row key={n} icon="wallet" title={n} sub={sub} onClick={busy ? undefined : () => connect(n)}
              right={busy && here ? <Logo size={22} className="logo-pulse" /> : here && wallet.status === 'failed' ? <Chip tone="red">Failed</Chip> : here && wallet.status === 'wrong-network' ? <Chip tone="amber">Network</Chip> : undefined} />
          );
        })}
      </div>
    </>
  );
}

export function WalletScreen({ wallet, connect, disconnect, onContinue, onSkip, onBack }: {
  wallet: WalletState; connect: (n: string) => void; disconnect: () => void; onContinue: () => void; onSkip: () => void; onBack: () => void;
}) {
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Connect Wallet" onBack={onBack} sub="Link a Solana wallet to sign integrity commitments." />
      <div className="screen pad">
        <div className="note note-amber"><Icon name="info" size={17} /><span><b>Simulated wallet.</b> No real wallet is contacted. Try Solflare for a wrong-network message and Backpack for a failed connection.</span></div>
        <WalletPicker wallet={wallet} connect={connect} disconnect={disconnect} />
        <div className="note note-steel">
          <Icon name="info" size={17} />
          <span><b>Why a wallet?</b> It signs integrity commitments: a document fingerprint, never the document. Serial numbers, names and records stay off-chain. A wallet is not a login and gives no permissions. You can skip this and connect later from Profile.</span>
        </div>
        <div style={{ flex: 1 }} />
        <Button disabled={wallet.status !== 'connected'} onClick={onContinue}>Continue</Button>
        <button className="link-btn" onClick={onSkip}>Skip for now</button>
      </div>
    </div>
  );
}
