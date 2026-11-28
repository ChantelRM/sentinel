// A themed dropdown that replaces the browser's own <select>, so the open list follows the Sentinel look in every theme.
// Accessible: a combobox button with a listbox, full keyboard support, and it keeps focus on the button while open.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';

export interface Opt { value: string; label: string; sub?: string }

interface Props {
  id?: string; value: string; onChange: (v: string) => void; options: Opt[];
  placeholder?: string; invalid?: boolean; disabled?: boolean; 'aria-describedby'?: string;
}

export function Select({ id, value, onChange, options, placeholder = 'Choose…', invalid, disabled, ...rest }: Props) {
  const auto = useId();
  const listId = `${auto}-list`;
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{ left: number; width: number; top?: number; bottom?: number; max: number }>({ left: 0, width: 0, max: 280 });
  const typed = useRef({ s: '', t: 0 });
  const selected = options.findIndex((o) => o.value === value);
  const current = selected >= 0 ? options[selected] : undefined;

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 180 && above > below;
    setBox({ left: r.left, width: r.width, max: Math.max(120, Math.min(300, up ? above : below)), ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  }, []);

  const show = () => { if (disabled) return; place(); setActive(selected >= 0 ? selected : 0); setOpen(true); };
  const hide = () => setOpen(false);
  const pick = (i: number) => { const o = options[i]; if (o) onChange(o.value); hide(); btn.current?.focus(); };

  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { const t = e.target as Node; if (!pop.current?.contains(t) && !btn.current?.contains(t)) hide(); };
    const away = (e: Event) => { if (!pop.current?.contains(e.target as Node)) hide(); };
    document.addEventListener('pointerdown', down);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, true);
    return () => { document.removeEventListener('pointerdown', down); window.removeEventListener('resize', away); window.removeEventListener('scroll', away, true); };
  }, [open]);
  useEffect(() => { if (open) pop.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [open, active]);

  const onKey = (e: React.KeyboardEvent) => {
    const n = options.length;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
      return;
    }
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setActive((a) => Math.min(n - 1, a + 1)); break;
      case 'ArrowUp': e.preventDefault(); setActive((a) => Math.max(0, a - 1)); break;
      case 'Home': e.preventDefault(); setActive(0); break;
      case 'End': e.preventDefault(); setActive(n - 1); break;
      case 'Enter': case ' ': e.preventDefault(); pick(active); break;
      case 'Escape': e.preventDefault(); e.stopPropagation(); hide(); break;
      case 'Tab': hide(); break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
          const now = Date.now();
          typed.current.s = now - typed.current.t > 700 ? e.key.toLowerCase() : typed.current.s + e.key.toLowerCase();
          typed.current.t = now;
          const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.s));
          if (hit >= 0) setActive(hit);
        }
    }
  };

  return (
    <>
      <button ref={btn} type="button" id={id} className={`sel-btn${open ? ' open' : ''}${current ? '' : ' empty'}`} disabled={disabled}
        role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-invalid={invalid || undefined}
        aria-activedescendant={open ? `${auto}-o${active}` : undefined} aria-describedby={rest['aria-describedby']}
        onClick={() => (open ? hide() : show())} onKeyDown={onKey}>
        <span className="sel-val">{current ? current.label : placeholder}</span>
        <Icon name="chevD" size={18} />
      </button>
      {open && createPortal(
        <div ref={pop} id={listId} role="listbox" className="sel-pop" onMouseDown={(e) => e.preventDefault()}
          style={{ left: box.left, width: box.width, top: box.top, bottom: box.bottom, maxHeight: box.max }}>
          {options.length === 0 && <div className="sel-none">Nothing to choose from</div>}
          {options.map((o, i) => (
            <div key={o.value || `blank-${i}`} id={`${auto}-o${i}`} role="option" aria-selected={i === selected} data-active={i === active}
              className={`sel-opt${i === selected ? ' on' : ''}${i === active ? ' act' : ''}`}
              onMouseEnter={() => setActive(i)} onClick={() => pick(i)}>
              <span className="sel-txt"><b>{o.label}</b>{o.sub && <small>{o.sub}</small>}</span>
              {i === selected && <Icon name="check" size={18} />}
            </div>
          ))}
        </div>, document.body)}
    </>
  );
}
