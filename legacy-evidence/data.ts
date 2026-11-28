// Sentinel prototype: simulated South African sample data.
// Everything here is mock data. No backend, wallet or blockchain is contacted.

export type Tone = 'sage' | 'mist' | 'steel' | 'amber' | 'red' | 'muted';
export type Severity = 'Low' | 'Medium' | 'High' | 'Critical';
export type IncidentStatus = 'Open' | 'Under Review' | 'Resolved' | 'Closed';
export type EvidenceKind = 'Video' | 'Photograph' | 'Document' | 'PaperDocumentPhoto' | 'Audio' | 'Other';
export type Registration = 'saved-local' | 'ready' | 'registered';
export type SyncSource = 'local' | 'backend' | 'chain';

export interface Person {
  id: string;
  name: string;
  role: 'Reporter' | 'Custodian' | 'Investigator' | 'Supervisor';
  unit: string;
  initials: string;
}

export interface Incident {
  id: string;
  title: string;
  type: string;
  severity: Severity;
  status: IncidentStatus;
  location: string;
  occurredAt: Date;
  createdAt: Date;
  reporterId: string;
  description: string;
  closedAt?: Date;
  closedBy?: string;
  notes?: string;
  /** Set only on incidents created in this session. Seed data is already synced. Mirrors the sync queue (see queue.ts). */
  localSync?: 'saved-local' | 'syncing' | 'synced' | 'failed' | 'conflict';
  syncedAt?: Date;
  /** Set when a sync conflict forced a new number. The original number belongs to another record. */
  renumberedFrom?: string;
  renumberedAt?: Date;
}

export interface Evidence {
  id: string;
  incidentId: string;
  fileName: string;
  kind: EvidenceKind;
  size: string;
  description: string;
  capturedAt: Date;
  addedBy: string;
  registration: Registration;
  registeredAt?: Date;
  custodianId: string;
  verifiedAt?: Date;
  verifiedBy?: string;
  /** Real SHA-256 of the original file, only for files attached in this session. */
  hash?: string;
  previewUrl?: string;
  mime?: string;
  /** The original file, kept on this device so it can be re-verified after a reload. Stored separately (persist.ts). */
  blob?: Blob;
  /** Simulated registration progress. Absent when idle. */
  stage?: 'uploading' | 'upload-failed' | 'awaiting-signature' | 'submitting' | 'failed';
  stageError?: string;
  /** Simulated receipt. Not a real transaction. */
  receipt?: { ref: string; at: Date; by: string; network: string };
}

export interface Transfer {
  id: string;
  evidenceId: string;
  incidentId: string;
  fromId: string;
  toId: string;
  reason: string;
  requestedAt: Date;
  status: 'Pending Acceptance' | 'Accepted' | 'Rejected' | 'Cancelled';
  respondedAt?: Date;
  rejectReason?: string;
}

export interface TimelineEvent {
  id: string;
  at: Date;
  kind: 'incident' | 'sync' | 'capture' | 'hash' | 'register' | 'transfer-req' | 'transfer-ok' | 'transfer-no' | 'verify' | 'close';
  title: string;
  detail: string;
  actor: string;
  source: SyncSource;
  tone: Tone;
  incidentId: string;
  evidenceId?: string;
}

// ---- time helpers (South Africa Standard Time, UTC+2, no DST) ----
export const NOW = new Date('2026-11-22T07:20:00+02:00');
const t = (s: string) => new Date(`${s.replace(' ', 'T')}:00+02:00`);
const sast = (d: Date) => new Date(d.getTime() + 2 * 3600e3);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n: number) => String(n).padStart(2, '0');

