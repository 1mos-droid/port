// <door-code-demo>: a playable model of Bambɔ's visit check-in.
// Facts it illustrates (from the project copy): HMAC-signed 6-digit door code
// plus GPS; failed attempts counted on the server; 15-minute lockout.
// The demo runs entirely in the browser, locks after 3 tries, and locks for 15 s.

const DEMO_TRIES = 3;
const DEMO_LOCK_SECONDS = 15;
const LEN = 6;

/* ---------- attract mode (same machinery as vm-desk.js; kept per file so each component stands alone) ----------
 * An arcade-style self-playing demo. Runs only while the element has [attract], is >=40% in view, the page is
 * visible, motion is allowed and nobody has touched it yet. The first real interaction ends it for good.
 * The timeline is a plain async function; every wait rejects the moment the AbortController fires. */
// Scrolling past (wheel, touch drag) must not end attract mode; a touch takes over on tap (click).
const ATTRACT_EVENTS = ['pointerdown', 'keydown', 'focusin', 'click'];
const ATTRACT_NOTE = 'Demo plays automatically until you interact.';
const stopped = () => new DOMException('Attract mode stopped', 'AbortError');
const why = (signal) => signal.reason || stopped();
const check = (signal) => { if (signal.aborted) throw why(signal); };
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(why(signal));
    const onAbort = () => { clearTimeout(t); reject(why(signal)); };
    const t = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
