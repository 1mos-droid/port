/*
 * <vm-desk> — a tiny, playable HyperOS desktop.
 * Teaches one idea: open a suspicious file in its own VM, then throw that machine away.
 * Vanilla custom element, shadow DOM, no dependencies. Light-DOM children are the no-JS fallback
 * (they are not slotted, so they disappear once the element upgrades).
 */

const VM = {
  green: { hex: '#10B981', rgb: '16,185,129', name: 'green' },
  cyan: { hex: '#0EA5C6', rgb: '14,165,198', name: 'cyan' },
  amber: { hex: '#E3A008', rgb: '227,160,8', name: 'amber' },
  violet: { hex: '#8B5CF6', rgb: '139,92,246', name: 'violet' },
};
const DISPOSABLE_COLOURS = ['amber', 'violet'];
const ATTACHMENT = 'invoice_FINAL.pdf.exe';

const ICON = {
  globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="3.6" ry="8.5"/><path d="M3.5 12h17M5 7.5h14M5 16.5h14"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a1.5 1.5 0 0 1 1.5-1.5h4.2l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v8.3A1.5 1.5 0 0 1 19 19.5H5a1.5 1.5 0 0 1-1.5-1.5z"/></svg>',
  file: '<svg viewBox="0 0 32 40" aria-hidden="true"><path class="pg" d="M4 2h17l8 8v28H4z"/><path class="fold" d="M21 2v8h8"/><path class="warn" d="M16.5 17l7 12.5h-14z"/><path class="bang" d="M16.5 21.5v4M16.5 27.4v.2"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v6M13.8 10.5v6"/></svg>',
  hourglass: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5h6M3 10.5h6M3.6 1.5c0 2.6 4.8 3 4.8 4.5S3.6 7.9 3.6 10.5M8.4 1.5c0 2.6-4.8 3-4.8 4.5s4.8 1.9 4.8 4.5"/></svg>',
  check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>',
};

