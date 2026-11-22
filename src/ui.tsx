import { useEffect, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { Logo } from './logos';
import type { Tone, Severity, IncidentStatus, Registration, SyncSource } from './data';

export function Chip({ tone = 'muted', children, icon, dot }: { tone?: Tone; children: ReactNode; icon?: IconName; dot?: boolean }) {
  return (
    <span className={`chip chip-${tone}`}>
      {dot && <i className="chip-dot" />}
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}

const statusTone: Record<IncidentStatus, Tone> = { Open: 'steel', 'Under Review': 'amber', Resolved: 'sage', Closed: 'sage' };
export const StatusChip = ({ status }: { status: IncidentStatus }) => <Chip tone={statusTone[status]} dot>{status}</Chip>;

export const sevTone: Record<Severity, Tone> = { Low: 'muted', Medium: 'steel', High: 'amber', Critical: 'red' };
export const SeverityChip = ({ severity }: { severity: Severity }) => <Chip tone={sevTone[severity]}>{severity}</Chip>;

const regMap: Record<Registration, { tone: Tone; label: string }> = {
  'saved-local': { tone: 'steel', label: 'Saved on device' },
  ready: { tone: 'amber', label: 'Ready to register' },
  registered: { tone: 'sage', label: 'Registered (simulated)' },
};
const stageMap = {
  uploading: { tone: 'steel' as Tone, label: 'Uploading (simulated)' },
  'awaiting-signature': { tone: 'amber' as Tone, label: 'Awaiting wallet signature' },
  submitting: { tone: 'amber' as Tone, label: 'Submitted (simulated)' },
  failed: { tone: 'red' as Tone, label: 'Registration failed' },
};
export const RegChip = ({ reg, stage }: { reg: Registration; stage?: keyof typeof stageMap }) => {
  const m = stage ? stageMap[stage] : regMap[reg];
  return <Chip tone={m.tone} dot>{m.label}</Chip>;
};

export const sourceMeta: Record<SyncSource, { label: string; icon: IconName }> = {
  local: { label: 'On device', icon: 'device' },
  backend: { label: 'Server (simulated)', icon: 'server' },
  chain: { label: 'Solana (simulated)', icon: 'link' },
};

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
  return onClick ? <button className="row" onClick={onClick}>{inner}</button> : <div className="row">{inner}</div>;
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
