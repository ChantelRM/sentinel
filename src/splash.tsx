import { motionReduced } from './a11y';
import { useEffect, type RefObject } from 'react';

/**
 * Full-screen signal field for the splash.
 * Wavy rings expand from the logo, cross each other at different speeds and lobe counts,
 * and a few sparse particles drift outward. Muted sage carries most lines; vibrant sage appears
 * only on travelling segments and a minority of particles. Pointer movement bends nearby lines,
 * brightens nearby particles and emits a faint ripple. Plain Canvas 2D, no dependencies.
 */

const MUTED = '185,214,194';
const VIVID = '111,203,152';

interface Ring {
  speed: number; phase: number; n1: number; n2: number; a1: number; a2: number; w1: number; w2: number;
  p1: number; p2: number; lw: number; op: number; vivid: boolean; vSpan: number; vSpeed: number; vOff: number;
}
interface Dot { th: number; u0: number; speed: number; drift: number; size: number; vivid: boolean }
interface Ripple { x: number; y: number; t0: number }

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function makeRings(): Ring[] {
  const r = rng(7);
  const out: Ring[] = [];
  for (let i = 0; i < 17; i++) {
    out.push({
      speed: 9 + r() * 20,
      phase: r(),
      n1: [2, 3, 3, 4, 5, 2, 4][i % 7],
      n2: [5, 6, 4, 7, 3, 6, 5][i % 7],
      a1: 7 + r() * 16, a2: 3 + r() * 7,
      w1: (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.45),
      w2: (r() < 0.5 ? -1 : 1) * (0.2 + r() * 0.5),
      p1: r() * 6.28, p2: r() * 6.28,
      lw: 0.9 + r() * 0.6,
      op: 0.16 + r() * 0.2,
      vivid: i % 3 === 1,
      vSpan: 0.9 + r() * 0.9, vSpeed: (r() < 0.5 ? -1 : 1) * (0.12 + r() * 0.2), vOff: r() * 6.28,
    });
  }
  return out;
}
function makeDots(n: number): Dot[] {
  const r = rng(21);
  return Array.from({ length: n }, () => ({
    th: r() * 6.283, u0: r(), speed: 6 + r() * 14, drift: (r() - 0.5) * 0.05,
    size: 1 + r() * 1.1, vivid: r() < 0.28,
  }));
}

