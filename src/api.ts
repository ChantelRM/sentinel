// Connection to the Rust backend. When SENTINEL_API_URL was set at build time the app talks to the server,
// otherwise it runs on the in-memory prototype data and says so.
import { hydrate, type AuditEvent, type Doc, type Firearm, type Handover, type Inspection, type Org, type Person } from './data';

declare const __API_URL__: string;
const BASE: string = typeof __API_URL__ === 'string' ? __API_URL__ : '';
export const backendOn = () => BASE !== '';
export const backendHost = () => { try { return new URL(BASE).host; } catch { return BASE; } };
/** Toast suffix: only the prototype is "simulated". */
export const simNote = () => (backendOn() ? '' : ' (simulated server)');

const TOKEN_KEY = 'sentinel-token';
let token: string | null = null;
try { token = sessionStorage.getItem(TOKEN_KEY); } catch { /* storage blocked */ }
export const hasToken = () => token !== null;
export function setToken(t: string | null) {
  token = t;
  try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
}

export const authHeader = () => (token ? `Bearer ${token}` : undefined);

export class ApiFail extends Error { constructor(message: string, public status: number) { super(message); } }

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? 'GET',
      headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiFail('Could not reach the Sentinel server. Check your connection and try again. Nothing was changed.', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) setToken(null);
    throw new ApiFail((data && typeof data.error === 'string' ? data.error : null) ?? 'The server could not complete this. Nothing was changed.', res.status);
  }
  return data as T;
}

/* ------------------------------------------------------------------ mapping (server snake_case to the app's types) */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const dt = (v: unknown) => (typeof v === 'string' ? new Date(v) : undefined);
const opt = <T,>(v: T | null | undefined) => (v === null || v === undefined ? undefined : v);

interface Snapshot { organisation: Org; user: { id: string }; users: Row[]; firearms: Row[]; documents: Row[]; handovers: Row[]; inspections: Row[]; audit: Row[] }

export function mapSnapshot(s: Snapshot) {
  const orgId = s.organisation.id;
  const people: Person[] = s.users.map((u) => ({ id: u.id, name: u.name, role: u.role, unit: u.unit, initials: u.initials, orgId }));
  const firearms: Firearm[] = s.firearms.map((f) => ({
    id: f.id, orgId, make: f.make, model: f.model, serial: f.serial, calibre: f.calibre, licenceRef: f.licence_ref, status: f.status, custodianId: f.custodian_id,
    registeredAt: new Date(f.registered_at), updatedAt: new Date(f.updated_at), registeredBy: f.registered_by,
  }));
  const docs: Doc[] = s.documents.map((d) => ({
    id: d.id, firearmId: d.firearm_id, name: d.name, kind: d.kind, size: d.size, uploadedBy: d.uploaded_by, uploadedAt: new Date(d.uploaded_at), expiresAt: dt(d.expires_at),
    hash: d.sha256, hashReal: true, content: opt(d.demo_content),
    lastVerified: d.last_verified_at ? { at: new Date(d.last_verified_at), by: d.last_verified_by, result: d.last_verified_result } : undefined,
    commit: { state: d.commit_state, ref: opt(d.commit_ref), at: dt(d.commit_at), error: opt(d.commit_error) },
  }));
  const handovers: Handover[] = s.handovers.map((h) => ({
    id: h.id, firearmId: h.firearm_id, fromId: h.from_id, toId: h.to_id, requestedBy: h.requested_by, reason: h.reason, requestedAt: new Date(h.requested_at), state: h.state,
    respondedAt: dt(h.responded_at), respondedBy: opt(h.responded_by), rejectReason: opt(h.reject_reason), failReason: opt(h.fail_reason),
  }));
  const inspections: Inspection[] = s.inspections.map((i) => ({
    id: i.id, firearmId: i.firearm_id, inspectorId: i.inspector_id, at: new Date(i.at), outcome: i.outcome, notes: i.notes, docIds: i.doc_ids ?? [], status: i.status, nextDue: dt(i.next_due),
  }));
  const audit: AuditEvent[] = s.audit.map((e) => ({
    id: e.id, at: new Date(e.at), actorId: e.actor_id, action: e.action, entityType: e.entity_type, entityId: e.entity_id, firearmId: opt(e.firearm_id),
    prev: opt(e.prev_state), next: opt(e.next_state), detail: e.detail, tone: e.tone,
  }));
  return { org: s.organisation, people, firearms, docs, handovers, inspections, audit };
}

/** Loads the signed-in organisation's records from the server into the app. */
export async function reload() {
  const s = await api<Snapshot>('/v1/snapshot');
  hydrate(mapSnapshot(s), s.user.id);
}

export async function login(userId: string) {
  const r = await api<{ token: string }>('/v1/auth/demo', { method: 'POST', body: { user_id: userId } });
  setToken(r.token);
  await reload();
}
