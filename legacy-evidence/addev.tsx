import { useRef, useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, Row, ScreenHeader, Sheet, StatusChip } from './ui';
import { Loader } from './logos';
import { Stepper } from './create';
import { AttachStep, kindIcon, useAttachments } from './attach';
import { fmtBytes } from './screens';
import { INCIDENTS, ME, getIncident, isActive, kindLabel, nextEvidenceNumber, shortHash, type Evidence } from './data';

/** Add evidence to an existing incident: choose incident (unless fixed), choose files, review, save locally. */
export function AddEvidence({ online, incidentId, onClose, onSave, onOpen }: {
  online: boolean; incidentId?: string; onClose: () => void; onSave: (ev: Evidence[]) => void; onOpen: (incidentId: string) => void;
}) {
  const fixed = !!incidentId;
  const steps = fixed ? ['Evidence', 'Review'] : ['Incident', 'Evidence', 'Review'];
  const [step, setStep] = useState(1);
  const st = fixed ? step + 1 : step; // 1 incident, 2 files, 3 review
  const [incId, setIncId] = useState(incidentId ?? '');
  const [err, setErr] = useState('');
  const att = useAttachments();
  const { good, hashing } = att;
  const [leave, setLeave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Evidence[] | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const inc = getIncident(incId);
  const choices = INCIDENTS.filter(isActive);

  const go = (n: number) => { setStep(n); scroller.current?.scrollTo(0, 0); };
  const next = () => {
    if (st === 1) { if (!incId) { setErr('Choose the incident this evidence belongs to.'); return; } setErr(''); }
    go(step + 1);
  };
  const tryLeave = () => { if (saved || att.items.length === 0) onClose(); else setLeave(true); };

  const submit = () => {
    setSaving(true);
    window.setTimeout(() => {
      const now = new Date();
      let n = nextEvidenceNumber();
      const ev: Evidence[] = good.map((i) => {
        att.markKept(i.key);
        return {
          id: `EVD-${String(n++).padStart(5, '0')}`, incidentId: incId, fileName: i.file.name, kind: i.kind, size: fmtBytes(i.file.size),
          description: i.description.trim() || 'No description added.', capturedAt: now, addedBy: ME, registration: 'saved-local' as const,
          custodianId: ME, hash: i.hash, previewUrl: i.previewUrl, mime: i.file.type, blob: i.file,
        };
      });
      onSave(ev);
      setSaved(ev);
      setSaving(false);
    }, 700);
  };

  if (saving) return <div className="screen-wrap"><div className="center-fill"><Loader label="Saving to this device…" size={56} /></div></div>;

  if (saved) {
    return (
      <div className="screen-wrap">
        <ScreenHeader title="Evidence saved" />
        <div className="screen pad">
          <div className="done-mark"><Icon name="check" size={28} /></div>
          <h2 className="done-h">{saved.length} file{saved.length > 1 ? 's' : ''} saved on this device</h2>
          <p className="body center muted">{online ? 'The upload to the server runs now (simulated).' : 'You are offline. The upload will run when you are back online.'} Registration on Solana is a separate step you approve on the evidence.</p>
          <div className="card">
            <div className="kv"><span>Incident</span><b className="mono">{incId}</b></div>
            {saved.map((e) => <div key={e.id} className="kv"><span className="mono">{e.id}</span><b className="wrap">{e.fileName}</b></div>)}
            <div className="kv"><span>On Solana</span><b>Not registered</b></div>
          </div>
          <Button onClick={() => onOpen(incId)}>View evidence</Button>
          <Button variant="secondary" onClick={onClose}>Done</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen-wrap">
      <ScreenHeader title="Add evidence" onBack={tryLeave} sub={inc && fixed ? `${inc.id} · ${inc.title}` : 'Add originals to an existing incident.'} />
      <Stepper step={step} steps={steps} />
      <div className="screen pad wizard" ref={scroller}>
        {!online && <div className="note note-amber"><Icon name="wifiOff" size={17} /><span>Offline. Evidence will be saved on your device and uploaded later.</span></div>}

        {st === 1 && (
          <div role="radiogroup" aria-label="Incident" className="pick-list">
            {choices.map((i) => (
              <button key={i.id} role="radio" aria-checked={incId === i.id} className={`pick${incId === i.id ? ' on' : ''}`} onClick={() => { setIncId(i.id); setErr(''); }}>
                <span className="pick-main"><span className="mono">{i.id}</span><b>{i.title}</b><small>{i.type} · {i.location}</small></span>
                <StatusChip status={i.status} />
              </button>
            ))}
            {err && <em className="err" role="alert">{err}</em>}
            <p className="fine">Only open incidents are listed. Evidence cannot be added to closed incidents.</p>
          </div>
        )}

        {st === 2 && <AttachStep att={att} hint="Choose at least one file to continue." />}

        {st === 3 && inc && (
          <>
            <div className="card">
              <h4>Incident</h4>
              <b className="rv-title">{inc.title}</b>
              <div className="kv"><span>Reference</span><b className="mono">{inc.id}</b></div>
              <div className="kv"><span>Status</span><b><StatusChip status={inc.status} /></b></div>
            </div>
            <div className="card">
              <h4>Evidence ({good.length})</h4>
              {good.map((i) => (
                <div key={i.key} className="rv-ev">
                  <Icon name={kindIcon(i.kind)} size={18} />
                  <span><b>{i.file.name}</b><small>{kindLabel[i.kind]} · {fmtBytes(i.file.size)}</small><small className="mono">{i.hash ? shortHash(i.hash) : 'hashing…'}</small>{i.description.trim() && <small>{i.description.trim()}</small>}</span>
                </div>
              ))}
            </div>
            <div className="card">
              <h4>Where this goes</h4>
              <Row icon="device" title="Saved on this device" sub="Originals and hashes stay with you" />
              <Row icon={online ? 'wifi' : 'wifiOff'} title={online ? 'Online' : 'Offline'} sub={online ? 'Upload to the server runs after saving (simulated)' : 'Upload waits until you are back online'} />
              <Row icon="link" title="Not registered on Solana" sub="You approve registration separately, with your wallet" />
            </div>
            <Chip tone="steel" dot>Saving is local. Nothing is confirmed on-chain.</Chip>
          </>
        )}
      </div>

      <div className="wizard-foot">
        {step === 1 ? (
          <><button className="link-btn" onClick={tryLeave}>Cancel</button><Button full={false} onClick={st === 3 ? submit : next} icon="arrowR" disabled={st === 2 && (good.length === 0 || hashing)}>Next</Button></>
        ) : (
          <>
            <Button full={false} variant="secondary" onClick={() => go(step - 1)}>Back</Button>
            {st === 3
              ? <Button full={false} onClick={submit} disabled={hashing || good.length === 0} icon="check">Save evidence</Button>
              : <Button full={false} onClick={next} icon="arrowR" disabled={good.length === 0 || hashing}>{hashing ? 'Hashing…' : 'Next: Review'}</Button>}
          </>
        )}
      </div>

      {leave && (
        <Sheet title="Discard these files?" onClose={() => setLeave(false)}>
          <p className="body">The files you chose are only held while you are here, so they would need to be chosen again.</p>
          <div className="stack">
            <Button variant="danger" onClick={onClose}>Discard</Button>
            <Button variant="secondary" onClick={() => setLeave(false)}>Keep editing</Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
