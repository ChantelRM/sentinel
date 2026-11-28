// Simulated sync engine. It runs the queue in queue.ts one operation at a time and decides how
// each attempt ends. No server is contacted. A real client would swap `finish` for network calls.
import {
  ME, EVIDENCE, addIncident, getIncident, nextEvidenceNumber, nextIncidentId, personName,
  type Evidence, type Incident,
} from './data';
import {
  BACKOFF_MS, MAX_ATTEMPTS, OPS, enqueueIncident, findOp, isBlocked, isExhausted, summary, type SyncOp,
} from './queue';

/** What the simulated server does with the next sync attempt. */
export type SimMode = 'ok' | 'error' | 'lost' | 'conflict';

const DURATION: Record<SyncOp['type'], number> = { CreateIncident: 1200, UploadEvidence: 1000 };

let online = true;
let sim: SimMode = 'ok';
let inflight: { opId: string; timer: number } | null = null;
let wakeTimer: number | undefined;
let onChange: () => void = () => {};
let onNotify: (m: string) => void = () => {};

/** Connect the engine to the UI. Returns a cleanup function. */
export function bind(change: () => void, notify: (m: string) => void) {
  onChange = change; onNotify = notify;
  return () => {
    if (inflight) clearTimeout(inflight.timer);
    clearTimeout(wakeTimer);
    inflight = null; wakeTimer = undefined;
    onChange = () => {}; onNotify = () => {};
  };
}

export const getSim = () => sim;
export const setSim = (m: SimMode) => { sim = m; onChange(); };

/** The queue is the source of truth. This copies its state onto the incident or evidence it concerns. */
function reflect(op: SyncOp) {
  if (op.type === 'CreateIncident') {
    const inc = getIncident(op.entityId);
    if (!inc) return;
    inc.localSync = op.status === 'synced' ? 'synced' : op.status === 'syncing' ? 'syncing' : op.status === 'failed' ? 'failed' : op.status === 'conflict' ? 'conflict' : 'saved-local';
    if (op.status === 'synced') inc.syncedAt = new Date();
    return;
  }
  const e = EVIDENCE.find((x) => x.id === op.entityId);
  if (!e) return;
  if (op.status === 'synced') { e.registration = 'ready'; e.stage = undefined; e.stageError = undefined; }
  else if (op.status === 'syncing') { e.stage = 'uploading'; e.stageError = undefined; }
  else if (op.status === 'failed') { e.stage = 'upload-failed'; e.stageError = op.errorDescription; }
  else { e.stage = undefined; e.stageError = undefined; }
}

function pump() {
  clearTimeout(wakeTimer); wakeTimer = undefined;
  if (!online || inflight) return;
  const now = Date.now();
  const due = OPS.find((o) => !isBlocked(o) && (o.status === 'waiting' || (o.status === 'failed' && o.nextAttemptAt !== undefined && o.nextAttemptAt <= now)));
  if (due) { start(due); return; }
  const upcoming = OPS.filter((o) => o.status === 'failed' && o.nextAttemptAt !== undefined && !isBlocked(o)).map((o) => o.nextAttemptAt as number);
  if (upcoming.length) wakeTimer = window.setTimeout(pump, Math.max(50, Math.min(...upcoming) - now));
}

function start(op: SyncOp) {
  op.status = 'syncing'; op.lastAttemptAt = new Date(); op.nextAttemptAt = undefined; op.errorCode = undefined; op.errorDescription = undefined;
  reflect(op); onChange();
  inflight = { opId: op.operationId, timer: window.setTimeout(() => finish(op), DURATION[op.type]) };
}

function finish(op: SyncOp) {
  inflight = null;
  if (!online) { interrupt(op); return; }
  if (op.serverHasIt) complete(op, true);
  else if (sim === 'error') fail(op, 'SERVER_503', 'The server did not respond (simulated).');
  else if (sim === 'lost') {
    op.serverHasIt = true;
    fail(op, 'NO_REPLY', 'No reply from the server (simulated). It may have received this already.');
  } else if (sim === 'conflict' && op.type === 'CreateIncident' && !op.conflictResolved) conflict(op);
  else complete(op, false);
  pump();
}

function complete(op: SyncOp, duplicate: boolean) {
  op.status = 'synced'; op.errorCode = undefined; op.errorDescription = undefined; op.nextAttemptAt = undefined;
  op.note = duplicate ? 'The server had already received this. Not duplicated.' : undefined;
  reflect(op); onChange();
  if (duplicate) onNotify(`${op.entityId} was already on the server. Not duplicated (simulated).`);
  else if (summary().open === 0) onNotify('Everything is synced (simulated).');
}

function fail(op: SyncOp, code: string, description: string) {
  op.retryCount += 1; op.status = 'failed'; op.errorCode = code; op.errorDescription = description;
  op.nextAttemptAt = op.retryCount < MAX_ATTEMPTS ? Date.now() + BACKOFF_MS[op.retryCount - 1] : undefined;
  reflect(op); onChange();
}

