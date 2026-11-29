// Sentinel prototype: firearm accountability and custody management for private security companies.
// Everything here is FICTIONAL demonstration data. No backend, wallet or blockchain is contacted.
// Serial numbers are obviously fake. Nothing here is a real firearm, person or company.

export type Tone = 'sage' | 'mist' | 'steel' | 'amber' | 'red' | 'muted';
export type Role = 'Supervisor' | 'Armourer' | 'Response Officer' | 'Inspector';
export type FirearmStatus = 'Active' | 'In armoury' | 'Under inspection' | 'Awaiting documentation' | 'Withdrawn';
export type DocKind = 'Licence' | 'Purchase record' | 'Inspection report' | 'Other';
export type HandoverState = 'Draft' | 'Requested' | 'Awaiting acceptance' | 'Accepted' | 'Rejected' | 'Cancelled' | 'Failed';
export type InspectionOutcome = 'Satisfactory' | 'Follow-up required' | 'Failed' | 'Pending';
export type CommitState = 'not-submitted' | 'submitted' | 'confirmed' | 'failed';
export type EntityType = 'firearm' | 'handover' | 'inspection' | 'document' | 'verification' | 'commitment' | 'agent';

export interface Person { id: string; name: string; role: Role; unit: string; initials: string; orgId: string }
export interface Org { id: string; name: string; type: string; region: string }

export interface Firearm {
  id: string; orgId: string; make: string; model: string; serial: string; calibre: string; licenceRef: string;
  status: FirearmStatus; custodianId: string; registeredAt: Date; updatedAt: Date; registeredBy: string;
}
export interface Doc {
  id: string; firearmId: string; name: string; kind: DocKind; size: string; uploadedBy: string; uploadedAt: Date; expiresAt?: Date;
  /** SHA-256 of the original bytes. Demo documents hash their demo text, so a downloaded copy verifies as a match. */
  hash: string; hashReal: boolean; content?: string;
  lastVerified?: { at: Date; by: string; result: 'match' | 'mismatch' };
  commit: { state: CommitState; ref?: string; at?: Date; error?: string };
}
export interface Handover {
  id: string; firearmId: string; fromId: string; toId: string; requestedBy: string; reason: string; requestedAt: Date;
  state: HandoverState; respondedAt?: Date; respondedBy?: string; rejectReason?: string; failReason?: string;
}
export interface Inspection {
  id: string; firearmId: string; inspectorId: string; at: Date; outcome: InspectionOutcome; notes: string; docIds: string[];
  status: 'Completed' | 'Incomplete'; nextDue?: Date;
}
export interface AuditEvent {
  id: string; at: Date; actorId: string; action: string; entityType: EntityType; entityId: string; firearmId?: string;
  prev?: string; next?: string; detail: string; tone: Tone;
}

