import { useId } from 'react';

/**
 * Sentinel mark ("Flow S"): an S drawn as a continuous double line, fading from muted sage to vibrant sage.
 * Drawn in plain SVG so it stays crisp at any size.
 */
const V = 'var(--logo-b)';
const M = 'var(--logo-a)';
const S_PATH = 'M44 18C40 8 20 8 20 21C20 33 44 31 44 43C44 56 24 56 20 46';

export function Logo({ size = 64, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="8" x2="0" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={M} /><stop offset="1" stopColor={V} />
        </linearGradient>
        <mask id={`${id}m`}>
          <path d={S_PATH} stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          <path d={S_PATH} stroke="#000" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
        </mask>
      </defs>
      <rect width="64" height="64" fill={`url(#${id}g)`} mask={`url(#${id}m)`} />
    </svg>
  );
}

export function AppIcon({ size = 64 }: { size?: number }) {
  return (
    <span className="app-icon" style={{ width: size, height: size, borderRadius: size * 0.225 }}>
      <Logo size={size * 0.64} />
    </span>
  );
}

/** Loading state: the mark breathing gently. Static under reduced motion. */
export function Loader({ label, size = 44 }: { label?: string; size?: number }) {
  return (
    <span className="loader" role="status" aria-live="polite">
      <Logo size={size} className="logo-pulse" />
      {label && <small>{label}</small>}
    </span>
  );
}