export function useWaveField(
  rootRef: RefObject<HTMLElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  anchorRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current, anchor = anchorRef.current;
    if (!root || !canvas || !anchor) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rings = makeRings();
    const dots = makeDots(44);
    const ripples: Ripple[] = [];
    const ptr = { x: 0, y: 0, lx: 0, ly: 0, energy: 0, seen: false, lastRipple: -9 };
    let W = 0, H = 0, cx = 0, cy = 0, rmin = 60, span = 400, scale = 1, dpr = 1;
    let quality = 1;
    let raf = 0, last = 0, t = 0;
    let slowFrames = 0, frameCount = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stats = { frames: 0, ms: 0 };
    (window as unknown as { __sentinelWave?: typeof stats }).__sentinelWave = stats;

    const measure = () => {
      const rr = root.getBoundingClientRect();
      W = Math.max(1, rr.width); H = Math.max(1, rr.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      const ar = anchor.getBoundingClientRect();
      cx = ar.left - rr.left + ar.width / 2; cy = ar.top - rr.top + ar.height / 2;
      rmin = Math.max(48, Math.max(ar.width, ar.height) / 2 + 20);
      span = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 40 - rmin;
      scale = Math.min(1.6, Math.max(0.7, Math.min(W, H) / 420));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (time: number, interactive: boolean) => {
      ctx.clearRect(0, 0, W, H);
      const e = interactive ? ptr.energy : 0;
      const sigma = 85 * scale;
      const S = Math.round(110 * quality);
      const px = ptr.x, py = ptr.y;
      ctx.lineJoin = 'round';

      for (const rg of rings) {
        const u = (((rg.phase + (rg.speed * time) / span) % 1) + 1) % 1;
        const R = rmin + u * span;
        const env = smooth(0, 0.07, u) * (1 - smooth(0.7, 1, u));
        if (env < 0.01) continue;
        const grow = 0.3 + 0.7 * u;
        const A1 = rg.a1 * scale * grow, A2 = rg.a2 * scale * grow;
        const xs = new Float32Array(S), ys = new Float32Array(S);
        for (let i = 0; i < S; i++) {
          const th = (i / S) * 6.2832;
          const rr = R + A1 * Math.sin(rg.n1 * th + rg.w1 * time + rg.p1) + A2 * Math.sin(rg.n2 * th - rg.w2 * time + rg.p2);
          let x = cx + rr * Math.cos(th), y = cy + rr * Math.sin(th);
          if (e > 0.01) {
            const dx = x - px, dy = y - py, d2 = dx * dx + dy * dy;
            if (d2 < 9 * sigma * sigma) {
              const d = Math.sqrt(d2) + 0.001;
              const push = e * 20 * scale * Math.exp(-d2 / (2 * sigma * sigma)) * (0.55 + 0.45 * Math.sin(d * 0.085 - time * 4));
              x += (dx / d) * push; y += (dy / d) * push;
            }
          }
          xs[i] = x; ys[i] = y;
        }
        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i < S; i++) ctx.lineTo(xs[i], ys[i]);
        ctx.closePath();
        ctx.lineWidth = rg.lw;
        ctx.strokeStyle = `rgba(${MUTED},${(rg.op * env).toFixed(3)})`;
        ctx.stroke();

        if (rg.vivid) {
          const start = (((rg.vOff + rg.vSpeed * time) / 6.2832) % 1 + 1) % 1 * S;
          const len = (rg.vSpan / 6.2832) * S;
          const pieces = 6;
          ctx.lineWidth = rg.lw * 1.7;
          for (let p = 0; p < pieces; p++) {
            const i0 = Math.floor(start + (p * len) / pieces), i1 = Math.floor(start + ((p + 1) * len) / pieces) + 1;
            const a = Math.sin(((p + 0.5) / pieces) * Math.PI) * env * 0.5;
            ctx.beginPath();
            for (let i = i0; i <= i1; i++) {
              const k = ((i % S) + S) % S;
              if (i === i0) ctx.moveTo(xs[k], ys[k]); else ctx.lineTo(xs[k], ys[k]);
            }
            ctx.strokeStyle = `rgba(${VIVID},${a.toFixed(3)})`;
            ctx.stroke();
          }
        }
      }

      // sparse floating signal dots
      const nDots = Math.round(dots.length * (quality < 1 ? 0.6 : 1));
      for (let i = 0; i < nDots; i++) {
        const d = dots[i];
        const u = (((d.u0 + (d.speed * time) / span) % 1) + 1) % 1;
        const R = rmin + 14 + u * (span - 14);
        const th = d.th + d.drift * time;
        const x = cx + R * Math.cos(th), y = cy + R * Math.sin(th);
        const env = smooth(0, 0.1, u) * (1 - smooth(0.78, 1, u));
        let near = 0;
        if (e > 0.01) { const dx = x - px, dy = y - py; near = e * Math.exp(-(dx * dx + dy * dy) / (2 * 110 * 110 * scale * scale)); }
        const vivid = d.vivid ? 1 : near;
        const a = Math.min(0.95, (d.vivid ? 0.55 : 0.28) * env + near * 0.7);
        if (a < 0.02) continue;
        ctx.fillStyle = `rgba(${vivid > 0.5 ? VIVID : MUTED},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, (d.size + near * 1.1) * (scale > 1 ? 1.15 : 1), 0, 6.2832);
        ctx.fill();
      }

      // touch ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        const age = time - rp.t0;
        if (age > 1.5) { ripples.splice(i, 1); continue; }
        const k = 1 - age / 1.5;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 6 + age * 110 * scale, 0, 6.2832);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = `rgba(${VIVID},${(0.3 * k * k).toFixed(3)})`;
        ctx.stroke();
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      if (last && now - last < 14) return; // cap near 60fps on high-refresh screens
      last = now; t += dt;
      ptr.energy *= Math.exp(-dt / 0.9);
      const t0 = performance.now();
      draw(t, true);
      const cost = performance.now() - t0;
      stats.frames++; stats.ms += cost;
      frameCount++;
      if (dt > 0.026) slowFrames++;
      if (frameCount === 45) {
        if (slowFrames > 25 && quality > 0.6) quality = 0.6; // low-end device: fewer samples and dots
        frameCount = 0; slowFrames = 0;
      }
    };

    const onMove = (ev: PointerEvent) => {
      const rr = root.getBoundingClientRect();
      const x = ev.clientX - rr.left, y = ev.clientY - rr.top;
      if (ptr.seen) ptr.energy = Math.min(1, ptr.energy + Math.hypot(x - ptr.lx, y - ptr.ly) / 170);
      else ptr.energy = Math.min(1, ptr.energy + 0.25);
      ptr.x = ptr.lx = x; ptr.y = ptr.ly = y; ptr.seen = true;
      if (ptr.energy > 0.2 && t - ptr.lastRipple > 0.32 && ripples.length < 4) { ripples.push({ x, y, t0: t }); ptr.lastRipple = t; }
    };
    const onDown = (ev: PointerEvent) => {
      const rr = root.getBoundingClientRect();
      const x = ev.clientX - rr.left, y = ev.clientY - rr.top;
      ptr.x = ptr.lx = x; ptr.y = ptr.ly = y; ptr.seen = true; ptr.energy = Math.min(1, ptr.energy + 0.5);
      if (ripples.length < 4) { ripples.push({ x, y, t0: t }); ptr.lastRipple = t; }
    };
    const onLeave = () => { ptr.seen = false; };

    const start = () => {
      cancelAnimationFrame(raf); last = 0;
      measure();
      if (motionReduced()) { draw(7, false); return; }
      raf = requestAnimationFrame(frame);
    };
    const ro = new ResizeObserver(() => { measure(); if (motionReduced()) draw(7, false); });
    ro.observe(root); ro.observe(anchor);
    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerdown', onDown, { passive: true });
    root.addEventListener('pointerleave', onLeave, { passive: true });
    reduce.addEventListener('change', start);
    start();
    // fonts change the logo block height, so measure again once they are ready
    void document.fonts?.ready.then(measure);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      root.removeEventListener('pointermove', onMove); root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointerleave', onLeave); reduce.removeEventListener('change', start);
    };
  }, [rootRef, canvasRef, anchorRef]);
}
