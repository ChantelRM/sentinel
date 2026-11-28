// Tool definitions shared by the browser prototype and the Vercel agent function. Pure data, no imports.
// All tools are read-only. There is deliberately no tool that writes, approves, rejects or deletes.
/* ---------------------------------------------------------------- tool definitions (OpenAI-compatible, as used by the xAI API) */
export const TOOL_DEFS = [
  { name: 'get_firearm_records', description: 'List the organisation\'s firearm records, optionally filtered by status, custodian or a search term.',
    parameters: { type: 'object', properties: { status: { type: 'string' }, custodian_id: { type: 'string' }, query: { type: 'string' } } } },
  { name: 'get_firearm_details', description: 'Get the administrative record of one firearm: status, custodian, documents, inspection status and any pending handover.',
    parameters: { type: 'object', properties: { firearm_id: { type: 'string', description: 'For example F-0012' } }, required: ['firearm_id'] } },
  { name: 'get_pending_handovers', description: 'List handovers that are awaiting acceptance, with how long they have been waiting.', parameters: { type: 'object', properties: {} } },
  { name: 'get_custody_history', description: 'Get the recorded custody history of one firearm from its handovers and audit events.',
    parameters: { type: 'object', properties: { firearm_id: { type: 'string' } }, required: ['firearm_id'] } },
  { name: 'get_inspection_status', description: 'Get inspection status for one firearm or all firearms. filter: all, overdue or incomplete.',
    parameters: { type: 'object', properties: { firearm_id: { type: 'string' }, filter: { type: 'string', enum: ['all', 'overdue', 'incomplete'] } } } },
  { name: 'get_expiring_documents', description: 'List supporting documents that have expired or expire within a number of days.', parameters: { type: 'object', properties: { within_days: { type: 'number' } } } },
  { name: 'get_missing_documents', description: 'List firearms missing required documentation and completed inspections with no report attached.', parameters: { type: 'object', properties: {} } },
  { name: 'generate_audit_summary', description: 'Summarise recorded audit events for a period: month, 7d or all.', parameters: { type: 'object', properties: { period: { type: 'string', enum: ['month', '7d', 'all'] } } } },
  { name: 'draft_discrepancy_report', description: 'Draft a list of possible administrative discrepancies for human review. Not findings of misconduct.', parameters: { type: 'object', properties: {} } },
] as const;
export type ToolName = (typeof TOOL_DEFS)[number]['name'];
