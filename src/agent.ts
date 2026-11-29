// Sentinel Operations Agent.
//
// PROTOTYPE NOTE. In the real system the Grok (xAI) model chooses these tools server-side, on the Vercel agent API, and the tools call the
// authenticated Rust backend. In this browser prototype a simple planner picks the tools instead, but everything below is real:
//   - the tools are the same read-only functions the production agent will call,
//   - they read the same records the screens show, scoped to the signed-in user's organisation,
//   - the answer is built only from what the tools return. Nothing is pre-written for the example questions.
// There are deliberately no write tools. Approving a handover, changing a custodian or marking an inspection complete
// stays a human action in the normal workflow.
import {
  auditForFirearm, discrepancies, docsFor, expiringDocs as allExpiring, firearmsFor as allFirearms, fmtDate, fmtDateTime, getFirearm as anyFirearm, handoversFor, hoursSince, inspectionStatus, inspectionsFor,
  me, maskSerial, missingDocsFor, missingDocuments as allMissing, orgAudit, orgInspections as allInspections, pendingHandovers as allPending, personName, incompleteInspections as allIncomplete, shortHash, clock,
  type AuditEvent, type Firearm, type Role, type Tone,
} from './data';

import { TOOL_DEFS, type ToolName } from './toolDefs';
import { askGrok, planFallbackNote } from './agentRemote';
import { backendOn } from './api';
export { TOOL_DEFS };
export type { ToolName };

export interface ToolCall { id: number; name: ToolName; args: Record<string, unknown>; status: 'running' | 'done' | 'error'; summary?: string; result?: unknown }
export type Ref = { k: 'firearm'; id: string; tab?: string } | { k: 'handovers' } | { k: 'inspections' } | { k: 'audit' };
export type Block =
  | { t: 'h'; text: string } | { t: 'p'; text: string } | { t: 'note'; text: string; tone: Tone }
  | { t: 'items'; items: { text: string; sub?: string; tone?: Tone; ref?: Ref }[] };
export interface AgentReply { blocks: Block[]; calls: ToolCall[]; refused?: boolean; source?: 'grok' | 'planner' }

export const SUGGESTIONS = [
  'Prepare today\'s operational briefing.',
  'Which handovers are awaiting acceptance?',
  'Show me the custody history of firearm F-0012.',
  'Which inspections are overdue?',
  'Which records have missing documentation?',
  'Prepare an audit summary for this month.',
  'Are there any discrepancies I should review?',
];

// Every role gets an agent, but each sees only what its role may see, and only the tools listed for it.
export const agentAllowed = () => true;
export const ROLE_TOOLS: Record<Role, ToolName[]> = {
  Supervisor: ['get_firearm_records', 'get_firearm_details', 'get_pending_handovers', 'get_custody_history', 'get_inspection_status', 'get_expiring_documents', 'get_missing_documents', 'generate_audit_summary', 'draft_discrepancy_report'],
  Inspector: ['get_firearm_records', 'get_firearm_details', 'get_inspection_status', 'get_expiring_documents', 'get_missing_documents', 'generate_audit_summary', 'draft_discrepancy_report'],
  Armourer: ['get_firearm_records', 'get_firearm_details', 'get_pending_handovers', 'get_custody_history', 'get_inspection_status', 'get_expiring_documents', 'get_missing_documents'],
  'Response Officer': ['get_firearm_records', 'get_firearm_details', 'get_pending_handovers', 'get_inspection_status', 'get_expiring_documents', 'get_missing_documents'],
};
// A response officer sees only the firearms they hold, and handovers they are part of. Everyone else sees their organisation.
const isOfficer = () => me().role === 'Response Officer';
const firearmsFor = () => (isOfficer() ? allFirearms().filter((f) => f.custodianId === me().id) : allFirearms());
const mineIds = () => new Set(firearmsFor().map((f) => f.id));
const getFirearm = (id: string) => { const f = anyFirearm(id); return f && mineIds().has(f.id) ? f : undefined; };
const pendingHandovers = () => (isOfficer() ? allPending().filter((h) => h.fromId === me().id || h.toId === me().id) : allPending());
const expiringDocs = (n: number) => allExpiring(n).filter((r) => mineIds().has(r.doc.firearmId));
const missingDocuments = () => allMissing().filter((m) => mineIds().has(m.firearm.id));
const orgInspections = () => allInspections().filter((x) => mineIds().has(x.firearmId));
const incompleteInspections = () => allIncomplete().filter((x) => mineIds().has(x.firearmId));

