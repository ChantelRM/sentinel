/**
 * The one place the app talks to a blockchain.
 * Screens call `chain()` and never know which backend is behind it, so swapping the
 * simulation for the real Anchor program (chain/) changes this file only.
 *
 *  - mock:   the prototype simulation. Nothing is sent anywhere. Receipts are labelled (simulated).
 *  - local:  a local validator running the Anchor program. NOT IMPLEMENTED YET.
 *  - devnet: Solana devnet. NOT IMPLEMENTED YET.
 *
 * Rule: only a real backend may return a `signature`. The mock never does, so the UI can
 * never show "Confirmed on-chain" for a simulated record.
 */
export type ChainMode = 'mock' | 'local' | 'devnet';

export interface RegisterRequest {
  evidenceId: string;
  incidentId: string;
  /** Hex SHA-256 of the original file. Required for a real registration. */
  hash?: string;
  wallet: string;
  /** Mock only: make the wallet reject the request. */
  simulateReject?: boolean;
}
export interface ChainReceipt {
  ref: string;
  at: Date;
  network: string;
  simulated: boolean;
  /** Real transaction signature. Present only for a real backend. */
  signature?: string;
}
export interface Progress { (stage: 'awaiting-signature' | 'submitting'): void }

export class ChainError extends Error {
  constructor(message: string, readonly kind: 'rejected' | 'unavailable' | 'failed') { super(message); }
}

export interface BlockchainService {
  readonly mode: ChainMode;
  readonly label: string;
  readonly simulated: boolean;
  registerEvidence(req: RegisterRequest, onProgress: Progress): Promise<ChainReceipt>;
}

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

class MockChain implements BlockchainService {
  readonly mode = 'mock' as const;
  readonly label = 'Devnet (simulated)';
  readonly simulated = true;
  async registerEvidence(req: RegisterRequest, onProgress: Progress): Promise<ChainReceipt> {
    onProgress('awaiting-signature');
    await wait(1300);
    if (req.simulateReject) throw new ChainError('The wallet request was rejected (simulated). Nothing was submitted.', 'rejected');
    onProgress('submitting');
    await wait(1500);
    return { ref: `SIM-REG-${req.evidenceId.slice(4)}`, at: new Date(), network: this.label, simulated: true };
  }
}

/** Placeholder so the switch exists. It refuses honestly rather than pretending to work. */
class NotReadyChain implements BlockchainService {
  readonly simulated = false;
  constructor(readonly mode: 'local' | 'devnet', readonly label: string) {}
  async registerEvidence(): Promise<ChainReceipt> {
    throw new ChainError(`${this.label} is not connected yet. The Anchor program in chain/ has to be built and deployed first.`, 'unavailable');
  }
}

const KEY = 'sentinel-chain-mode';
export function getChainMode(): ChainMode {
  try { const v = localStorage.getItem(KEY); if (v === 'local' || v === 'devnet') return v; } catch { /* storage blocked */ }
  return 'mock';
}
export function setChainMode(m: ChainMode) { try { localStorage.setItem(KEY, m); } catch { /* storage blocked */ } }

export function chain(): BlockchainService {
  const m = getChainMode();
  if (m === 'local') return new NotReadyChain('local', 'Local validator');
  if (m === 'devnet') return new NotReadyChain('devnet', 'Devnet');
  return new MockChain();
}