/* ------------------------------------------------------------------ time */
const NOW0 = new Date('2026-11-28T08:30:00+02:00').getTime();
const T_LOAD = Date.now();
/** The demo clock starts at 08:30 on 28 November 2026 and runs forward from there. */
/** When the app is connected to the real backend, the real clock is used. */
export const live = { on: false };
export const clock = () => (live.on ? new Date() : new Date(NOW0 + (Date.now() - T_LOAD)));
const ago = (days: number, hours = 0) => new Date(NOW0 - days * 86400e3 - hours * 3600e3);
const ahead = (days: number) => new Date(NOW0 + days * 86400e3);
const sast = (d: Date) => new Date(d.getTime() + 2 * 3600e3);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n: number) => String(n).padStart(2, '0');
export const fmtTime = (d: Date) => `${p2(sast(d).getUTCHours())}:${p2(sast(d).getUTCMinutes())}`;
export const fmtDate = (d: Date) => `${sast(d).getUTCDate()} ${MONTHS[sast(d).getUTCMonth()]} ${sast(d).getUTCFullYear()}`;
export const fmtDateTime = (d: Date) => `${fmtDate(d)}, ${fmtTime(d)}`;
const dayKey = (d: Date) => Math.floor(sast(d).getTime() / 86400e3);
export const fmtShort = (d: Date) => {
  const diff = dayKey(clock()) - dayKey(d);
  if (diff === 0) return `Today, ${fmtTime(d)}`;
  if (diff === 1) return `Yesterday, ${fmtTime(d)}`;
  return `${sast(d).getUTCDate()} ${MONTHS[sast(d).getUTCMonth()]}, ${fmtTime(d)}`;
};
export const fmtAgo = (d: Date) => {
  const m = Math.max(0, Math.round((clock().getTime() - d.getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
};
export const daysUntil = (d: Date) => Math.ceil((d.getTime() - clock().getTime()) / 86400e3);
export const hoursSince = (d: Date) => (clock().getTime() - d.getTime()) / 3600e3;

/* ------------------------------------------------------------------ hashing */
// Compact SHA-256 so hashing works in every browser context, including ones without crypto.subtle.
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
export function sha256Bytes(data: Uint8Array): string {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const len = data.length, total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total); buf.set(data); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor((len * 8) / 4294967296)); dv.setUint32(total - 4, (len * 8) >>> 0);
  const w = new Uint32Array(64);
  const rr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
}
export const sha256Text = (s: string) => sha256Bytes(new TextEncoder().encode(s));
export async function sha256File(f: File): Promise<string> {
  const buf = new Uint8Array(await f.arrayBuffer());
  if (globalThis.crypto?.subtle) {
    const d = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256Bytes(buf);
}
export const shortHash = (h: string) => `${h.slice(0, 6)}…${h.slice(-6)}`;
export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/* ------------------------------------------------------------------ people */
export const ORGS: Record<string, Org> = {
  metro: { id: 'metro', name: 'Metro Armed Response (Pty) Ltd', type: 'Private security company', region: 'Gauteng' },
  cape: { id: 'cape', name: 'Cape Shield Security (Pty) Ltd', type: 'Private security company', region: 'Western Cape' },
};
export const PEOPLE: Record<string, Person> = {
  mokoena: { id: 'mokoena', name: 'Supervisor Mokoena', role: 'Supervisor', unit: 'Operations · Johannesburg', initials: 'SM', orgId: 'metro' },
  naledi: { id: 'naledi', name: 'Officer Naledi', role: 'Response Officer', unit: 'Armed Response · Sandton', initials: 'ON', orgId: 'metro' },
  ndlovu: { id: 'ndlovu', name: 'Armourer Ndlovu', role: 'Armourer', unit: 'Armoury · Midrand', initials: 'AN', orgId: 'metro' },
  pillay: { id: 'pillay', name: 'Inspector Pillay', role: 'Inspector', unit: 'Compliance · Gauteng', initials: 'IP', orgId: 'metro' },
  khumalo: { id: 'khumalo', name: 'Officer Khumalo', role: 'Response Officer', unit: 'Armed Response · Randburg', initials: 'OK', orgId: 'metro' },
  dube: { id: 'dube', name: 'Officer Dube', role: 'Response Officer', unit: 'Armed Response · Centurion', initials: 'OD', orgId: 'metro' },
  adams: { id: 'adams', name: 'Supervisor Adams', role: 'Supervisor', unit: 'Operations · Cape Town', initials: 'SA', orgId: 'cape' },
};
export const personName = (id: string) => PEOPLE[id]?.name ?? 'Unknown';
export const canHoldCustody = (p: Person) => p.role !== 'Inspector';

/** The signed-in demo user. Switching users is how a judge accepts a handover as the recipient. Real permissions are enforced by the backend. */
export const session = { userId: 'mokoena' };
export const me = () => PEOPLE[session.userId];
export const setUser = (id: string) => { if (PEOPLE[id]) session.userId = id; };
export const demoUsers = () => Object.values(PEOPLE).filter((p) => p.orgId === 'metro');
export const orgMembers = (orgId: string) => Object.values(PEOPLE).filter((p) => p.orgId === orgId);

/* ------------------------------------------------------------------ seed */
export const FIREARMS: Firearm[] = [];
export const DOCS: Doc[] = [];
export const HANDOVERS: Handover[] = [];
export const INSPECTIONS: Inspection[] = [];
export const AUDIT: AuditEvent[] = [];

const INSPECTION_INTERVAL_DAYS = 90;
const EXPIRY_WARNING_DAYS = 60;

interface FSeed { n: number; make: string; model: string; calibre: string; status: FirearmStatus; reg: number; lic: number; noLicence?: boolean; noPurchase?: boolean }
const F_SEEDS: FSeed[] = [
  { n: 1, make: 'Glock', model: '17 Gen4', calibre: '9mm Parabellum', status: 'Active', reg: 160, lic: 300 },
  { n: 2, make: 'CZ', model: 'P-10 C', calibre: '9mm Parabellum', status: 'Active', reg: 150, lic: 240 },
  { n: 3, make: 'Taurus', model: 'G3', calibre: '9mm Parabellum', status: 'In armoury', reg: 140, lic: 210, noPurchase: true },
  { n: 4, make: 'Smith & Wesson', model: 'M&P9', calibre: '9mm Parabellum', status: 'Active', reg: 135, lic: 18 },
  { n: 5, make: 'Beretta', model: '92FS', calibre: '9mm Parabellum', status: 'Active', reg: 130, lic: 400 },
  { n: 6, make: 'Mossberg', model: '500', calibre: '12 gauge', status: 'In armoury', reg: 125, lic: 180, noPurchase: true },
  { n: 7, make: 'Remington', model: '870', calibre: '12 gauge', status: 'Active', reg: 120, lic: 41 },
  { n: 8, make: 'Glock', model: '19', calibre: '9mm Parabellum', status: 'Active', reg: 90, lic: 330 },
  { n: 9, make: 'CZ', model: '75 B', calibre: '9mm Parabellum', status: 'Under inspection', reg: 110, lic: 270 },
  { n: 10, make: 'Taurus', model: 'PT92', calibre: '9mm Parabellum', status: 'Active', reg: 100, lic: -6 },
  { n: 11, make: 'Ruger', model: 'SR9', calibre: '9mm Parabellum', status: 'Awaiting documentation', reg: 21, lic: 0, noLicence: true },
  { n: 12, make: 'Glock', model: '17 Gen5', calibre: '9mm Parabellum', status: 'Active', reg: 75, lic: 190 },
];
const fid = (n: number) => `F-${String(n).padStart(4, '0')}`;

function docContent(f: Firearm, kind: string, extra: string) {
  return `SENTINEL DEMONSTRATION DOCUMENT\nFictional record for ${f.id}. Not a real document.\nType: ${kind}\n${extra}\nOrganisation: ${ORGS[f.orgId].name}\n`;
}

let docN = 0;
const mkDoc = (f: Firearm, kind: DocKind, name: string, by: string, at: Date, expiresAt?: Date, extra = ''): Doc => {
  const content = docContent(f, kind, `${extra}${expiresAt ? `Valid until: ${fmtDate(expiresAt)}\n` : ''}`);
  const d: Doc = {
    id: `DOC-${String(++docN).padStart(4, '0')}`, firearmId: f.id, name, kind, size: `${(content.length / 1024 + 38).toFixed(0)} KB`, uploadedBy: by, uploadedAt: at, expiresAt,
    hash: sha256Text(content), hashReal: true, content, commit: { state: 'not-submitted' },
  };
  DOCS.push(d);
  return d;
};

const ev = (at: Date, actorId: string, action: string, entityType: EntityType, entityId: string, firearmId: string | undefined, detail: string, tone: Tone, prev?: string, next?: string) =>
  AUDIT.push({ id: '', at, actorId, action, entityType, entityId, firearmId, prev, next, detail, tone });

function seed() {
  // firearms
  for (const s of F_SEEDS) {
    const f: Firearm = {
      id: fid(s.n), orgId: 'metro', make: s.make, model: s.model, serial: `DEMO-SN-${String(s.n * 731 % 100000).padStart(5, '0')}`, calibre: s.calibre,
      licenceRef: s.noLicence ? 'Pending' : `LIC-DEMO-${String(s.n).padStart(4, '0')}`, status: s.status, custodianId: 'ndlovu',
      registeredAt: ago(s.reg), updatedAt: ago(s.reg), registeredBy: s.n > 10 ? 'mokoena' : 'ndlovu',
    };
    FIREARMS.push(f);
    ev(f.registeredAt, f.registeredBy, 'Firearm record created', 'firearm', f.id, f.id, `${f.make} ${f.model} registered to the organisation`, 'sage', undefined, 'Registered');
    if (!s.noLicence) {
      const d = mkDoc(f, 'Licence', `Licence_${f.licenceRef}.pdf`, f.registeredBy, new Date(f.registeredAt.getTime() + 3600e3), ahead(s.lic), `Licence reference: ${f.licenceRef}\n`);
      ev(d.uploadedAt, d.uploadedBy, 'Supporting document added', 'document', d.id, f.id, `${d.name} (${d.kind})`, 'steel');
    }
    if (!s.noPurchase) {
      const d = mkDoc(f, 'Purchase record', `Purchase_record_${f.id}.pdf`, f.registeredBy, new Date(f.registeredAt.getTime() + 2 * 3600e3));
      ev(d.uploadedAt, d.uploadedBy, 'Supporting document added', 'document', d.id, f.id, `${d.name} (${d.kind})`, 'steel');
    }
  }
  FIREARMS.push({
    id: 'F-0101', orgId: 'cape', make: 'Glock', model: '17 Gen4', serial: 'DEMO-SN-90101', calibre: '9mm Parabellum', licenceRef: 'LIC-DEMO-0101', status: 'Active',
    custodianId: 'adams', registeredAt: ago(50), updatedAt: ago(50), registeredBy: 'adams',
  });

  // handovers: [firearm, from, to, daysAgo, hoursAgo, state, reason]
  type HS = [number, string, string, number, number, HandoverState, string, string?];
  const hs: HS[] = [
    [12, 'ndlovu', 'naledi', 40, 0, 'Accepted', 'Issued for the Sandton armed response shift.'],
    [1, 'ndlovu', 'naledi', 60, 0, 'Accepted', 'Issued for the Sandton armed response shift.'],
    [2, 'ndlovu', 'khumalo', 55, 0, 'Accepted', 'Issued for the Randburg patrol.'],
    [4, 'ndlovu', 'dube', 50, 0, 'Accepted', 'Issued for the Centurion patrol.'],
    [10, 'ndlovu', 'khumalo', 80, 0, 'Accepted', 'Issued for the Randburg patrol.'],
    [10, 'khumalo', 'dube', 12, 0, 'Accepted', 'Reassigned after a roster change.'],
    [5, 'ndlovu', 'naledi', 70, 0, 'Accepted', 'Issued for the Sandton armed response shift.'],
    [5, 'naledi', 'khumalo', 9, 0, 'Rejected', 'Roster change.', 'Not on my roster this week. Please check with operations.'],
    [8, 'ndlovu', 'naledi', 20, 0, 'Accepted', 'Issued for the Sandton armed response shift.'],
    [3, 'ndlovu', 'dube', 30, 0, 'Accepted', 'Issued for the Centurion patrol.'],
    [3, 'dube', 'ndlovu', 6, 0, 'Accepted', 'Returned to the armoury after the rotation ended.'],
    [7, 'ndlovu', 'khumalo', 70, 0, 'Accepted', 'Issued for the Randburg patrol.'],
    [2, 'khumalo', 'naledi', 15, 0, 'Cancelled', 'Covering a shift swap.'],
    [12, 'naledi', 'khumalo', 2, 4, 'Awaiting acceptance', 'End of shift handover to the Randburg team.'],
    [7, 'khumalo', 'dube', 0, 3, 'Awaiting acceptance', 'Weekend cover at Centurion.'],
    [6, 'ndlovu', 'naledi', 0, 1, 'Awaiting acceptance', 'Issued for the Sandton site guard post.'],
  ];
  const sorted = hs.map((h) => ({ h, at: ago(h[3], h[4]) })).sort((a, b) => a.at.getTime() - b.at.getTime());
  sorted.forEach(({ h, at }, i) => {
    const [n, from, to, , , state, reason, rej] = h;
    const x: Handover = { id: `HND-${String(i + 1).padStart(4, '0')}`, firearmId: fid(n), fromId: from, toId: to, requestedBy: from, reason, requestedAt: at, state };
    const f = FIREARMS.find((q) => q.id === x.firearmId)!;
    ev(at, from, 'Handover requested', 'handover', x.id, f.id, `${f.id} from ${personName(from)} to ${personName(to)}`, 'amber', undefined, 'Awaiting acceptance');
    if (state !== 'Awaiting acceptance') {
      x.respondedAt = new Date(at.getTime() + (state === 'Cancelled' ? 30 : 50) * 60e3);
      x.respondedBy = state === 'Cancelled' ? from : to;
      if (rej) x.rejectReason = rej;
      const act = { Accepted: 'Handover accepted', Rejected: 'Handover rejected', Cancelled: 'Handover cancelled' }[state as 'Accepted'];
      const tone: Tone = state === 'Accepted' ? 'sage' : state === 'Rejected' ? 'red' : 'steel';
      ev(x.respondedAt, x.respondedBy, act, 'handover', x.id, f.id,
        state === 'Accepted' ? `${f.id} now held by ${personName(to)}` : `${f.id} stays with ${personName(from)}`, tone, 'Awaiting acceptance', state);
      if (state === 'Accepted') { f.custodianId = to; f.updatedAt = x.respondedAt; }
    }
    HANDOVERS.push(x);
  });
  // A deliberate inconsistency for the demo: F-0010's recorded custodian does not match its last accepted handover.
  FIREARMS.find((f) => f.id === 'F-0010')!.custodianId = 'khumalo';

  // inspections: [firearm, daysAgo, inspector, outcome, notes, withReport, status]
  type IS = [number, number, string, InspectionOutcome, string, boolean, ('Completed' | 'Incomplete')?];
  const is: IS[] = [
    [1, 30, 'pillay', 'Satisfactory', 'Records match. Storage and handling log reviewed.', true], [1, 120, 'pillay', 'Satisfactory', 'Routine quarterly inspection.', true],
    [2, 45, 'pillay', 'Satisfactory', 'Records match the register.', false], [2, 135, 'pillay', 'Satisfactory', 'Routine quarterly inspection.', true],
    [3, 100, 'pillay', 'Satisfactory', 'Armoury storage check.', true], [4, 60, 'mokoena', 'Satisfactory', 'Spot check by operations.', true],
    [5, 20, 'pillay', 'Follow-up required', 'Holster issue noted. Replacement requested from the armoury.', true], [5, 110, 'pillay', 'Satisfactory', 'Routine quarterly inspection.', true],
    [6, 130, 'pillay', 'Satisfactory', 'Armoury storage check.', true], [7, 85, 'pillay', 'Satisfactory', 'Routine quarterly inspection.', true],
    [8, 10, 'pillay', 'Satisfactory', 'Records match the register.', true], [9, 2, 'pillay', 'Pending', '', false, 'Incomplete'],
    [9, 95, 'pillay', 'Satisfactory', 'Routine quarterly inspection.', true], [10, 95, 'pillay', 'Satisfactory', 'Routine quarterly inspection.', true],
    [12, 50, 'pillay', 'Satisfactory', 'Records match the register.', true],
  ];
  is.sort((a, b) => b[1] - a[1]).forEach((r, i) => {
    const [n, d, who, outcome, notes, rep, st = 'Completed'] = r;
    const f = FIREARMS.find((q) => q.id === fid(n))!;
    const at = ago(d);
    const x: Inspection = { id: `INS-${String(i + 1).padStart(4, '0')}`, firearmId: f.id, inspectorId: who, at, outcome, notes, docIds: [], status: st, nextDue: st === 'Completed' ? new Date(at.getTime() + INSPECTION_INTERVAL_DAYS * 86400e3) : undefined };
    if (rep) {
      const doc = mkDoc(f, 'Inspection report', `Inspection_${x.id}.pdf`, who, new Date(at.getTime() + 3600e3), undefined, `Inspection: ${x.id}\nOutcome: ${outcome}\n`);
      x.docIds.push(doc.id);
      ev(doc.uploadedAt, who, 'Supporting document added', 'document', doc.id, f.id, `${doc.name} (${doc.kind})`, 'steel');
    }
    INSPECTIONS.push(x);
    ev(at, who, st === 'Completed' ? 'Inspection recorded' : 'Inspection started', 'inspection', x.id, f.id, `${f.id}: ${outcome}`, st === 'Completed' ? 'sage' : 'amber', undefined, st);
  });
  // A duplicate administrative event, for the discrepancy checks to find.
  const dupe = INSPECTIONS.find((x) => x.firearmId === 'F-0008')!;
  ev(new Date(dupe.at.getTime() + 40e3), dupe.inspectorId, 'Inspection recorded', 'inspection', dupe.id, dupe.firearmId, `${dupe.firearmId}: ${dupe.outcome}`, 'sage', undefined, 'Completed');

  // integrity verifications, one of which failed
  const verifs: [string, number, string, 'match' | 'mismatch'][] = [['F-0001', 25, 'pillay', 'match'], ['F-0012', 14, 'mokoena', 'match'], ['F-0007', 5, 'pillay', 'mismatch']];
  for (const [fi, d, who, result] of verifs) {
    const doc = DOCS.find((x) => x.firearmId === fi && x.kind === 'Licence')!;
    doc.lastVerified = { at: ago(d), by: who, result };
    ev(ago(d), who, 'Integrity verification performed', 'verification', doc.id, fi, `${doc.name}: ${result === 'match' ? 'hash match' : 'HASH MISMATCH'}`, result === 'match' ? 'sage' : 'red', undefined, result === 'match' ? 'Match' : 'Mismatch');
  }

  AUDIT.sort((a, b) => a.at.getTime() - b.at.getTime()).forEach((e, i) => { e.id = `AUD-${String(i + 1).padStart(4, '0')}`; });
}
seed();

/* ------------------------------------------------------------------ queries (always scoped to an organisation) */
export const orgOf = () => me().orgId;
export const firearmsFor = (orgId = orgOf()) => FIREARMS.filter((f) => f.orgId === orgId);
export const getFirearm = (id: string) => FIREARMS.find((f) => f.id === id && f.orgId === orgOf());
export const docsFor = (firearmId: string) => DOCS.filter((d) => d.firearmId === firearmId);
export const getDoc = (id: string) => DOCS.find((d) => d.id === id && getFirearm(d.firearmId));
export const handoversFor = (firearmId: string) => HANDOVERS.filter((h) => h.firearmId === firearmId).sort((a, b) => b.requestedAt.getTime() - a.requestedAt.getTime());
export const orgHandovers = () => HANDOVERS.filter((h) => getFirearm(h.firearmId)).sort((a, b) => b.requestedAt.getTime() - a.requestedAt.getTime());
export const getHandover = (id: string) => orgHandovers().find((h) => h.id === id);
export const pendingHandovers = () => orgHandovers().filter((h) => h.state === 'Awaiting acceptance');
export const pendingFor = (firearmId: string) => HANDOVERS.find((h) => h.firearmId === firearmId && h.state === 'Awaiting acceptance');
export const incomingHandovers = () => pendingHandovers().filter((h) => h.toId === me().id);
export const outgoingHandovers = () => pendingHandovers().filter((h) => h.fromId === me().id || h.requestedBy === me().id);
export const inspectionsFor = (firearmId: string) => INSPECTIONS.filter((x) => x.firearmId === firearmId).sort((a, b) => b.at.getTime() - a.at.getTime());
export const orgInspections = () => INSPECTIONS.filter((x) => getFirearm(x.firearmId)).sort((a, b) => b.at.getTime() - a.at.getTime());
export const orgAudit = () => AUDIT.filter((e) => !e.firearmId || getFirearm(e.firearmId)).sort((a, b) => b.at.getTime() - a.at.getTime());
export const auditForFirearm = (id: string) => AUDIT.filter((e) => e.firearmId === id).sort((a, b) => a.at.getTime() - b.at.getTime());

export interface InspectionStatus { firearmId: string; state: 'current' | 'due-soon' | 'overdue' | 'never' | 'incomplete'; last?: Inspection; due?: Date; daysOverdue?: number }
export function inspectionStatus(firearmId: string): InspectionStatus {
  const list = inspectionsFor(firearmId);
  const done = list.find((x) => x.status === 'Completed');
  const incomplete = list.find((x) => x.status === 'Incomplete');
  if (!done) return { firearmId, state: incomplete ? 'incomplete' : 'never', last: incomplete };
  const due = done.nextDue!;
  const left = daysUntil(due);
  if (left < 0) return { firearmId, state: 'overdue', last: done, due, daysOverdue: -left };
  if (incomplete && incomplete.at > done.at) return { firearmId, state: 'incomplete', last: incomplete, due };
  return { firearmId, state: left <= 14 ? 'due-soon' : 'current', last: done, due };
}
export const overdueInspections = () => firearmsFor().map((f) => inspectionStatus(f.id)).filter((s) => s.state === 'overdue' || s.state === 'never');
export const incompleteInspections = () => orgInspections().filter((x) => x.status === 'Incomplete' || (x.status === 'Completed' && x.docIds.length === 0));

export const REQUIRED_DOCS: DocKind[] = ['Licence', 'Purchase record'];
export const missingDocsFor = (firearmId: string) => REQUIRED_DOCS.filter((k) => !docsFor(firearmId).some((d) => d.kind === k));
export const missingDocuments = () => firearmsFor().map((f) => ({ firearm: f, missing: missingDocsFor(f.id) })).filter((x) => x.missing.length > 0);
export type ExpiryState = 'expired' | 'soon';
export const expiringDocs = (withinDays = EXPIRY_WARNING_DAYS) =>
  DOCS.filter((d) => d.expiresAt && getFirearm(d.firearmId) && daysUntil(d.expiresAt) <= withinDays)
    .map((d) => ({ doc: d, days: daysUntil(d.expiresAt!), state: (daysUntil(d.expiresAt!) < 0 ? 'expired' : 'soon') as ExpiryState }))
    .sort((a, b) => a.days - b.days);
export const integrityIssues = () => DOCS.filter((d) => getFirearm(d.firearmId) && d.lastVerified?.result === 'mismatch');

export interface Discrepancy { id: string; kind: string; firearmId: string; text: string; refs: string[]; tone: Tone }
/** Possible administrative inconsistencies for human review. None of these is a finding of misconduct. */
export function discrepancies(): Discrepancy[] {
  const out: Discrepancy[] = [];
  for (const h of pendingHandovers()) {
    const hrs = hoursSince(h.requestedAt);
    if (hrs > 24) out.push({ id: `d-ack-${h.id}`, kind: 'Missing acknowledgement', firearmId: h.firearmId, tone: 'amber', refs: [h.id, h.firearmId],
      text: `${h.id}: ${personName(h.toId)} has not responded to a handover requested ${Math.round(hrs)} hours ago. ${h.firearmId} is still recorded with ${personName(h.fromId)}.` });
  }
  for (const f of firearmsFor()) {
    const last = handoversFor(f.id).filter((h) => h.state === 'Accepted').sort((a, b) => (b.respondedAt?.getTime() ?? 0) - (a.respondedAt?.getTime() ?? 0))[0];
    if (last && last.toId !== f.custodianId) out.push({ id: `d-cust-${f.id}`, kind: 'Inconsistent custody record', firearmId: f.id, tone: 'red', refs: [f.id, last.id],
      text: `${f.id} is recorded with ${personName(f.custodianId)}, but its last accepted handover (${last.id}) was to ${personName(last.toId)}.` });
  }
  const seen = new Map<string, AuditEvent>();
  for (const e of orgAudit().slice().reverse()) {
    const k = `${e.action}|${e.entityId}|${e.actorId}`;
    const p = seen.get(k);
    if (p && Math.abs(e.at.getTime() - p.at.getTime()) < 120e3 && e.action !== 'Integrity verification performed')
      out.push({ id: `d-dup-${e.id}`, kind: 'Duplicate administrative event', firearmId: e.firearmId ?? '', tone: 'amber', refs: [p.id, e.id, e.entityId],
        text: `${p.id} and ${e.id} both record "${e.action}" for ${e.entityId} by ${personName(e.actorId)} within two minutes.` });
    seen.set(k, e);
  }
  for (const x of orgInspections()) {
    if (x.status === 'Completed' && x.docIds.length === 0) out.push({ id: `d-idoc-${x.id}`, kind: 'Missing inspection documentation', firearmId: x.firearmId, tone: 'amber', refs: [x.id, x.firearmId],
      text: `${x.id} for ${x.firearmId} is recorded as completed but has no supporting report attached.` });
    if (x.status === 'Incomplete') out.push({ id: `d-inc-${x.id}`, kind: 'Incomplete inspection record', firearmId: x.firearmId, tone: 'amber', refs: [x.id, x.firearmId],
      text: `${x.id} for ${x.firearmId} was started ${fmtDate(x.at)} and has no outcome or notes yet.` });
  }
  for (const d of integrityIssues()) out.push({ id: `d-hash-${d.id}`, kind: 'Integrity verification issue', firearmId: d.firearmId, tone: 'red', refs: [d.id, d.firearmId],
    text: `${d.name} (${d.firearmId}) failed its last integrity check on ${fmtDate(d.lastVerified!.at)}. The file no longer matches the recorded hash.` });
  return out;
}

export interface AttentionItem { id: string; text: string; sub: string; tone: Tone; at: Date; go: { k: 'handovers' } | { k: 'firearm'; id: string; tab?: string } | { k: 'inspections' } }
export function attention(): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const h of pendingHandovers()) {
    const mine = h.toId === me().id;
    out.push({ id: h.id, text: mine ? `${h.firearmId} handover is waiting for your acceptance` : `${h.firearmId} handover waiting on ${personName(h.toId)}`,
      sub: 'Handover awaiting acceptance', tone: mine ? 'red' : hoursSince(h.requestedAt) > 24 ? 'amber' : 'steel', at: h.requestedAt, go: { k: 'handovers' } });
  }
  for (const s of overdueInspections()) out.push({ id: `o-${s.firearmId}`, text: s.state === 'never' ? `${s.firearmId} has no inspection on record` : `${s.firearmId} inspection overdue by ${s.daysOverdue} days`,
    sub: 'Overdue inspection', tone: 'red', at: s.due ?? getFirearm(s.firearmId)!.registeredAt, go: { k: 'firearm', id: s.firearmId, tab: 'inspections' } });
  for (const m of missingDocuments()) out.push({ id: `m-${m.firearm.id}`, text: `${m.firearm.id} is missing: ${m.missing.join(', ').toLowerCase()}`, sub: 'Missing documentation', tone: 'amber', at: m.firearm.updatedAt, go: { k: 'firearm', id: m.firearm.id, tab: 'documents' } });
  for (const e of expiringDocs(30)) out.push({ id: `e-${e.doc.id}`, text: e.state === 'expired' ? `${e.doc.firearmId} ${e.doc.kind.toLowerCase()} expired ${-e.days} days ago` : `${e.doc.firearmId} ${e.doc.kind.toLowerCase()} expires in ${e.days} days`,
    sub: 'Document expiry', tone: e.state === 'expired' ? 'red' : 'amber', at: e.doc.expiresAt!, go: { k: 'firearm', id: e.doc.firearmId, tab: 'documents' } });
  for (const d of integrityIssues()) out.push({ id: `i-${d.id}`, text: `${d.name} no longer matches its recorded hash`, sub: 'Integrity verification issue', tone: 'red', at: d.lastVerified!.at, go: { k: 'firearm', id: d.firearmId, tab: 'documents' } });
  const rank = (t: Tone) => (t === 'red' ? 0 : t === 'amber' ? 1 : 2);
  return out.sort((a, b) => rank(a.tone) - rank(b.tone) || b.at.getTime() - a.at.getTime());
}

