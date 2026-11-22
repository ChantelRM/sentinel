import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons';
import { Logo } from './logos';
import { Button, Chip, ScreenHeader, Switch } from './ui';
import type { Nav } from './nav';

export type TextSize = 'standard' | 'large' | 'xl';
export type Theme = 'dark' | 'light' | 'system';
export interface A11y { text: TextSize; contrast: boolean; motion: boolean; theme: Theme }
const DEFAULTS: A11y = { text: 'standard', contrast: false, motion: false, theme: 'dark' };
const KEY = 'sentinel-a11y';

const load = (): A11y => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<A11y> | null;
    if (v && ['standard', 'large', 'xl'].includes(v.text as string)) return { text: v.text as TextSize, contrast: !!v.contrast, motion: !!v.motion, theme: (['dark', 'light', 'system'].includes(v.theme as string) ? v.theme : 'dark') as Theme };
  } catch { /* storage may be blocked */ }
  return DEFAULTS;
};

export const deviceReducesMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** True when motion should be reduced, by our setting or by the device. Read by the splash canvas. */
export const motionReduced = () => document.documentElement.dataset.motion === 'reduced' || deviceReducesMotion();

/** Prototype-level settings. Applied as data attributes on <html> so the whole stylesheet can respond. */
export function useA11y() {
  const [a, setA] = useState<A11y>(load);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const t = a.theme === 'system' ? (mq.matches ? 'light' : 'dark') : a.theme;
      document.documentElement.dataset.theme = t;
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#F5F8F6' : '#171C20');
    };
    apply();
    if (a.theme !== 'system') return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [a.theme]);
  useEffect(() => {
    const d = document.documentElement.dataset;
    d.text = a.text;
    d.contrast = a.contrast ? 'high' : 'normal';
    d.motion = a.motion ? 'reduced' : 'full';
    try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ }
  }, [a]);
  const update = useCallback((p: Partial<A11y>) => setA((s) => ({ ...s, ...p })), []);
  const reset = useCallback(() => setA(DEFAULTS), []);
  return { a, update, reset };
}

