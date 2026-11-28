import { useState } from 'react';
import { Icon } from './icons';
import { Avatar, Button, Chip, CommitChip, Empty, HandoverChip, IconButton, InspChip, ScreenHeader, Sheet, StatusChip, copyText } from './ui';
import { Fact, FirearmCard } from './bits';
import {
  FILES, FIREARM_STATUSES, PEOPLE, REQUIRED_DOCS, attention, auditForFirearm, canHoldCustody, canViewSerial, daysUntil, docsFor, fmtBytes, fmtDate, fmtDateTime, fmtShort, firearmsFor,
  getFirearm, handoverBlockReason, handoversFor, inspectionStatus, inspectionsFor, maskSerial, me, missingDocsFor, orgMembers, orgId0, pendingFor, personName, serialUsed,
  sha256File, shortHash, type Doc, type DocKind, type FirearmStatus,
} from './data';
import { addDocumentA, registerFirearmA } from './actions';
import { simNote } from './api';
import type { FirearmTab, Nav } from './nav';
import { Loader } from './logos';

/* ------------------------------------------------------------------ register */
export function FirearmsScreen({ nav, selectedId }: { nav: Nav; selectedId?: string }) {
  const [q, setQ] = useState('');
  const [flt, setFlt] = useState<'all' | FirearmStatus | 'attention'>('all');
  const all = firearmsFor();
  const flagged = new Set(attention().flatMap((a) => (a.go.k === 'firearm' ? [a.go.id] : [])));
  for (const h of all) if (pendingFor(h.id)) flagged.add(h.id);
  const rows = all.filter((f) => (flt === 'all' || (flt === 'attention' ? flagged.has(f.id) : f.status === flt)) && (!q.trim() || `${f.id} ${f.make} ${f.model} ${f.calibre} ${personName(f.custodianId)}`.toLowerCase().includes(q.trim().toLowerCase())));
  const chips: { k: typeof flt; label: string; n: number }[] = [
    { k: 'all', label: 'All', n: all.length }, { k: 'Active', label: 'Active', n: all.filter((f) => f.status === 'Active').length },
    { k: 'In armoury', label: 'In armoury', n: all.filter((f) => f.status === 'In armoury').length }, { k: 'attention', label: 'Attention', n: all.filter((f) => flagged.has(f.id)).length },
  ];
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Firearm register" sub="Administrative records only. No locations or deployment data." right={<IconButton icon="plus" label="Register firearm" onClick={nav.openRegister} />} />
      <div className="search-row">
        <label className="search" htmlFor="f-search"><Icon name="search" size={18} />
          <input id="f-search" type="search" placeholder="Search by ID, make, model or custodian" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button className="icon-btn sm" aria-label="Clear search" onClick={() => setQ('')}><Icon name="x" size={16} /></button>}
        </label>
      </div>
      <div className="chips-row" role="tablist" aria-label="Status filter">
        {chips.map((c) => <button key={c.k} role="tab" aria-selected={flt === c.k} className={`fchip${flt === c.k ? ' on' : ''}`} onClick={() => setFlt(c.k)}>{c.label}<small>{c.n}</small></button>)}
      </div>
      <div className="screen pad list-pad">
        {rows.length === 0 ? <Empty icon="search" title="No firearms match" text="Try a different search or filter." /> : (
          <><p className="count">{rows.length} of {all.length} firearms</p>
            <div className="cards">{rows.map((f) => <FirearmCard key={f.id} f={f} selected={f.id === selectedId} onOpen={() => nav.openFirearm(f.id)} />)}</div></>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ detail */
export function FirearmDetail({ id, tab, setTab, onBack, nav, embedded }: { id: string; tab: FirearmTab; setTab: (t: FirearmTab) => void; onBack: () => void; nav: Nav; embedded?: boolean }) {
  const f = getFirearm(id);
  if (!f) return <div className="screen-wrap"><ScreenHeader title="Firearm" onBack={onBack} /><Empty icon="alert" title="Record not found" text="This firearm is not in your organisation's register." /></div>;
  const tabs: { k: FirearmTab; label: string }[] = [
    { k: 'overview', label: 'Overview' }, { k: 'custody', label: `Custody (${handoversFor(f.id).length})` }, { k: 'inspections', label: `Inspections (${inspectionsFor(f.id).length})` },
    { k: 'documents', label: `Documents (${docsFor(f.id).length})` }, { k: 'audit', label: 'Audit' },
  ];
  return (
    <div className="screen-wrap">
      <ScreenHeader title={f.id} onBack={embedded ? undefined : onBack} right={<StatusChip status={f.status} />} />
      <div className="detail-title"><h2>{f.make} {f.model}</h2><p>{f.calibre} · held by {personName(f.custodianId)}</p></div>
      <div className="tabs" role="tablist">
        {tabs.map((t) => <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>{t.label}</button>)}
      </div>
      <div className="screen pad">
        {tab === 'overview' && <Overview id={f.id} nav={nav} setTab={setTab} />}
        {tab === 'custody' && <CustodyTab id={f.id} nav={nav} />}
        {tab === 'inspections' && <InspectionsTab id={f.id} nav={nav} />}
        {tab === 'documents' && <DocumentsTab id={f.id} nav={nav} />}
        {tab === 'audit' && <AuditTab id={f.id} />}
      </div>
    </div>
  );
}

function Overview({ id, nav, setTab }: { id: string; nav: Nav; setTab: (t: FirearmTab) => void }) {
  const f = getFirearm(id)!;
  const [reveal, setReveal] = useState(false);
  const ins = inspectionStatus(f.id);
  const missing = missingDocsFor(f.id);
  const pend = pendingFor(f.id);
  const why = handoverBlockReason(f);
  const holder = PEOPLE[f.custodianId];
  return (
    <>
      <div className="card">
        <h4>Current recorded custodian</h4>
        <div className="cust"><Avatar initials={holder.initials} size={40} /><span><b>{holder.name}</b><small>{holder.role} · {holder.unit}</small></span></div>
        {pend && (
          <div className="pend"><div className="pend-row"><Chip tone="amber" icon="transfer">Awaiting acceptance</Chip>
            <p>Handover <b>{pend.id}</b> to <b>{personName(pend.toId)}</b>{pend.toId === me().id ? ' (you)' : ''}. Custody stays with <b>{personName(pend.fromId)}</b> until it is accepted.</p>
            <small>Requested {fmtShort(pend.requestedAt)}</small></div></div>
        )}
        {!pend && (why ? <p className="fine">{why}</p> : <Button variant="secondary" icon="transfer" onClick={() => nav.openSheet({ k: 'handover', mode: 'request', firearmId: f.id })}>Start a handover</Button>)}
      </div>
      <div className="card facts">
        <h4>Administrative details</h4>
        <div className="kv"><span>Asset ID</span><b className="mono">{f.id}</b></div>
        <div className="kv"><span>Make and model</span><b className="wrap">{f.make} {f.model}</b></div>
        <div className="kv"><span>Calibre</span><b>{f.calibre}</b></div>
        <div className="kv"><span>Serial number</span><b className="mono wrap">{canViewSerial() && reveal ? f.serial : maskSerial(f.serial)}</b></div>
        {canViewSerial() ? <button className="link-btn sm" onClick={() => setReveal(!reveal)}>{reveal ? 'Hide serial number' : 'Show serial number'}</button> : <p className="fine">Serial numbers are shown to supervisors, armourers and inspectors only.</p>}
        <div className="kv"><span>Licence reference</span><b className="mono">{f.licenceRef}</b></div>
        <div className="kv"><span>Status</span><b>{f.status}</b></div>
        <div className="kv"><span>Organisation</span><b className="wrap">{orgName()}</b></div>
        <div className="kv"><span>Registered</span><b>{fmtDate(f.registeredAt)} by {personName(f.registeredBy)}</b></div>
        <div className="kv"><span>Last updated</span><b>{fmtDate(f.updatedAt)}</b></div>
      </div>
      <div className="card">
        <h4>Administrative checks</h4>
        <div className="chips-wrap"><InspChip state={ins.state} />{missing.length ? <Chip tone="amber" icon="doc">Missing: {missing.join(', ').toLowerCase()}</Chip> : <Chip tone="sage" dot>Required documents present</Chip>}</div>
        {ins.due && <p className="fine">Next inspection due {fmtDate(ins.due)}{ins.daysOverdue ? `, ${ins.daysOverdue} days overdue` : ''}.</p>}
        <div className="btn-pair"><Button variant="secondary" onClick={() => setTab('inspections')}>Inspections</Button><Button variant="secondary" onClick={() => setTab('documents')}>Documents</Button></div>
        <p className="fine">Sentinel supports administrative record keeping. It does not certify statutory compliance.</p>
      </div>
    </>
  );
}
const orgName = () => ({ metro: 'Metro Armed Response (Pty) Ltd', cape: 'Cape Shield Security (Pty) Ltd' }[orgId0()] ?? '');

function CustodyTab({ id, nav }: { id: string; nav: Nav }) {
  const hs = handoversFor(id);
  const f = getFirearm(id)!;
  return (
    <>
      <div className="card"><h4>Currently recorded with</h4><div className="cust"><Avatar initials={PEOPLE[f.custodianId].initials} size={36} /><span><b>{personName(f.custodianId)}</b><small>Changes only when a recipient accepts a handover</small></span></div></div>
      {hs.length === 0 ? <Empty brand icon="transfer" title="No handovers yet" text="Custody changes will be listed here with who asked, who accepted and when." /> : (
        <ol className="timeline">
          {hs.map((h) => (
            <li key={h.id} className={`tl tl-${h.state === 'Accepted' ? 'sage' : h.state === 'Awaiting acceptance' ? 'amber' : h.state === 'Rejected' || h.state === 'Failed' ? 'red' : 'steel'}`}>
              <i className="tl-dot" />
              <div className="tl-body">
                <b>{personName(h.fromId)} to {personName(h.toId)}</b>
                <span><HandoverChip state={h.state} /></span>
                <span>{h.reason}{h.rejectReason ? ` Reason given: ${h.rejectReason}` : ''}{h.failReason ? ` ${h.failReason}` : ''}</span>
                <small>{h.id} · requested {fmtDateTime(h.requestedAt)}{h.respondedAt ? ` · ${h.state.toLowerCase()} ${fmtDateTime(h.respondedAt)}` : ''}</small>
              </div>
            </li>
          ))}
        </ol>
      )}
      <Button variant="secondary" icon="transfer" onClick={() => nav.goTab('handovers')}>Open handovers</Button>
    </>
  );
}

function InspectionsTab({ id, nav }: { id: string; nav: Nav }) {
  const list = inspectionsFor(id);
  const s = inspectionStatus(id);
  return (
    <>
      <div className="chips-wrap"><InspChip state={s.state} />{s.due && <small className="cap">Next due {fmtDate(s.due)}</small>}</div>
      <Button variant="secondary" icon="clipboard" onClick={() => nav.openSheet({ k: 'inspect', firearmId: id })}>Log an inspection</Button>
      {list.length === 0 ? <Empty brand icon="clipboard" title="No inspections on record" text="Recorded inspections appear here with the inspector, outcome and any report." /> : (
        <div className="cards">
          {list.map((x) => (
            <button key={x.id} className="card ins-card" onClick={() => nav.openSheet({ k: 'inspection', id: x.id })}>
              <div className="inc-top"><span className="mono id">{x.id}</span><Chip tone={x.status === 'Incomplete' ? 'amber' : x.outcome === 'Satisfactory' ? 'sage' : 'red'} dot>{x.status === 'Incomplete' ? 'Incomplete' : x.outcome}</Chip></div>
              <span className="inc-meta">{fmtDate(x.at)} · {personName(x.inspectorId)}</span>
              <small>{x.notes || 'No notes recorded yet'}</small>
              {x.status === 'Completed' && x.docIds.length === 0 && <Chip tone="amber" icon="doc">No report attached</Chip>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function ExpiryChip({ d }: { d: Doc }) {
  if (!d.expiresAt) return null;
  const n = daysUntil(d.expiresAt);
  return n < 0 ? <Chip tone="red" icon="alert">Expired {-n} d ago</Chip> : n <= 60 ? <Chip tone="amber" icon="clock">Expires in {n} d</Chip> : <Chip tone="muted" icon="calendar">Valid to {fmtDate(d.expiresAt)}</Chip>;
}

export function downloadDemo(d: Doc) {
  const url = URL.createObjectURL(new Blob([d.content ?? ''], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = d.name.replace(/\.pdf$/i, '') + '_demo.txt'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function DocumentsTab({ id, nav }: { id: string; nav: Nav }) {
  const docs = docsFor(id);
  const missing = missingDocsFor(id);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {missing.length > 0 && <div className="note note-amber"><Icon name="alert" size={17} /><span><b>Missing documentation.</b> {missing.join(' and ')} not on file.</span></div>}
      <Button variant="secondary" icon="plus" onClick={() => nav.openSheet({ k: 'addDoc', firearmId: id })}>Add supporting document</Button>
      {docs.length === 0 ? <Empty brand icon="doc" title="No documents yet" text="Supporting documents are hashed on this device. Their contents stay off-chain." /> : (
        <div className="cards">
          {docs.map((d) => {
            const isOpen = open === d.id;
            return (
              <div key={d.id} className="card ev">
                <button className="ev-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : d.id)}>
                  <span className="kind-ico"><Icon name="doc" size={20} /></span>
                  <span className="ev-main"><b>{d.name}</b><small><span className="mono">{d.id}</span> · {d.kind} · {d.size}</small></span>
                  <Icon name="chevD" size={18} className={`chev${isOpen ? ' up' : ''}`} />
                </button>
                <div className="ev-chips"><ExpiryChip d={d} />{d.lastVerified ? <Chip tone={d.lastVerified.result === 'match' ? 'sage' : 'red'} dot>{d.lastVerified.result === 'match' ? 'Hash match' : 'Hash mismatch'}</Chip> : <Chip tone="muted" dot>Not verified</Chip>}<CommitChip state={d.commit.state} /></div>
                {isOpen && (
                  <div className="ev-body">
                    <div className="kv"><span>Added</span><b>{fmtDateTime(d.uploadedAt)} by {personName(d.uploadedBy)}</b></div>
                    {d.expiresAt && <div className="kv"><span>Expires</span><b>{fmtDate(d.expiresAt)}</b></div>}
                    {d.lastVerified && <div className="kv"><span>Last check</span><b>{d.lastVerified.result === 'match' ? 'Match' : 'Mismatch'}, {fmtDate(d.lastVerified.at)}</b></div>}
                    <div className="hash-box"><small>SHA-256 of the original file</small><code className="mono">{d.hash}</code>
                      <button className="copy" onClick={async () => nav.toast((await copyText(d.hash)) ? 'Hash copied' : 'Copy is blocked here. Select the hash to copy it.')}><Icon name="copy" size={15} />Copy hash</button></div>
                    <div className="btn-pair">
                      <Button variant="secondary" icon="shieldCheck" onClick={() => { sessionStorage.setItem('sentinel-verify-doc', d.id); nav.goTab('verify'); }}>Verify</Button>
                      <Button variant="secondary" icon="link" onClick={() => nav.openSheet({ k: 'commit', docId: d.id })}>Solana</Button>
                    </div>
                    {d.content && <button className="link-btn sm" onClick={() => downloadDemo(d)}>Download the demo file (to test verification)</button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="fine">Required for each firearm: {REQUIRED_DOCS.join(', ').toLowerCase()}.</p>
    </>
  );
}

function AuditTab({ id }: { id: string }) {
  const evs = auditForFirearm(id);
  return (
    <ol className="timeline">
      {evs.slice().reverse().map((e) => (
        <li key={e.id} className={`tl tl-${e.tone}`}><i className="tl-dot" />
          <div className="tl-body"><b>{e.action}</b><span>{e.detail}</span>
            {(e.prev || e.next) && <span className="mono sm">{e.prev ?? '—'} → {e.next ?? '—'}</span>}
            <small>{personName(e.actorId)} · {e.id} · {fmtDateTime(e.at)}</small></div></li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ register a firearm */
export function RegisterFirearm({ onClose, onDone, nav }: { onClose: () => void; onDone: (id: string) => void; nav: Nav }) {
  const allowed = me().role === 'Supervisor' || me().role === 'Armourer';
  const holders = orgMembers(orgId0()).filter(canHoldCustody);
  const [v, setV] = useState({ make: '', model: '', serial: '', calibre: '9mm Parabellum', licenceRef: '', status: 'In armoury' as FirearmStatus, custodianId: holders.find((p) => p.role === 'Armourer')?.id ?? holders[0].id });
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v, val: string) => { setV({ ...v, [k]: val }); setErr({ ...err, [k]: '' }); };
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!v.make.trim()) e.make = 'Enter the manufacturer.';
    if (!v.model.trim()) e.model = 'Enter the model.';
    if (!v.serial.trim()) e.serial = 'Enter the serial number.';
    else if (serialUsed(v.serial)) e.serial = 'A firearm with this serial number is already registered.';
    setErr(e);
    if (Object.keys(e).length) return;
    try { const f = await registerFirearmA({ ...v, make: v.make.trim(), model: v.model.trim(), serial: v.serial.trim() }); nav.changed(); nav.toast(`${f.id} created${simNote()}`); onDone(f.id); }
    catch (x) { setErr({ form: x instanceof Error ? x.message : 'Could not register.' }); }
  };
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Register firearm" onBack={onClose} sub="Create an administrative record." />
      <form className="screen pad" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        {!allowed && <div className="note note-amber"><Icon name="lock" size={17} /><span><b>Not permitted.</b> Only a supervisor or armourer can register a firearm. Switch demo user from Profile.</span></div>}
        <div className="note note-steel"><Icon name="info" size={17} /><span>Use fictional values only. Serial numbers stay in your organisation's records and are never put on-chain.</span></div>
        <label className="field" htmlFor="rf-make"><span>Manufacturer</span><input id="rf-make" value={v.make} onChange={(e) => set('make', e.target.value)} aria-invalid={!!err.make} />{err.make && <em className="err">{err.make}</em>}</label>
        <label className="field" htmlFor="rf-model"><span>Model</span><input id="rf-model" value={v.model} onChange={(e) => set('model', e.target.value)} aria-invalid={!!err.model} />{err.model && <em className="err">{err.model}</em>}</label>
        <label className="field" htmlFor="rf-serial"><span>Serial number</span><input id="rf-serial" value={v.serial} placeholder="DEMO-SN-00000" autoComplete="off" onChange={(e) => set('serial', e.target.value)} aria-invalid={!!err.serial} />{err.serial && <em className="err">{err.serial}</em>}</label>
        <label className="field" htmlFor="rf-cal"><span>Calibre</span>
          <select id="rf-cal" value={v.calibre} onChange={(e) => set('calibre', e.target.value)}>{['9mm Parabellum', '.40 S&W', '.45 ACP', '12 gauge', '.38 Special'].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field" htmlFor="rf-lic"><span>Licence or registration reference (optional)</span><input id="rf-lic" value={v.licenceRef} placeholder="LIC-DEMO-0000" onChange={(e) => set('licenceRef', e.target.value)} /></label>
        <label className="field" htmlFor="rf-st"><span>Administrative status</span>
          <select id="rf-st" value={v.status} onChange={(e) => set('status', e.target.value)}>{FIREARM_STATUSES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field" htmlFor="rf-cu"><span>Initial custodian</span>
          <select id="rf-cu" value={v.custodianId} onChange={(e) => set('custodianId', e.target.value)}>{holders.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role})</option>)}</select></label>
        {err.form && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span>{err.form}</span></div>}
        <p className="fine">Supporting documents are added from the firearm's record after it is created.</p>
        <Button type="submit" icon="check" disabled={!allowed || !nav.online}>{nav.online ? 'Create record' : 'Offline: cannot create'}</Button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ add a document */
export function AddDocSheet({ firearmId, onClose, nav }: { firearmId: string; onClose: () => void; nav: Nav }) {
  const [kind, setKind] = useState<DocKind>('Licence');
  const [file, setFile] = useState<{ f: File; hash: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exp, setExp] = useState('');
  const [err, setErr] = useState('');
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr(''); setFile(null); setBusy(true);
    try { setFile({ f, hash: await sha256File(f) }); } catch { setErr('This file could not be read here.'); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!file) { setErr('Choose a file first.'); return; }
    setBusy(true);
    let d;
    try { d = await addDocumentA({ firearmId, kind, name: file.f.name, size: fmtBytes(file.f.size), hash: file.hash, expiresAt: exp ? new Date(`${exp}T12:00:00+02:00`) : undefined }); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not add the document.'); setBusy(false); return; }
    FILES.set(d.id, file.f);
    setBusy(false); nav.changed(); nav.toast(`${d.id} added${simNote()}`); onClose();
  };
  return (
    <Sheet title="Add supporting document" onClose={onClose}>
      <p className="fine">For {firearmId}. The file is read on this device. Only its hash is recorded here, and the original is never altered.</p>
      <label className="field" htmlFor="ad-kind"><span>Document type</span>
        <select id="ad-kind" value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>{(['Licence', 'Purchase record', 'Inspection report', 'Other'] as DocKind[]).map((k) => <option key={k}>{k}</option>)}</select></label>
      <label className="drop compact" htmlFor="ad-file">
        {busy ? <Loader size={26} /> : <Icon name="upload" size={22} />}<b>{file ? file.f.name : 'Choose a file'}</b><small>{file ? fmtBytes(file.f.size) : 'Any document or photograph'}</small>
        <input id="ad-file" type="file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {file && <div className="hash-box"><small>SHA-256 of the exact file bytes (real)</small><code className="mono">{shortHash(file.hash)}</code></div>}
      {(kind === 'Licence' || kind === 'Other') && <label className="field" htmlFor="ad-exp"><span>Expiry date (optional)</span><input id="ad-exp" type="date" value={exp} onChange={(e) => setExp(e.target.value)} /></label>}
      {err && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span>{err}</span></div>}
      <div className="btn-pair"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon="check" disabled={!nav.online || busy} onClick={save}>Add document</Button></div>
    </Sheet>
  );
}