function settle(anim, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => { anim.cancel(); reject(why(signal)); };
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    const done = () => { signal.removeEventListener('abort', onAbort); if (signal.aborted) reject(why(signal)); else resolve(); };
    anim.finished.then(done, done);
  });
}
const ATTRACT_CSS = `
.ac-badge {
  display: inline-flex; align-items: center; gap: 7px; flex: none;
  height: 22px; padding: 0 10px 0 8px; border-radius: 999px;
  background: var(--surface-2, #E8E8E5); color: var(--text, #0A0A0A);
  font: 500 11px/1 var(--font-mono, "Geist Mono", ui-monospace, monospace); letter-spacing: .02em; white-space: nowrap;
}
.ac-badge[hidden] { display: none; }
.ac-badge i { width: 6px; height: 6px; border-radius: 50%; background: var(--accent, #FF5B26); animation: ac-pulse 1.6s ease-in-out infinite; }
@keyframes ac-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .35; transform: scale(.7); } }
.ac-cursor {
  position: absolute; left: 0; top: 0; z-index: 9500; width: 0; height: 0;
  pointer-events: none; opacity: 0; transition: opacity .25s ease; will-change: transform;
}
.ac-cursor:not(.on) { transition: none; }
.ac-cursor.on { opacity: 1; }
.ac-cursor svg {
  position: absolute; left: -2px; top: -1.5px; width: 16px; height: 20px; display: block; overflow: visible;
  fill: var(--ac-fill); stroke: var(--ac-stroke); stroke-width: 1.3; stroke-linejoin: round;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, .22)); transform-origin: 2px 1.5px;
}
.ac-cursor .ring {
  position: absolute; left: -13px; top: -13px; width: 26px; height: 26px; border-radius: 50%;
  border: 1.5px solid var(--ac-ring); opacity: 0;
}`;
class Attract {
  constructor(host, { layer, run, begin, end }) {
    Object.assign(this, { host, layer, run, begin, end });
    this.done = false;      // a real interaction happened: never auto-play again
    this.inView = false;
    this.ac = null;         // AbortController of the running timeline, if any
    this.io = null;
    this.cursor = null;
    this.pos = { x: 0, y: 0 };
    this.mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.update = this.update.bind(this);
    this.onInteract = this.onInteract.bind(this);
  }
  get running() { return !!this.ac; }
  connect() {
    if (this.io || typeof IntersectionObserver !== 'function') return;
    ATTRACT_EVENTS.forEach((t) => this.host.addEventListener(t, this.onInteract, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', this.update);
    this.mq?.addEventListener?.('change', this.update);
    this.io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      this.inView = e.isIntersecting && e.intersectionRatio >= 0.399;
      this.update();
    }, { threshold: [0, 0.4, 0.7, 1] });
    this.io.observe(this.host);
  }
  disconnect() {
    ATTRACT_EVENTS.forEach((t) => this.host.removeEventListener(t, this.onInteract, { capture: true }));
    document.removeEventListener('visibilitychange', this.update);
    this.mq?.removeEventListener?.('change', this.update);
    this.io?.disconnect();
    this.io = null;
    this.inView = false;
    this.stop();
  }
  get eligible() {
    return !this.done && this.host.isConnected && this.host.hasAttribute('attract') && this.inView
      && !document.hidden && !(this.mq && this.mq.matches);
  }
  // pausing is stop + clean reset; resuming starts again from the top of the loop
  update() { if (this.eligible) this.start(); else this.stop(); }
  onInteract(e) {
    if (this.done || !e.isTrusted) return;
    if (e.type === 'pointerdown' && e.pointerType === 'touch') return;
    this.done = true;
    this.stop();
  }
  start() {
    if (this.ac) return;
    const ac = (this.ac = new AbortController());
    this.showCursor();
    this.begin();
    Promise.resolve().then(() => this.run(ac.signal)).catch((err) => {
      if (ac.signal.aborted || this.ac !== ac) return;
      console.error(err);
      this.done = true;
      this.stop();
    });
  }
  stop() {
    const ac = this.ac;
    if (!ac) return;
    this.ac = null;
    ac.abort(stopped());
    this.hideCursor();
    this.end();
  }
  showCursor() {
    const L = this.layer();
    if (!this.cursor) {
      const c = document.createElement('div');
      c.className = 'ac-cursor';
      c.setAttribute('aria-hidden', 'true');
      c.innerHTML = '<span class="ring"></span><svg viewBox="0 0 16 20"><path d="M2 1.5v14.2l3.7-3.5 2.6 5.9 2.4-1.1-2.6-5.8h5.2z"/></svg>';
      this.cursor = c;
    }
    if (this.cursor.parentNode !== L) L.appendChild(this.cursor);
    this.pos = { x: Math.round(L.clientWidth * 0.86), y: Math.round(L.clientHeight * 0.9) };
    this.cursor.style.transform = `translate(${this.pos.x}px,${this.pos.y}px)`;
    void this.cursor.offsetWidth;
    this.cursor.classList.add('on');
  }
  hideCursor() {
    if (!this.cursor) return;
    this.cursor.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    this.cursor.classList.remove('on');
  }
  // ease the fake pointer onto a control (fx/fy: where on its box, 0..1)
  async glide(target, signal, fx = 0.5, fy = 0.55) {
    check(signal);
    const c = this.cursor;
    const lr = this.layer().getBoundingClientRect();
    const r = target.getBoundingClientRect();
    const x = Math.round(r.left - lr.left + r.width * fx);
    const y = Math.round(r.top - lr.top + r.height * fy);
    const { x: x0, y: y0 } = this.pos;
    this.pos = { x, y };
    c.style.transform = `translate(${x}px,${y}px)`;
    const d = Math.hypot(x - x0, y - y0);
    if (d < 1 || !c.animate) return;
    const anim = c.animate(
      [{ transform: `translate(${x0}px,${y0}px)` }, { transform: `translate(${x}px,${y}px)` }],
      { duration: Math.round(Math.min(720, 260 + d * 0.8)), easing: 'cubic-bezier(.5,0,.15,1)' }
    );
    await settle(anim, signal);
  }
  // a click: the arrow dips, a ring ripples out, the control shows its pressed state
  async tap(signal, el) {
    check(signal);
    const c = this.cursor;
    if (c.animate) {
      c.lastChild.animate([{ transform: 'scale(1)' }, { transform: 'scale(.82)', offset: 0.4 }, { transform: 'scale(1)' }],
        { duration: 220, easing: 'ease-out' });
      c.firstChild.animate([{ transform: 'scale(.3)', opacity: 0.5 }, { transform: 'scale(1.35)', opacity: 0 }],
        { duration: 420, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
    el?.classList.add('ac-press');
    try { await sleep(130, signal); } finally { el?.classList.remove('ac-press'); }
  }
}

// completion events fire once per page load, and only for real user actions
let completed = false;
function complete(el) {
  if (completed) return;
  completed = true;
  el.dispatchEvent(new CustomEvent('demo-complete', { bubbles: true, composed: true, detail: { id: 'door-code', label: 'Checked in' } }));
}

const css = `
:host {
  --_bg: var(--bg, var(--paper, #FAFAF9));
  --_surface: var(--surface, var(--sheet-bg, #F1F1EF));
  --_surface-2: var(--surface-2, #E8E8E5);
  --_text: var(--text, var(--ink, #0A0A0A));
  --_text-2: var(--text-2, var(--muted, #5F5F5C));
  --_line: var(--line, var(--rule, #E4E4E1));
  --_accent: var(--accent, #FF5B26);
  --_accent-text: var(--accent-text, #C8401A);
  --_sans: var(--font-sans, var(--font-body, "Geist", ui-sans-serif, system-ui, sans-serif));
  --_mono: var(--font-mono, "Geist Mono", ui-monospace, monospace);
  --_spring: cubic-bezier(.34, 1.56, .64, 1);
  /* success green, pulled toward the text colour so it holds contrast in both themes */
  --_ok: var(--ok, color-mix(in srgb, #16A34A 78%, var(--_text)));
  --_err: var(--danger, var(--_accent-text));
  display: block;
  max-width: 600px;
  container-type: inline-size;
  color: var(--_text);
  font-family: var(--_sans);
  font-size: 15px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
.wrap {
  position: relative;
  background: var(--_surface);
  border-radius: var(--radius, 20px);
  padding: 20px;
}
.head {
  display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
  margin-bottom: 18px;
}
.head .title { font-size: 14px; font-weight: 500; color: var(--_text-2); }
.chip {
  font: 500 11px/1 var(--_mono); letter-spacing: .04em; text-transform: uppercase;
  color: var(--_text-2); background: var(--_bg);
  padding: 6px 10px; border-radius: 999px;
}
.grid { display: grid; grid-template-columns: minmax(0, 1fr) 176px; gap: 20px; align-items: start; }
@container (max-width: 480px) {
  .wrap { padding: 16px; }
  .grid { grid-template-columns: 1fr; gap: 16px; }
  .fridge { order: -1; }
}
@container (max-width: 340px) {
  .cells { gap: 4px !important; }
}
.panel { position: relative; min-width: 0; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
legend {
  padding: 0; margin-bottom: 10px;
  font-size: 17px; font-weight: 500; letter-spacing: -0.01em; color: var(--_text);
}
.entry { position: relative; }
.cells { display: flex; gap: 8px; transition: opacity 200ms ease; }
.cells input {
  flex: 1 1 0; min-width: 0; width: 44px; max-width: 56px; height: 56px;
  text-align: center;
  font: 500 22px var(--_mono);
  font-variant-numeric: tabular-nums;
  color: var(--_text);
  background: var(--_surface-2);
  border: 1px solid transparent;
  border-radius: 12px;
  caret-color: var(--_accent);
  outline: none;
  -moz-appearance: textfield;
  transition: border-color 120ms, box-shadow 160ms, background-color 120ms;
}
.cells input:hover:not(:disabled) { border-color: color-mix(in srgb, var(--_text) 18%, transparent); }
.cells input:focus-visible, .cells input:focus {
  border-color: var(--_accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--_accent) 28%, transparent);
  background: var(--_bg);
}
.cells input::selection { background: color-mix(in srgb, var(--_accent) 35%, transparent); color: var(--_text); }
.cells input:disabled { opacity: .5; cursor: not-allowed; }
.cells.bad input { border-color: var(--_err); color: var(--_err); }
.cells.settle input:disabled { opacity: 1; }
.cells.ok input, .cells.ok input:disabled, .cells input.flipped {
  opacity: 1; color: var(--_text); border-color: var(--_ok);
  background: color-mix(in srgb, var(--_ok) 16%, var(--_surface-2));
}
.entry.done .cells { opacity: .3; }
.cells.flash input { animation: flash 560ms calc(var(--i, 0) * 18ms) ease-out both; }
@keyframes flash {
  0% { background-color: color-mix(in srgb, var(--_err) 34%, var(--_surface-2)); }
  100% { background-color: var(--_surface-2); }
}
.cells.shake { animation: shake 320ms cubic-bezier(.36,.07,.19,.97); }
@keyframes shake {
  0%,100% { transform: translateX(0); }
  20% { transform: translateX(-6px); } 40% { transform: translateX(5px); }
  60% { transform: translateX(-3px); } 80% { transform: translateX(2px); }
}
.gps {
  display: flex; align-items: center; gap: 4px 8px; flex-wrap: wrap;
  margin: 14px 0 0; font-size: 13px; color: var(--_text-2);
}
.gps .k { font: 500 11px var(--_mono); letter-spacing: .04em; text-transform: uppercase; }
.gps .state { color: var(--_text); }
.gps .state.off { color: var(--_accent-text); }
button {
  min-height: 44px; min-width: 44px; padding: 0 20px;
  font: 500 14px/1 var(--_sans); color: var(--_text);
  background: transparent;
  border: 1px solid color-mix(in srgb, var(--_text) 22%, transparent);
  border-radius: 999px;
  cursor: pointer;
  transition: transform 120ms var(--_spring), background-color 120ms, color 120ms, border-color 120ms;
}
button:hover:not(:disabled) { border-color: var(--_text); }
button:active:not(:disabled) { transform: scale(.97); }
button:focus-visible { outline: 2px solid var(--_accent); outline-offset: 3px; }
button:disabled { opacity: .4; cursor: not-allowed; }
.link-btn {
  min-height: 32px; padding: 0 2px; border: 0; border-radius: 6px;
  font-size: 13px; color: var(--_text);
  text-decoration: underline; text-underline-offset: 3px;
  text-decoration-color: color-mix(in srgb, var(--_text) 35%, transparent);
}
.link-btn::after { content: ""; position: absolute; inset: -6px 0; }
.link-btn { position: relative; }
.link-btn:hover:not(:disabled) { text-decoration-color: var(--_accent); }
.actions { display: flex; gap: 8px; margin-top: 18px; flex-wrap: wrap; }
.primary { background: var(--_text); color: var(--_bg); border-color: var(--_text); }
.primary:hover:not(:disabled) { background: color-mix(in srgb, var(--_text) 86%, var(--_bg)); }
.pips-row { display: flex; align-items: center; gap: 10px; margin-top: 16px; flex-wrap: wrap; }
.pips { display: flex; gap: 4px; }
.pip {
  width: 18px; height: 6px; border-radius: 999px; background: var(--_surface-2);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_text) 12%, transparent);
  transition: background-color 200ms, box-shadow 200ms;
}
.pip.on { background: var(--_accent); box-shadow: none; }
.pips-label { font-size: 12px; color: var(--_text-2); }
.msg { min-height: 3em; margin: 12px 0 0; font-size: 14px; line-height: 1.5; color: var(--_text-2); }
.msg strong { font-weight: 600; color: var(--_text); }
.msg.err strong { color: var(--_accent-text); }
.lock {
  display: flex; align-items: center; gap: 14px;
  margin-top: 12px; padding: 12px 14px;
  background: var(--_bg); border-radius: 14px;
  font-size: 13px; line-height: 1.4; color: var(--_text-2);
}
.lock[hidden] { display: none; }
.lock strong { color: var(--_text); font-weight: 600; }
.lock .t { font-family: var(--_mono); font-variant-numeric: tabular-nums; color: var(--_text); }
.ring { position: relative; flex: none; width: 44px; height: 44px; }
.ring svg { width: 44px; height: 44px; transform: rotate(-90deg); display: block; }
.ring circle { fill: none; stroke-width: 3.5; }
.ring .track { stroke: var(--_surface-2); }
.ring .prog { stroke: var(--_accent); stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 0; }
.lock .t { display: inline-block; min-width: 3ch; }
.ring b {
  position: absolute; inset: 0; display: grid; place-items: center;
  font: 500 13px var(--_mono); font-variant-numeric: tabular-nums; color: var(--_text);
}
.stamp {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  pointer-events: none;
}
.stamp[hidden] { display: none; }
.badge {
  display: inline-flex; align-items: center; gap: 10px;
  padding: 8px 16px 8px 8px;
  background: var(--_text); color: var(--_bg);
  border-radius: 999px;
  box-shadow: 0 6px 20px -8px color-mix(in srgb, var(--_text) 45%, transparent);
}
.badge .ic {
  width: 28px; height: 28px; border-radius: 50%; flex: none;
  display: grid; place-items: center; background: var(--_accent); color: #fff;
}
.badge .ic svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.badge .l { font-size: 14px; font-weight: 600; line-height: 1.15; }
.badge .l small {
  display: block; font: 500 11px var(--_mono); letter-spacing: .04em; text-transform: uppercase;
  color: color-mix(in srgb, var(--_bg) 70%, var(--_text));
}
.badge .ic { background: var(--_ok); color: var(--_bg); }
.stamp.thump .badge { animation: pop 620ms both; }
.stamp.thump .badge .ic svg path { stroke-dasharray: 20; stroke-dashoffset: 20; animation: tick 300ms 240ms ease-out forwards; }
@keyframes pop {
  0% { transform: translateY(6px) scale(.4); opacity: 0; animation-timing-function: cubic-bezier(.2, .9, .3, 1.3); }
  55% { transform: translateY(0) scale(1.08); opacity: 1; animation-timing-function: cubic-bezier(.4, 0, .4, 1); }
  78% { transform: scale(.97); }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes tick { to { stroke-dashoffset: 0; } }
.fridge { min-width: 0; }
.card {
  position: relative;
  background: var(--_bg);
  border-radius: 14px;
  padding: 16px 14px 14px;
  transform: rotate(1deg);
  box-shadow: 0 1px 0 color-mix(in srgb, var(--_text) 6%, transparent);
  transition: transform 260ms var(--_spring), box-shadow 260ms ease;
}
.card:hover, .card:focus-within {
  transform: rotate(.4deg) translateY(-3px);
  box-shadow: 0 1px 0 color-mix(in srgb, var(--_text) 6%, transparent),
    0 14px 28px -14px color-mix(in srgb, var(--_text) 35%, transparent);
}
.card:has(.card-code:active:not(:disabled)) { transform: rotate(1deg) translateY(0) scale(.98); transition-duration: 90ms; }
.card::before {
  content: ""; position: absolute; top: 10px; right: 12px; width: 8px; height: 8px;
  border-radius: 50%; background: var(--_accent);
}
.card-label { font: 500 11px var(--_mono); letter-spacing: .04em; text-transform: uppercase; color: var(--_text-2); }
.card-code {
  display: block; width: 100%; min-height: 0; padding: 2px 6px; margin: 6px -6px 4px; box-sizing: content-box;
  text-align: left; border: 0; border-radius: 8px; background: transparent;
  font: 500 24px/1.5 var(--_mono); font-variant-numeric: tabular-nums;
  letter-spacing: .12em; color: var(--_text);
  transition: background-color 120ms;
}
.card-code:hover:not(:disabled) { background: var(--_surface); }
.card-code:active:not(:disabled) { transform: none; }
.card-code:disabled { opacity: 1; cursor: default; }
.card-hint {
  display: block; margin-bottom: 6px;
  font: 500 11px var(--_mono); letter-spacing: .04em; text-transform: uppercase; color: var(--_text-2);
}
.card-code:disabled + .card-hint { visibility: hidden; }
.card-foot { font-size: 12px; line-height: 1.45; color: var(--_text-2); }
.annot {
  margin: 20px 0 0; padding-top: 14px; border-top: 1px solid var(--_line);
  font-size: 13px; color: var(--_text-2); line-height: 1.5;
}
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* attract mode: simulated focus / hover / press, mirroring the real states */
.cells input.ac-focus {
  border-color: var(--_accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--_accent) 28%, transparent);
  background: var(--_bg);
}
button.ac-press { transform: scale(.97); }
.primary.ac-hover { background: color-mix(in srgb, var(--_text) 86%, var(--_bg)); }
.card.ac-hover {
  transform: rotate(.4deg) translateY(-3px);
  box-shadow: 0 1px 0 color-mix(in srgb, var(--_text) 6%, transparent),
    0 14px 28px -14px color-mix(in srgb, var(--_text) 35%, transparent);
}
.head .chip[hidden] { display: none; }
${ATTRACT_CSS}
.ac-cursor { --ac-fill: var(--_text); --ac-stroke: var(--_bg); --ac-ring: var(--_text); }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .stamp.thump .badge .ic svg path { stroke-dashoffset: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .card:hover, .card:focus-within { transform: rotate(1deg); }
}
@media (forced-colors: active) {
  .wrap, .card, .lock, .cells input { border: 1px solid CanvasText; }
  .cells input:focus { outline: 2px solid Highlight; }
}
`;

function newCode() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0] % 1000000).padStart(LEN, '0');
}

