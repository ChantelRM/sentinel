import { useEffect, useState } from 'react';

/** phone: bottom tabs. tablet: side rail. desktop: full sidebar. */
export type Layout = 'phone' | 'tablet' | 'desktop';
export interface LayoutInfo {
  layout: Layout;
  /** Room for the incident list and its detail side by side. */
  split: boolean;
  /** Very short window, e.g. a phone held sideways. Navigation and headers use less height. */
  compact: boolean;
}

const q = (px: number) => window.matchMedia(`(min-width: ${px}px)`);
const short = () => window.matchMedia('(max-height: 520px)');
const read = (): LayoutInfo => {
  const compact = short().matches;
  // A phone held sideways is wide but short: it gets the side rail, not a tiny framed phone or a bottom bar with no room.
  const layout: Layout = q(1100).matches ? 'desktop' : q(760).matches || (compact && q(560).matches) ? 'tablet' : 'phone';
  return { layout, split: q(960).matches, compact };
};

export function useLayout(): LayoutInfo {
  const [v, setV] = useState(read);
  useEffect(() => {
    const ms = [q(560), q(760), q(960), q(1100), short()];
    const on = () => setV(read());
    ms.forEach((m) => m.addEventListener('change', on));
    return () => ms.forEach((m) => m.removeEventListener('change', on));
  }, []);
  return v;
}
