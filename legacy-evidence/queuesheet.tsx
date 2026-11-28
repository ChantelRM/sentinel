import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, Empty, Sheet } from './ui';
import { nextIncidentId } from './data';
import { OPS, describe, isExhausted, isOpen, opSubtitle, opTitle, summary, type SyncOp } from './queue';
import { addSampleItems, getSim, renumber, retry, retryAllFailed, setSim, type SimMode } from './sync';

const SIMS: { k: SimMode; label: string; hint: string }[] = [
  { k: 'ok', label: 'Works', hint: 'Every sync succeeds.' },
  { k: 'error', label: 'Server error', hint: 'Every attempt fails. Watch the automatic retries, then the Retry button. Switch back to Works and retry to finish.' },
  { k: 'lost', label: 'Lost reply', hint: 'The server saves the item but its reply never arrives. Retrying is safe: it recognises the same operation and does not duplicate it.' },
  { k: 'conflict', label: 'Number conflict', hint: 'The next incident sync finds another record with the same number. You decide what happens.' },
];

function OpRow({ op, online, onClose, onRenamed }: { op: SyncOp; online: boolean; onClose: () => void; onRenamed: (from: string, to: string) => void }) {
  const v = describe(op, online);
  const exhausted = isExhausted(op);
  return (
    <div className="q-item">
      <div className="q-row">
        <Icon name={op.type === 'CreateIncident' ? 'folder' : 'upload'} size={19} />
        <span><b>{opTitle(op)}</b><small>{opSubtitle(op)}</small></span>
        <Chip tone={v.tone} dot>{v.label}</Chip>
      </div>
      {v.detail && <p className={`q-detail t-${v.tone}`}>{v.detail}</p>}
      {op.status === 'failed' && (
        <div className="q-actions">
          <Button variant={exhausted ? 'primary' : 'secondary'} icon="refresh" onClick={() => retry(op.operationId)}>Retry now</Button>
        </div>
      )}
      {op.status === 'conflict' && op.conflict && (
        <div className="conflict">
          <p><b>Two records, one number.</b> While you were offline, {op.conflict.takenBy} saved “{op.conflict.takenTitle}” as {op.entityId} (simulated). Yours is “{opSubtitle(op)}”.</p>
          <p>Nothing is overwritten and no evidence is deleted. You can keep yours under the next free number.</p>
          <div className="btn-pair">
            <Button variant="secondary" onClick={onClose}>Decide later</Button>
            <Button onClick={() => { const r = renumber(op.operationId); if (r) onRenamed(r.from, r.to); }}>Keep mine as {nextIncidentId()}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function QueueSheet({ online, setOnline, onClose, onRenamed }: {
  online: boolean; setOnline: (v: boolean) => void; onClose: () => void; onRenamed: (from: string, to: string) => void;
}) {
  const [, tick] = useState(0);
  const counting = OPS.some((o) => o.status === 'failed' && o.nextAttemptAt !== undefined);
  useEffect(() => {
    if (!counting) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [counting]);

  const sum = summary();
  const open = OPS.filter(isOpen);
  const recent = OPS.filter((o) => !isOpen(o)).slice(-3).reverse();
  const stuck = OPS.filter(isExhausted).length;
  const sim = getSim();
  const plural = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

  let tone = 'steel'; let text = 'Online. Nothing is waiting.';
  if (!online) { tone = 'amber'; text = sum.open ? `Offline. ${plural(sum.open)} saved on this device will sync when you are back online.` : 'Offline. New changes are saved on this device and wait here.'; }
  else if (sum.attention) { tone = 'red'; text = `${plural(sum.attention)} need${sum.attention === 1 ? 's' : ''} your attention.${sum.held ? ` ${sum.held} more ${sum.held === 1 ? 'is' : 'are'} waiting on ${sum.attention === 1 ? 'it' : 'them'}.` : ''}`; }
  else if (sum.active) { text = `Online. Syncing ${plural(sum.active)} in order (simulated).`; }

  return (
    <Sheet title="Sync status" onClose={onClose}>
      <div className={`note note-${tone}`} role="status">
        <Icon name={online ? (sum.attention ? 'alert' : 'wifi') : 'wifiOff'} size={17} />
        <span>{text}</span>
      </div>

      {open.length > 0 ? (
        <div className="list">
          {open.map((o) => <OpRow key={o.operationId} op={o} online={online} onClose={onClose} onRenamed={onRenamed} />)}
        </div>
      ) : (
        <Empty brand icon="check" title={OPS.length ? 'All caught up' : 'Nothing waiting'}
          text={OPS.length ? 'Everything saved on this device has synced (simulated). Registration on Solana is a separate step.' : 'Incidents and evidence you save wait here until the server has them. Save something while offline, or add sample items below.'} />
      )}
      {stuck > 1 && <Button variant="secondary" icon="refresh" onClick={retryAllFailed}>Retry all failed ({stuck})</Button>}

      {recent.length > 0 && (
        <>
          <h4 className="sh">Recently synced</h4>
          <div className="list">
            {recent.map((o) => <OpRow key={o.operationId} op={o} online={online} onClose={onClose} onRenamed={onRenamed} />)}
          </div>
        </>
      )}

      <h4 className="sh">Prototype controls</h4>
      <p className="fine">The server is simulated. Choose what it does with the next sync, then add sample items or save something yourself.</p>
      <div className="chips-wrap" role="radiogroup" aria-label="Simulated server behaviour">
        {SIMS.map((s) => (
          <button key={s.k} role="radio" aria-checked={sim === s.k} className={`fchip${sim === s.k ? ' on' : ''}`} onClick={() => setSim(s.k)}>{s.label}</button>
        ))}
      </div>
      <p className="fine">{SIMS.find((s) => s.k === sim)?.hint}</p>
      <div className="btn-pair">
        <Button variant="secondary" icon="plus" onClick={() => addSampleItems()}>Add samples</Button>
        <Button variant="secondary" icon={online ? 'wifiOff' : 'wifi'} onClick={() => setOnline(!online)}>{online ? 'Go offline' : 'Go online'}</Button>
      </div>
      <p className="fine">Nothing is called synchronised until the server confirms it, and nothing is called confirmed on-chain without a real transaction.</p>
    </Sheet>
  );
}