/* ---------- attract mode (same machinery as door-code.js; kept per file so each component stands alone) ----------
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
  el.dispatchEvent(new CustomEvent('demo-complete', { bubbles: true, composed: true, detail: { id: 'vm-desk', label: 'Threw away a VM' } }));
}

const CSS = `
:host{display:block;color:var(--text,var(--ink,#0A0A0A));font-family:var(--font-sans,var(--font-body,"Geist",ui-sans-serif,system-ui,sans-serif));
  -webkit-tap-highlight-color:transparent;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box}
.frame{display:block}
.screen{position:relative;height:360px;overflow:hidden;border-radius:var(--radius,20px);background:#0E1116;
  background-image:radial-gradient(60% 50% at 10% 100%,rgba(16,185,129,.09),transparent 70%),
    radial-gradient(55% 55% at 95% 100%,rgba(139,92,246,.10),transparent 70%);
  color:#D9DEE8;font-family:var(--font-sans,var(--font-body,"Geist",ui-sans-serif,system-ui,sans-serif));
  border:1px solid var(--line,var(--rule,#E4E4E1));isolation:isolate}
.mono{font-family:var(--font-mono,"Geist Mono",ui-monospace,monospace);font-variant-numeric:tabular-nums}
svg{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer}
:focus{outline:none}
:focus-visible{outline:2px solid var(--accent,#FF5B26);outline-offset:2px}

/* top bar */
.top{height:30px;display:flex;align-items:center;gap:12px;padding:0 14px;background:rgba(8,10,14,.72);
  border-bottom:1px solid rgba(255,255,255,.06);font-size:10.5px;color:#9AA3B5;white-space:nowrap;overflow:hidden}
.top b{color:#EDEEF0;font-weight:600;letter-spacing:0;font-family:var(--font-sans,var(--font-body,"Geist",ui-sans-serif,system-ui,sans-serif));font-size:11.5px}
.chips{display:flex;gap:10px;overflow:hidden;min-width:0}
.chip{display:inline-flex;align-items:center;gap:5px}
.dot{width:6px;height:6px;border-radius:50%;background:var(--c);flex:none}
.top .count{margin-left:auto}

/* desktop */
.desk{position:absolute;inset:30px 0 0 0}
.icon{position:absolute;top:12px;right:10px;width:84px;min-height:44px;padding:8px 4px 6px;border-radius:10px;
  display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;
  transition:background-color .12s,transform .08s}
.icon svg{width:30px;height:38px;stroke-width:1.4}
.icon .pg{fill:#E6E8EE;stroke:#E6E8EE}.icon .fold{stroke:#9AA3B5;fill:#C5CAD6}
.icon .warn{fill:${VM.amber.hex};stroke:${VM.amber.hex}}.icon .bang{stroke:#111;stroke-width:2}
.icon .nm{font-size:10px;line-height:1.25;color:#E6E8EE;word-break:break-all;background:rgba(0,0,0,.4);
  padding:2px 5px;border-radius:5px;transition:background-color .12s}
.icon:hover{background:rgba(255,255,255,.07)}
.icon.sel{background:rgba(255,255,255,.1)}
.icon.sel .nm{background:rgba(${VM.amber.rgb},.32)}
.icon:active{transform:translateY(1px)}
/* first-run affordance: pulsing ring + hint until the file is opened once */
.icon.fresh::before{content:"";position:absolute;left:50%;top:3px;width:52px;height:52px;margin-left:-26px;border-radius:50%;
  box-shadow:0 0 0 2px rgba(${VM.amber.rgb},.75),0 0 18px rgba(${VM.amber.rgb},.25);pointer-events:none;
  animation:ring 1.9s cubic-bezier(.2,.7,.3,1) infinite}
@keyframes ring{0%{transform:scale(.78);opacity:0}25%{opacity:1}100%{transform:scale(1.32);opacity:0}}
.icon .hint{position:absolute;top:calc(100% + 6px);right:2px;width:max-content;max-width:116px;text-align:right;
  font-size:9.5px;line-height:1.35;letter-spacing:.04em;text-transform:uppercase;color:#D9B25A;pointer-events:none;
  transition:opacity .3s,transform .3s}
.icon:not(.fresh) .hint{opacity:0;transform:translateY(-4px);visibility:hidden;transition:opacity .3s,transform .3s,visibility 0s .3s}
.icon.ping svg{animation:ping .5s ease-out}
@keyframes ping{0%{transform:scale(1)}40%{transform:scale(.86)}100%{transform:scale(1)}}

/* windows */
.win{position:absolute;display:flex;flex-direction:column;background:#13171F;border-radius:10px;
  border:1px solid rgba(var(--rgb),.7);box-shadow:0 1px 0 rgba(255,255,255,.04) inset,0 12px 32px -8px rgba(0,0,0,.55),0 2px 6px rgba(0,0,0,.25);
  overflow:hidden;touch-action:none;transition:box-shadow .2s}
.win.front{border-color:rgba(var(--rgb),.95);box-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 18px 44px -10px rgba(0,0,0,.65),0 0 0 3px rgba(var(--rgb),.12)}
.win:focus-visible{outline:2px solid var(--accent,#FF5B26);outline-offset:2px}
.bar{position:relative;height:34px;flex:none;display:flex;align-items:center;gap:8px;padding:0 10px 0 5px;background:#181D27;
  border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none}
.win.dragging .bar{cursor:grabbing}
.tag{flex:none;max-width:calc(100% - 32px);display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border-radius:999px;
  background:rgba(var(--rgb),.13);font-size:10.5px;color:#E6E8EE;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tag .dot{background:rgb(var(--rgb))}
.bar .app{flex:1;min-width:0;font-size:11px;color:#8C95A8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right}
/* traffic-light dispose control: a red dot whose label unrolls over the title on hover/focus */
.kill{position:relative;z-index:1;flex:none;width:24px;height:24px;display:grid;place-items:center;border-radius:999px}
.kill .d{position:relative;z-index:1;width:12px;height:12px;border-radius:50%;display:grid;place-items:center;
  background:#FF5F57;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.35);color:#5A0D08;transition:transform .2s cubic-bezier(.34,1.56,.64,1)}
.kill .d svg{width:7px;height:7px;stroke-width:2.6;opacity:0;transition:opacity .12s}
.kill .lbl{position:absolute;left:0;top:0;height:24px;display:flex;align-items:center;padding:0 10px 0 25px;border-radius:999px;
  background:#3B1D21;color:#FFD9D1;font-size:10.5px;white-space:nowrap;pointer-events:none;
  clip-path:inset(0 calc(100% - 24px) 0 0 round 999px);opacity:0;transition:clip-path .26s cubic-bezier(.2,.8,.2,1),opacity .12s}
.kill:hover .d svg,.kill:focus-visible .d svg{opacity:1}
.kill:hover .lbl,.kill:focus-visible .lbl{opacity:1;clip-path:inset(0 0 0 0 round 999px)}
.kill:hover .d{transform:scale(1.12)}
.kill:active .d{transform:scale(.86)}
.win.compact .bar .app{display:none}
.body{flex:1;min-height:0;padding:8px 10px;font-size:11px;line-height:1.45;overflow:hidden;position:relative}
.foot{flex:none;height:24px;display:flex;align-items:center;gap:6px;padding:0 10px;border-top:1px solid rgba(255,255,255,.05);
  font-size:10px;color:#8C95A8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.foot svg{width:12px;height:12px;stroke:rgb(var(--rgb));stroke-width:2;flex:none}
.foot.intact{color:#CFE9DD}
.foot.flash{animation:flash .7s ease-out}
@keyframes flash{0%{background:rgba(var(--rgb),.28)}100%{background:transparent}}

/* fake app contents */
.url{display:flex;align-items:center;gap:6px;height:22px;padding:0 10px;border-radius:999px;background:#0C0F15;
  color:#8C95A8;font-size:10px;margin-bottom:8px;white-space:nowrap;overflow:hidden}
.page h4{margin:0 0 6px;font-size:12px;color:#E6E8EE;font-weight:600}
.ln{height:5px;border-radius:999px;background:#262C38;margin:0 0 6px}
.files{list-style:none;margin:0;padding:0;display:grid;gap:3px}
.files li{display:flex;justify-content:space-between;gap:8px;color:#C9CFDB;font-size:10.5px}
.files li span:last-child{color:#6E7789}
.log{position:absolute;inset:8px 10px;display:flex;flex-direction:column;justify-content:flex-end;
  font-size:10.5px;line-height:1.5;color:#C9CFDB;white-space:pre;overflow:hidden}
.log .hot{color:rgb(var(--rgb))}
.log .dim{color:#6E7789}
.log .cur::after{content:"";display:inline-block;width:.6em;height:1.1em;margin-left:1px;vertical-align:-.2em;
  background:rgb(var(--rgb));animation:blink 1s steps(1) infinite}
.log .typing::after{animation:none}
@keyframes blink{50%{opacity:0}}

/* dispose burst: a bright scanline + sparks along the collapsed window */
.burst{position:absolute;width:0;height:0;pointer-events:none;z-index:8998}
.burst .scan{position:absolute;top:-1px;left:calc(var(--w) / -2);width:var(--w);height:2px;border-radius:2px;
  background:rgb(var(--rgb));box-shadow:0 0 10px 1px rgba(var(--rgb),.85),0 0 2px #fff}
.burst i{position:absolute;top:-1px;width:5px;height:2px;border-radius:1px;background:rgb(var(--rgb));
  box-shadow:0 0 6px rgba(var(--rgb),.9)}
.burst i:nth-child(3n){background:#fff}

/* dispose effect */
.win.disposing{pointer-events:none}
.win.disposing::after{content:"";position:absolute;inset:0;pointer-events:none;
  background:repeating-linear-gradient(0deg,rgba(var(--rgb),.55) 0 1px,transparent 1px 3px);
  mix-blend-mode:screen;animation:scan .42s linear forwards}
@keyframes scan{0%{opacity:0}25%{opacity:1}100%{opacity:1}}

/* dock */
.dock{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;
  padding:6px 6px 8px;border-radius:18px;background:rgba(24,28,37,.88);border:1px solid rgba(255,255,255,.08);
  box-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 10px 30px -6px rgba(0,0,0,.5);z-index:9000;max-width:calc(100% - 20px)}
.tile{position:relative;flex:none;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;
  color:#fff;background:rgb(var(--rgb));box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 2px 6px rgba(0,0,0,.25);
  transition:transform .22s cubic-bezier(.34,1.56,.64,1),filter .12s}
.tile svg{width:21px;height:21px}
.tile:hover{filter:brightness(1.1);transform:translateY(-5px) scale(1.06)}
.tile:active{transform:translateY(-2px) scale(.94)}
.tile::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 12px);left:50%;z-index:2;
  padding:4px 8px;border-radius:6px;background:#0B0D12;border:1px solid rgba(255,255,255,.12);color:#E6E8EE;
  font:500 10.5px/1.2 var(--font-mono,"Geist Mono",ui-monospace,monospace);letter-spacing:.02em;white-space:nowrap;
  box-shadow:0 6px 16px -6px rgba(0,0,0,.6);opacity:0;transform:translate(-50%,4px);pointer-events:none;
  transition:opacity .12s,transform .2s cubic-bezier(.34,1.56,.64,1)}
.tile:not([data-tip])::after{display:none}
.tile:hover::after,.tile:focus-visible::after{opacity:1;transform:translate(-50%,0)}
.tile .run{position:absolute;bottom:-6px;left:50%;width:4px;height:4px;margin-left:-2px;border-radius:50%;
  background:#AEB6C6;opacity:0;transition:opacity .15s}
.tile.on .run{opacity:1}
.tile .badge{position:absolute;right:-4px;bottom:-4px;width:16px;height:16px;border-radius:50%;
  background:#1A1E27;display:grid;place-items:center;color:${VM.amber.hex}}
.tile .badge svg{width:10px;height:10px;stroke-width:1.3}
.tile.vm{font-size:10px;font-weight:600;color:#1A1405}
.tile.vm.violet{color:#fff}
.tile.enter{animation:enter .78s}
.tile.bounce{animation:bounce .62s}
.tile.gulp{animation:gulp .3s ease-out}
.tile.leave{animation:leave .22s ease-in forwards}
@keyframes enter{0%{transform:scale(.3);opacity:0;animation-timing-function:cubic-bezier(.2,1.6,.4,1)}
  30%{transform:scale(1);opacity:1;animation-timing-function:cubic-bezier(.2,.7,.4,1)}
  52%{transform:translateY(-14px);animation-timing-function:cubic-bezier(.6,0,.8,.4)}
  70%{transform:translateY(0);animation-timing-function:cubic-bezier(.2,.7,.4,1)}
  85%{transform:translateY(-4px);animation-timing-function:cubic-bezier(.6,0,.8,.4)}100%{transform:translateY(0)}}
@keyframes bounce{0%{transform:translateY(0);animation-timing-function:cubic-bezier(.2,.7,.4,1)}
  32%{transform:translateY(-14px);animation-timing-function:cubic-bezier(.6,0,.8,.4)}
  60%{transform:translateY(0);animation-timing-function:cubic-bezier(.2,.7,.4,1)}
  80%{transform:translateY(-4px);animation-timing-function:cubic-bezier(.6,0,.8,.4)}100%{transform:translateY(0)}}
@keyframes gulp{0%{transform:scale(1)}35%{transform:scale(1.18)}100%{transform:scale(1)}}
@keyframes leave{to{transform:scale(.2);opacity:0}}
.sep{width:1px;height:28px;background:rgba(255,255,255,.1);margin:0 3px;flex:none}
.sep:last-child{display:none}

/* toast */
.toast{position:absolute;left:50%;bottom:76px;transform:translate(-50%,8px);z-index:9001;opacity:0;
  display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;max-width:calc(100% - 24px);
  background:#1A1F2A;border:1px solid rgba(255,255,255,.09);font-size:11.5px;color:#E6E8EE;white-space:nowrap;
  box-shadow:0 10px 26px -6px rgba(0,0,0,.55);transition:opacity .2s,transform .28s cubic-bezier(.34,1.56,.64,1);pointer-events:none}
.toast svg{width:14px;height:14px;stroke:${VM.green.hex};stroke-width:2;flex:none}
.toast span{overflow:hidden;text-overflow:ellipsis}
.toast.show{opacity:1;transform:translate(-50%,0)}

/* caption row */
.meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;padding:12px 4px 0;
  font-family:var(--font-mono,"Geist Mono",ui-monospace,monospace);font-size:11px;font-variant-numeric:tabular-nums;
  letter-spacing:.04em;text-transform:uppercase;color:var(--text-2,var(--muted,#5F5F5C))}
.meta b{color:var(--text,var(--ink,#0A0A0A));font-weight:500}
.meta .n{color:var(--accent-text,#C8401A)}
.meta b,.top .hud{display:inline-block;overflow:hidden;vertical-align:bottom}
.roll{display:inline-block;min-width:1ch;text-align:center;font-variant-numeric:tabular-nums}
.sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}

/* attract mode: badge in the top bar, simulated hover/press on the controls it drives */
${ATTRACT_CSS}
.top .ac-badge{margin-left:auto;height:20px}
@media (max-width: 520px){.top .ac-more{display:none}}
.top.ac .count{display:none}
.ac-cursor{--ac-fill:#fff;--ac-stroke:#0E1116;--ac-ring:rgba(255,255,255,.7)}
.icon.ac-press{transform:translateY(1px)}
.kill.ac-hover .d svg{opacity:1}
.kill.ac-hover .lbl{opacity:1;clip-path:inset(0 0 0 0 round 999px)}
.kill.ac-hover .d{transform:scale(1.12)}
.kill.ac-press .d{transform:scale(.86)}
.screen.narrow .top .count{display:none}.screen.narrow .toast{font-size:10.5px}
.screen.narrow .log{white-space:pre-wrap;word-break:break-all;font-size:10px;line-height:1.4}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation:none!important;transition:none!important}
}
`;

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const bar = (p) => '[' + '#'.repeat(Math.round(p / 10)) + '.'.repeat(10 - Math.round(p / 10)) + ']';

class VmDesk extends HTMLElement {
  constructor() {
    super();
    this.nextId = 1;
    this.spawned = 0;
    this.destroyed = 0;
    this.z = 10;
    this.wins = [];
    this.disposableCount = 0;
    this.laidOut = false;
    this.hudReady = false;
    this._toastTimer = 0;
    this._ptr = 'mouse';
    this._sim = false;   // true while attract mode drives the desk: no announcements, no focus moves, no events
    this._gen = 0;       // bumped on an attract reset so late callbacks of the old run do nothing
    this._initial = null;
    this._attract = new Attract(this, {
      layer: () => this.screen,
      run: (signal) => this._attractRun(signal),
      begin: () => this._attractBegin(),
      end: () => this._attractEnd(),
    });
  }

  static get observedAttributes() { return ['attract']; }

  attributeChangedCallback() { if (this.shadowRoot) this._attract.update(); }

  connectedCallback() {
    if (this.shadowRoot) {
      // re-attached (e.g. moved in the DOM): resume layout tracking
      this.ro && this.ro.observe(this.desk);
      this._attract.connect();
      return;
    }
    const root = this.attachShadow({ mode: 'open' });
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    root.innerHTML = `<style>${CSS}</style>
      <div class="frame">
        <p class="sr" data-ac-note></p>
        <div class="screen" role="application" aria-roledescription="simulated desktop" aria-label="HyperOS desktop simulation. Open the suspicious attachment, then throw its VM away.">
          <div class="top mono" aria-hidden="true"><b>HyperOS</b><span class="chips"></span><span class="count"><span class="hud"><span class="roll" data-k="running">0</span></span> <span data-k="vms">VMs</span> running</span><span class="ac-badge" hidden><i></i>Auto-demo<span class="ac-more"> · click to take over</span></span></div>
          <div class="desk">
            <button class="icon mono fresh" type="button" aria-label="Open ${ATTACHMENT}, a suspicious email attachment, in a new disposable VM">
              ${ICON.file}<span class="nm">${ATTACHMENT}</span><span class="hint" aria-hidden="true">${coarse ? 'tap to open' : 'double-click or press Enter'}</span>
            </button>
            <div class="toast mono" aria-hidden="true">${ICON.check}<span></span></div>
          </div>
          <div class="dock" role="group" aria-label="Dock">
            <button class="tile" type="button" data-app="browser" data-tip="Browser" style="--rgb:${VM.green.rgb}">${ICON.globe}<i class="run"></i></button>
            <button class="tile" type="button" data-app="files" data-tip="Files" style="--rgb:${VM.cyan.rgb}">${ICON.folder}<i class="run"></i></button>
            <span class="sep" aria-hidden="true"></span>
          </div>
        </div>
        <div class="meta" aria-hidden="true"><span class="stats">Spawned <b class="n"><span class="roll" data-k="spawned">0</span></b> · Destroyed <b><span class="roll" data-k="destroyed">0</span></b> · Running <b><span class="roll" data-k="running">0</span></b></span><span>Enter opens · Del throws away · arrows move</span></div>
        <div class="sr" aria-live="polite" aria-atomic="true"></div>
      </div>`;

    this.$ = (s) => root.querySelector(s);
    this.desk = this.$('.desk');
    this.dock = this.$('.dock');
    this.live = this.$('.sr[aria-live]');
    this.icon = this.$('.icon');
    this.screen = this.$('.screen');
    this.acNote = this.$('[data-ac-note]');

    // Desktop metaphor: a mouse single-click selects, a double-click opens.
    // Keyboard (click with detail 0), touch and pen open straight away.
    this.icon.addEventListener('pointerdown', (e) => { this._ptr = e.pointerType || 'mouse'; });
    this.icon.addEventListener('click', (e) => {
      const mouse = e.detail > 0 && this._ptr === 'mouse';
      if (mouse && e.detail === 1) { this.icon.classList.add('sel'); return; }
      if (mouse && e.detail > 2) return;
      this.openAttachment();
    });
    this.icon.addEventListener('blur', () => this.icon.classList.remove('sel'));
    this.dock.addEventListener('click', (e) => {
      const t = e.target.closest('.tile');
      if (!t) return;
      if (t.dataset.app) this.openApp(t.dataset.app);
      else {
        const w = this.wins.find((x) => x.id === t.dataset.vm);
        if (w) this.focusWin(w);
      }
    });
    this.dock.addEventListener('animationend', (e) => e.target.classList.remove('enter', 'bounce', 'gulp'));

    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(this.desk);
    this._attract.connect();
  }

  disconnectedCallback() {
    this._attract.disconnect();
    this.ro && this.ro.disconnect();
    this.wins.forEach((w) => clearTimeout(w.timer));
  }

  /* ---------- attract mode ---------- */
  _attractBegin() {
    this._sim = true;
    this.acNote.textContent = ATTRACT_NOTE;
    this.$('.top').classList.add('ac');
    this.$('.ac-badge').hidden = false;
  }

  // back to a pristine desk: the two initial windows only, counters as they were at first layout
  _attractEnd() {
    this._sim = false;
    this._gen++;
    clearTimeout(this._toastTimer);
    this.$('.toast').classList.remove('show');
    if (this._initial) {
      const keep = new Set(this._initial.ids);
      this.wins.forEach((w) => {
        if (keep.has(w.id)) return;
        w.dying = true;
        clearTimeout(w.timer);
        w.el.getAnimations().forEach((a) => a.cancel());
        w.el.remove();
      });
      this.wins = this.wins.filter((w) => keep.has(w.id));
      this.nextId = this._initial.nextId;
      this.spawned = this._initial.spawned;
    }
    this.destroyed = 0;
    this.disposableCount = 0;
    this.dock.querySelectorAll('.tile.vm').forEach((t) => t.remove());
    this.dock.querySelectorAll('.tile').forEach((t) => t.classList.remove('enter', 'bounce', 'gulp'));
    this.desk.querySelectorAll('.burst').forEach((b) => b.remove());
    this.shadowRoot.querySelectorAll('.ac-hover, .ac-press').forEach((el) => el.classList.remove('ac-hover', 'ac-press'));
    this.icon.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    this.icon.className = 'icon mono fresh';
    const hud = this.hudReady;
    this.hudReady = false;     // counters snap back, no roll
    this.renderStatus();
    this.hudReady = hud;
    if (this.wins.length) this.raise(this.wins[this.wins.length - 1]);
    this.acNote.textContent = '';
    this.$('.top').classList.remove('ac');
    this.$('.ac-badge').hidden = true;
  }

  async _attractRun(signal) {
    const A = this._attract;
    while (!this.laidOut || !this.desk.clientWidth) await sleep(120, signal);
    await sleep(700, signal);
    for (;;) {
      check(signal);
      // 1. the attachment pulses, gets double-clicked, and opens in a fresh disposable VM
      this.icon.classList.add('fresh');
      await A.glide(this.icon, signal, 0.5, 0.42);
      await sleep(700, signal);
      await A.tap(signal, this.icon);
      this.icon.classList.add('sel');
      await sleep(90, signal);
      await A.tap(signal, this.icon);
      const win = this.openAttachment();
      // 2. watch it "encrypt" (the log types itself), from just below the title bar
      await A.glide(win.el, signal, 0.62, 0.62);
      await sleep(3000, signal);
      // 3. hover the red dot until its label unrolls, then throw the VM away
      const kill = win.el.querySelector('.kill');
      await A.glide(kill, signal, 0.5, 0.5);
      kill.classList.add('ac-hover');
      await sleep(750, signal);
      await A.tap(signal, kill);
      this.dispose(win);
      await sleep(420 + 1500, signal);
      await A.glide(this.desk, signal, 0.72, 0.5);
      await sleep(400, signal);
    }
  }

  openAttachment() {
    this.icon.classList.remove('ping', 'sel', 'fresh');
    void this.icon.offsetWidth;
    if (!reduced()) this.icon.classList.add('ping');
    return this.spawnAttachment();
  }

  /* ---------- layout ---------- */
  metrics() {
    const W = this.desk.clientWidth;
    const H = this.desk.clientHeight;
    const narrow = W < 560;
    // wide enough that "vm-1 · Work Pod" plus the app name read in full
    const w = narrow ? Math.max(150, Math.min(W - 100, 270)) : Math.round(clamp(W * 0.3, 250, 330));
    const h = narrow ? 156 : 168;
    return { W, H, narrow, w, h, maxY: Math.max(0, H - 66 - h) };
  }

  onResize() {
    const m = this.metrics();
    if (!m.W) return;
    this.$('.screen').classList.toggle('narrow', m.narrow);
    if (!this.laidOut) {
      this.laidOut = true;
      this.openApp('browser', true, 0);
      this.openApp('files', true, 90);
      this.renderStatus();
      this.hudReady = true;
      this._initial = { ids: this.wins.map((w) => w.id), nextId: this.nextId, spawned: this.spawned };
      return;
    }
    this.wins.forEach((win) => {
      win.w = m.w; win.h = m.h;
      this.place(win, win.x, win.y);
    });
  }

  place(win, x, y) {
    const m = this.metrics();
    win.x = clamp(x, 0, Math.max(0, m.W - win.w - (m.narrow ? 92 : 0)));
    win.y = clamp(y, 0, m.maxY);
    Object.assign(win.el.style, { left: win.x + 'px', top: win.y + 'px', width: win.w + 'px', height: win.h + 'px' });
    win.el.classList.toggle('compact', win.w < 230);
  }

  /* ---------- spawning ---------- */
  openApp(app, silent = false, delay = 0) {
    const existing = this.wins.find((w) => w.app === app && !w.dying);
    if (existing) return this.focusWin(existing);
    const m = this.metrics();
    const isB = app === 'browser';
    // side by side when there is room, otherwise a gentle cascade
    const x = m.narrow ? (isB ? 6 : 18) : isB ? 16 : Math.min(16 + m.w + 20, m.W - m.w - 104);
    const y = m.narrow ? (isB ? 6 : 34) : isB ? 14 : 30;
    const win = this.makeWin({
      app,
      colour: isB ? 'green' : 'cyan',
      title: isB ? 'Work Pod' : 'Files Pod',
      appName: isB ? 'Browser' : 'Files',
      body: isB
        ? `<div class="url mono">${ICON.globe.replace('<svg', '<svg width="11" height="11"')}notes.example/lab-report</div>
           <div class="page"><h4>Lab report, draft 3</h4><div class="ln" style="width:92%"></div><div class="ln" style="width:78%"></div><div class="ln" style="width:85%"></div><div class="ln" style="width:40%"></div></div>`
        : `<ul class="files mono"><li><span>thesis.tex</span><span>42 KB</span></li><li><span>lab-03.csv</span><span>8 KB</span></li><li><span>photos/</span><span>dir</span></li><li><span>resume.pdf</span><span>96 KB</span></li></ul>`,
    });
    this.place(win, x, y);
    this.raise(win);
    this.animateOpen(win, delay);
    if (!silent) {
      this.bounce(this.dock.querySelector(`.tile[data-app="${app}"]`));
      this.focusWin(win);
      this.say(`Opened ${win.appName} in ${win.id}, its own VM.`);
    }
    this.renderStatus();
    return win;
  }

  spawnAttachment() {
    const m = this.metrics();
    const colour = DISPOSABLE_COLOURS[this.disposableCount++ % DISPOSABLE_COLOURS.length];
    const live = this.wins.filter((w) => w.disposable && !w.dying).length;
    const win = this.makeWin({
      app: 'attachment',
      colour,
      disposable: true,
      title: 'disposable',
      appName: ATTACHMENT,
      body: '<div class="log mono"></div>',
    });
    const baseX = m.narrow ? 30 : m.W - m.w - 104;
    const baseY = m.narrow ? 62 : 44;
    this.place(win, baseX - live * 18, baseY + live * 14);

    // dock tile for the new VM: pops in, then bounces once
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `tile vm on mono ${colour}`;
    tile.dataset.vm = win.id;
    tile.dataset.tip = `${win.id} · disposable`;
    tile.style.setProperty('--rgb', VM[colour].rgb);
    tile.setAttribute('aria-label', `${win.id}, disposable VM running ${ATTACHMENT}`);
    tile.innerHTML = `${win.id}<span class="badge">${ICON.hourglass}</span><i class="run"></i>`;
    if (!reduced()) tile.classList.add('enter');
    this.dock.appendChild(tile);
    win.tile = tile;

    this.raise(win);
    this.animateOpen(win);
    this.focusWin(win);
    this.runPayload(win);
    this.renderStatus(true);
    this.say(`Opened ${ATTACHMENT} in ${win.id}, a new disposable VM. Whatever it does stays inside ${win.id}.`);
    return win;
  }

  makeWin({ app, colour, title, appName, body, disposable = false }) {
    const id = `vm-${this.nextId++}`;
    this.spawned++;
    const el = document.createElement('section');
    el.className = 'win';
    el.tabIndex = 0;
    el.setAttribute('aria-roledescription', 'window');
    el.setAttribute('aria-label', `${appName}, running in ${id}${disposable ? ', disposable' : ''}. Press Delete to throw this VM away.`);
    el.style.setProperty('--rgb', VM[colour].rgb);
    el.innerHTML = `
      <div class="bar">
        <button class="kill mono" type="button" aria-label="Throw away ${id} (${appName})"><span class="d"><svg viewBox="0 0 8 8" aria-hidden="true"><path d="M1.5 1.5l5 5M6.5 1.5l-5 5"/></svg></span><span class="lbl" aria-hidden="true">Throw away VM</span></button>
        <span class="tag mono"><span class="dot"></span>${id} · ${title}</span>
        <span class="app">${appName}</span>
      </div>
      <div class="body">${body}</div>
      <div class="foot mono"></div>`;
    const win = { id, app, colour, appName, disposable, el, w: 0, h: 0, x: 0, y: 0, timer: 0 };
    const m = this.metrics();
    win.w = m.w; win.h = m.h;
    this.desk.insertBefore(el, this.$('.toast'));
    this.wins.push(win);

    el.querySelector('.kill').addEventListener('click', () => this.dispose(win));
    el.addEventListener('focusin', () => this.raise(win));
    el.addEventListener('pointerdown', () => this.raise(win));
    el.addEventListener('keydown', (e) => this.onWinKey(e, win));
    this.bindDrag(win);
    return win;
  }

  animateOpen(win, delay = 0) {
    if (reduced() || !win.el.animate) return;
    win.el.animate(
      [
        { opacity: 0, transform: 'scale(.92)' },
        { opacity: 1, transform: 'scale(1.015)', offset: 0.62 },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 360, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }
    );
  }

  bounce(tile) {
    if (!tile || reduced()) return;
    tile.classList.remove('bounce', 'gulp');
    void tile.offsetWidth;
    tile.classList.add('bounce');
  }

  runPayload(win) {
    const log = win.el.querySelector('.log');
    const others = () => this.wins.filter((w) => w !== win && !w.dying).map((w) => w.id).join(', ') || 'none';
    // 'line' types out, 'bar' appears whole, 'set' redraws the last bar
    const steps = [
      ['line', `$ ./${ATTACHMENT}`, 'dim'],
      ['line', '[simulated] encrypting files…', 'hot'],
    ];
    [8, 23, 41, 57, 74, 90, 100].forEach((p, i) => steps.push([i ? 'set' : 'bar', `~/Documents ${bar(p)} ${p}%`]));
    [35, 70, 100].forEach((p, i) => steps.push([i ? 'set' : 'bar', `~/Downloads ${bar(p)} ${p}%`]));
    steps.push(['line', 'wrote ~/READ_ME_NOW.txt', 'hot']);
    steps.push(['line', 'looking for host disk… not here', 'dim']);
    steps.push(() => ['line', `looking for ${others()}… not here`, 'dim']);
    steps.push(['line', `everything it touched lives in ${win.id}.`, 'hot']);

    let last = null;
    const resolve = (s) => (typeof s === 'function' ? s() : s);
    const newLine = (cls) => {
      if (last) last.classList.remove('cur', 'typing');
      last = document.createElement('div');
      last.className = (cls ? cls + ' ' : '') + 'cur';
      log.appendChild(last);
      while (log.children.length > 9) log.firstChild.remove();
      return last;
    };
    this.setFoot(win, `contained · only ${win.id}'s disk is affected`);
    if (reduced()) {
      steps.forEach((s) => {
        const [kind, text, cls = ''] = resolve(s);
        if (kind === 'set' && last) last.textContent = text;
        else newLine(cls).textContent = text;
      });
      return;
    }
    let i = 0;
    const next = () => {
      if (win.dying || i >= steps.length) return;
      const [kind, text, cls = ''] = resolve(steps[i++]);
      if (kind === 'set' && last) { last.textContent = text; win.timer = setTimeout(next, 150); return; }
      const el = newLine(cls);
      if (kind === 'bar') { el.textContent = text; win.timer = setTimeout(next, 150); return; }
      el.classList.add('typing');
      let n = 0;
      const type = () => {
        n = Math.min(text.length, n + (Math.random() < 0.35 ? 2 : 1));
        el.textContent = text.slice(0, n);
        if (n < text.length) win.timer = setTimeout(type, 14 + Math.random() * 22);
        else { el.classList.remove('typing'); win.timer = setTimeout(next, 240); }
      };
      type();
    };
    win.timer = setTimeout(next, 220);
  }

  /* ---------- status ---------- */
  setFoot(win, text, intact = false) {
    const f = win.el.querySelector('.foot');
    const changed = f.textContent !== text;
    f.className = 'foot mono' + (intact ? ' intact' : '');
    f.innerHTML = `${intact ? ICON.check : '<span class="dot" style="background:rgb(var(--rgb))"></span>'}<span></span>`;
    f.lastChild.textContent = text;
    if (changed && intact && !reduced()) { void f.offsetWidth; f.classList.add('flash'); }
  }

  // HUD numbers roll up (or down) when they change
  setNum(key, n) {
    this.shadowRoot.querySelectorAll(`[data-k="${key}"]`).forEach((el) => {
      const prev = Number(el.textContent);
      if (prev === n) return;
      el.textContent = String(n);
      if (!this.hudReady || reduced() || !el.animate) return;
      const dir = n > prev ? 1 : -1;
      el.animate(
        [{ transform: `translateY(${dir * 90}%)`, opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
        { duration: 300, easing: 'cubic-bezier(.34,1.56,.64,1)' }
      );
    });
  }

  renderStatus() {
    const live = this.wins.filter((w) => !w.dying);
    const bad = live.filter((w) => w.disposable).map((w) => w.id);
    live.filter((w) => !w.disposable).forEach((w) => {
      if (bad.length) this.setFoot(w, `intact · ${bad.join(', ')} can't reach this disk`, true);
      else this.setFoot(w, 'running · own kernel, own disk');
    });
    this.$('.chips').innerHTML = live
      .map((w) => `<span class="chip"><span class="dot" style="--c:${VM[w.colour].hex}"></span>${w.id}${w.disposable ? ' · disposable' : ''}</span>`)
      .join('');
    this.setNum('running', live.length);
    this.setNum('spawned', this.spawned);
    this.setNum('destroyed', this.destroyed);
    this.$('[data-k="vms"]').textContent = live.length === 1 ? 'VM' : 'VMs';
    this.dock.querySelectorAll('.tile[data-app]').forEach((t) => {
      const w = live.find((x) => x.app === t.dataset.app);
      t.classList.toggle('on', !!w);
      const name = t.dataset.app === 'browser' ? 'Browser' : 'Files';
      t.dataset.tip = w ? `${name} · ${w.id}` : `Open ${name}`;
      t.setAttribute('aria-label', w ? `${name}, running in ${w.id}. Focus window` : `Open ${name} in a fresh VM`);
    });
  }

  say(msg) {
    if (this._sim) return;   // attract mode stays silent
    this.live.textContent = '';
    setTimeout(() => { this.live.textContent = msg; }, 30);
  }

  toast(msg) {
    const t = this.$('.toast');
    t.querySelector('span').textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  /* ---------- focus / z ---------- */
  raise(win) {
    if (win.dying) return;
    win.el.style.zIndex = ++this.z;
    this.wins.forEach((w) => w.el.classList.toggle('front', w === win));
  }

  focusWin(win) {
    this.raise(win);
    if (!this._sim) win.el.focus({ preventScroll: true });
  }

  onWinKey(e, win) {
    if (e.target !== win.el) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.dispose(win);
      return;
    }
    const step = e.shiftKey ? 40 : 12;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (d) {
      e.preventDefault();
      this.place(win, win.x + d[0], win.y + d[1]);
    }
  }

  bindDrag(win) {
    const bar = win.el.querySelector('.bar');
    let start = null;
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.kill') || win.dying) return;
      e.preventDefault();
      this.raise(win);
      start = { px: e.clientX, py: e.clientY, x: win.x, y: win.y, id: e.pointerId };
      bar.setPointerCapture(e.pointerId);
      win.el.classList.add('dragging');
    });
    bar.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      this.place(win, start.x + e.clientX - start.px, start.y + e.clientY - start.py);
    });
    const end = (e) => {
      if (!start || e.pointerId !== start.id) return;
      start = null;
      win.el.classList.remove('dragging');
      win.el.focus({ preventScroll: true });
    };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }

  /* ---------- the good part ---------- */
  burst(win, cx, cy, width) {
    const b = document.createElement('div');
    b.className = 'burst';
    b.style.cssText = `left:${cx}px;top:${cy}px;--rgb:${VM[win.colour].rgb};--w:${Math.round(width)}px`;
    const scan = document.createElement('span');
    scan.className = 'scan';
    b.appendChild(scan);
    this.desk.appendChild(b);
    scan.animate(
      [{ transform: 'scaleX(1.05)', opacity: 1 }, { transform: 'scaleX(.6)', opacity: 0.8, offset: 0.4 }, { transform: 'scaleX(0)', opacity: 0 }],
      { duration: 380, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }
    );
    for (let k = 0; k < 18; k++) {
      const p = document.createElement('i');
      const x0 = (Math.random() - 0.5) * width * 0.8;
      const dx = Math.sign(x0 || 1) * (16 + Math.random() * width * 0.3);
      const dy = (Math.random() - 0.5) * 56;
      p.style.left = x0 + 'px';
      b.appendChild(p);
      p.animate(
        [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(.3)`, opacity: 0 }],
        { duration: 380 + Math.random() * 320, easing: 'cubic-bezier(.1,.7,.2,1)', fill: 'forwards' }
      );
    }
    setTimeout(() => b.remove(), 760);
  }

  dispose(win) {
    if (win.dying) return;
    win.dying = true;
    clearTimeout(win.timer);
    this.destroyed++;
    const msg = `${win.id} destroyed. Nothing else was touched.`;
    const gen = this._gen;
    if (win.disposable && !this._sim) complete(this);

    // where does it go? its own dock tile, or the app's tile
    const tile = win.tile || this.dock.querySelector(`.tile[data-app="${win.app}"]`);
    const finish = () => {
      if (gen !== this._gen) return;   // the desk was reset meanwhile
      win.el.remove();
      this.wins = this.wins.filter((w) => w !== win);
      if (win.tile) {
        if (reduced()) win.tile.remove();
        else {
          win.tile.classList.remove('enter');
          win.tile.classList.add('leave');
          setTimeout(() => win.tile.remove(), 230);
        }
      } else if (tile && !reduced()) {
        tile.classList.remove('gulp', 'bounce'); void tile.offsetWidth; tile.classList.add('gulp');
      }
      this.renderStatus();
      this.toast(msg);
    };

    // move focus somewhere sensible before the element goes away
    const next = this.wins.filter((w) => !w.dying).sort((a, b) => (+b.el.style.zIndex) - (+a.el.style.zIndex))[0];
    if (!this._sim && this.shadowRoot.activeElement && win.el.contains(this.shadowRoot.activeElement)) {
      if (win.disposable || !next) (win.disposable ? this.icon : tile || this.icon).focus({ preventScroll: true });
      else this.focusWin(next);
    }
    this.say(msg);
    this.renderStatus();

    if (reduced() || !win.el.animate) return finish();

    win.el.getAnimations().forEach((a) => a.cancel());
    const wr = win.el.getBoundingClientRect();
    const dr = this.desk.getBoundingClientRect();
    const tr = (tile || this.dock).getBoundingClientRect();
    const dx = tr.left + tr.width / 2 - (wr.left + wr.width / 2);
    const dy = tr.top + tr.height / 2 - (wr.top + wr.height / 2);
    win.el.classList.add('disposing');
    win.el.style.zIndex = 8999;
    const anim = win.el.animate(
      [
        { transform: 'translate(0,0) scale(1,1)', filter: 'brightness(1)', opacity: 1, offset: 0 },
        { transform: 'translate(0,0) scale(1.02,1)', filter: 'brightness(1.6)', opacity: 1, offset: 0.12 },
        { transform: 'translate(0,0) scale(1,0.03)', filter: 'brightness(2.4)', opacity: 1, offset: 0.45 },
        { transform: `translate(${dx * 0.35}px,${dy * 0.35}px) scale(0.35,0.03)`, filter: 'brightness(2)', opacity: 0.9, offset: 0.7 },
        { transform: `translate(${dx}px,${dy}px) scale(0.04,0.02)`, filter: 'brightness(1.5)', opacity: 0, offset: 1 },
      ],
      { duration: 420, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }
    );
    // the instant it flattens to a line, it sparks
    setTimeout(() => gen === this._gen && this.burst(win, wr.left - dr.left + wr.width / 2, wr.top - dr.top + wr.height / 2, wr.width), 165);
    anim.onfinish = finish;
  }
}

if (!customElements.get('vm-desk')) customElements.define('vm-desk', VmDesk);

export { VmDesk };
