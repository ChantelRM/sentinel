import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { Chip, InspChip, StatusChip } from './ui';
import { inspectionStatus, missingDocsFor, pendingFor, personName, statusTone, type Firearm, type Tone } from './data';
import type { Ref } from './agent';
import type { Nav } from './nav';

export function Fact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <div className="fact"><Icon name={icon} size={17} /><span>{children}</span></div>;
}

export function FirearmCard({ f, onOpen, selected }: { f: Firearm; onOpen: () => void; selected?: boolean }) {
  const ins = inspectionStatus(f.id);
  const missing = missingDocsFor(f.id);
  const pend = pendingFor(f.id);
  return (
    <button className={`inc-card sev-${statusTone[f.status] === 'sage' ? 'steel' : statusTone[f.status]}${selected ? ' sel' : ''}`} onClick={onOpen}>
      <div className="inc-top"><span className="mono id">{f.id}</span><StatusChip status={f.status} /></div>
      <b className="inc-title">{f.make} {f.model}</b>
      <span className="inc-meta">{f.calibre} · {personName(f.custodianId)}</span>
      <div className="inc-foot">
        <span className="inc-flags">
          {pend && <Chip tone="amber" icon="transfer">Handover pending</Chip>}
          {missing.length > 0 && <Chip tone="amber" icon="doc">Missing documents</Chip>}
          {ins.state !== 'current' && <InspChip state={ins.state} />}
        </span>
      </div>
    </button>
  );
}

/** Opens whatever an agent answer or attention item points at. */
export function openRef(nav: Nav, r: Ref) {
  if (r.k === 'firearm') nav.openFirearm(r.id, (r.tab as never) ?? 'overview');
  else if (r.k === 'handovers') nav.goTab('handovers');
  else if (r.k === 'inspections') nav.goTab('inspections');
  else nav.goTab('audit');
}

export const TAGS: Record<string, { label: string; icon: IconName }> = {
  red: { label: 'Urgent', icon: 'alert' }, amber: { label: 'Action needed', icon: 'clock' }, steel: { label: 'Update', icon: 'info' }, sage: { label: 'Done', icon: 'check' }, muted: { label: 'Note', icon: 'info' }, mist: { label: 'Note', icon: 'info' },
};
export const toneOf = (t: Tone | undefined) => t ?? 'steel';
