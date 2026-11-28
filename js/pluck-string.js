/**
 * <pluck-string> — a plucked string you can play with.
 *
 * A 1D finite-difference wave equation (leapfrog, fixed ends) with two kinds
 * of loss: uniform air drag (gamma) and Kelvin-Voigt internal friction (beta),
 * which damps high modes faster, like a real string. The numbers in the
 * annotation are computed from the same constants the simulation uses.
 *
 * Attributes:
 *   label     accessible name (default "Pluck the string"); aria-label also works
 *   height    CSS px height of the drawing area (default 120)
 *
 * Methods:
 *   pluck(x = random 0.15..0.85, amount = 0.6)   x and amount in 0..1
 *
 * Light-DOM children are the no-JS fallback; they are not slotted, so they
 * disappear once the element upgrades.
 */

const N = 121;                 // grid points (N - 1 segments), ends fixed
const M = N - 1;
const R2 = 0.81;               // (c dt / dx)^2, Courant number 0.9
const GAMMA = 0.0042;          // uniform loss per step
const BETA = 0.012;            // Kelvin-Voigt loss (scales with mode curvature)
const STEPS_PER_SEC = 480;     // sim clock, independent of display refresh
const MODES = 8;               // modes tracked for the "dominant mode" readout
const HISTORY = 7;             // afterimage frames
const PAD = 8;                 // CSS px inset of the fixed ends

// Honest derived constants for the annotation.
const LAMBDA1 = 4 * Math.sin(Math.PI / (2 * M)) ** 2;           // |eigenvalue| of mode 1
const THETA1 = Math.acos(1 - (R2 * LAMBDA1) / 2);               // phase per step, mode 1
const F1 = (THETA1 / (2 * Math.PI)) * STEPS_PER_SEC;            // Hz in sim time
const ZETA1 = (GAMMA + BETA * LAMBDA1) / 2 / THETA1;            // damping ratio, mode 1

// Mode shapes sin(n pi i / M) for the modal projection.
const SIN = Array.from({ length: MODES }, (_, k) => {
  const row = new Float32Array(N);
  for (let i = 0; i < N; i++) row[i] = Math.sin(((k + 1) * Math.PI * i) / M);
  return row;
});
const THETA = Array.from({ length: MODES }, (_, k) => {
  const lam = 4 * Math.sin(((k + 1) * Math.PI) / (2 * M)) ** 2;
  return Math.acos(1 - (R2 * lam) / 2);
});

const fmt = (v, d) => v.toFixed(d);

/** Parse a computed colour ("rgb(...)", "rgba(...)" or "color(srgb ...)") into [r, g, b, a]. */
function parseRGB(str, withAlpha = false) {
  if (!str) return null;
  let m = str.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?/);
  let r, g, b, a = 1;
  if (m) { r = +m[1]; g = +m[2]; b = +m[3]; if (m[4]) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]; }
  else {
    m = str.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?/);
    if (!m) return null;
    r = m[1] * 255; g = m[2] * 255; b = m[3] * 255; if (m[4]) a = +m[4];
  }
  return withAlpha ? [r, g, b, a] : [r, g, b];
}
const lum = (c) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a, b, t) => a.map((v, i) => v * t + b[i] * (1 - t));

// 'demo-complete' fires once per page load, on the first real pluck (pointer strum/drag or keyboard).
// Programmatic pluck() calls never count.
let completed = false;

class PluckString extends HTMLElement {
  static get observedAttributes() { return ['label', 'aria-label', 'height']; }