/* ------------------------------------------------------------------ actions. Each one records an audit event. */
const audit = (action: string, entityType: EntityType, entityId: string, firearmId: string | undefined, detail: string, tone: Tone, prev?: string, next?: string) => {
  const e: AuditEvent = { id: `AUD-${String(AUDIT.length + 1).padStart(4, '0')}`, at: clock(), actorId: me().id, action, entityType, entityId, firearmId, prev, next, detail, tone };
  AUDIT.push(e);
  return e;
};
const nextId = (prefix: string, list: { id: string }[]) => `${prefix}-${String(Math.max(0, ...list.filter((x) => x.id.startsWith(prefix)).map((x) => Number(x.id.slice(prefix.length + 1)))) + 1).padStart(4, '0')}`;
const canManage = () => me().role === 'Supervisor' || me().role === 'Armourer';

export const FIREARM_STATUSES: FirearmStatus[] = ['Active', 'In armoury', 'Under inspection', 'Awaiting documentation', 'Withdrawn'];
export const statusTone: Record<FirearmStatus, Tone> = { Active: 'sage', 'In armoury': 'steel', 'Under inspection': 'amber', 'Awaiting documentation': 'amber', Withdrawn: 'muted' };

export function registerFirearm(i: { make: string; model: string; serial: string; calibre: string; licenceRef: string; status: FirearmStatus; custodianId: string }): Firearm {
  if (!canManage()) throw new Error('Only a supervisor or armourer can register a firearm.');
  const n = Math.max(...FIREARMS.filter((f) => f.id !== 'F-0101').map((f) => Number(f.id.slice(2)))) + 1;
  const now = clock();
  const f: Firearm = { id: fid(n), orgId: orgOf(), ...i, licenceRef: i.licenceRef.trim() || 'Pending', registeredAt: now, updatedAt: now, registeredBy: me().id };
  FIREARMS.push(f);
  audit('Firearm record created', 'firearm', f.id, f.id, `${f.make} ${f.model} registered to the organisation`, 'sage', undefined, 'Registered');
  return f;
}
export const serialUsed = (s: string) => FIREARMS.some((f) => f.orgId === orgOf() && f.serial.toLowerCase() === s.trim().toLowerCase());
export const canViewSerial = () => me().role === 'Supervisor' || me().role === 'Armourer' || me().role === 'Inspector';
export const maskSerial = (s: string) => `${'•'.repeat(Math.max(0, s.length - 3))}${s.slice(-3)}`;

