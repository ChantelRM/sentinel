import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { Button, Chip, Row, ScreenHeader, Sheet } from './ui';
import { Loader } from './logos';
import { fmtBytes } from './screens';
import { AttachStep, kindIcon, useAttachments } from './attach';
import {
  ME, INCIDENT_TYPES, SEVERITIES, addIncident, evKindFromMime, fmtDateTime, kindLabel, nextEvidenceNumber, nextIncidentId, shortHash,
  type Evidence, type EvidenceKind, type Incident, type Severity,
} from './data';

export interface Draft {
  title: string; type: string; severity: Severity | ''; location: string; occurredAt: string; description: string; notes: string;
}
const sastInput = (ms: number) => new Date(ms + 2 * 3600e3).toISOString().slice(0, 16);
export const emptyDraft = (): Draft => ({ title: '', type: '', severity: '', location: '', occurredAt: sastInput(Date.now()), description: '', notes: '' });
export const draftHasContent = (d: Draft) => !!(d.title || d.type || d.severity || d.location || d.description || d.notes);

const STEPS = ['Details', 'Evidence', 'Review'];

export function Stepper({ step, steps = STEPS }: { step: number; steps?: string[] }) {
  return (
    <ol className="stepper" aria-label="Progress">
      {steps.map((l, i) => {
        const n = i + 1;
        return (
          <li key={l} className={n < step ? 'done' : n === step ? 'now' : ''} aria-current={n === step ? 'step' : undefined}>
            <span>{n < step ? <Icon name="check" size={14} /> : n}</span><small>{l}</small>
          </li>
        );
      })}
    </ol>
  );
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}><span>{label}</span></label>
      {children}
      {hint && !error && <small className="hint">{hint}</small>}
      {error && <em className="err" id={`${id}-err`}>{error}</em>}
    </div>
  );
}