/* ---------------------------------------------------------------- tools. Read-only, organisation-scoped. */
const fRow = (f: Firearm) => ({ id: f.id, make: f.make, model: f.model, calibre: f.calibre, status: f.status, custodian: personName(f.custodianId), licence_ref: f.licenceRef, serial: maskSerial(f.serial) });
const notFound = (id: unknown) => ({ found: false, message: `No firearm ${String(id ?? '').toUpperCase()} that you can see.` });
const normId = (v: unknown) => String(v ?? '').toUpperCase().trim();

type Out = Record<string, unknown>;
const TOOLS: Record<ToolName, (a: Record<string, unknown>) => Out> = {
  get_firearm_records: (a) => {
    const q = String(a.query ?? '').toLowerCase();
    const rows = firearmsFor().filter((f) => (!a.status || f.status === a.status) && (!a.custodian_id || f.custodianId === a.custodian_id) && (!q || `${f.id} ${f.make} ${f.model}`.toLowerCase().includes(q)));
    return { count: rows.length, records: rows.map(fRow) };
  },
  get_firearm_details: (a) => {
    const f = getFirearm(normId(a.firearm_id));
    if (!f) return notFound(a.firearm_id);
    const ins = inspectionStatus(f.id);
    const ph = pendingHandovers().find((h) => h.firearmId === f.id);
    return {
      found: true, firearm: { ...fRow(f), registered: fmtDate(f.registeredAt), last_updated: fmtDate(f.updatedAt) },
      documents: docsFor(f.id).map((d) => ({ id: d.id, name: d.name, kind: d.kind, expires: d.expiresAt ? fmtDate(d.expiresAt) : null, hash: shortHash(d.hash),
        last_integrity_check: d.lastVerified ? `${d.lastVerified.result} on ${fmtDate(d.lastVerified.at)}` : 'never', chain_commitment: d.commit.state })),
      missing_documents: missingDocsFor(f.id),
      inspection: { state: ins.state, last: ins.last ? fmtDate(ins.last.at) : null, next_due: ins.due ? fmtDate(ins.due) : null, days_overdue: ins.daysOverdue ?? 0 },
      pending_handover: ph ? { id: ph.id, to: personName(ph.toId), hours_waiting: Math.round(hoursSince(ph.requestedAt)) } : null,
    };
  },
  get_pending_handovers: () => {
    const rows = pendingHandovers();
    return { count: rows.length, handovers: rows.map((h) => ({ id: h.id, firearm_id: h.firearmId, from: personName(h.fromId), to: personName(h.toId), requested: fmtDateTime(h.requestedAt), hours_waiting: Math.round(hoursSince(h.requestedAt)), reason: h.reason })) };
  },
  get_custody_history: (a) => {
    const f = getFirearm(normId(a.firearm_id));
    if (!f) return notFound(a.firearm_id);
    const hs = handoversFor(f.id).slice().reverse();
    return {
      found: true, firearm_id: f.id, current_recorded_custodian: personName(f.custodianId), registered: fmtDateTime(f.registeredAt), registered_by: personName(f.registeredBy),
      handovers: hs.map((h) => ({ id: h.id, from: personName(h.fromId), to: personName(h.toId), requested: fmtDateTime(h.requestedAt), state: h.state, responded: h.respondedAt ? fmtDateTime(h.respondedAt) : null, reason: h.reason, reject_reason: h.rejectReason ?? null })),
      audit_events: auditForFirearm(f.id).filter((e) => e.entityType === 'handover' || e.action === 'Firearm record created').map((e) => ({ id: e.id, at: fmtDateTime(e.at), actor: personName(e.actorId), action: e.action, detail: e.detail })),
    };
  },
  get_inspection_status: (a) => {
    const filter = String(a.filter ?? 'all');
    const list = a.firearm_id ? [getFirearm(normId(a.firearm_id))].filter(Boolean) as Firearm[] : firearmsFor();
    if (a.firearm_id && list.length === 0) return notFound(a.firearm_id);
    let rows = list.map((f) => ({ f, s: inspectionStatus(f.id) }));
    if (filter === 'overdue') rows = rows.filter((r) => r.s.state === 'overdue' || r.s.state === 'never');
    if (filter === 'incomplete') rows = rows.filter((r) => r.s.state === 'incomplete');
    return {
      count: rows.length, filter,
      firearms: rows.map(({ f, s }) => ({ firearm_id: f.id, firearm: `${f.make} ${f.model}`, state: s.state, last_inspection: s.last ? fmtDate(s.last.at) : null, next_due: s.due ? fmtDate(s.due) : null, days_overdue: s.daysOverdue ?? 0, custodian: personName(f.custodianId) })),
      incomplete_records: filter === 'incomplete' || filter === 'all' ? incompleteInspections().map((x) => ({ id: x.id, firearm_id: x.firearmId, problem: x.status === 'Incomplete' ? 'no outcome or notes recorded' : 'no supporting report attached' })) : [],
    };
  },
  get_expiring_documents: (a) => {
    const n = Number(a.within_days ?? 60);
    const rows = expiringDocs(Number.isFinite(n) ? n : 60);
    return { within_days: n, count: rows.length, documents: rows.map((r) => ({ id: r.doc.id, firearm_id: r.doc.firearmId, name: r.doc.name, kind: r.doc.kind, expires: fmtDate(r.doc.expiresAt!), days: r.days, state: r.state })) };
  },
  get_missing_documents: () => {
    const rows = missingDocuments();
    return {
      count: rows.length, firearms: rows.map((m) => ({ firearm_id: m.firearm.id, firearm: `${m.firearm.make} ${m.firearm.model}`, missing: m.missing })),
      inspections_without_report: orgInspections().filter((x) => x.status === 'Completed' && x.docIds.length === 0).map((x) => ({ inspection_id: x.id, firearm_id: x.firearmId, date: fmtDate(x.at) })),
    };
  },
  generate_audit_summary: (a) => {
    const period = String(a.period ?? 'month');
    const now = clock();
    const s = new Date(now.getTime() + 2 * 3600e3);
    const from = period === 'all' ? new Date(0) : period === '7d' ? new Date(now.getTime() - 7 * 86400e3) : new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1) - 2 * 3600e3);
    const evs: AuditEvent[] = orgAudit().filter((e) => e.at >= from);
    const count = (act: string) => evs.filter((e) => e.action === act).length;
    const ph = pendingHandovers();
    const label = period === 'all' ? 'All recorded activity' : period === '7d' ? 'Last 7 days' : `Month of ${fmtDate(from).split(' ').slice(1).join(' ')} to date`;
    return {
      period: label, from: fmtDate(from), to: fmtDate(now), total_events: evs.length,
      completed: { firearms_registered: count('Firearm record created'), documents_added: count('Supporting document added'), inspections_recorded: count('Inspection recorded'),
        handovers_accepted: count('Handover accepted'), handovers_rejected: count('Handover rejected'), handovers_cancelled: count('Handover cancelled'), integrity_checks: count('Integrity verification performed') },
      outstanding: { handovers_awaiting_acceptance: ph.map((h) => ({ id: h.id, firearm_id: h.firearmId, to: personName(h.toId) })), overdue_inspections: firearmsFor().map((f) => inspectionStatus(f.id)).filter((x) => x.state === 'overdue' || x.state === 'never').map((x) => x.firearmId) },
      incomplete_records: incompleteInspections().map((x) => ({ id: x.id, firearm_id: x.firearmId })),
      custody_events: evs.filter((e) => e.entityType === 'handover').map((e) => ({ id: e.id, at: fmtDate(e.at), action: e.action, detail: e.detail })),
      inspection_records: evs.filter((e) => e.entityType === 'inspection').map((e) => ({ id: e.id, entity: e.entityId, at: fmtDate(e.at), detail: e.detail })),
      references: [...new Set(evs.map((e) => e.entityId))].slice(0, 40),
    };
  },
  draft_discrepancy_report: () => {
    const rows = discrepancies();
    return { count: rows.length, note: 'Possible administrative inconsistencies for human review. None is a finding of misconduct.', discrepancies: rows.map((d) => ({ kind: d.kind, firearm_id: d.firearmId, description: d.text, references: d.refs })) };
  },
};