class DoorCodeDemo extends HTMLElement {
  static get observedAttributes() { return ['attract']; }

  constructor() {
    super();
    this._root = this.attachShadow({ mode: 'open' });
    this._timer = null;
    this._raf = 0;
    this._seq = [];
    this._sim = false;   // true while attract mode drives the panel: no announcements, no focus moves, no events
    this._attract = new Attract(this, {
      layer: () => this._wrap,
      run: (signal) => this._attractRun(signal),
      begin: () => this._attractBegin(),
      end: () => this._attractEnd(),
    });
  }

  attributeChangedCallback() { if (this._built) this._attract.update(); }

  connectedCallback() {
    if (this._built) { this._attract.connect(); return; }
    this._built = true;
    const uid = 'dc' + Math.random().toString(36).slice(2, 8);
    this._root.innerHTML = `
      <style>${css}</style>
      <div class="wrap" role="group" aria-labelledby="${uid}-title">
        <p class="sr" data-ac-note></p>
        <div class="head"><span class="title" id="${uid}-title">Visit check-in &middot; door panel</span><span class="chip" data-chip>Demo</span><span class="ac-badge" data-ac-badge aria-hidden="true" hidden><i></i>Auto-demo &middot; click to take over</span></div>
        <div class="grid">
          <div class="panel">
            <fieldset>
              <legend>Enter the door code</legend>
              <div class="entry">
                <div class="cells" part="cells"></div>
                <div class="stamp" data-stamp hidden aria-hidden="true"></div>
              </div>
            </fieldset>
            <p class="gps"><span class="k">GPS</span> <span class="state" data-gps></span>
              <button type="button" class="link-btn" data-move aria-pressed="false"></button></p>
            <div class="actions">
              <button type="button" class="primary" data-check>Check in</button>
              <button type="button" data-reset>Reset</button>
            </div>
            <div class="pips-row">
              <div class="pips" role="img" data-pips></div>
              <span class="pips-label">This demo locks after ${DEMO_TRIES} tries</span>
            </div>
            <div class="msg" aria-live="polite" data-msg></div>
            <div class="lock" data-lock hidden></div>
          </div>
          <div class="fridge">
            <div class="card">
              <div class="card-label">On the fridge</div>
              <button type="button" class="card-code" data-card></button>
              <span class="card-hint" aria-hidden="true">Tap the code to fill it in</span>
              <div class="card-foot">Today's code from the family. New one on every reset.</div>
            </div>
          </div>
        </div>
        <p class="annot">Attempts are counted on the server, so refreshing the app doesn't reset them. (In this demo, refreshing does.)</p>
      </div>`;
    const $ = (s) => this._root.querySelector(s);
    this._wrap = $('.wrap');
    this._acNote = $('[data-ac-note]');
    this._acBadge = $('[data-ac-badge]');
    this._chip = $('[data-chip]');
    this._cellsEl = $('.cells');
    this._gps = $('[data-gps]');
    this._moveBtn = $('[data-move]');
    this._checkBtn = $('[data-check]');
    this._resetBtn = $('[data-reset]');
    this._pipsEl = $('[data-pips]');
    this._msg = $('[data-msg]');
    this._lock = $('[data-lock]');
    this._stamp = $('[data-stamp]');
    this._card = $('[data-card]');

    this._inputs = [];
    for (let i = 0; i < LEN; i++) {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.inputMode = 'numeric';
      inp.maxLength = 1;
      inp.pattern = '[0-9]';
      inp.autocomplete = 'off';
      inp.setAttribute('aria-label', `Digit ${i + 1} of ${LEN}`);
      inp.style.setProperty('--i', i);
      inp.addEventListener('input', (e) => this._onInput(e, i));
      inp.addEventListener('keydown', (e) => this._onKey(e, i));
      inp.addEventListener('paste', (e) => this._onPaste(e, i));
      inp.addEventListener('focus', () => inp.select());
      this._cellsEl.appendChild(inp);
      this._inputs.push(inp);
    }
    this._pips = [];
    for (let i = 0; i < DEMO_TRIES; i++) {
      const p = document.createElement('span');
      p.className = 'pip';
      this._pipsEl.appendChild(p);
      this._pips.push(p);
    }
    this._cellsEl.addEventListener('animationend', (e) => {
      if (e.target === this._cellsEl) this._cellsEl.classList.remove('shake');
      else if (e.target === this._inputs[LEN - 1]) this._cellsEl.classList.remove('flash');
    });
    this._moveBtn.addEventListener('click', () => { this._away = !this._away; this._renderGps(); });
    this._checkBtn.addEventListener('click', () => this._check());
    this._resetBtn.addEventListener('click', () => { this.reset(); this._inputs[0].focus(); });
    this._card.addEventListener('click', () => this._autofill());
    this.reset();
    this._attract.connect();
  }