export function addDocument(i: { firearmId: string; kind: DocKind; name: string; size: string; hash: string; expiresAt?: Date }): Doc {
  if (!getFirearm(i.firearmId)) throw new Error('Firearm not found.');
  const d: Doc = { id: nextId('DOC', DOCS), firearmId: i.firearmId, name: i.name, kind: i.kind, size: i.size, uploadedBy: me().id, uploadedAt: clock(), expiresAt: i.expiresAt, hash: i.hash, hashReal: true, commit: { state: 'not-submitted' } };
  DOCS.push(d);
  const f = getFirearm(i.firearmId)!; f.updatedAt = d.uploadedAt;
  audit('Supporting document added', 'document', d.id, f.id, `${d.name} (${d.kind}), hash ${shortHash(d.hash)}`, 'steel');
  return d;
}
/** Original files are kept in memory for this session so they can be checked again. The demo does not store them anywhere else. */
export const FILES = new Map<string, File>();

export function handoverBlockReason(f: Firearm): string | null {
  if (f.status === 'Withdrawn') return 'This firearm is withdrawn, so custody cannot change.';
  if (pendingFor(f.id)) return 'A handover is already awaiting acceptance for this firearm.';
  if (f.custodianId !== me().id && me().role !== 'Supervisor') return `Only the current custodian (${personName(f.custodianId)}) or a supervisor can start a handover.`;
  return null;
}
export const eligibleRecipients = (f: Firearm) => orgMembers(orgOf()).filter((p) => canHoldCustody(p) && p.id !== f.custodianId);
export function requestHandover(firearmId: string, toId: string, reason: string, simulateFail = false): Handover {
  const f = getFirearm(firearmId);
  if (!f) throw new Error('Firearm not found.');
  const why = handoverBlockReason(f);
  if (why) throw new Error(why);
  const to = PEOPLE[toId];
  if (!to || to.orgId !== f.orgId || !canHoldCustody(to) || to.id === f.custodianId) throw new Error('That person cannot receive custody of this firearm.');
  const h: Handover = { id: nextId('HND', HANDOVERS), firearmId, fromId: f.custodianId, toId, requestedBy: me().id, reason, requestedAt: clock(), state: simulateFail ? 'Failed' : 'Awaiting acceptance' };
  if (simulateFail) h.failReason = 'The server could not record this request (simulated). Nothing changed.';
  HANDOVERS.push(h);
  if (simulateFail) audit('Handover failed', 'handover', h.id, f.id, `${f.id} request to ${personName(toId)} could not be recorded (simulated)`, 'red', undefined, 'Failed');
  else audit('Handover requested', 'handover', h.id, f.id, `${f.id} from ${personName(h.fromId)} to ${personName(toId)}`, 'amber', 'Requested', 'Awaiting acceptance');
  return h;
}
export function resolveHandover(id: string, outcome: 'Accepted' | 'Rejected' | 'Cancelled', rejectReason?: string) {
  const h = getHandover(id);
  if (!h || h.state !== 'Awaiting acceptance') throw new Error('This handover is no longer awaiting acceptance.');
  const f = getFirearm(h.firearmId)!;
  if (outcome === 'Accepted' && h.toId !== me().id) throw new Error('Only the intended recipient can accept this handover.');
  if (outcome === 'Rejected' && h.toId !== me().id && me().role !== 'Supervisor') throw new Error('Only the intended recipient or a supervisor can reject this handover.');
  if (outcome === 'Cancelled' && h.fromId !== me().id && h.requestedBy !== me().id && me().role !== 'Supervisor') throw new Error('Only the sender or a supervisor can cancel this handover.');
  if (outcome === 'Accepted' && f.custodianId !== h.fromId) throw new Error('The recorded custodian has changed since this request was made.');
  h.state = outcome; h.respondedAt = clock(); h.respondedBy = me().id;
  if (rejectReason) h.rejectReason = rejectReason;
  if (outcome === 'Accepted') { f.custodianId = h.toId; f.updatedAt = h.respondedAt; }
  audit({ Accepted: 'Handover accepted', Rejected: 'Handover rejected', Cancelled: 'Handover cancelled' }[outcome], 'handover', h.id, f.id,
    outcome === 'Accepted' ? `${f.id} now held by ${personName(h.toId)}` : `${f.id} stays with ${personName(h.fromId)}`, outcome === 'Accepted' ? 'sage' : outcome === 'Rejected' ? 'red' : 'steel', 'Awaiting acceptance', outcome);
}