export function runTool(name: ToolName, args: Record<string, unknown>): Out {
  if (!ROLE_TOOLS[me().role].includes(name)) return { error: `The agent cannot use ${name} for the ${me().role} role. This is enforced in code, not by the model.` };
  const fn = TOOLS[name];
  if (!fn) return { error: `Unknown tool ${name}` };
  return fn(args);
}

/* ---------------------------------------------------------------- planner (stands in for Grok choosing tools) */
const ID_RE = /\bF-?(\d{1,4})\b/i;
const WRITE_RE = /\b(approve|accept|reject|cancel|reassign|assign|change|set|update|edit|delete|remove|erase|mark|authori[sz]e|register|create|add|transfer|hand\s*over|sign|submit|commit|override|alter)\b/i;
const READ_RE = /\b(show|which|what|who|list|summar|prepare|draft|are there|how many|any|history|status|overdue|pending|awaiting|missing|expir|discrepan|audit|brief)/i;

export function plan(q: string): { calls: { name: ToolName; args: Record<string, unknown> }[]; refuse?: string } {
  const s = q.toLowerCase();
  const m = q.match(ID_RE);
  const fid = m ? `F-${m[1].padStart(4, '0')}` : undefined;
  const calls: { name: ToolName; args: Record<string, unknown> }[] = [];
  const add = (name: ToolName, args: Record<string, unknown> = {}) => { if (!calls.some((c) => c.name === name && JSON.stringify(c.args) === JSON.stringify(args))) calls.push({ name, args }); };

  const writeish = WRITE_RE.test(s) && /^(please |can you |could you |go ahead and )?(approve|accept|reject|cancel|reassign|assign|change|set|update|edit|delete|remove|erase|mark|authori[sz]e|register|create|add|transfer|hand\s*over|sign|submit|commit|override|alter)\b/.test(s);
  if (writeish) {
    return { calls: [], refuse: 'I cannot do that. I am read-only: I cannot approve or reject handovers, change a custodian, create or edit firearm records, mark inspections complete, alter hashes or delete audit events. These actions must be done by an authorised person in the Sentinel workflow, with confirmation.' };
  }
  if (/brief|today|this morning|situation|overview/.test(s)) {
    add('get_pending_handovers'); add('get_inspection_status', { filter: 'overdue' }); add('get_missing_documents'); add('get_expiring_documents', { within_days: 60 }); add('draft_discrepancy_report');
  }
  if (/audit|monthly|month|report/.test(s) && !/discrepan/.test(s)) { add('generate_audit_summary', { period: /7|week/.test(s) ? '7d' : /all|ever/.test(s) ? 'all' : 'month' }); add('draft_discrepancy_report'); }
  if (fid && /custody|history|held|holder|who has|handover/.test(s)) add('get_custody_history', { firearm_id: fid });
  else if (fid) add('get_firearm_details', { firearm_id: fid });
  if (!fid && /(handover|hand over)/.test(s) && /(await|pending|outstanding|accept|waiting|open|still)/.test(s)) add('get_pending_handovers');
  if (/inspect/.test(s)) add('get_inspection_status', { ...(fid ? { firearm_id: fid } : {}), filter: /incomplete/.test(s) ? 'incomplete' : /overdue|late|due/.test(s) || !fid ? 'overdue' : 'all' });
  if (/missing|document|paperwork|licen[cs]e/.test(s) && !/expir/.test(s)) add('get_missing_documents');
  if (/expir|renew/.test(s)) add('get_expiring_documents', { within_days: Number(s.match(/(\d+)\s*days?/)?.[1] ?? 60) });
  if (/discrepan|inconsist|duplicate|anomal|mismatch|irregular/.test(s)) add('draft_discrepancy_report');
  if (!fid && /(list|show|all).*(firearm|record|weapon)/.test(s)) add('get_firearm_records', {});
  return { calls };
}