  disconnectedCallback() {
    this._attract.disconnect();
    this._cancel();
  }

  /* ---------- attract mode ---------- */
  _attractBegin() {
    this._sim = true;
    this._msg.setAttribute('aria-live', 'off');
    this._acNote.textContent = ATTRACT_NOTE;
    this._acBadge.hidden = false;
    this._chip.hidden = true;
  }

  // back to a pristine panel: fresh fridge code, empty tiles, no lockout, zero attempts
  _attractEnd() {
    this._sim = false;
    this._simFocus(-1);
    this._root.querySelectorAll('.ac-hover, .ac-press').forEach((el) => el.classList.remove('ac-hover', 'ac-press'));
    this.reset();
    this._msg.setAttribute('aria-live', 'polite');
    this._acNote.textContent = '';
    this._acBadge.hidden = true;
    this._chip.hidden = false;
  }

  // draw a fake focus ring on tile i (-1 clears it); real focus never moves
  _simFocus(i) { this._inputs.forEach((x, k) => x.classList.toggle('ac-focus', k === i)); }

  // types digit by digit through the same handler a keystroke goes through
  async _simType(digits, signal) {
    // start from empty tiles, as a person clearing the field would, so two codes never mix on screen
    this._inputs.forEach((x) => { x.value = ''; });
    for (let i = 0; i < LEN; i++) {
      check(signal);
      this._simFocus(i);
      this._inputs[i].value = digits[i];
      this._onInput(null, i);
      await sleep(110, signal);
    }
    this._simFocus(-1);
  }

