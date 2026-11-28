import { useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, Empty, IconButton, InspChip, ScreenHeader, Sheet } from './ui';
import {
  FILES, INSPECTIONS, clock, docsFor, fmtBytes, fmtDate, fmtDateTime, firearmsFor, getFirearm, inspectionStatus, me, orgInspections, personName, sha256File,
  type InspectionOutcome,
} from './data';
import { addDocumentA, recordInspectionA } from './actions';
import { simNote } from './api';
import type { Nav } from './nav';
import { Loader } from './logos';

export function InspectionsScreen({ nav }: { nav: Nav }) {
  const [seg, setSeg] = useState<'status' | 'records'>('status');
  const sts = firearmsFor().map((f) => ({ f, s: inspectionStatus(f.id) }));
  const rank = { never: 0, overdue: 1, incomplete: 2, 'due-soon': 3, current: 4 } as const;
  sts.sort((a, b) => rank[a.s.state] - rank[b.s.state] || (b.s.daysOverdue ?? 0) - (a.s.daysOverdue ?? 0));
  const recs = orgInspections();
  const bad = sts.filter((x) => x.s.state === 'overdue' || x.s.state === 'never').length;
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Inspections" sub={`${bad} overdue or never inspected. Inspections fall due every 90 days.`} onBack={nav.wide ? undefined : () => nav.goTab('home')}
        right={<IconButton icon="plus" label="Log an inspection" onClick={() => nav.openSheet({ k: 'inspect' })} />} />
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={seg === 'status'} className={seg === 'status' ? 'on' : ''} onClick={() => setSeg('status')}>By firearm</button>
        <button role="tab" aria-selected={seg === 'records'} className={seg === 'records' ? 'on' : ''} onClick={() => setSeg('records')}>Records ({recs.length})</button>
      </div>
      <div className="screen pad">
        {seg === 'status' ? (
          <div className="cards">
            {sts.map(({ f, s }) => (
              <button key={f.id} className="card ins-card" onClick={() => nav.openFirearm(f.id, 'inspections')}>
                <div className="inc-top"><span className="mono id">{f.id}</span><InspChip state={s.state} /></div>
                <b className="inc-title">{f.make} {f.model}</b>
                <span className="inc-meta">{s.last ? `Last ${fmtDate(s.last.at)}` : 'No inspection on record'}{s.due ? ` · due ${fmtDate(s.due)}` : ''}{s.daysOverdue ? ` · ${s.daysOverdue} days overdue` : ''}</span>
              </button>
            ))}
          </div>
        ) : recs.length === 0 ? <Empty brand icon="clipboard" title="No inspections yet" text="Recorded inspections appear here." /> : (
          <div className="cards">{recs.map((x) => (
            <button key={x.id} className="card ins-card" onClick={() => nav.openSheet({ k: 'inspection', id: x.id })}>
              <div className="inc-top"><span className="mono id">{x.id} · {x.firearmId}</span><Chip tone={x.status === 'Incomplete' ? 'amber' : x.outcome === 'Satisfactory' ? 'sage' : 'red'} dot>{x.status === 'Incomplete' ? 'Incomplete' : x.outcome}</Chip></div>
              <span className="inc-meta">{fmtDate(x.at)} · {personName(x.inspectorId)}</span>
              {x.status === 'Completed' && x.docIds.length === 0 && <Chip tone="amber" icon="doc">No report attached</Chip>}
            </button>))}</div>
        )}
        <p className="fine">Sentinel helps keep inspection records. It does not certify statutory compliance.</p>
      </div>
    </div>
  );
}

export function InspectionDetailSheet({ id, onClose, nav }: { id: string; onClose: () => void; nav: Nav }) {
  const x = INSPECTIONS.find((i) => i.id === id);
  const f = x && getFirearm(x.firearmId);
  if (!x || !f) return null;
  const docs = x.docIds.map((d) => docsFor(f.id).find((q) => q.id === d)).filter(Boolean);
  return (
    <Sheet title={`Inspection ${x.id}`} onClose={onClose}>
      <div className="card">
        <div className="kv"><span>Firearm</span><b className="wrap"><span className="mono">{f.id}</span> · {f.make} {f.model}</b></div>
        <div className="kv"><span>Inspector</span><b>{personName(x.inspectorId)}</b></div>
        <div className="kv"><span>Date</span><b>{fmtDateTime(x.at)}</b></div>
        <div className="kv"><span>Outcome</span><b>{x.outcome}</b></div>
        <div className="kv"><span>Record</span><b>{x.status}</b></div>
        {x.nextDue && <div className="kv"><span>Next due</span><b>{fmtDate(x.nextDue)}</b></div>}
      </div>
      <div className="card"><h4>Administrative notes</h4><p className="body">{x.notes || 'No notes recorded yet.'}</p></div>
      <div className="card"><h4>Supporting documentation</h4>
        {docs.length ? docs.map((d) => <p key={d!.id} className="body"><span className="mono">{d!.id}</span> · {d!.name}</p>) : <p className="body muted">No report attached.</p>}</div>
      {x.status === 'Incomplete' && <div className="note note-amber"><Icon name="alert" size={17} /><span>This record is incomplete: it has no outcome or notes. Log a new inspection to complete the record.</span></div>}
      <Button variant="secondary" onClick={() => { onClose(); nav.openFirearm(f.id, 'inspections'); }}>Open firearm</Button>
    </Sheet>
  );
}