function conflict(op: SyncOp) {
  op.status = 'conflict'; op.errorCode = 'ID_TAKEN'; op.nextAttemptAt = undefined;
  op.errorDescription = `Another record already uses ${op.entityId} on the server (simulated). Nothing was overwritten.`;
  op.conflict = { takenTitle: 'Forced entry, loading bay B', takenBy: personName('ndlovu'), takenAt: new Date(Date.now() - 25 * 60e3) };
  reflect(op); onChange();
}

/** The connection dropped while an operation was running. It goes back to waiting and starts again later. */
function interrupt(op: SyncOp) {
  op.status = 'waiting'; op.errorCode = 'INTERRUPTED';
  op.errorDescription = 'The connection dropped during the upload. It starts again when you are back online.';
  reflect(op); onChange();
}

export function setOnline(v: boolean) {
  if (v === online) return;
  online = v;
  if (!v) {
    clearTimeout(wakeTimer); wakeTimer = undefined;
    if (inflight) {
      clearTimeout(inflight.timer);
      const op = findOp(inflight.opId);
      inflight = null;
      if (op) interrupt(op);
    }
  } else pump();
  onChange();
}

/** Call after adding items to the queue. Does nothing while offline. */
export const kick = () => { pump(); onChange(); };

/** Retry one failed operation now, however many times it has already failed. */
export function retry(opId: string) {
  const op = findOp(opId);
  if (!op || op.status !== 'failed') return;
  op.status = 'waiting'; op.nextAttemptAt = undefined; op.errorCode = undefined; op.errorDescription = undefined;
  reflect(op); pump(); onChange();
}

export const retryEntity = (entityId: string) => { const op = OPS.find((o) => o.entityId === entityId && o.status === 'failed'); if (op) retry(op.operationId); };
export const retryAllFailed = () => OPS.filter(isExhausted).forEach((o) => retry(o.operationId));

/**
 * Conflict fix: keep my incident under a new number. The other record is untouched and no evidence is deleted.
 * Returns the old and new numbers so the UI can follow the rename.
 */
export function renumber(opId: string): { from: string; to: string } | null {
  const op = findOp(opId);
  if (!op || op.status !== 'conflict' || op.type !== 'CreateIncident') return null;
  const inc = getIncident(op.entityId);
  if (!inc) return null;
  const from = inc.id; const to = nextIncidentId();
  inc.id = to; inc.renumberedFrom = from; inc.renumberedAt = new Date();
  EVIDENCE.forEach((e) => { if (e.incidentId === from) e.incidentId = to; });
  OPS.forEach((o) => { if (o.incidentId === from) o.incidentId = to; if (o.type === 'CreateIncident' && o.entityId === from) o.entityId = to; });
  op.conflictResolved = true; op.conflict = undefined; op.status = 'waiting'; op.errorCode = undefined; op.errorDescription = undefined;
  op.note = `Saved as ${to}. It was ${from} when you created it.`;
  reflect(op); pump(); onChange();
  return { from, to };
}

/** After a reload: anything that was mid-flight when the app closed goes back to waiting. */
export function recover() {
  OPS.forEach((o) => {
    if (o.status === 'syncing') {
      o.status = 'waiting'; o.errorCode = 'INTERRUPTED';
      o.errorDescription = 'The app was closed during the upload. It starts again when you are back online.';
    }
    if (o.status !== 'synced') reflect(o);
  });
  EVIDENCE.forEach((e) => { if (e.stage === 'awaiting-signature' || e.stage === 'submitting') e.stage = undefined; });
}

/** Prototype helper: queue a sample incident with two evidence files so the queue can be tried quickly. */
export function addSampleItems(): string {
  const created = new Date();
  const id = nextIncidentId();
  let n = nextEvidenceNumber();
  const inc: Incident = {
    id, title: 'Sample: gate camera outage', type: 'Access violation', severity: 'Medium', status: 'Open', location: 'Main gate, Halfway House',
    occurredAt: created, createdAt: created, reporterId: ME, description: 'Sample incident added from the sync status screen (simulated).', localSync: 'saved-local',
  };
  const mk = (fileName: string, kind: Evidence['kind'], size: string): Evidence => ({
    id: `EVD-${String(n++).padStart(5, '0')}`, incidentId: id, fileName, kind, size, description: 'Sample file (simulated).',
    capturedAt: created, addedBy: ME, registration: 'saved-local', custodianId: ME,
  });
  const ev = [mk('Gate_cam_0412.mp4', 'Video', '14.2 MB'), mk('Gate_log.pdf', 'Document', '0.4 MB')];
  addIncident(inc, ev);
  enqueueIncident(inc, ev);
  kick();
  return id;
}
