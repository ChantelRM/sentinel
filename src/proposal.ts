// Proposals and role profiles for the Operations Agent.
//
// The model (or the built-in planner) only INVESTIGATES: it reads records through read-only tools.
// The proposals below are then worked out by plain rules from what those tools returned, so every proposal points at evidence.
// A proposal changes nothing. A person approves or rejects each one, and only then is anything recorded.
import type { IconName } from './icons';
import type { Role } from './data';
import type { ToolCall } from './agent';

export type ProposalKind = 'request_inspection' | 'chase_handover' | 'renew_document' | 'upload_document' | 'review_discrepancy';
export interface Proposal {
  id: string; kind: ProposalKind; title: string; why: string; evidence: string; effect: string;
  firearmId?: string; decision?: 'approved' | 'rejected'; decidedAt?: Date; error?: string; busy?: boolean;
}

// Mirrors the backend rule, which is the one that really decides.
export const canDecide = (role: Role, kind: ProposalKind) =>
  kind === 'chase_handover' ? role === 'Supervisor' || role === 'Armourer' : kind === 'review_discrepancy' ? role === 'Supervisor' || role === 'Inspector' : true;

const canStartInspection = (role: Role) => role === 'Supervisor' || role === 'Inspector';
type R = Record<string, any>;

export function propose(runId: number, calls: ToolCall[], role: Role): Proposal[] {
  const out: Proposal[] = [];
  const seen = new Set<string>();
  const add = (p: Omit<Proposal, 'id'>) => {
    if (!canDecide(role, p.kind)) return;
    const key = `${p.kind}|${p.firearmId ?? ''}|${p.title}`;
    if (seen.has(key) || out.length >= 6) return;
    seen.add(key);
    out.push({ ...p, id: `AP-${runId}-${out.length + 1}` });
  };
  const results = (n: string) => calls.filter((c) => c.name === n && c.status === 'done' && c.result && !(c.result as R).error).map((c) => c.result as R);

  for (const r of results('get_inspection_status')) for (const x of (r.firearms ?? []) as R[]) {
    if (x.state !== 'overdue' && x.state !== 'never') continue;
    add({ kind: 'request_inspection', firearmId: x.firearm_id, title: `Request an inspection of ${x.firearm_id} (${x.firearm})`,
      why: x.state === 'never' ? 'No inspection is on record.' : `Inspection overdue by ${x.days_overdue} days (was due ${x.next_due}).`, evidence: 'get_inspection_status',
      effect: canStartInspection(role) ? `Starts a Pending inspection record for ${x.firearm_id} and logs your decision.` : 'Logs your request in the audit trail so an inspector can see it.' });
  }
  for (const r of results('get_pending_handovers')) for (const h of (r.handovers ?? []) as R[]) {
    if (h.hours_waiting <= 24) continue;
    add({ kind: 'chase_handover', firearmId: h.firearm_id, title: `Remind ${h.to} to respond to handover ${h.id} (${h.firearm_id})`, why: `Waiting ${h.hours_waiting} hours for ${h.to} to accept or reject.`, evidence: 'get_pending_handovers',
      effect: 'Logs your decision. Custody does not change: only the recipient can accept.' });
  }
  for (const r of results('get_expiring_documents')) for (const d of (r.documents ?? []) as R[]) {
    if (d.state !== 'expired' && d.days > 30) continue;
    add({ kind: 'renew_document', firearmId: d.firearm_id, title: `Start renewal of the ${String(d.kind).toLowerCase()} for ${d.firearm_id}`, why: d.state === 'expired' ? `Expired ${-d.days} days ago (${d.expires}).` : `Expires in ${d.days} days (${d.expires}).`, evidence: 'get_expiring_documents',
      effect: 'Logs your decision. Uploading the new document is a separate step.' });
  }
  for (const r of results('get_missing_documents')) for (const x of (r.firearms ?? []) as R[]) {
    add({ kind: 'upload_document', firearmId: x.firearm_id, title: `Obtain the missing ${String((x.missing ?? [])[0] ?? 'document').toLowerCase()} for ${x.firearm_id}`, why: `Missing: ${(x.missing ?? []).join(', ')}.`, evidence: 'get_missing_documents',
      effect: 'Logs your decision. Uploading the document is a separate step.' });
  }
  for (const r of results('draft_discrepancy_report')) for (const d of (r.discrepancies ?? []) as R[]) {
    add({ kind: 'review_discrepancy', firearmId: d.firearm_id || undefined, title: `Review: ${d.kind}${d.firearm_id ? ` (${d.firearm_id})` : ''}`, why: String(d.description ?? ''), evidence: 'draft_discrepancy_report',
      effect: 'Logs that a person took responsibility for reviewing this. It is not a finding of misconduct.' });
  }
  return out;
}

/* ------------------------------------------------------------------ what each role's agent is for */
export interface Task { label: string; desc: string; question: string; icon: IconName }
export interface Profile { title: string; blurb: string; scope: string; can: string[]; cannot: string[]; tasks: Task[] }

