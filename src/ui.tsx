import { useEffect, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { Logo } from './logos';
import { statusTone, type Tone, type FirearmStatus, type HandoverState, type CommitState, type InspectionStatus } from './data';

export function Chip({ tone = 'muted', children, icon, dot }: { tone?: Tone; children: ReactNode; icon?: IconName; dot?: boolean }) {
  return (
    <span className={`chip chip-${tone}`}>
      {dot && <i className="chip-dot" />}
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}

export const StatusChip = ({ status }: { status: FirearmStatus }) => <Chip tone={statusTone[status]} dot>{status}</Chip>;

const hoTone: Record<HandoverState, { tone: Tone; icon: IconName }> = {
  Draft: { tone: 'muted', icon: 'doc' }, Requested: { tone: 'steel', icon: 'clock' }, 'Awaiting acceptance': { tone: 'amber', icon: 'clock' },
  Accepted: { tone: 'sage', icon: 'check' }, Rejected: { tone: 'red', icon: 'x' }, Cancelled: { tone: 'steel', icon: 'x' }, Failed: { tone: 'red', icon: 'alert' },
};
export const HandoverChip = ({ state }: { state: HandoverState }) => <Chip tone={hoTone[state].tone} icon={hoTone[state].icon}>{state}</Chip>;

const commitMap: Record<CommitState, { tone: Tone; label: string }> = {
  'not-submitted': { tone: 'muted', label: 'Not submitted' }, submitted: { tone: 'amber', label: 'Submitted (simulated)' },
  confirmed: { tone: 'sage', label: 'Confirmed (simulated)' }, failed: { tone: 'red', label: 'Failed (simulated)' },
};
export const CommitChip = ({ state }: { state: CommitState }) => <Chip tone={commitMap[state].tone} dot>{commitMap[state].label}</Chip>;

const inspMap: Record<InspectionStatus['state'], { tone: Tone; label: string }> = {
  current: { tone: 'sage', label: 'Inspection current' }, 'due-soon': { tone: 'amber', label: 'Inspection due soon' }, overdue: { tone: 'red', label: 'Inspection overdue' },
  never: { tone: 'red', label: 'Never inspected' }, incomplete: { tone: 'amber', label: 'Inspection incomplete' },
};
export const InspChip = ({ state }: { state: InspectionStatus['state'] }) => <Chip tone={inspMap[state].tone} dot>{inspMap[state].label}</Chip>;

export function Button({ children, onClick, variant = 'primary', icon, disabled, full = true, type = 'button' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: IconName;
  disabled?: boolean; full?: boolean; type?: 'button' | 'submit';
}) {
  return (
    <button type={type} className={`btn btn-${variant}${full ? ' btn-full' : ''}`} onClick={onClick} disabled={disabled}>
      {icon && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, onClick, badge }: { icon: IconName; label: string; onClick: () => void; badge?: number }) {
  return (
    <button className="icon-btn" aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={20} />
      {badge ? <span className="badge">{badge}</span> : null}
    </button>
  );
}

export function Avatar({ initials, size = 40 }: { initials: string; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.34 }}>{initials}</span>;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <div className="scrim" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-grab" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="x" size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Toast({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="toast" role="status">{text}</div>;
}

export function Row({ icon, title, sub, right, onClick }: { icon: IconName; title: string; sub?: string; right?: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <span className="row-ico"><Icon name={icon} size={19} /></span>
      <span className="row-main"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {right ?? (onClick ? <Icon name="chevR" size={18} className="muted" /> : null)}
    </>
  );
  return onClick ? <button type="button" className="row" onClick={onClick}>{inner}</button> : <div className="row">{inner}</div>;
}

export function Empty({ icon, title, text, brand }: { icon: IconName; title: string; text: string; brand?: boolean }) {
  return (
    <div className="empty">
      <span className="empty-ico">{brand ? <Logo size={30} /> : <Icon name={icon} size={24} />}</span>
      <b>{title}</b>
      <p>{text}</p>
    </div>
  );
}

export function ScreenHeader({ title, onBack, right, sub }: { title: string; onBack?: () => void; right?: ReactNode; sub?: string }) {
  return (
    <header className="hdr">
      <div className="hdr-row">
        {onBack && <button className="icon-btn" aria-label="Back" onClick={onBack}><Icon name="back" size={21} /></button>}
        <h1>{title}</h1>
        <div className="hdr-right">{right}</div>
      </div>
      {sub && <p className="hdr-sub">{sub}</p>}
    </header>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