export function recordInspection(i: { firearmId: string; outcome: InspectionOutcome; notes: string; docId?: string; at: Date }): Inspection {
  if (me().role !== 'Inspector' && me().role !== 'Supervisor') throw new Error('Only an inspector or supervisor can record an inspection.');
  const f = getFirearm(i.firearmId)!;
  const done = i.outcome !== 'Pending' && i.notes.trim().length > 0;
  const x: Inspection = { id: nextId('INS', INSPECTIONS), firearmId: i.firearmId, inspectorId: me().id, at: i.at, outcome: i.outcome, notes: i.notes.trim(), docIds: i.docId ? [i.docId] : [],
    status: done ? 'Completed' : 'Incomplete', nextDue: done ? new Date(i.at.getTime() + INSPECTION_INTERVAL_DAYS * 86400e3) : undefined };
  INSPECTIONS.push(x); f.updatedAt = clock();
  audit(done ? 'Inspection recorded' : 'Inspection started', 'inspection', x.id, f.id, `${f.id}: ${x.outcome}`, done ? 'sage' : 'amber', undefined, x.status);
  return x;
}

/** A person approved or rejected something the agent proposed. Only the decision is recorded here, never anything the agent did. */
export function recordAgentDecision(i: { proposalId: string; firearmId?: string; title: string; decision: 'approved' | 'rejected' }) {
  const ok = i.decision === 'approved';
  audit(ok ? 'Agent proposal approved' : 'Agent proposal rejected', 'agent', i.proposalId, i.firearmId, i.title, ok ? 'sage' : 'muted', 'Proposed', ok ? 'Approved' : 'Rejected');
}