export function InspectSheet({ firearmId, onClose, nav }: { firearmId?: string; onClose: () => void; nav: Nav }) {
  const allowed = me().role === 'Inspector' || me().role === 'Supervisor';
  const [fid, setFid] = useState(firearmId ?? '');
  const [outcome, setOutcome] = useState<InspectionOutcome>('Satisfactory');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(() => new Date(clock().getTime() + 2 * 3600e3).toISOString().slice(0, 10));
  const [rep, setRep] = useState<{ f: File; hash: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const incomplete = outcome === 'Pending' || !notes.trim() || !rep;
  const pick = async (f: File | undefined) => { if (!f) return; setBusy(true); try { setRep({ f, hash: await sha256File(f) }); } catch { setErr('This file could not be read.'); } finally { setBusy(false); } };
  const save = async () => {
    if (!fid) { setErr('Choose a firearm.'); return; }
    setBusy(true);
    try {
      let docId: string | undefined;
      if (rep) { const d = await addDocumentA({ firearmId: fid, kind: 'Inspection report', name: rep.f.name, size: fmtBytes(rep.f.size), hash: rep.hash }); FILES.set(d.id, rep.f); docId = d.id; }
      const x = await recordInspectionA({ firearmId: fid, outcome, notes, docId, at: new Date(`${date}T10:00:00+02:00`) });
      nav.changed(); nav.toast(x.status === 'Completed' ? `${x.id} recorded${simNote()}` : `${x.id} saved as incomplete`); onClose(); nav.openFirearm(fid, 'inspections');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not record.'); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Log inspection" onClose={onClose}>
      {!allowed && <div className="note note-amber"><Icon name="lock" size={17} /><span><b>Not permitted.</b> Only an inspector or supervisor can record an inspection. Switch demo user from Profile.</span></div>}
      <label className="field" htmlFor="i-f"><span>Firearm</span><select id="i-f" value={fid} onChange={(e) => setFid(e.target.value)}><option value="">Choose a firearm…</option>{firearmsFor().map((f) => <option key={f.id} value={f.id}>{f.id} · {f.make} {f.model}</option>)}</select></label>
      <div className="kv"><span>Responsible inspector</span><b>{me().name}</b></div>
      <label className="field" htmlFor="i-d"><span>Inspection date</span><input id="i-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="field" htmlFor="i-o"><span>Outcome</span><select id="i-o" value={outcome} onChange={(e) => setOutcome(e.target.value as InspectionOutcome)}>{(['Satisfactory', 'Follow-up required', 'Failed', 'Pending'] as InspectionOutcome[]).map((o) => <option key={o}>{o}</option>)}</select></label>
      <div className="field"><label htmlFor="i-n"><span>Administrative notes</span></label><textarea id="i-n" rows={3} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Records checked, issues noted" /></div>
      <label className="drop compact" htmlFor="i-file">{busy ? <Loader size={24} /> : <Icon name="upload" size={22} />}<b>{rep ? rep.f.name : 'Attach inspection report (optional)'}</b><small>Hashed on this device</small>
        <input id="i-file" type="file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {incomplete && <div className="note note-amber"><Icon name="info" size={17} /><span>{outcome === 'Pending' || !notes.trim() ? 'Without an outcome and notes this is saved as an incomplete record.' : 'Without a report this is recorded, but flagged as missing supporting documentation.'}</span></div>}
      {err && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span>{err}</span></div>}
      <div className="btn-pair"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon="check" disabled={!allowed || !nav.online || busy} onClick={save}>Save record</Button></div>
    </Sheet>
  );
}
