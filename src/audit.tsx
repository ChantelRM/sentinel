import { useState } from 'react';
import { Icon } from './icons';
import { Empty, ScreenHeader } from './ui';
import { fmtDateTime, orgAudit, personName, type EntityType } from './data';
import type { Nav } from './nav';

const GROUPS: { k: 'all' | EntityType; label: string }[] = [
  { k: 'all', label: 'All' }, { k: 'firearm', label: 'Firearms' }, { k: 'handover', label: 'Handovers' }, { k: 'inspection', label: 'Inspections' },
  { k: 'document', label: 'Documents' }, { k: 'verification', label: 'Integrity' }, { k: 'commitment', label: 'Solana' }, { k: 'agent', label: 'Agent decisions' },
];

export function AuditScreen({ nav }: { nav: Nav }) {
  const [g, setG] = useState<'all' | EntityType>('all');
  const [q, setQ] = useState('');
  const all = orgAudit();
  const rows = all.filter((e) => (g === 'all' || e.entityType === g) && (!q.trim() || `${e.id} ${e.action} ${e.entityId} ${e.firearmId ?? ''} ${e.detail} ${personName(e.actorId)}`.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Audit history" sub="Every important action leaves an event. Events cannot be edited or deleted here." onBack={nav.wide ? undefined : () => nav.goTab('home')} />
      <div className="search-row">
        <label className="search" htmlFor="a-search"><Icon name="search" size={18} /><input id="a-search" type="search" placeholder="Search events, firearms or people" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button className="icon-btn sm" aria-label="Clear search" onClick={() => setQ('')}><Icon name="x" size={16} /></button>}</label>
      </div>
      <div className="chips-row" role="tablist" aria-label="Event type">
        {GROUPS.map((x) => <button key={x.k} role="tab" aria-selected={g === x.k} className={`fchip${g === x.k ? ' on' : ''}`} onClick={() => setG(x.k)}>{x.label}</button>)}
      </div>
      <div className="screen pad list-pad">
        {rows.length === 0 ? <Empty icon="search" title="No events match" text="Try another filter or search." /> : (
          <>
            <p className="count">{rows.length} of {all.length} events</p>
            <ol className="timeline">
              {rows.slice(0, 80).map((e) => (
                <li key={e.id} className={`tl tl-${e.tone}`}><i className="tl-dot" />
                  <button className="tl-body tl-btn" onClick={() => (e.firearmId ? nav.openFirearm(e.firearmId, 'audit') : undefined)}>
                    <b>{e.action}</b><span>{e.detail}</span>
                    {(e.prev || e.next) && <span className="mono sm">{e.prev ?? '—'} → {e.next ?? '—'}</span>}
                    <small><span className="mono">{e.id}</span> · {e.entityType} {e.entityId} · {personName(e.actorId)} · {fmtDateTime(e.at)}</small>
                  </button></li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
