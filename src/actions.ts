// Every change the app can make goes through here. With a backend, each one is a request to the server followed by a reload.
// Without one, it runs on the in-memory prototype data. Screens call these and do not care which.
import * as d from './data';
import { api, backendOn, login, reload, setToken } from './api';
import type { Nav } from './nav';
import type { CommitState, DocKind, FirearmStatus, InspectionOutcome } from './data';

const need = <T,>(v: T | undefined, what: string): T => { if (v === undefined) throw new Error(`${what} was saved but could not be loaded. Refresh and check.`); return v; };

export async function switchUser(id: string) {
  if (!backendOn()) { d.setUser(id); return; }
  await login(id);
}
export function signOutUser() {
  if (backendOn()) setToken(null); else d.setUser('mokoena');
}
/** Switch user from a button, showing a toast and refreshing the screen. */
export async function switchTo(nav: Nav, id: string) {
  try { await switchUser(id); nav.changed(); nav.toast(`Now signed in as ${d.personName(id)} (demo)`); }
  catch (e) { nav.toast(e instanceof Error ? e.message : 'Could not switch user.'); }
}
export const refreshFromServer = reload;

export async function registerFirearmA(i: Parameters<typeof d.registerFirearm>[0]): Promise<d.Firearm> {
  if (!backendOn()) return d.registerFirearm(i);
  const r = await api<{ firearm: { id: string } }>('/v1/firearms', { method: 'POST', body: { make: i.make, model: i.model, serial: i.serial, calibre: i.calibre, licence_ref: i.licenceRef, status: i.status satisfies FirearmStatus, custodian_id: i.custodianId } });
  await reload();
  return need(d.FIREARMS.find((f) => f.id === r.firearm.id), 'The firearm');
}

export async function addDocumentA(i: Parameters<typeof d.addDocument>[0]): Promise<d.Doc> {
  if (!backendOn()) return d.addDocument(i);
  const r = await api<{ id: string }>(`/v1/firearms/${encodeURIComponent(i.firearmId)}/documents`, { method: 'POST', body: { kind: i.kind satisfies DocKind, name: i.name, size: i.size, sha256: i.hash, expires_at: i.expiresAt?.toISOString() } });
  await reload();
  return need(d.DOCS.find((x) => x.id === r.id), 'The document');
}

export async function requestHandoverA(firearmId: string, toId: string, reason: string, simulateFail = false): Promise<d.Handover> {
  if (!backendOn()) return d.requestHandover(firearmId, toId, reason, simulateFail);
  const r = await api<{ id: string }>('/v1/handovers', { method: 'POST', body: { firearm_id: firearmId, to_id: toId, reason } });
  await reload();
  return need(d.HANDOVERS.find((h) => h.id === r.id), 'The handover');
}

export async function resolveHandoverA(id: string, outcome: 'Accepted' | 'Rejected' | 'Cancelled', rejectReason?: string) {
  if (!backendOn()) { d.resolveHandover(id, outcome, rejectReason); return; }
  const verb = { Accepted: 'accept', Rejected: 'reject', Cancelled: 'cancel' }[outcome];
  await api(`/v1/handovers/${encodeURIComponent(id)}/${verb}`, { method: 'POST', body: outcome === 'Rejected' ? { reason: rejectReason } : {} });
  await reload();
}

export async function recordInspectionA(i: { firearmId: string; outcome: InspectionOutcome; notes: string; docId?: string; at: Date }): Promise<d.Inspection> {
  if (!backendOn()) return d.recordInspection(i);
  const r = await api<{ id: string }>('/v1/inspections', { method: 'POST', body: { firearm_id: i.firearmId, outcome: i.outcome, notes: i.notes, doc_id: i.docId, at: i.at.toISOString() } });
  await reload();
  return need(d.INSPECTIONS.find((x) => x.id === r.id), 'The inspection');
}

/** With a server, the server compares the hashes itself and records its own result. */
export async function recordVerificationA(docId: string, result: 'match' | 'mismatch', fileHash: string): Promise<'match' | 'mismatch'> {
  if (!backendOn()) { d.recordVerification(docId, result); return result; }
  const r = await api<{ result: 'match' | 'mismatch' }>(`/v1/documents/${encodeURIComponent(docId)}/verify`, { method: 'POST', body: { sha256: fileHash } });
  await reload();
  return r.result;
}

export async function recordCommitA(docId: string, state: CommitState, ref?: string, error?: string, simulated = true) {
  if (!backendOn()) { d.recordCommit(docId, state, ref, error); return; }
  await api(`/v1/documents/${encodeURIComponent(docId)}/commitment`, { method: 'POST', body: { state, reference: ref, error, simulated } });
  await reload();
}

export interface ProposalLike { id: string; kind: string; firearmId?: string; title: string }
/**
 * A person decides on something the agent proposed. The agent never calls this.
 * Approving "request_inspection" also starts a Pending inspection record, but only for roles that may record inspections.
 * Every decision, approved or rejected, is written to the audit trail.
 */
export async function decideProposalA(p: ProposalLike, decision: 'approved' | 'rejected'): Promise<void> {
  const role = d.me().role;
  if (decision === 'approved' && p.kind === 'request_inspection' && p.firearmId && (role === 'Supervisor' || role === 'Inspector')) {
    await recordInspectionA({ firearmId: p.firearmId, outcome: 'Pending', notes: 'Requested by the Operations Agent and approved by a person.', at: d.clock() });
  }
  if (!backendOn()) { d.recordAgentDecision({ proposalId: p.id, firearmId: p.firearmId, title: p.title, decision }); return; }
  await api('/v1/agent/decisions', { method: 'POST', body: { proposal_id: p.id, kind: p.kind, firearm_id: p.firearmId, title: p.title, decision } });
  await reload();
}