  async _simCheck(signal) {
    const A = this._attract;
    await A.glide(this._checkBtn, signal, 0.55, 0.6);
    this._checkBtn.classList.add('ac-hover');
    try {
      await sleep(140, signal);
      await A.tap(signal, this._checkBtn);
    } finally { this._checkBtn.classList.remove('ac-hover'); }
    check(signal);
    this._check();
  }

  async _attractRun(signal) {
    const A = this._attract;
    await sleep(600, signal);
    for (let loop = 0; ; loop++) {
      check(signal);
      if (loop) this.reset();          // new fridge code, empty tiles
      await sleep(loop ? 700 : 200, signal);
      // 1. a wrong code, typed in, refused with a shake
      let wrong;
      do wrong = newCode(); while (wrong === this._code);
      await A.glide(this._inputs[0], signal, 0.5, 0.7);
      await A.tap(signal);
      await A.glide(this._inputs[1], signal, 0.3, 1.35);   // park below the tiles so the digits stay readable
      await this._simType(wrong, signal);
      await sleep(260, signal);
      await this._simCheck(signal);
      await sleep(900, signal);
      // 2. read the fridge card, type its code, check in
      await A.glide(this._card, signal, 0.4, 0.5);
      this._card.parentNode.classList.add('ac-hover');
      try { await sleep(650, signal); } finally { this._card.parentNode.classList.remove('ac-hover'); }
      await A.glide(this._inputs[0], signal, 0.5, 0.7);
      await A.tap(signal);
      await A.glide(this._inputs[1], signal, 0.3, 1.35);
      await this._simType(this._code, signal);
      await sleep(260, signal);
      await this._simCheck(signal);
      await sleep(900 + 2200, signal);  // tiles flip, badge lands (~0.9 s), then hold 2.2 s
    }
  }

