// Sync queue model (simulated). Follows the shape in the spec (section 15.5): each queued
// operation has a stable id, a type, the entity it concerns, a retry count, a status and an error.
// Nothing here talks to a server. The engine in sync.ts decides how each attempt ends.
import { EVIDENCE, getIncident, type Evidence, type Incident, type Tone } from './data';

export type OpType = 'CreateIncident' | 'UploadEvidence';
export type OpStatus = 'waiting' | 'syncing' | 'failed' | 'conflict' | 'synced';

export interface SyncOp {
  /** Stable id. Retrying an operation reuses it, so the server can recognise duplicates. */
  operationId: string;
  type: OpType;
  entityId: string;
  incidentId: string;
  createdAt: Date;
  status: OpStatus;
  retryCount: number;
  lastAttemptAt?: Date;
  /** Epoch ms of the next automatic retry. Absent once retries run out. */
  nextAttemptAt?: number;
  /** Runs only after this operation has synced. */
  dependsOn?: string;
  errorCode?: string;
  errorDescription?: string;
  /** Simulation: the server already processed this operation but the reply was lost. */
  serverHasIt?: boolean;
  conflictResolved?: boolean;
  conflict?: { takenTitle: string; takenBy: string; takenAt: Date };
  /** Shown on a synced row, e.g. when the server recognised a duplicate. */
  note?: string;
}

/** Automatic attempts before the user has to retry by hand. */
export const MAX_ATTEMPTS = 3;
/** Wait before automatic retry 1 and 2. Shortened for the prototype. A real app would back off for minutes. */
export const BACKOFF_MS = [3000, 6000];

export const OPS: SyncOp[] = [];

let counter = 0;
const newOpId = () => `op-${Date.now().toString(36)}-${(++counter).toString(36)}`;

export function enqueue(type: OpType, entityId: string, incidentId: string, dependsOn?: string): SyncOp {
  const existing = OPS.find((o) => o.type === type && o.entityId === entityId);
  if (existing) return existing; // idempotent: the same work is never queued twice
  const op: SyncOp = { operationId: newOpId(), type, entityId, incidentId, createdAt: new Date(), status: 'waiting', retryCount: 0, dependsOn };
  OPS.push(op);
  return op;
}

export function enqueueIncident(inc: Incident, evidence: Evidence[]) {
  const create = enqueue('CreateIncident', inc.id, inc.id);
  evidence.forEach((e) => enqueue('UploadEvidence', e.id, inc.id, create.operationId));
}

export function enqueueEvidence(evidence: Evidence[]) {
  evidence.forEach((e) => {
    const create = OPS.find((o) => o.type === 'CreateIncident' && o.incidentId === e.incidentId && o.status !== 'synced');
    enqueue('UploadEvidence', e.id, e.incidentId, create?.operationId);
  });
}

export const findOp = (id: string) => OPS.find((o) => o.operationId === id);
export const isOpen = (o: SyncOp) => o.status !== 'synced';
export const depOf = (o: SyncOp) => (o.dependsOn ? findOp(o.dependsOn) : undefined);
export const isBlocked = (o: SyncOp) => { const d = depOf(o); return !!d && d.status !== 'synced'; };
/** Failed and out of automatic retries: only the user can move it on. */
export const isExhausted = (o: SyncOp) => o.status === 'failed' && o.nextAttemptAt === undefined;
export const needsAttention = (o: SyncOp) => o.status === 'conflict' || isExhausted(o);
/** Waiting on something (directly or further up the chain) that needs the user, so it will not move by itself. */
export const isHeld = (o: SyncOp): boolean => { const d = depOf(o); return o.status === 'waiting' && !!d && (needsAttention(d) || isHeld(d)); };

export function summary() {
  const open = OPS.filter(isOpen);
  const attention = open.filter(needsAttention).length;
  const held = open.filter(isHeld).length;
  return {
    open: open.length,
    attention,
    /** Items stuck behind one that needs the user. */
    held,
    /** Items still moving without the user: waiting, syncing or counting down to a retry. */
    active: open.length - attention - held,
    synced: OPS.length - open.length,
  };
}

export const opTitle = (o: SyncOp) => (o.type === 'CreateIncident' ? `Create incident ${o.entityId}` : `Upload evidence ${o.entityId}`);

export function opSubtitle(o: SyncOp): string {
  if (o.type === 'CreateIncident') return getIncident(o.entityId)?.title ?? '';
  const e = EVIDENCE.find((x) => x.id === o.entityId);
  return e ? `${e.fileName} · ${e.size}` : '';
}

export interface OpView { label: string; tone: Tone; detail?: string }

export function describe(o: SyncOp, online: boolean, now = Date.now()): OpView {
  if (o.status === 'synced') return { label: 'Synced (simulated)', tone: 'sage', detail: o.note };
  if (o.status === 'syncing') return { label: 'Syncing…', tone: 'steel' };
  if (o.status === 'conflict') return { label: 'Conflict', tone: 'amber', detail: o.errorDescription };
  if (o.status === 'failed') {
    if (isExhausted(o)) return { label: 'Failed. Retry needed', tone: 'red', detail: `${o.errorDescription} Tried ${o.retryCount} times.` };
    const secs = Math.max(0, Math.ceil(((o.nextAttemptAt ?? now) - now) / 1000));
    return {
      label: 'Failed. Retrying', tone: 'red',
      detail: `${o.errorDescription} Attempt ${o.retryCount} of ${MAX_ATTEMPTS} failed. ${online ? `Trying again in ${secs} s.` : 'Will try again when you are back online.'}`,
    };
  }
  const dep = depOf(o);
  if (dep && dep.status !== 'synced') {
    const stuck = needsAttention(dep);
    return { label: `Waiting for ${dep.entityId}`, tone: 'amber', detail: stuck ? `Cannot upload until ${dep.entityId} has synced. Fix that first.` : `Uploads after ${dep.entityId} has synced.` };
  }
  if (!online) return { label: 'Waiting for connection', tone: 'amber', detail: o.errorCode === 'INTERRUPTED' ? o.errorDescription : undefined };
  return { label: 'Waiting to sync', tone: 'amber' };
}