export function CreateIncident({ online, draft, onDraft, onClose, onSave, onOpen }: {
  online: boolean; draft: Draft | null; onDraft: (d: Draft | null) => void; onClose: () => void;
  onSave: (inc: Incident, ev: Evidence[]) => void; onOpen: (id: string) => void;
}) {
  const [f, setF] = useState<Draft>(draft ?? emptyDraft());
  const [step, setStep] = useState(1);
  const [errs, setErrs] = useState<Partial<Record<keyof Draft, string>>>({});
  const att = useAttachments();
  const { items, good, hashing } = att;
  const [leave, setLeave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ inc: Incident; ev: Evidence[] } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setF((p) => ({ ...p, [k]: v })); setErrs((e) => ({ ...e, [k]: undefined })); };

  const dirty = draftHasContent(f) || items.length > 0;

  const validate = (): boolean => {
    const e: Partial<Record<keyof Draft, string>> = {};
    if (f.title.trim().length < 4) e.title = 'Enter a title of at least 4 characters.';
    if (!f.type) e.type = 'Choose the incident type.';
    if (!f.severity) e.severity = 'Choose a severity.';
    if (!f.location.trim()) e.location = 'Enter where it happened.';
    if (!f.occurredAt) e.occurredAt = 'Enter when it happened.';
    else if (new Date(`${f.occurredAt}:00+02:00`).getTime() > Date.now() + 60000) e.occurredAt = 'The time cannot be in the future.';
    if (f.description.trim().length < 10) e.description = 'Describe what happened in at least 10 characters.';
    setErrs(e);
    if (Object.keys(e).length) {
      const first = (['title', 'type', 'severity', 'location', 'occurredAt', 'description'] as const).find((k) => e[k]);
      requestAnimationFrame(() => (document.getElementById(`c-${first}`) as HTMLElement | null)?.focus());
      return false;
    }
    return true;
  };
  const next = () => { if (step === 1 && !validate()) return; setStep(step + 1); scroller.current?.scrollTo(0, 0); };
  const back = () => { setStep(step - 1); scroller.current?.scrollTo(0, 0); };

  const tryLeave = () => { if (saved || !dirty) { if (!saved) onDraft(null); onClose(); } else setLeave(true); };
  const saveDraft = () => { onDraft(f); onClose(); };

  const submit = () => {
    setSaving(true);
    window.setTimeout(() => {
      const created = new Date();
      const id = nextIncidentId();
      let n = nextEvidenceNumber();
      const inc: Incident = {
        id, title: f.title.trim(), type: f.type, severity: f.severity as Severity, status: 'Open', location: f.location.trim(),
        occurredAt: new Date(`${f.occurredAt}:00+02:00`), createdAt: created, reporterId: ME, description: f.description.trim(),
        notes: f.notes.trim() || undefined, localSync: 'saved-local',
      };
      const ev: Evidence[] = good.map((i) => {
        att.markKept(i.key);
        return {
          id: `EVD-${String(n++).padStart(5, '0')}`, incidentId: id, fileName: i.file.name, kind: i.kind, size: fmtBytes(i.file.size),
          description: i.description.trim() || 'No description added.', capturedAt: created, addedBy: ME, registration: 'saved-local' as const,
          custodianId: ME, hash: i.hash, previewUrl: i.previewUrl, mime: i.file.type, blob: i.file,
        };
      });
      onSave(inc, ev);
      onDraft(null);
      setSaved({ inc, ev });
      setSaving(false);
    }, 750);
  };

  const reviewRows = useMemo(() => [
    ['Type', f.type], ['Severity', f.severity], ['Location', f.location.trim()],
    ['Occurred', f.occurredAt ? fmtDateTime(new Date(`${f.occurredAt}:00+02:00`)) : ''],
  ], [f]);

  if (saving) {
    return (
      <div className="screen-wrap"><div className="center-fill"><Loader label="Saving to this device…" size={56} /></div></div>
    );
  }

  if (saved) {
    const synced = saved.inc.localSync === 'synced';
    return (
      <div className="screen-wrap">
        <ScreenHeader title="Incident saved" />
        <div className="screen pad">
          <div className="done-mark"><Icon name="check" size={28} /></div>
          <h2 className="done-h">{saved.inc.id} is saved on this device</h2>
          <p className="body center muted">{online ? 'It will sync to the server shortly (simulated).' : 'You are offline. It will sync when you are back online.'} Evidence is saved locally and not yet registered.</p>
          <div className="card">
            <div className="kv"><span>Incident</span><b className="mono">{saved.inc.id}</b></div>
            <div className="kv"><span>Evidence saved</span><b>{saved.ev.length}</b></div>
            {saved.ev.map((e) => <div key={e.id} className="kv"><span className="mono">{e.id}</span><b className="wrap">{e.fileName}</b></div>)}
            <div className="kv"><span>Sync</span><b>{synced ? 'Synced' : online ? 'Waiting to sync' : 'Waiting for connection'}</b></div>
            <div className="kv"><span>On Solana</span><b>Not registered</b></div>
          </div>
          <Button onClick={() => onOpen(saved.inc.id)}>View incident</Button>
          <Button variant="secondary" onClick={onClose}>Back to incidents</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen-wrap">
      <ScreenHeader title="New incident" onBack={tryLeave} sub="Record what happened. You can add evidence next." />
      <Stepper step={step} />
      <div className="screen pad wizard" ref={scroller}>
        {!online && <div className="note note-amber"><Icon name="wifiOff" size={17} /><span>Offline. This incident will be saved on your device and synced later.</span></div>}

        {step === 1 && (
          <>
            <Field id="c-title" label="Title" error={errs.title}>
              <input id="c-title" value={f.title} maxLength={80} placeholder="e.g. Warehouse break-in" onChange={(e) => set('title', e.target.value)} aria-invalid={!!errs.title} aria-describedby={errs.title ? 'c-title-err' : undefined} autoComplete="off" />
            </Field>
            <Field id="c-type" label="Incident type" error={errs.type}>
              <select id="c-type" value={f.type} onChange={(e) => set('type', e.target.value)} aria-invalid={!!errs.type}>
                <option value="">Select a type</option>
                {[...INCIDENT_TYPES, 'Other'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field id="c-severity" label="Severity" error={errs.severity}>
              <div className="sev-seg" role="radiogroup" aria-label="Severity" id="c-severity" tabIndex={-1}>
                {SEVERITIES.map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={f.severity === s} className={`${f.severity === s ? 'on' : ''} s-${s.toLowerCase()}`} onClick={() => set('severity', s)}>{s}</button>
                ))}
              </div>
            </Field>
            <Field id="c-location" label="Location" error={errs.location}>
              <input id="c-location" value={f.location} placeholder="e.g. Isando Industrial Estate, Johannesburg" onChange={(e) => set('location', e.target.value)} aria-invalid={!!errs.location} autoComplete="off" />
            </Field>
            <Field id="c-occurredAt" label="Date and time (SAST)" error={errs.occurredAt}>
              <input id="c-occurredAt" type="datetime-local" value={f.occurredAt} onChange={(e) => set('occurredAt', e.target.value)} aria-invalid={!!errs.occurredAt} />
            </Field>
            <Field id="c-description" label="What happened" error={errs.description} hint={`${f.description.length}/500`}>
              <textarea id="c-description" rows={4} maxLength={500} value={f.description} placeholder="Facts only: what you saw, what is missing or damaged." onChange={(e) => set('description', e.target.value)} aria-invalid={!!errs.description} />
            </Field>
            <Field id="c-notes" label="Notes (optional)" hint={`${f.notes.length}/300`}>
              <textarea id="c-notes" rows={2} maxLength={300} value={f.notes} placeholder="Anything useful for the investigator." onChange={(e) => set('notes', e.target.value)} />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <AttachStep att={att} hint="Evidence is optional now. You can add it to the incident later." />
          </>
        )}

        {step === 3 && (
          <>
            <div className="card">
              <h4>Incident</h4>
              <b className="rv-title">{f.title.trim()}</b>
              {reviewRows.map(([k, v]) => <div key={k} className="kv"><span>{k}</span><b>{v}</b></div>)}
              <p className="body">{f.description.trim()}</p>
              {f.notes.trim() && <p className="fine">Notes: {f.notes.trim()}</p>}
            </div>
            <div className="card">
              <h4>Evidence ({good.length})</h4>
              {good.length === 0 ? <p className="body muted">No evidence attached. You can add it later.</p> : good.map((i) => (
                <div key={i.key} className="rv-ev">
                  <Icon name={kindIcon(i.kind)} size={18} />
                  <span><b>{i.file.name}</b><small>{kindLabel[i.kind]} · {fmtBytes(i.file.size)}</small><small className="mono">{i.hash ? shortHash(i.hash) : 'hashing…'}</small></span>
                </div>
              ))}
            </div>
            <div className="card">
              <h4>Where this goes</h4>
              <Row icon="device" title="Saved on this device" sub="Originals and hashes stay with you" />
              <Row icon={online ? 'wifi' : 'wifiOff'} title={online ? 'Online' : 'Offline'} sub={online ? 'Sync to the server runs after saving (simulated)' : 'Sync waits until you are back online'} />
              <Row icon="link" title="Not registered on Solana" sub="Registration is a separate step with your approval" />
            </div>
            <Chip tone="steel" dot>Saving is local. Nothing is confirmed on-chain.</Chip>
          </>
        )}
      </div>

      <div className="wizard-foot">
        {step === 1 && (<><button className="link-btn" onClick={saveDraft} disabled={!draftHasContent(f)}>Save draft</button><Button full={false} onClick={next} icon="arrowR">Next: Evidence</Button></>)}
        {step === 2 && (<><Button full={false} variant="secondary" onClick={back}>Back</Button><Button full={false} onClick={next} disabled={hashing} icon="arrowR">{hashing ? 'Hashing…' : 'Next: Review'}</Button></>)}
        {step === 3 && (<><Button full={false} variant="secondary" onClick={back}>Back</Button><Button full={false} onClick={submit} disabled={hashing} icon="check">Save incident</Button></>)}
      </div>

      {leave && (
        <Sheet title="Leave this incident?" onClose={() => setLeave(false)}>
          <p className="body">Your details can be kept as a draft. Attached files are not kept in drafts in this prototype, so you would choose them again.</p>
          <div className="stack">
            <Button onClick={saveDraft} disabled={!draftHasContent(f)}>Save draft</Button>
            <Button variant="danger" onClick={() => { onDraft(null); onClose(); }}>Discard</Button>
            <Button variant="secondary" onClick={() => setLeave(false)}>Keep editing</Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