  _focus(el, select = false) {
    if (this._sim) return;
    el.focus();
    if (select) el.select();
  }

  // stop every pending timer / frame (lockout, fill and success sequences)
  _cancel() {
    clearTimeout(this._timer);
    cancelAnimationFrame(this._raf);
    this._seq.forEach(clearTimeout);
    this._seq = [];
  }

  _later(fn, ms) { this._seq.push(setTimeout(fn, ms)); }

  _anim(el, frames, opts) {
    if (this._reduced || !el.animate) return null;
    return el.animate(frames, opts);
  }

  // a digit landing in its tile
  _pop(inp, delay = 0) {
    this._anim(inp, [{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
      { duration: 240, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  }

  get _reduced() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }

  reset() {
    this._cancel();
    this._code = newCode();
    this._fails = 0;
    this._away = false;
    this._locked = false;
    this._done = false;
    this._card.textContent = this._code;
    this._card.setAttribute('aria-label', 'Door code ' + this._code.split('').join(' ') + '. Fill it into the door panel');
    this._card.disabled = false;
    this._inputs.forEach((x) => { x.value = ''; x.disabled = false; x.classList.remove('flipped'); x.getAnimations?.().forEach((a) => a.cancel()); });
    this._cellsEl.classList.remove('bad', 'shake', 'flash', 'ok', 'settle');
    this._lock.hidden = true;
    this._stamp.hidden = true;
    this._stamp.classList.remove('thump');
    this._stamp.parentNode.classList.remove('done');
    this._checkBtn.disabled = false;
    this._moveBtn.disabled = false;
    this._msg.className = 'msg';
    this._msg.textContent = 'Type the code from the fridge card, or a wrong one, then press Check in.';
    this._renderGps();
    this._renderPips();
  }

  _renderGps() {
    this._gps.textContent = this._away ? 'Location does not match visit address ✗' : 'Location matches visit address ✓';
    this._gps.classList.toggle('off', this._away);
    this._moveBtn.textContent = this._away ? 'Go back to the address' : "Pretend I'm somewhere else";
    this._moveBtn.setAttribute('aria-pressed', String(this._away));
  }

  _renderPips() {
    this._pips.forEach((p, i) => p.classList.toggle('on', i < this._fails));
    this._pipsEl.setAttribute('aria-label', `${this._fails} of ${DEMO_TRIES} failed attempts used`);
  }

  _onInput(e, i) {
    const inp = this._inputs[i];
    const digits = inp.value.replace(/\D/g, '');
    if (digits.length > 1) { this._fill(digits, i); return; }
    inp.value = digits;
    this._cellsEl.classList.remove('bad');
    if (digits) this._pop(inp);
    if (digits && i < LEN - 1) this._focus(this._inputs[i + 1]);
  }

  _onKey(e, i) {
    if (e.key === 'Backspace' && !this._inputs[i].value && i > 0) {
      e.preventDefault();
      this._inputs[i - 1].value = '';
      this._inputs[i - 1].focus();
    } else if (e.key === 'ArrowLeft' && i > 0) {
      e.preventDefault(); this._inputs[i - 1].focus();
    } else if (e.key === 'ArrowRight' && i < LEN - 1) {
      e.preventDefault(); this._inputs[i + 1].focus();
    } else if (e.key === 'Enter') {
      e.preventDefault(); this._check();
    }
  }

  _onPaste(e, i) {
    const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
    const digits = text.replace(/\D/g, '');
    if (!digits) return;
    e.preventDefault();
    this._fill(digits, digits.length >= LEN ? 0 : i);
  }

  _fill(digits, start) {
    let j = start;
    for (const d of digits) { if (j >= LEN) break; this._pop(this._inputs[j], (j - start) * 35); this._inputs[j++].value = d; }
    this._cellsEl.classList.remove('bad');
    this._focus(this._inputs[Math.min(j, LEN - 1)]);
  }

  // the fridge-card shortcut: types the code into the tiles, one pop at a time
  _autofill() {
    if (this._locked || this._done) return;
    this._seq.forEach(clearTimeout);
    this._seq = [];
    const code = this._code;
    this._cellsEl.classList.remove('bad');
    this._inputs.forEach((x) => { x.value = ''; });
    const finish = () => {
      this._say(`<strong>Filled in ${code.split('').join(' ')}</strong> from the fridge card. Press Check in.`);
      this._focus(this._checkBtn);
    };
    if (this._reduced) {
      this._inputs.forEach((x, k) => { x.value = code[k]; });
      return finish();
    }
    [...code].forEach((d, k) => this._later(() => { this._inputs[k].value = d; this._pop(this._inputs[k]); }, k * 70));
    this._later(finish, LEN * 70 + 40);
  }

  _say(html, err) {
    this._msg.className = 'msg' + (err ? ' err' : '');
    this._msg.innerHTML = html;
  }

  _check() {
    if (this._locked || this._done) return;
    const entered = this._inputs.map((x) => x.value).join('');
    if (entered.length < LEN) {
      this._say(`<strong>Not sent.</strong> The code has ${LEN} digits; you've entered ${entered.length}.`, true);
      this._focusFirstEmpty();
      return;
    }
    const codeOk = entered === this._code;
    if (codeOk && !this._away) return this._success();
    this._fails++;
    this._renderPips();
    const left = DEMO_TRIES - this._fails;
    const reason = !codeOk
      ? `<strong>Wrong code.</strong> ${entered} isn't today's code for this home.`
      : `<strong>Right code, wrong place.</strong> Your phone isn't at the visit address, so the check-in is refused.`;
    this._cellsEl.classList.add('bad');
    if (!this._reduced) {
      this._cellsEl.classList.remove('shake', 'flash');
      void this._cellsEl.offsetWidth;
      this._cellsEl.classList.add('shake', 'flash');
    }
    if (left <= 0 && !this._sim) {
      this._say(`${reason} That was attempt ${this._fails} of ${DEMO_TRIES}: check-in is now locked.`, true);
      this._startLock();
      return;
    }
    this._say(`${reason} Attempt ${this._fails} of ${DEMO_TRIES}; ${left} left before lockout.`, true);
    this._focus(this._inputs[0], true);
  }

  _disableCells() {
    this._inputs.forEach((x) => { try { x.setSelectionRange(0, 0); } catch (_) {} x.blur(); x.disabled = true; });
  }

  _focusFirstEmpty() {
    const f = this._inputs.find((x) => !x.value) || this._inputs[0];
    this._focus(f);
  }

  _success() {
    this._done = true;
    const now = new Date();
    const t = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    this._stamp.innerHTML = `<span class="badge"><span class="ic"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg></span><span class="l">Checked in ${t}<small>Code + GPS ok</small></span></span>`;
    this._stamp.classList.remove('thump');
    this._cellsEl.classList.remove('bad');
    this._cellsEl.classList.add('settle');
    this._disableCells();
    this._checkBtn.disabled = true;
    this._moveBtn.disabled = true;
    this._card.disabled = true;
    this._say(`<strong>Checked in at ${t}.</strong> Right code, from the right place. Press Reset to try another way.`);
    this._focus(this._resetBtn);
    if (!this._sim) complete(this);
    const badge = () => {
      this._stamp.parentNode.classList.add('done');
      this._stamp.hidden = false;
      if (!this._reduced) { void this._stamp.offsetWidth; this._stamp.classList.add('thump'); }
    };
    if (this._reduced) { this._cellsEl.classList.add('ok'); return badge(); }
    // tiles turn over one by one and come up green, then the badge springs in
    const step = 70, half = 150;
    this._inputs.forEach((x, k) => {
      this._anim(x, [
        { transform: 'perspective(240px) rotateX(0deg)' },
        { transform: 'perspective(240px) rotateX(90deg)', offset: 0.5 },
        { transform: 'perspective(240px) rotateX(0deg)' },
      ], { duration: half * 2, delay: k * step, easing: 'ease-in-out' });
      this._later(() => x.classList.add('flipped'), k * step + half);
    });
    this._later(badge, (LEN - 1) * step + half * 2 + 120);
  }

  _startLock() {
    this._locked = true;
    this._disableCells();
    this._checkBtn.disabled = true;
    this._card.disabled = true;
    const total = DEMO_LOCK_SECONDS * 1000;
    const end = performance.now() + total;
    this._lock.innerHTML = `<span class="ring" aria-hidden="true"><svg viewBox="0 0 44 44"><circle class="track" cx="22" cy="22" r="19"/><circle class="prog" cx="22" cy="22" r="19" pathLength="100"/></svg><b></b></span><span><strong>Locked.</strong> Try again in <span class="t"></span><br>15 min in production; 15 s here.</span>`;
    const ring = this._lock.querySelector('.ring');
    const prog = ring.querySelector('.prog');
    const num = ring.querySelector('b');
    const label = this._lock.querySelector('.t');
    let shown = -1;
    // smooth drain on rAF; under reduced motion it steps once a second instead
    const draw = (now) => {
      const left = Math.max(0, end - now);
      const secs = Math.ceil(left / 1000);
      const frac = this._reduced ? secs / DEMO_LOCK_SECONDS : left / total;
      prog.style.strokeDashoffset = String(100 * (1 - frac));
      if (secs !== shown) { shown = secs; num.textContent = secs; label.textContent = secs + 's'; }
      if (left > 0) this._raf = requestAnimationFrame(draw);
    };
    this._lock.hidden = false;
    draw(performance.now());
    this._focus(this._resetBtn);
    this._timer = setTimeout(() => {
      cancelAnimationFrame(this._raf);
      this._locked = false;
      this._fails = 0;
      this._renderPips();
      this._lock.hidden = true;
      this._inputs.forEach((x) => { x.disabled = false; x.value = ''; });
      this._cellsEl.classList.remove('bad');
      this._checkBtn.disabled = false;
      this._card.disabled = false;
      this._say('Lockout over. Attempts reset; you can try again.');
      this._inputs[0].focus();
    }, total);
  }
}

if (!customElements.get('door-code-demo')) customElements.define('door-code-demo', DoorCodeDemo);
