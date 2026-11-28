/**
 * The one place the app talks to a blockchain.
 *
 * Only an opaque commitment goes on-chain: a SHA-256 hash and an opaque record id.
 * Serial numbers, names, document contents and custody records never leave the organisation's own systems.
 *
 *  - mock:   the prototype simulation. Nothing is sent anywhere. Every result is labelled (simulated).
 *  - local / devnet: NOT IMPLEMENTED YET. They refuse honestly until the Anchor program in chain/ is deployed.
 *
 * Rule: only a real backend may return a `signature`. The mock never does, so the UI cannot show a real confirmation for a simulated record.
 */
export type ChainMode = 'mock' | 'local' | 'devnet';

export interface CommitRequest { docId: string; hash: string; wallet: string; simulateFail?: boolean }
export interface CommitReceipt { ref: string; at: Date; network: string; simulated: boolean; signature?: string }
export type CommitProgress = (s: 'submitted') => void;

export class ChainError extends Error {
  constructor(message: string, readonly kind: 'rejected' | 'unavailable' | 'failed') { super(message); }
}
export interface BlockchainService {
  readonly mode: ChainMode;
  readonly network: string;
  readonly simulated: boolean;
  commitDocument(req: CommitRequest, onProgress: CommitProgress): Promise<CommitReceipt>;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

class MockChain implements BlockchainService {
  readonly mode = 'mock' as const;
  readonly network = 'Devnet (simulated)';
  readonly simulated = true;
  async commitDocument(req: CommitRequest, onProgress: CommitProgress): Promise<CommitReceipt> {
    await wait(900);
    if (req.simulateFail) throw new ChainError('The wallet request was rejected (simulated). Nothing was submitted.', 'rejected');
    onProgress('submitted');
    await wait(1400);
    return { ref: `SIM-CMT-${req.docId.slice(4)}`, at: new Date(), network: this.network, simulated: true };
  }
}
class NotReadyChain implements BlockchainService {
  readonly simulated = false;
  constructor(readonly mode: 'local' | 'devnet', readonly network: string) {}
  async commitDocument(): Promise<CommitReceipt> {
    throw new ChainError(`${this.network} is not connected yet. The Anchor program in chain/ has to be built and deployed first.`, 'unavailable');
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
  if (m === 'devnet') return new NotReadyChain('devnet', 'Solana Devnet');
  return new MockChain();
}