export function ThemeControl({ value, onChange }: { value: Theme; onChange: (t: Theme) => void }) {
  const opts: { id: Theme; label: string; icon: 'moon' | 'sun' | 'device' }[] = [
    { id: 'dark', label: 'Dark', icon: 'moon' }, { id: 'light', label: 'Light', icon: 'sun' }, { id: 'system', label: 'System', icon: 'device' },
  ];
  return (
    <div className="theme-seg" role="radiogroup" aria-label="Theme">
      {opts.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          <Icon name={o.icon} size={20} /><span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

const SIZES: { id: TextSize; label: string; hint: string }[] = [
  { id: 'standard', label: 'Standard', hint: '100%' },
  { id: 'large', label: 'Large', hint: '112%' },
  { id: 'xl', label: 'Extra large', hint: '125%' },
];
const sizeName = (t: TextSize) => SIZES.find((s) => s.id === t)!.label;

export function AccessibilityScreen({ nav, state, update, reset, onBack }: { nav: Nav; state: A11y; update: (p: Partial<A11y>) => void; reset: () => void; onBack: () => void }) {
  const device = deviceReducesMotion();
  return (
    <div className="screen-wrap">
      <ScreenHeader title="Accessibility" onBack={onBack} sub="Changes apply across the whole app and are remembered on this device." />
      <div className="screen pad a11y">
        <div className="note note-steel">
          <Icon name="info" size={17} />
          <span>Sentinel is designed to support accessible incident capture and evidence management for people with different accessibility needs. This is an early prototype, so some options are marked as planned.</span>
        </div>

        <section aria-labelledby="a-text">
          <h3 id="a-text">Text size</h3>
          <div className="card a11y-card">
            <div className="size-seg" role="radiogroup" aria-labelledby="a-text">
              {SIZES.map((s) => (
                <button key={s.id} role="radio" aria-checked={state.text === s.id} className={state.text === s.id ? 'on' : ''}
                  onClick={() => { update({ text: s.id }); nav.toast(`Text size: ${s.label}`); }}>
                  <b style={{ fontSize: s.id === 'standard' ? '1rem' : s.id === 'large' ? '1.12rem' : '1.25rem' }}>Aa</b>
                  <span>{s.label}</span>
                  <small>{s.hint}</small>
                </button>
              ))}
            </div>
            <div className="preview" aria-label="Text preview">
              <small className="eyebrow">Preview</small>
              <div className="pv-head"><span className="mono">INC-0142</span><Chip tone="sage" dot>Open</Chip></div>
              <b>Warehouse break-in, Isando</b>
              <p>Rear roller door forced open. Stock missing from bay 4.</p>
              <code className="mono">2cf24dba5fb0a30e…9824</code>
            </div>
          </div>
        </section>

        <section aria-labelledby="a-contrast">
          <h3 id="a-contrast">Display</h3>
          <div className="card a11y-card">
            <div className="a-main"><b>Theme</b><small>Dark suits low light and field use. System follows your device.</small></div>
            <ThemeControl value={state.theme} onChange={(t) => { update({ theme: t }); nav.toast(`Theme: ${t === 'system' ? 'System' : t === 'dark' ? 'Dark' : 'Light'}`); }} />
            <div className="a-row">
              <span className="a-main"><b>High contrast</b><small>Brighter text, stronger borders and outlines, bolder status colours. Keeps the graphite look.</small></span>
              <Switch on={state.contrast} label="High contrast" onChange={(v) => { update({ contrast: v }); nav.toast(v ? 'High contrast on' : 'High contrast off'); }} />
            </div>
            <div className="a-row">
              <span className="a-main"><b>Reduce motion</b>
                <small>Stops the splash waves, particles, spinners and transitions.{device ? ' Your device already asks for reduced motion, so motion stays reduced either way.' : ''}</small></span>
              <Switch on={state.motion} label="Reduce motion" onChange={(v) => { update({ motion: v }); nav.toast(v ? 'Reduce motion on' : 'Reduce motion off'); }} />
            </div>
            <div className="motion-demo" aria-hidden="true">
              <Logo size={30} className="logo-pulse" />
              <small>{state.motion || device ? 'Motion reduced: this mark stays still.' : 'Motion on: this mark gently pulses.'}</small>
            </div>
          </div>
        </section>

        <section aria-labelledby="a-voice">
          <h3 id="a-voice">Speech</h3>
          <div className="card a11y-card">
            <div className="a-row">
              <span className="a-main"><b>Read aloud</b>
                <small>Will read incident summaries, evidence descriptions, timeline events, instructions and status messages out loud.</small></span>
              <Chip tone="muted">Planned</Chip>
            </div>
            <div className="a-row">
              <span className="a-main"><b>Voice input</b>
                <small>Will let you dictate incident descriptions, notes, statements and evidence descriptions. Dictated text will always appear as editable text and must be reviewed before it is saved or submitted.</small></span>
              <Chip tone="muted">Planned</Chip>
            </div>
            <p className="fine">Not available in this prototype. There is no working microphone or speech output yet.</p>
          </div>
        </section>

        <section aria-labelledby="a-sr">
          <h3 id="a-sr">Screen readers</h3>
          <div className="card a11y-card">
            <p className="body">Screen readers such as VoiceOver, TalkBack and NVDA are controlled by your device, so there is nothing to switch on here. Sentinel is being built to work with them.</p>
            <ul className="ticks">
              <li>Icon buttons carry text labels</li>
              <li>Dialogs and sheets are announced as dialogs</li>
              <li>Status messages and setting changes are announced</li>
              <li>Form fields are labelled and report errors</li>
            </ul>
            <p className="fine">A full test with real screen readers is still planned.</p>
          </div>
        </section>

        <Button variant="secondary" icon="refresh" onClick={() => { reset(); nav.toast('Accessibility settings reset'); }}>Reset to defaults</Button>
        <p className="fine center" role="status">Current: {state.theme} theme, text {sizeName(state.text).toLowerCase()}, high contrast {state.contrast ? 'on' : 'off'}, reduced motion {state.motion ? 'on' : 'off'}.</p>
      </div>
    </div>
  );
}