export function recordVerification(docId: string, result: 'match' | 'mismatch') {
  const d = DOCS.find((x) => x.id === docId)!;
  d.lastVerified = { at: clock(), by: me().id, result };
  audit('Integrity verification performed', 'verification', d.id, d.firearmId, `${d.name}: ${result === 'match' ? 'hash match' : 'HASH MISMATCH'}`, result === 'match' ? 'sage' : 'red', undefined, result === 'match' ? 'Match' : 'Mismatch');
}
export function recordCommit(docId: string, state: CommitState, ref?: string, error?: string) {
  const d = DOCS.find((x) => x.id === docId)!;
  d.commit = { state, ref: ref ?? d.commit.ref, at: clock(), error };
  const label = { submitted: 'Integrity commitment submitted (simulated)', confirmed: 'Integrity commitment confirmed (simulated)', failed: 'Integrity commitment failed (simulated)', 'not-submitted': 'Integrity commitment reset' }[state];
  audit(label, 'commitment', d.id, d.firearmId, `${d.name}, hash ${shortHash(d.hash)}${ref ? `, ref ${ref}` : ''}`, state === 'failed' ? 'red' : state === 'confirmed' ? 'sage' : 'steel', undefined, state);
}
export const orgId0 = () => me().orgId;
/** A short list that shows one of each kind of problem before repeating any kind. */
export function diverse(items: AttentionItem[], n: number): AttentionItem[] {
  const out: AttentionItem[] = [];
  const kinds = new Map<string, AttentionItem[]>();
  for (const i of items) kinds.set(i.sub, [...(kinds.get(i.sub) ?? []), i]);
  for (let round = 0; out.length < n && round < 4; round++) for (const list of kinds.values()) if (list[round] && out.length < n) out.push(list[round]);
  const rank = (t: Tone) => (t === 'red' ? 0 : t === 'amber' ? 1 : 2);
  return out.sort((a, b) => rank(a.tone) - rank(b.tone) || b.at.getTime() - a.at.getTime());
}

/* ------------------------------------------------------------------ backend hydration */
/** Replaces the in-memory store with what the backend returned. Used only when the app is connected to a server. */
export function hydrate(d: { org: Org; people: Person[]; firearms: Firearm[]; docs: Doc[]; handovers: Handover[]; inspections: Inspection[]; audit: AuditEvent[] }, userId: string) {
  live.on = true;
  ORGS[d.org.id] = d.org;
  for (const p of d.people) PEOPLE[p.id] = p;
  const swap = <T,>(target: T[], next: T[]) => { target.length = 0; target.push(...next); };
  swap(FIREARMS, d.firearms); swap(DOCS, d.docs); swap(HANDOVERS, d.handovers); swap(INSPECTIONS, d.inspections); swap(AUDIT, d.audit);
  session.userId = userId;
}