export const fmtTime = (d: Date) => `${p2(sast(d).getUTCHours())}:${p2(sast(d).getUTCMinutes())}`;
export const fmtDate = (d: Date) => `${sast(d).getUTCDate()} ${MONTHS[sast(d).getUTCMonth()]} ${sast(d).getUTCFullYear()}`;
export const fmtDateTime = (d: Date) => `${fmtDate(d)}, ${fmtTime(d)}`;
const dayKey = (d: Date) => Math.floor(sast(d).getTime() / 86400e3);
export const fmtShort = (d: Date) => {
  const diff = dayKey(NOW) - dayKey(d);
  if (diff === 0) return `Today, ${fmtTime(d)}`;
  if (diff === 1) return `Yesterday, ${fmtTime(d)}`;
  return `${sast(d).getUTCDate()} ${MONTHS[sast(d).getUTCMonth()]}, ${fmtTime(d)}`;
};
export const fmtAgo = (d: Date) => {
  const m = Math.max(0, Math.round((NOW.getTime() - d.getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
};

// Deterministic placeholder hash so sample records look consistent.
// These are SAMPLE values, not hashes of real files.
function sampleHash(seed: string): string {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let out = '';
  for (let i = 0; i < 8; i++) {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    out += (h >>> 0).toString(16).padStart(8, '0');
  }
  return out;
}
export const hashOf = (evidenceId: string) => sampleHash(evidenceId);
export const evHash = (e: Evidence) => e.hash ?? sampleHash(e.id);
export const shortHash = (h: string) => `${h.slice(0, 6)}…${h.slice(-6)}`;

// ---- people ----
export const ME = 'naledi';
export const PEOPLE: Record<string, Person> = {
  naledi: { id: 'naledi', name: 'Officer Naledi', role: 'Custodian', unit: 'Command Unit · JHB', initials: 'ON' },
  mokoena: { id: 'mokoena', name: 'Inspector Mokoena', role: 'Supervisor', unit: 'Command Unit · JHB', initials: 'IM' },
  ndlovu: { id: 'ndlovu', name: 'Investigator Ndlovu', role: 'Investigator', unit: 'Investigations · Gauteng', initials: 'IN' },
};
export const personName = (id: string) => PEOPLE[id]?.name ?? 'Unknown';

// ---- incidents ----
export const INCIDENTS: Incident[] = [
  { id: 'INC-0150', title: 'Laptop theft from Lab 2', type: 'Theft', severity: 'High', status: 'Open',
    location: 'Campus Block A, Braamfontein, Johannesburg', occurredAt: t('2026-11-22 05:40'), createdAt: t('2026-11-22 06:52'),
    reporterId: 'naledi', description: 'Laptop stolen from Lab 2. CCTV footage available. Scene photographed on arrival.' },
  { id: 'INC-0149', title: 'Unauthorised after-hours entry', type: 'Access violation', severity: 'Medium', status: 'Under Review',
    location: 'Main gate, Sandton', occurredAt: t('2026-11-21 21:15'), createdAt: t('2026-11-21 21:40'),
    reporterId: 'mokoena', description: 'Vehicle admitted after hours without a booking. Gate register page photographed for comparison with the visitor log.' },
  { id: 'INC-0148', title: 'Vehicle vandalism', type: 'Vandalism', severity: 'Medium', status: 'Open',
    location: 'Staff parking, Midrand', occurredAt: t('2026-11-20 21:50'), createdAt: t('2026-11-20 22:10'),
    reporterId: 'naledi', description: 'Staff vehicle scratched and a mirror broken. Owner reported it at the end of shift.' },
  { id: 'INC-0147', title: 'Warehouse break-in', type: 'Burglary', severity: 'High', status: 'Under Review',
    location: 'Isando Industrial Estate, Johannesburg', occurredAt: t('2026-11-18 01:50'), createdAt: t('2026-11-18 02:14'),
    reporterId: 'naledi', description: 'Unauthorised entry into the warehouse. CCTV and access logs captured. Evidence registered and awaiting forensic review.' },
  { id: 'INC-0146', title: 'Unidentified vehicle at perimeter', type: 'Suspicious activity', severity: 'Low', status: 'Open',
    location: 'Perimeter fence, Kempton Park', occurredAt: t('2026-11-17 18:20'), createdAt: t('2026-11-17 18:30'),
    reporterId: 'ndlovu', description: 'Parked vehicle with no plates observed along the east fence for over an hour.' },
  { id: 'INC-0145', title: 'Warehouse door damage', type: 'Property damage', severity: 'Medium', status: 'Resolved',
    location: 'V&A Waterfront warehouse, Cape Town', occurredAt: t('2026-11-09 23:30'), createdAt: t('2026-11-10 07:05'),
    reporterId: 'mokoena', description: 'Roller door damaged during an attempted forced entry. Repairs completed and signed off.' },
  { id: 'INC-0144', title: 'Office park burglary', type: 'Burglary', severity: 'High', status: 'Closed',
    location: 'Centurion Office Park, Pretoria', occurredAt: t('2026-11-06 03:10'), createdAt: t('2026-11-06 06:15'),
    reporterId: 'ndlovu', description: 'Overnight break-in at a ground-floor office. Entry through a rear window.',
    closedAt: t('2026-11-14 10:30'), closedBy: 'mokoena' },
  { id: 'INC-0143', title: 'Staff entrance altercation', type: 'Assault', severity: 'Critical', status: 'Closed',
    location: 'Sandton City staff entrance, Sandton', occurredAt: t('2026-11-02 19:05'), createdAt: t('2026-11-02 19:30'),
    reporterId: 'naledi', description: 'Physical altercation between two contractors at the staff entrance. Medical assistance arranged.',
    closedAt: t('2026-11-12 11:00'), closedBy: 'mokoena' },
  { id: 'INC-0142', title: 'Fuel depot cash box theft', type: 'Theft', severity: 'Medium', status: 'Open',
    location: 'Fuel depot, Alberton, Johannesburg', occurredAt: t('2026-11-04 22:30'), createdAt: t('2026-11-05 07:10'),
    reporterId: 'ndlovu', description: 'Cash box missing from the forecourt kiosk. Till slip and cash-up sheet photographed.' },
];

// ---- evidence ----
export const EVIDENCE: Evidence[] = [
  { id: 'EVD-00262', incidentId: 'INC-0142', fileName: 'CashUp_Sheet_04Nov.jpg', kind: 'PaperDocumentPhoto', size: '2.4 MB',
    description: 'Photographed cash-up sheet and till slip.', capturedAt: t('2026-11-05 07:30'), addedBy: 'ndlovu',
    registration: 'registered', registeredAt: t('2026-11-05 07:36'), custodianId: 'ndlovu' },
  { id: 'EVD-00270', incidentId: 'INC-0143', fileName: 'StaffEntrance_CCTV.mp4', kind: 'Video', size: '118.4 MB',
    description: 'CCTV clip of the staff entrance, 19:02 to 19:09.', capturedAt: t('2026-11-02 19:40'), addedBy: 'naledi',
    registration: 'registered', registeredAt: t('2026-11-02 19:44'), custodianId: 'ndlovu',
    verifiedAt: t('2026-11-09 09:15'), verifiedBy: 'ndlovu' },
  { id: 'EVD-00274', incidentId: 'INC-0144', fileName: 'RearWindow_Entry.jpg', kind: 'Photograph', size: '4.1 MB',
    description: 'Rear window showing the point of entry.', capturedAt: t('2026-11-06 06:30'), addedBy: 'ndlovu',
    registration: 'registered', registeredAt: t('2026-11-06 06:34'), custodianId: 'mokoena' },
  { id: 'EVD-00275', incidentId: 'INC-0144', fileName: 'SecurityLog_Scan.jpg', kind: 'PaperDocumentPhoto', size: '3.0 MB',
    description: 'Photographed overnight patrol log.', capturedAt: t('2026-11-06 06:50'), addedBy: 'ndlovu',
    registration: 'registered', registeredAt: t('2026-11-06 06:55'), custodianId: 'mokoena',
    verifiedAt: t('2026-11-13 14:20'), verifiedBy: 'mokoena' },
  { id: 'EVD-00278', incidentId: 'INC-0145', fileName: 'RollerDoor_Damage.jpg', kind: 'Photograph', size: '3.6 MB',
    description: 'Damaged roller door before repair.', capturedAt: t('2026-11-10 07:20'), addedBy: 'mokoena',
    registration: 'registered', registeredAt: t('2026-11-10 07:26'), custodianId: 'mokoena' },
  { id: 'EVD-00280', incidentId: 'INC-0146', fileName: 'Perimeter_Vehicle.jpg', kind: 'Photograph', size: '3.3 MB',
    description: 'Unmarked vehicle along the east fence.', capturedAt: t('2026-11-17 18:42'), addedBy: 'ndlovu',
    registration: 'registered', registeredAt: t('2026-11-17 18:47'), custodianId: 'ndlovu' },
  { id: 'EVD-00281', incidentId: 'INC-0147', fileName: 'CCTV_Footage.mp4', kind: 'Video', size: '42.8 MB',
    description: 'Warehouse CCTV footage covering the entry point.', capturedAt: t('2026-11-18 02:15'), addedBy: 'naledi',
    registration: 'registered', registeredAt: t('2026-11-18 02:16'), custodianId: 'mokoena',
    verifiedAt: t('2026-11-18 02:25'), verifiedBy: 'mokoena' },
  { id: 'EVD-00282', incidentId: 'INC-0147', fileName: 'IncidentReport_Page1.jpg', kind: 'PaperDocumentPhoto', size: '2.9 MB',
    description: 'Photographed handwritten incident report.', capturedAt: t('2026-11-18 03:00'), addedBy: 'naledi',
    registration: 'registered', registeredAt: t('2026-11-18 03:05'), custodianId: 'naledi' },
  { id: 'EVD-00283', incidentId: 'INC-0149', fileName: 'Access_Register_Page.jpg', kind: 'PaperDocumentPhoto', size: '2.7 MB',
    description: 'Gate access register for 21 November.', capturedAt: t('2026-11-21 21:52'), addedBy: 'mokoena',
    registration: 'registered', registeredAt: t('2026-11-21 22:01'), custodianId: 'mokoena' },
  { id: 'EVD-00284', incidentId: 'INC-0148', fileName: 'Vehicle_Damage_Rear.jpg', kind: 'Photograph', size: '3.8 MB',
    description: 'Rear quarter panel and broken mirror.', capturedAt: t('2026-11-21 23:10'), addedBy: 'naledi',
    registration: 'registered', registeredAt: t('2026-11-21 23:14'), custodianId: 'naledi' },
  { id: 'EVD-00285', incidentId: 'INC-0150', fileName: 'Lab2_Scene.jpg', kind: 'Photograph', size: '3.1 MB',
    description: 'Lab 2 workbench where the laptop was kept.', capturedAt: t('2026-11-22 06:58'), addedBy: 'naledi',
    registration: 'ready', custodianId: 'naledi' },
];

// ---- transfers ----
export const TRANSFERS: Transfer[] = [
  { id: 'TRF-0041', evidenceId: 'EVD-00270', incidentId: 'INC-0143', fromId: 'naledi', toId: 'ndlovu',
    reason: 'Statement comparison for the investigation.', requestedAt: t('2026-11-03 08:00'), status: 'Accepted', respondedAt: t('2026-11-03 09:10') },
  { id: 'TRF-0043', evidenceId: 'EVD-00274', incidentId: 'INC-0144', fromId: 'ndlovu', toId: 'mokoena',
    reason: 'Supervisor review before closure.', requestedAt: t('2026-11-11 09:00'), status: 'Accepted', respondedAt: t('2026-11-11 09:40') },
  { id: 'TRF-0044', evidenceId: 'EVD-00275', incidentId: 'INC-0144', fromId: 'ndlovu', toId: 'mokoena',
    reason: 'Supervisor review before closure.', requestedAt: t('2026-11-11 09:00'), status: 'Accepted', respondedAt: t('2026-11-11 09:42') },
  { id: 'TRF-0046', evidenceId: 'EVD-00278', incidentId: 'INC-0145', fromId: 'naledi', toId: 'mokoena',
    reason: 'Hand over to site supervisor.', requestedAt: t('2026-11-10 10:00'), status: 'Accepted', respondedAt: t('2026-11-10 10:30') },
  { id: 'TRF-0049', evidenceId: 'EVD-00281', incidentId: 'INC-0147', fromId: 'naledi', toId: 'mokoena',
    reason: 'Further forensic analysis and case preparation.', requestedAt: t('2026-11-18 02:20'), status: 'Accepted', respondedAt: t('2026-11-18 02:24') },
  { id: 'TRF-0052', evidenceId: 'EVD-00282', incidentId: 'INC-0147', fromId: 'naledi', toId: 'mokoena',
    reason: 'Supervisor review of the handwritten report.', requestedAt: t('2026-11-21 14:00'), status: 'Pending Acceptance' },
  { id: 'TRF-0053', evidenceId: 'EVD-00283', incidentId: 'INC-0149', fromId: 'mokoena', toId: 'ndlovu',
    reason: 'Handwriting comparison with the visitor log.', requestedAt: t('2026-11-21 22:30'), status: 'Pending Acceptance' },
  { id: 'TRF-0054', evidenceId: 'EVD-00280', incidentId: 'INC-0146', fromId: 'ndlovu', toId: 'naledi',
    reason: 'Hand over for follow-up patrol records.', requestedAt: t('2026-11-22 06:45'), status: 'Pending Acceptance' },
];

// ---- derived views ----
export const evidenceFor = (incidentId: string) => EVIDENCE.filter((e) => e.incidentId === incidentId);
export const transfersFor = (incidentId: string) => TRANSFERS.filter((x) => x.incidentId === incidentId);
export const pendingTransfersFor = (incidentId: string) => transfersFor(incidentId).filter((x) => x.status === 'Pending Acceptance');
export const getIncident = (id: string) => INCIDENTS.find((i) => i.id === id);
export const isActive = (i: Incident) => i.status === 'Open' || i.status === 'Under Review';
export const isClosedGroup = (i: Incident) => i.status === 'Resolved' || i.status === 'Closed';
export const hasPending = (i: Incident) => pendingTransfersFor(i.id).length > 0;

export interface AttentionItem { incidentId: string; text: string; tone: Tone; at: Date }

export function attentionFor(i: Incident): AttentionItem[] {
  const out: AttentionItem[] = [];
  if (i.localSync === 'saved-local') out.push({ incidentId: i.id, text: `${i.id} is saved on this device and not yet synced`, tone: 'amber', at: i.createdAt });
  if (i.localSync === 'failed') out.push({ incidentId: i.id, text: `${i.id} could not be synced. Open Sync status to retry`, tone: 'red', at: i.createdAt });
  if (i.localSync === 'conflict') out.push({ incidentId: i.id, text: `${i.id} needs a decision. Another record already uses this number`, tone: 'amber', at: i.createdAt });
  for (const e of evidenceFor(i.id)) {
    if (e.stage === 'upload-failed') {
      out.push({ incidentId: i.id, text: `${e.id} could not be uploaded. Open Sync status to retry`, tone: 'red', at: e.capturedAt });
    } else if (e.registration !== 'registered') {
      out.push({ incidentId: i.id, text: `${e.id} is saved but not yet registered`, tone: 'amber', at: e.capturedAt });
    }
  }
  for (const x of pendingTransfersFor(i.id)) {
    if (x.toId === ME) {
      out.push({ incidentId: i.id, text: `${x.evidenceId} transfer is waiting for your acceptance`, tone: 'red', at: x.requestedAt });
    } else if (NOW.getTime() - x.requestedAt.getTime() > 6 * 3600e3) {
      out.push({ incidentId: i.id, text: `${x.evidenceId} transfer waiting on ${personName(x.toId)}`, tone: 'amber', at: x.requestedAt });
    }
  }
  return out;
}
export const allAttention = () => INCIDENTS.flatMap(attentionFor).sort((a, b) => b.at.getTime() - a.at.getTime());

export function buildTimeline(incidentId: string): TimelineEvent[] {
  const inc = getIncident(incidentId);
  if (!inc) return [];
  const ev: TimelineEvent[] = [];
  ev.push({ id: `${inc.id}-created`, at: inc.createdAt, kind: 'incident', title: 'Incident created', detail: inc.title,
    actor: personName(inc.reporterId), source: inc.localSync && inc.localSync !== 'synced' ? 'local' : 'backend', tone: 'sage', incidentId: inc.id });
  if (inc.syncedAt) {
    ev.push({ id: `${inc.id}-sync`, at: inc.syncedAt, kind: 'sync', title: 'Synced to server (simulated)', detail: `${inc.id} and its evidence files`,
      actor: 'Sentinel', source: 'backend', tone: 'steel', incidentId: inc.id });
  }
  if (inc.renumberedFrom && inc.renumberedAt) {
    ev.push({ id: `${inc.id}-renum`, at: inc.renumberedAt, kind: 'sync', title: 'Renumbered after a conflict (simulated)', detail: `Was ${inc.renumberedFrom}. Another record already used that number. Nothing was overwritten.`,
      actor: personName(inc.reporterId), source: 'local', tone: 'amber', incidentId: inc.id });
  }
  for (const e of evidenceFor(inc.id)) {
    ev.push({ id: `${e.id}-cap`, at: e.capturedAt, kind: 'capture', title: 'Evidence captured', detail: `${e.fileName} saved on device`,
      actor: personName(e.addedBy), source: 'local', tone: 'steel', incidentId: inc.id, evidenceId: e.id });
    ev.push({ id: `${e.id}-hash`, at: new Date(e.capturedAt.getTime() + 60000), kind: 'hash', title: 'Hash generated',
      detail: `SHA-256 ${shortHash(evHash(e))}`, actor: personName(e.addedBy), source: 'local', tone: 'steel', incidentId: inc.id, evidenceId: e.id });
    if (e.registeredAt) {
      ev.push({ id: `${e.id}-reg`, at: e.registeredAt, kind: 'register', title: 'Registered (simulated)',
        detail: `${e.id} integrity record, held by ${personName(e.addedBy)}`, actor: personName(e.addedBy), source: 'chain', tone: 'sage', incidentId: inc.id, evidenceId: e.id });
    }
    if (e.verifiedAt && e.verifiedBy) {
      ev.push({ id: `${e.id}-ver`, at: e.verifiedAt, kind: 'verify', title: 'Integrity verified (simulated)',
        detail: `${e.id} hash match`, actor: personName(e.verifiedBy), source: 'chain', tone: 'sage', incidentId: inc.id, evidenceId: e.id });
    }
  }
  for (const x of transfersFor(inc.id)) {
    ev.push({ id: `${x.id}-req`, at: x.requestedAt, kind: 'transfer-req', title: 'Transfer requested',
      detail: `${x.evidenceId} to ${personName(x.toId)}`, actor: personName(x.fromId), source: 'chain', tone: 'amber', incidentId: inc.id, evidenceId: x.evidenceId });
    if ((x.status === 'Rejected' || x.status === 'Cancelled') && x.respondedAt) {
      const rej = x.status === 'Rejected';
      ev.push({ id: `${x.id}-no`, at: x.respondedAt, kind: 'transfer-no', title: rej ? 'Transfer rejected' : 'Transfer cancelled',
        detail: rej ? `${x.evidenceId} stays with ${personName(x.fromId)}${x.rejectReason ? `. Reason: ${x.rejectReason}` : ''}` : `${x.evidenceId} stays with ${personName(x.fromId)}`,
        actor: personName(rej ? x.toId : x.fromId), source: 'chain', tone: rej ? 'red' : 'steel', incidentId: inc.id, evidenceId: x.evidenceId });
    }
    if (x.status === 'Accepted' && x.respondedAt) {
      ev.push({ id: `${x.id}-ok`, at: x.respondedAt, kind: 'transfer-ok', title: 'Transfer accepted',
        detail: `${x.evidenceId} now held by ${personName(x.toId)}`, actor: personName(x.toId), source: 'chain', tone: 'sage', incidentId: inc.id, evidenceId: x.evidenceId });
    }
  }
  if (inc.closedAt && inc.closedBy) {
    ev.push({ id: `${inc.id}-closed`, at: inc.closedAt, kind: 'close', title: 'Incident closed', detail: inc.title,
      actor: personName(inc.closedBy), source: 'backend', tone: 'sage', incidentId: inc.id });
  }
  return ev.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export const allActivity = () =>
  INCIDENTS.flatMap((i) => buildTimeline(i.id))
    .filter((e) => e.kind !== 'hash')
    .sort((a, b) => b.at.getTime() - a.at.getTime());

export const kindLabel: Record<EvidenceKind, string> = {
  Video: 'Video', Photograph: 'Photograph', Document: 'Document', PaperDocumentPhoto: 'Photographed paper document', Audio: 'Audio', Other: 'Other file',
};
export const INCIDENT_TYPES = ['Theft', 'Burglary', 'Vandalism', 'Assault', 'Property damage', 'Access violation', 'Suspicious activity'];
export const SEVERITIES: Severity[] = ['Low', 'Medium', 'High', 'Critical'];

// ---- session store: incidents created in the prototype are added here ----
export const nextIncidentId = () => `INC-${String(Math.max(...INCIDENTS.map((i) => Number(i.id.slice(4)))) + 1).padStart(4, '0')}`;
export const nextEvidenceNumber = () => Math.max(...EVIDENCE.map((e) => Number(e.id.slice(4)))) + 1;
export function addIncident(inc: Incident, evidence: Evidence[]) {
  INCIDENTS.unshift(inc);
  EVIDENCE.push(...evidence);
}
// ---- custody transfer actions (simulated; nothing is sent anywhere) ----
export const pendingTransferForEvidence = (evidenceId: string) => TRANSFERS.find((x) => x.evidenceId === evidenceId && x.status === 'Pending Acceptance');
/** Why this evidence cannot be transferred by the signed-in user right now, or null if it can. */
export function transferBlockReason(e: Evidence): string | null {
  const inc = getIncident(e.incidentId);
  if (inc && isClosedGroup(inc)) return 'This incident is closed, so custody cannot change.';
  if (e.registration !== 'registered') return 'Only registered evidence can be transferred. Register it first.';
  if (e.custodianId !== ME) return `Only the current custodian (${personName(e.custodianId)}) can request a transfer.`;
  if (pendingTransferForEvidence(e.id)) return 'A transfer is already pending for this evidence.';
  return null;
}
export function requestTransfer(evidenceId: string, toId: string, reason: string): Transfer {
  const e = EVIDENCE.find((x) => x.id === evidenceId)!;
  const n = Math.max(...TRANSFERS.map((x) => Number(x.id.slice(4)))) + 1;
  const x: Transfer = { id: `TRF-${String(n).padStart(4, '0')}`, evidenceId, incidentId: e.incidentId, fromId: ME, toId, reason, requestedAt: new Date(), status: 'Pending Acceptance' };
  TRANSFERS.push(x);
  return x;
}
export function resolveTransfer(id: string, outcome: 'Accepted' | 'Rejected' | 'Cancelled', rejectReason?: string) {
  const x = TRANSFERS.find((t) => t.id === id);
  if (!x || x.status !== 'Pending Acceptance') return;
  x.status = outcome; x.respondedAt = new Date();
  if (rejectReason) x.rejectReason = rejectReason;
  if (outcome === 'Accepted') { const e = EVIDENCE.find((v) => v.id === x.evidenceId); if (e) e.custodianId = x.toId; }
}
export const incomingTransfers = () => TRANSFERS.filter((x) => x.status === 'Pending Acceptance' && x.toId === ME);
export const outgoingTransfers = () => TRANSFERS.filter((x) => x.status === 'Pending Acceptance' && x.fromId === ME);

export const addEvidence = (ev: Evidence[]) => { EVIDENCE.push(...ev); };
export const evKindFromMime = (mime: string, name: string): EvidenceKind =>
  mime.startsWith('image/') ? 'Photograph' : mime.startsWith('video/') ? 'Video' : mime.startsWith('audio/') ? 'Audio'
    : /pdf|text|word|document|sheet/.test(mime) || /\.(pdf|docx?|txt|xlsx?)$/i.test(name) ? 'Document' : 'Other';