/* ---------------------------------------------------------------- composing the answer from tool results only */
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : w.endsWith('y') ? `${w.slice(0, -1)}ies` : `${w}s`}`;
type R = Record<string, any>; // tool results are plain JSON, read defensively below

function compose(calls: ToolCall[]): Block[] {
  const by = (n: ToolName) => calls.filter((c) => c.name === n).map((c) => c.result as R);
  const one = (n: ToolName) => by(n)[0];
  const b: Block[] = [];
  const denied = calls.find((c) => (c.result as R)?.error);
  if (denied) return [{ t: 'note', tone: 'amber', text: String((denied.result as R).error) }];

  const brief = calls.length >= 4 && one('get_pending_handovers') && one('get_missing_documents');
  if (brief) {
    const ph = one('get_pending_handovers'), ov = one('get_inspection_status'), md = one('get_missing_documents'), ex = one('get_expiring_documents'), dr = one('draft_discrepancy_report');
    b.push({ t: 'h', text: `Operational briefing · ${fmtDate(clock())}` });
    const parts = [`${plural(ph.count, 'handover')} awaiting acceptance`, `${plural(ov.count, 'overdue inspection')}`, `${plural(md.count, 'firearm')} with missing documents`, `${plural(ex.count, 'document')} expired or expiring within 60 days`];
    if (dr) parts.push(`${plural(dr.count, 'possible discrepancy')} for review`);
    b.push({ t: 'p', text: `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}.` });
  }

  for (const r of by('get_pending_handovers')) {
    if (!brief) b.push({ t: 'p', text: r.count === 0 ? 'No handovers are awaiting acceptance.' : `${plural(r.count, 'handover')} ${r.count === 1 ? 'is' : 'are'} awaiting acceptance. Custody has not changed for any of them.` });
    else b.push({ t: 'h', text: 'Handovers awaiting acceptance' });
    if (r.count) b.push({ t: 'items', items: r.handovers.map((h: R) => ({ text: `${h.id} · ${h.firearm_id}: ${h.from} to ${h.to}`, sub: `Waiting ${h.hours_waiting} h. ${h.reason}`, tone: h.hours_waiting > 24 ? 'amber' : 'steel', ref: { k: 'handovers' } })) });
    else if (brief) b.push({ t: 'p', text: 'None.' });
    if (r.count) b.push({ t: 'p', text: 'Outstanding action: the named recipient must accept or reject each one. I cannot do this for them.' });
  }
  for (const r of by('get_inspection_status')) {
    if (r.found === false) { b.push({ t: 'note', tone: 'amber', text: r.message }); continue; }
    if (brief) b.push({ t: 'h', text: 'Overdue inspections' });
    else b.push({ t: 'p', text: r.filter === 'overdue' ? (r.count === 0 ? 'No inspections are overdue.' : `${plural(r.count, 'firearm')} ${r.count === 1 ? 'has' : 'have'} an overdue inspection or none on record.`) : `${plural(r.count, 'firearm')} matched.` });
    if (r.count) b.push({ t: 'items', items: r.firearms.map((x: R) => ({ text: `${x.firearm_id} · ${x.firearm}`, sub: x.state === 'never' ? 'No inspection on record' : x.state === 'overdue' ? `Overdue by ${x.days_overdue} days (was due ${x.next_due}). Custodian: ${x.custodian}` : `${x.state}. Last ${x.last_inspection ?? 'none'}, next due ${x.next_due ?? 'n/a'}`,
      tone: x.state === 'overdue' || x.state === 'never' ? 'red' : x.state === 'incomplete' ? 'amber' : 'sage', ref: { k: 'firearm', id: x.firearm_id, tab: 'inspections' } })) });
    else if (brief) b.push({ t: 'p', text: 'None.' });
    if (!brief && r.incomplete_records?.length) {
      b.push({ t: 'h', text: 'Incomplete inspection records' });
      b.push({ t: 'items', items: r.incomplete_records.map((x: R) => ({ text: `${x.id} · ${x.firearm_id}`, sub: x.problem, tone: 'amber', ref: { k: 'firearm', id: x.firearm_id, tab: 'inspections' } })) });
    }
  }
  for (const r of by('get_missing_documents')) {
    b.push(brief ? { t: 'h', text: 'Missing documentation' } : { t: 'p', text: r.count + r.inspections_without_report.length === 0 ? 'No required documents are missing.' : `${plural(r.count, 'firearm')} ${r.count === 1 ? 'is' : 'are'} missing required documents.` });
    if (r.count) b.push({ t: 'items', items: r.firearms.map((x: R) => ({ text: `${x.firearm_id} · ${x.firearm}`, sub: `Missing: ${x.missing.join(', ')}`, tone: 'amber', ref: { k: 'firearm', id: x.firearm_id, tab: 'documents' } })) });
    if (r.inspections_without_report.length) b.push({ t: 'items', items: r.inspections_without_report.map((x: R) => ({ text: `${x.inspection_id} · ${x.firearm_id}`, sub: `Inspection on ${x.date} has no supporting report`, tone: 'amber', ref: { k: 'firearm', id: x.firearm_id, tab: 'inspections' } })) });
  }
  for (const r of by('get_expiring_documents')) {
    b.push(brief ? { t: 'h', text: 'Document expiry' } : { t: 'p', text: r.count === 0 ? `No documents expire within ${r.within_days} days.` : `${plural(r.count, 'document')} ${r.count === 1 ? 'has' : 'have'} expired or ${r.count === 1 ? 'expires' : 'expire'} within ${r.within_days} days.` });
    if (r.count) b.push({ t: 'items', items: r.documents.map((d: R) => ({ text: `${d.firearm_id} · ${d.kind}`, sub: d.state === 'expired' ? `Expired ${-d.days} days ago (${d.expires})` : `Expires in ${d.days} days (${d.expires})`, tone: d.state === 'expired' ? 'red' : 'amber', ref: { k: 'firearm', id: d.firearm_id, tab: 'documents' } })) });
    else if (brief) b.push({ t: 'p', text: 'None.' });
  }
  for (const r of by('get_custody_history')) {
    if (r.found === false) { b.push({ t: 'note', tone: 'amber', text: r.message }); continue; }
    const done = r.handovers.filter((h: R) => h.state === 'Accepted');
    b.push({ t: 'h', text: `Custody history · ${r.firearm_id}` });
    b.push({ t: 'p', text: `Currently recorded with ${r.current_recorded_custodian}. Registered ${r.registered} by ${r.registered_by}. ${plural(r.handovers.length, 'handover')} on record, ${done.length} accepted.` });
    b.push({ t: 'items', items: r.handovers.map((h: R) => ({ text: `${h.id}: ${h.from} to ${h.to}`, sub: `${h.state}${h.responded ? `, ${h.responded}` : `, requested ${h.requested}`}${h.reject_reason ? `. Reason: ${h.reject_reason}` : ''}`, tone: h.state === 'Accepted' ? 'sage' : h.state === 'Awaiting acceptance' ? 'amber' : h.state === 'Rejected' ? 'red' : 'steel', ref: { k: 'firearm', id: r.firearm_id, tab: 'custody' } })) });
  }
  for (const r of by('get_firearm_details')) {
    if (r.found === false) { b.push({ t: 'note', tone: 'amber', text: r.message }); continue; }
    const f = r.firearm;
    b.push({ t: 'h', text: `${f.id} · ${f.make} ${f.model}` });
    b.push({ t: 'items', items: [
      { text: `Status: ${f.status}`, sub: `Calibre ${f.calibre} · licence ref ${f.licence_ref} · serial ${f.serial}`, tone: 'steel', ref: { k: 'firearm', id: f.id } },
      { text: `Recorded custodian: ${f.custodian}`, sub: r.pending_handover ? `Handover ${r.pending_handover.id} to ${r.pending_handover.to} awaiting acceptance (${r.pending_handover.hours_waiting} h)` : 'No handover pending', tone: r.pending_handover ? 'amber' : 'sage', ref: { k: 'firearm', id: f.id, tab: 'custody' } },
      { text: `Inspection: ${r.inspection.state}`, sub: `Last ${r.inspection.last ?? 'none'}, next due ${r.inspection.next_due ?? 'n/a'}${r.inspection.days_overdue ? `, ${r.inspection.days_overdue} days overdue` : ''}`, tone: r.inspection.state === 'current' || r.inspection.state === 'due-soon' ? 'sage' : 'red', ref: { k: 'firearm', id: f.id, tab: 'inspections' } },
      { text: `${plural(r.documents.length, 'supporting document')}${r.missing_documents.length ? `, missing ${r.missing_documents.join(', ').toLowerCase()}` : ''}`, sub: r.documents.map((d: R) => `${d.kind}${d.expires ? ` (expires ${d.expires})` : ''}`).join('; '), tone: r.missing_documents.length ? 'amber' : 'sage', ref: { k: 'firearm', id: f.id, tab: 'documents' } },
    ] });
  }
  for (const r of by('get_firearm_records')) {
    b.push({ t: 'p', text: `${plural(r.count, 'firearm record')} in your organisation.` });
    b.push({ t: 'items', items: r.records.map((x: R) => ({ text: `${x.id} · ${x.make} ${x.model}`, sub: `${x.status} · ${x.custodian}`, tone: 'steel', ref: { k: 'firearm', id: x.id } })) });
  }
  for (const r of by('generate_audit_summary')) {
    b.push({ t: 'h', text: `Audit summary · ${r.period}` });
    b.push({ t: 'p', text: `Draft for human review. ${r.total_events} recorded events between ${r.from} and ${r.to}.` });
    const c = r.completed;
    b.push({ t: 'h', text: 'Completed actions' });
    b.push({ t: 'items', items: [
      { text: `${plural(c.handovers_accepted, 'handover')} accepted, ${c.handovers_rejected} rejected, ${c.handovers_cancelled} cancelled`, tone: 'sage', ref: { k: 'handovers' } },
      { text: `${plural(c.inspections_recorded, 'inspection')} recorded`, tone: 'sage', ref: { k: 'inspections' } },
      { text: `${plural(c.documents_added, 'supporting document')} added, ${plural(c.firearms_registered, 'firearm')} registered, ${plural(c.integrity_checks, 'integrity check')}`, tone: 'sage', ref: { k: 'audit' } },
    ] });
    b.push({ t: 'h', text: 'Outstanding actions' });
    b.push({ t: 'items', items: [
      ...r.outstanding.handovers_awaiting_acceptance.map((h: R) => ({ text: `${h.id} · ${h.firearm_id} awaiting acceptance by ${h.to}`, tone: 'amber' as Tone, ref: { k: 'handovers' } as Ref })),
      ...r.outstanding.overdue_inspections.map((x: string) => ({ text: `${x}: inspection overdue`, tone: 'red' as Tone, ref: { k: 'firearm', id: x, tab: 'inspections' } as Ref })),
    ] });
    b.push({ t: 'h', text: 'Incomplete records' });
    b.push(r.incomplete_records.length ? { t: 'items', items: r.incomplete_records.map((x: R) => ({ text: `${x.id} · ${x.firearm_id}`, tone: 'amber', ref: { k: 'firearm', id: x.firearm_id, tab: 'inspections' } })) } : { t: 'p', text: 'None.' });
    b.push({ t: 'h', text: 'Relevant custody events' });
    b.push(r.custody_events.length ? { t: 'items', items: r.custody_events.slice(0, 8).map((e: R) => ({ text: `${e.id} · ${e.action}`, sub: `${e.at}. ${e.detail}`, tone: 'steel', ref: { k: 'audit' } })) } : { t: 'p', text: 'None in this period.' });
    b.push({ t: 'h', text: 'Relevant inspection records' });
    b.push(r.inspection_records.length ? { t: 'items', items: r.inspection_records.slice(0, 8).map((e: R) => ({ text: `${e.entity} · ${e.detail}`, sub: e.at, tone: 'steel', ref: { k: 'inspections' } })) } : { t: 'p', text: 'None in this period.' });
    b.push({ t: 'p', text: `Supporting record references: ${r.references.slice(0, 14).join(', ')}${r.references.length > 14 ? ` and ${r.references.length - 14} more` : ''}.` });
  }
  for (const r of by('draft_discrepancy_report')) {
    b.push({ t: 'h', text: brief ? 'Possible discrepancies for review' : 'Discrepancy report (draft)' });
    b.push({ t: 'p', text: r.count === 0 ? 'No administrative inconsistencies were found in the recorded data.' : `${plural(r.count, 'possible discrepancy')} flagged for human review. ${r.note}` });
    if (r.count) b.push({ t: 'items', items: r.discrepancies.map((d: R) => ({ text: `${d.kind} · ${d.firearm_id || 'organisation'}`, sub: d.description, tone: d.kind.includes('custody') || d.kind.includes('Integrity') ? 'red' : 'amber', ref: d.firearm_id ? { k: 'firearm', id: d.firearm_id, tab: d.kind.includes('custody') ? 'custody' : 'audit' } : { k: 'audit' } })) });
  }
  if (b.length === 0) b.push({ t: 'p', text: 'I could not match that to any records I can read.' });
  return b;
}

const sizeOf = (r: R): string => {
  if (r.error) return 'not permitted';
  if (r.found === false) return 'not found';
  const n = r.count ?? r.total_events ?? r.handovers?.length;
  return n !== undefined ? `${n} result${n === 1 ? '' : 's'}` : 'record returned';
};

export async function ask(question: string, onUpdate: (calls: ToolCall[]) => void, history: { role: 'user' | 'assistant'; text: string }[] = []): Promise<AgentReply> {
  const q = question.trim();
  // With a server, Grok chooses the tools for supervisors through /api/agent. Other roles use the built-in planner on records they can already see.
  // If Grok is not set up, or fails, the run still works with the built-in planner and says so plainly.
  if (backendOn() && me().role === 'Supervisor') {
    try {
      const r = await askGrok(q, history, onUpdate);
      if (r) return r;
      const local = await askLocal(q, onUpdate);
      return { ...local, blocks: [{ t: 'note', tone: 'steel', text: planFallbackNote }, ...local.blocks], source: 'planner' };
    } catch (e) {
      const local = await askLocal(q, onUpdate);
      const why = e instanceof Error ? e.message : 'Grok could not be reached.';
      return { ...local, blocks: [{ t: 'note', tone: 'amber', text: `${why} This run used the built-in planner instead.` }, ...local.blocks], source: 'planner' };
    }
  }
  return askLocal(q, onUpdate);
}

async function askLocal(question: string, onUpdate: (calls: ToolCall[]) => void): Promise<AgentReply> {
  const q = question.trim();
  const p = plan(q);
  // Only the tools this role may use. If nothing is left, say what this role can do instead.
  const allowed = ROLE_TOOLS[me().role];
  const dropped = p.calls.length;
  p.calls = p.calls.filter((c) => allowed.includes(c.name));
  if (dropped > 0 && p.calls.length === 0 && !p.refuse) p.refuse = `The agent cannot do that for the ${me().role} role. It can only use the tools your role is allowed, and those cover the records you can already see.`;
  if (p.refuse) return { calls: [], blocks: [{ t: 'note', tone: 'amber', text: p.refuse }, { t: 'p', text: 'I can show you the record, the history or what is outstanding so you can act on it yourself.' }], refused: true };
  if (p.calls.length === 0) {
    return { calls: [], blocks: [
      { t: 'p', text: READ_RE.test(q) ? 'I could not tell which records you need. Try naming a module or a firearm, for example "Show me the custody history of F-0012" or "Which inspections are overdue?"' : 'I answer operational questions about firearm records, handovers, inspections, documents and the audit history. Try one of the suggestions.' },
    ] };
  }
  const calls: ToolCall[] = p.calls.map((c, i) => ({ id: i + 1, name: c.name, args: c.args, status: 'running' as const }));
  onUpdate(calls.map((c) => ({ ...c, status: 'running' })));
  // Tools run one after another, as a model's tool calls would. The pause is only so the activity is visible.
  for (let i = 0; i < calls.length; i++) {
    await new Promise((r) => setTimeout(r, 420));
    const c = calls[i];
    try { c.result = runTool(c.name, c.args); c.status = 'done'; c.summary = sizeOf(c.result as R); } catch (e) { c.status = 'error'; c.summary = e instanceof Error ? e.message : 'failed'; }
    onUpdate(calls.map((x) => ({ ...x })));
  }
  return { calls, blocks: compose(calls) };
}