const NEVER = ['Approve or reject anything itself', 'Change custody, records or hashes', 'Delete or edit audit events'];
export const PROFILES: Record<Role, Profile> = {
  Supervisor: {
    title: 'Operations assistant', blurb: 'Finds what needs your attention across the whole organisation and proposes next steps.', scope: 'Whole organisation',
    can: ['Brief you on outstanding work', 'Chase handovers that are waiting', 'Flag overdue inspections', 'Prepare audit summaries and discrepancy reviews'], cannot: NEVER,
    tasks: [
      { label: 'Daily operations briefing', desc: 'Handovers, inspections, documents and discrepancies in one run.', question: "Prepare today's operational briefing.", icon: 'spark' },
      { label: 'Chase waiting handovers', desc: 'Who still has to accept or reject.', question: 'Which handovers are awaiting acceptance?', icon: 'transfer' },
      { label: 'Overdue inspections', desc: 'Firearms that are past due or never inspected.', question: 'Which inspections are overdue?', icon: 'clipboard' },
      { label: 'Discrepancy review', desc: 'Records that do not add up.', question: 'Are there any discrepancies I should review?', icon: 'alert' },
      { label: 'Monthly audit summary', desc: 'A draft for human review.', question: 'Prepare an audit summary for this month.', icon: 'doc' },
    ],
  },
  'Response Officer': {
    title: 'Pre-shift assistant', blurb: 'Checks the firearms you hold and anything waiting on you, so nothing surprises you on shift.', scope: 'Firearms you hold and your handovers',
    can: ['Check your firearms are inspected and licensed', 'Show handovers waiting on you', 'Request an inspection'], cannot: ['See other officers\' firearms', 'See audit summaries or discrepancy reports', ...NEVER],
    tasks: [
      { label: 'Pre-shift readiness check', desc: 'Inspections, licences, documents and handovers for your firearms.', question: "Prepare today's briefing.", icon: 'spark' },
      { label: 'My handovers', desc: 'Anything waiting for you to accept.', question: 'Which handovers are awaiting acceptance?', icon: 'transfer' },
      { label: 'My inspections', desc: 'Is anything of yours overdue?', question: 'Which inspections are overdue?', icon: 'clipboard' },
      { label: 'My licences and documents', desc: 'Anything expiring soon.', question: 'Which documents are expiring within 60 days?', icon: 'doc' },
    ],
  },
  Armourer: {
    title: 'Armoury assistant', blurb: 'Keeps the armoury records complete: missing paperwork, expiring licences and open handovers.', scope: 'Whole organisation, read-only',
    can: ['Find records with missing documents', 'Spot licences about to expire', 'Track handovers in progress', 'Request inspections'], cannot: ['Produce audit summaries or discrepancy reports', ...NEVER],
    tasks: [
      { label: 'Armoury readiness check', desc: 'Handovers, inspections, missing and expiring documents.', question: "Prepare today's briefing.", icon: 'spark' },
      { label: 'Missing documentation', desc: 'Firearms without a licence or purchase record.', question: 'Which records have missing documentation?', icon: 'doc' },
      { label: 'Expiring licences', desc: 'Licences and documents expiring within 60 days.', question: 'Which documents are expiring within 60 days?', icon: 'clock' },
      { label: 'Handovers in progress', desc: 'Where custody changes are stuck.', question: 'Which handovers are awaiting acceptance?', icon: 'transfer' },
    ],
  },
  Inspector: {
    title: 'Compliance assistant', blurb: 'Builds your inspection worklist and spots integrity and record problems.', scope: 'Whole organisation, read-only',
    can: ['List overdue and incomplete inspections', 'Find expiring or missing documents', 'Draft discrepancy reports and audit summaries'], cannot: ['See handover requests', ...NEVER],
    tasks: [
      { label: 'Inspection worklist', desc: 'Firearms that are overdue or never inspected.', question: 'Which inspections are overdue?', icon: 'clipboard' },
      { label: 'Discrepancy review', desc: 'Integrity and record inconsistencies.', question: 'Are there any discrepancies I should review?', icon: 'alert' },
      { label: 'Expiring documents', desc: 'Anything expiring within 30 days.', question: 'Which documents are expiring within 30 days?', icon: 'clock' },
      { label: 'Missing documentation', desc: 'Records that cannot be audited yet.', question: 'Which records have missing documentation?', icon: 'doc' },
      { label: 'Monthly audit summary', desc: 'A draft for human review.', question: 'Prepare an audit summary for this month.', icon: 'doc' },
    ],
  },
};

/** A plain-language line for each tool, shown while the agent works. */
export const TOOL_SENTENCE: Record<string, string> = {
  get_firearm_records: 'Looked up firearm records', get_firearm_details: 'Opened a firearm record', get_pending_handovers: 'Checked handovers awaiting acceptance',
  get_custody_history: 'Read a custody history', get_inspection_status: 'Checked inspection status', get_expiring_documents: 'Checked document expiry dates',
  get_missing_documents: 'Checked for missing documents', generate_audit_summary: 'Compiled audit activity', draft_discrepancy_report: 'Scanned for record discrepancies',
};