  constructor() {
    super();
    this.y = new Float32Array(N);       // displacement, CSS px (down = +)
    this.yp = new Float32Array(N);      // previous step
    this.yn = new Float32Array(N);      // scratch
    this.hist = [];
    this.histTick = 0;
    this.raf = 0;
    this.last = 0;
    this.acc = 0;
    this.visible = true;
    this.drag = null;                   // {id, x, y}
    this.hover = null;                  // last pointer sample {x, y, t, s}
    this.lastPluck = 0;
    this.ease = null;                   // reduced-motion return {from, t0}
    this.textTick = 0;
    this.w = 0; this.h = 120; this.dpr = 1;
    this.colors = { line: '#5F5F5C', accent: '#FF5B26', note: '#5F5F5C' };

    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { display: block; position: relative; height: 120px; touch-action: pan-y;
          cursor: grab; outline: none; -webkit-tap-highlight-color: transparent; user-select: none; }
        :host([data-dragging]) { cursor: grabbing; }
        :host(:focus-visible) { outline: 2px solid var(--accent, #FF5B26); outline-offset: 4px; border-radius: 12px; }
        canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
        .note { position: absolute; right: ${PAD}px; bottom: 0; margin: 0; pointer-events: none;
          font: 400 11px/1.2 var(--font-mono, "Geist Mono", ui-monospace, monospace);
          letter-spacing: .04em; color: var(--text-2, var(--muted, #5F5F5C)); white-space: nowrap;
          font-variant-numeric: tabular-nums; }
        .probe { position: absolute; width: 0; height: 0; overflow: hidden; visibility: hidden; }
        .probe .l { color: var(--text-2, var(--muted, #5F5F5C)); }
        .probe .a { color: var(--accent, #FF5B26); }
        @media (max-width: 420px) { .note { font-size: 10px; letter-spacing: 0; } }
      </style>
      <canvas part="canvas"></canvas>
      <p class="note" part="note" aria-hidden="true"></p>
      <span class="probe" aria-hidden="true"><i class="l"></i><i class="a"></i></span>`;
    this.canvas = root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.note = root.querySelector('.note');
    this.probeLine = root.querySelector('.probe .l');
    this.probeAccent = root.querySelector('.probe .a');

    this.onMove = this.onMove.bind(this);
    this.onDown = this.onDown.bind(this);
    this.onUp = this.onUp.bind(this);
    this.onLeave = () => { this.hover = null; };
    this.onKey = this.onKey.bind(this);
    this.frame = this.frame.bind(this);
    this.readColors = this.readColors.bind(this);
    this.onMotionPref = () => { this.reduced = this.mqMotion.matches; this.rest(); };
  }

  connectedCallback() {
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    this.setAttribute('role', 'button');
    this.syncAttrs();

    this.mqMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.mqDark = matchMedia('(prefers-color-scheme: dark)');
    this.reduced = this.mqMotion.matches;
    this.mqMotion.addEventListener('change', this.onMotionPref);
    this.mqDark.addEventListener('change', this.readColors);
    this.mo = new MutationObserver(this.readColors);
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    if (document.body) this.mo.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    // Theme switches that animate colour settle after a transition; re-read once it ends.
    this.onTrans = (e) => {
      if (this._rc || !/color|background/.test(e.propertyName || '')) return;
      this._rc = requestAnimationFrame(() => { this._rc = 0; this.readColors(); });
    };
    document.addEventListener('transitionend', this.onTrans, true);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this);
    this.io = new IntersectionObserver((entries) => {
      this.visible = entries[entries.length - 1].isIntersecting;
      if (this.visible) this.wake(); else this.sleep();
    });
    this.io.observe(this);

    this.addEventListener('pointermove', this.onMove);
    this.addEventListener('pointerdown', this.onDown);
    this.addEventListener('pointerup', this.onUp);
    this.addEventListener('pointercancel', this.onUp);
    this.addEventListener('lostpointercapture', this.onUp);
    this.addEventListener('pointerleave', this.onLeave);
    this.addEventListener('keydown', this.onKey);

    this.readColors();
    this.resize();
  }

  disconnectedCallback() {
    this.sleep();
    this.ro?.disconnect(); this.io?.disconnect(); this.mo?.disconnect();
    document.removeEventListener('transitionend', this.onTrans, true);
    this.mqMotion?.removeEventListener('change', this.onMotionPref);
    this.mqDark?.removeEventListener('change', this.readColors);
    this.removeEventListener('pointermove', this.onMove);
    this.removeEventListener('pointerdown', this.onDown);
    this.removeEventListener('pointerup', this.onUp);
    this.removeEventListener('pointercancel', this.onUp);
    this.removeEventListener('lostpointercapture', this.onUp);
    this.removeEventListener('pointerleave', this.onLeave);
    this.removeEventListener('keydown', this.onKey);
  }

  attributeChangedCallback() { if (this.isConnected) { this.syncAttrs(); this.resize(); } }

  syncAttrs() {
    const label = this.getAttribute('label');
    if (label && this.getAttribute('aria-label') !== label) this.setAttribute('aria-label', label);
    else if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Pluck the string');
    const h = parseFloat(this.getAttribute('height'));
    this.style.height = h > 40 ? `${h}px` : '';
  }

  /**
   * Colours come from this element's own computed context (not :root), so the
   * string reads correctly inside an inverted block. The line uses --text-2; if
   * that token was not redefined for an inverted block and contrast against the
   * actual backdrop is too low, it falls back to the inherited text colour at 70%.
   */
  readColors() {
    const bg = this.backdrop();
    const fg = parseRGB(getComputedStyle(this).color) || [10, 10, 10];
    let line = parseRGB(getComputedStyle(this.probeLine).color) || [95, 95, 92];
    let accent = parseRGB(getComputedStyle(this.probeAccent).color) || [255, 91, 38];
    if (contrast(line, bg) < 3) line = mix(fg, bg, 0.7);
    if (contrast(accent, bg) < 2) accent = mix(fg, bg, 0.5);
    const css = (c) => `rgb(${c.map(Math.round).join(',')})`;
    this.colors = { line: css(line), accent: css(accent), note: css(line) };
    this.note.style.color = this.colors.note;
    this.draw();
  }

  /** First opaque background behind this element, crossing shadow roots. */
  backdrop() {
    let n = this;
    while (n) {
      if (n.nodeType === 1) {
        const c = parseRGB(getComputedStyle(n).backgroundColor, true);
        if (c && c[3] > 0.5) return c.slice(0, 3);
      }
      n = n.parentNode || n.host;
    }
    return matchMedia('(prefers-color-scheme: dark)').matches ? [11, 11, 12] : [250, 250, 249];
  }

  resize() {
    const r = this.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.w = r.width; this.h = r.height; this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.draw();
    this.updateNote(true);
  }

  // ---- geometry helpers -------------------------------------------------
  get cy() { return Math.round(this.h / 2) + 0.5; }
  get maxAmp() { return Math.max(8, this.h / 2 - 16); }
  span() { return Math.max(1, this.w - 2 * PAD); }
  toU(px) { return Math.min(1, Math.max(0, (px - PAD) / this.span())); }
  dispAt(u) {
    const f = u * M, i = Math.min(M - 1, Math.floor(f)), t = f - i;
    return this.y[i] * (1 - t) + this.y[i + 1] * t;
  }
  local(e) { const r = this.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  /** Triangle with apex `a` (CSS px) at u, zero at both fixed ends. */
  tri(u, a, out) {
    const k = Math.min(M - 1, Math.max(1, Math.round(u * M)));
    for (let i = 0; i < N; i++) out[i] = i <= k ? (a * i) / k : (a * (M - i)) / (M - k);
    return out;
  }

  // ---- interaction ------------------------------------------------------
  /** Pluck at u (0..1) with amount (0..1 of max amplitude), signed by dir. */
  pluck(u = 0.15 + Math.random() * 0.7, amount = 0.6, dir = Math.random() < 0.5 ? -1 : 1) {
    const a = dir * Math.min(1, Math.max(0, amount)) * this.maxAmp;
    const t = this.tri(u, a, this.yn);
    if (this.reduced) {
      // One static displaced shape, then an ease back to rest. No oscillation.
      this.y.set(t); this.yp.set(t);
      this.ease = { from: Float32Array.from(t), t0: performance.now() };
    } else {
      // Displacement release: the finger lets go of a triangle (zero velocity).
      for (let i = 0; i < N; i++) { this.y[i] += t[i]; this.yp[i] += t[i]; }
      this.clamp();
    }
    this.lastPluck = performance.now();
    this.wake();
  }

  userPlucked(e) {
    if (completed || (e && !e.isTrusted)) return;
    completed = true;
    this.dispatchEvent(new CustomEvent('demo-complete', { bubbles: true, composed: true, detail: { id: 'pluck-string', label: 'Plucked the string' } }));
  }

  clamp() {
    const m = this.maxAmp;
    for (let i = 0; i < N; i++) {
      if (this.y[i] > m) this.y[i] = m; else if (this.y[i] < -m) this.y[i] = -m;
      if (this.yp[i] > m) this.yp[i] = m; else if (this.yp[i] < -m) this.yp[i] = -m;
    }
  }

  onMove(e) {
    const p = this.local(e), t = e.timeStamp || performance.now();
    if (this.drag && e.pointerId === this.drag.id) {
      this.drag.x = p.x; this.drag.y = p.y;
      // The string slips off the finger if pulled too far: a game-feel snap.
      if (Math.abs(p.y - this.cy) > this.maxAmp * 1.25) this.release();
      this.wake();
      return;
    }
    if (this.drag) return;
    const s = p.y - (this.cy + this.dispAt(this.toU(p.x)));
    const prev = this.hover;
    this.hover = { x: p.x, y: p.y, t, s };
    if (!prev || prev.s === 0 || Math.sign(prev.s) === Math.sign(s)) return;
    const dt = Math.max(1, t - prev.t);
    const vy = (p.y - prev.y) / dt;                    // px per ms
    const speed = Math.hypot(p.x - prev.x, p.y - prev.y) / dt;
    if (Math.abs(vy) < 0.12 || t - this.lastPluck < 40) return;
    const f = Math.abs(prev.s) / (Math.abs(prev.s) + Math.abs(s));
    const xc = prev.x + (p.x - prev.x) * f;
    const u = this.toU(xc);
    if (u < 0.02 || u > 0.98) return;
    const amount = Math.min(0.55, 0.04 + Math.abs(vy) * 0.22 + speed * 0.03);
    this.pluck(u, amount, Math.sign(vy));
    this.userPlucked(e);
  }

  onDown(e) {
    if (e.button !== 0) return;
    const p = this.local(e);
    const off = Math.abs(p.y - (this.cy + this.dispAt(this.toU(p.x))));
    if (off > Math.max(28, this.h * 0.3)) return;
    this.drag = { id: e.pointerId, x: p.x, y: p.y, trusted: e.isTrusted };
    try { this.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ }
    this.toggleAttribute('data-dragging', true);
    this.ease = null;
    this.wake();
  }

  onUp(e) { if (this.drag && e.pointerId === this.drag.id) this.release(); }

  release() {
    if (!this.drag) return;
    const { trusted } = this.drag;
    this.drag = null;
    this.removeAttribute('data-dragging');
    this.yp.set(this.y);   // let go from rest: classic plucked-string initial condition
    this.lastPluck = performance.now();
    if (this.reduced) this.ease = { from: Float32Array.from(this.y), t0: performance.now() };
    this.wake();
    if (trusted) this.userPlucked();
  }

  onKey(e) {
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'Spacebar') {
      e.preventDefault();
      if (!e.repeat) { this.pluck(); this.userPlucked(e); }
    }
  }

  // ---- simulation -------------------------------------------------------
  step() {
    const y = this.y, yp = this.yp, yn = this.yn;
    for (let i = 1; i < M; i++) {
      const lap = y[i + 1] - 2 * y[i] + y[i - 1];
      const lapP = yp[i + 1] - 2 * yp[i] + yp[i - 1];
      yn[i] = 2 * y[i] - yp[i] + R2 * lap - GAMMA * (y[i] - yp[i]) + BETA * (lap - lapP);
    }
    yn[0] = 0; yn[M] = 0;
    this.yp = y; this.y = yn; this.yn = yp;
  }

  holdDrag() {
    const d = this.drag;
    const a = Math.max(-this.maxAmp, Math.min(this.maxAmp, d.y - this.cy));
    const t = this.tri(this.toU(d.x), a, this.yn);
    for (let i = 0; i < N; i++) { this.y[i] += (t[i] - this.y[i]) * 0.45; }
    this.yp.set(this.y);
  }

  stats() {
    let maxAbs = 0, maxVel = 0;
    for (let i = 0; i < N; i++) {
      const a = Math.abs(this.y[i]); if (a > maxAbs) maxAbs = a;
      const v = Math.abs(this.y[i] - this.yp[i]); if (v > maxVel) maxVel = v;
    }
    return { maxAbs, maxVel };
  }

  /** Dominant normal mode by modal energy (amplitude^2 * w^2 + velocity^2). */
  dominantMode() {
    let best = 0, bestE = 0;
    for (let k = 0; k < MODES; k++) {
      const s = SIN[k];
      let a = 0, ap = 0;
      for (let i = 1; i < M; i++) { a += this.y[i] * s[i]; ap += this.yp[i] * s[i]; }
      const th = THETA[k];
      const E = (a * th) ** 2 + (a - ap) ** 2;
      if (E > bestE) { bestE = E; best = k + 1; }
    }
    return best;
  }

  wake() {
    if (this.raf || !this.visible) return;
    this.last = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  sleep() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }

  rest() {
    this.y.fill(0); this.yp.fill(0); this.hist = []; this.ease = null;
    this.sleep(); this.draw(); this.updateNote(true);
  }

  frame(now) {
    this.raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;

    if (this.drag) {
      this.holdDrag();
    } else if (this.reduced) {
      if (this.ease) {
        const p = Math.min(1, (now - this.ease.t0 - 350) / 450);   // hold, then ease
        if (p >= 1) { this.rest(); return; }
        const k = p <= 0 ? 1 : 1 - p * p * (3 - 2 * p);
        for (let i = 0; i < N; i++) this.y[i] = this.ease.from[i] * k;
        this.yp.set(this.y);
      }
    } else {
      this.acc += dt * STEPS_PER_SEC;
      let n = Math.floor(this.acc);
      this.acc -= n;
      while (n-- > 0) this.step();
    }

    const { maxAbs, maxVel } = this.stats();
    const ringing = !this.drag && !this.reduced;
    if (ringing && (++this.histTick % 2 === 0)) {
      this.hist.unshift(Float32Array.from(this.y));
      if (this.hist.length > HISTORY) this.hist.pop();
    }
    if (!ringing) this.hist = [];

    if (!this.drag && !this.ease && maxAbs < 0.25 && maxVel < 0.02) { this.rest(); return; }

    this.draw(maxAbs);
    if (++this.textTick % 6 === 0) this.updateNote(false, maxAbs);
    if (this.visible) this.raf = requestAnimationFrame(this.frame);
  }

  // ---- rendering --------------------------------------------------------
  path(ctx, arr) {
    const sx = this.span() / M, cy = this.cy;
    ctx.beginPath();
    ctx.moveTo(PAD, cy + arr[0]);
    for (let i = 1; i < N; i++) ctx.lineTo(PAD + i * sx, cy + arr[i]);
  }

  draw(maxAbs = 0) {
    const ctx = this.ctx, d = this.dpr;
    if (!ctx || !this.w) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // Long-exposure afterimage, only while ringing.
    if (this.hist.length && maxAbs > 0.3) {
      const strength = Math.min(1, maxAbs / 10);
      ctx.strokeStyle = this.colors.accent;
      ctx.lineWidth = 1;
      for (let k = this.hist.length - 1; k >= 0; k--) {
        ctx.globalAlpha = 0.22 * strength * (1 - k / this.hist.length);
        this.path(ctx, this.hist[k]);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // End pegs: two short ticks where the string is clamped.
    const cy = this.cy;
    ctx.strokeStyle = this.colors.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, cy - 5); ctx.lineTo(PAD, cy + 5);
    ctx.moveTo(this.w - PAD, cy - 5); ctx.lineTo(this.w - PAD, cy + 5);
    ctx.stroke();

    ctx.lineWidth = 1.5;
    this.path(ctx, this.y);
    ctx.stroke();
  }

  updateNote(force, maxAbs = 0) {
    const base = `f₁ ≈ ${fmt(F1, 2)} Hz · ζ₁ ${fmt(ZETA1 * 100, 1)}%`;
    let tail;
    if (this.drag) tail = `held · ${fmt(maxAbs, 0)} px`;
    else if (this.reduced) tail = maxAbs > 0.04 ? `${fmt(maxAbs, 0)} px · still` : 'reduced motion';
    else if (maxAbs > 0.04) tail = `n=${this.dominantMode()} · ${fmt(maxAbs, 1)} px`;
    else tail = 'at rest';
    const text = `${base} · ${tail}`;
    if (force || this.note.textContent !== text) this.note.textContent = text;
  }
}

if (!customElements.get('pluck-string')) customElements.define('pluck-string', PluckString);

export { PluckString };
