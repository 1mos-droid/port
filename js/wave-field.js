/**
 * <wave-field> — a quiet 2D wave tank behind the hero.
 *
 * Physics: the damped scalar wave equation  u_tt = c^2 ∇²u − γ u_t  on a
 * coarse grid (one node per rendered dot), integrated with leapfrog and the
 * isotropic 9-point Laplacian (r² = (c dt/dx)² = 0.5, stable up to 0.75).
 * A sponge layer near the edges absorbs outgoing waves, so ripples leave
 * the frame instead of ringing forever.
 *
 *   Idle      two faint point sources, almost in phase (detuned by 0.3%),
 *             give the classic two-source interference pattern whose nodal
 *             lines drift very slowly as the phase difference walks.
 *   Pointer   moving the pointer over the parent drops small Gaussian
 *             displacements (rate-limited); click / tap drops a bigger one.
 *             Crossing rings superpose linearly: interference is real.
 *
 * Rendering (WebGL points, one draw call; Canvas 2D fallback): a fine dot matrix in --text at a few % alpha; dot size and alpha
 * follow |u|, crests lean toward --accent, and a slight gradient offset gives
 * a refractive shimmer. The field fades out under the left text column so it
 * never costs the hero text contrast. Tunable from CSS on the host or any
 * ancestor:
 *   --wave-mask-from  fraction of width where the field starts (default .40)
 *   --wave-mask-to    fraction of width where it is fully on   (default .62)
 *   --wave-intensity  alpha multiplier, 0..4                    (default 1)
 * Below 1024px wide the field is uniformly dimmed instead.
 *
 * Budget: < 2 ms/frame, DPR capped at 1.5, pauses offscreen and when the tab
 * is hidden. prefers-reduced-motion: one static frame of the settled
 * interference pattern, no animation, no pointer response.
 * The last frame's cost (ms) is exposed as el.frameMs for profiling.
 */

const R2 = 0.5;                 // (c dt / dx)^2
const C = Math.sqrt(R2);        // cells per step
const STEPS_PER_SEC = 24;       // sim clock; rendering interpolates between steps
const GAMMA = 0.009;            // uniform loss per step
const SPONGE = 7;               // absorbing border width in cells
const LAMBDA = 10;              // ambient wavelength in cells
const OMEGA = (2 * Math.PI * C) / LAMBDA; // rad per step (non-dispersive estimate)
const DETUNE = 1.003;
const SRC_AMP = 0.08;
const MAX_NODES = 9000;
const MIN_SPACING = 12;         // CSS px between dots
const DPR_CAP = 1.5;
const LEVELS = 10;              // 2D-fallback intensity buckets
const GAIN = 5;                 // height -> visual soft-clamp gain
const A_TEXT = 0.12;            // peak dot alpha in --text
const A_ACCENT = 0.20;          // peak dot alpha on crests in --accent
const PREWARM = 360;            // steps run before the first frame (settles sources)

function parseRGB(s) {
  const m = s && s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  return m ? `rgb(${m[1]},${m[2]},${m[3]})` : null;
}

class WaveField extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{position:absolute;inset:0;z-index:0;display:block;pointer-events:none;contain:strict;overflow:hidden}
      canvas{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity 1.4s ease}
      canvas.on{opacity:1}
      .p{position:absolute;width:0;height:0;overflow:hidden}
      .t{color:var(--text,#0a0a0a)} .a{color:var(--accent,#ff5b26)}
      @media (prefers-reduced-motion: reduce){canvas{transition:none}}
    </style><canvas></canvas><i class="p t"></i><i class="p a"></i>`;
    this.canvas = root.querySelector('canvas');
    this.gl = this.initGL();
    this.ctx = this.gl ? null : this.canvas.getContext('2d', { alpha: true });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.update(); });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false; this.gl = this.initGL();
      if (this.cols) { this.uploadStatic(); this.draw(1); }
      this.update();
    });
    this.probeText = root.querySelector('.t');
    this.probeAccent = root.querySelector('.a');
    this.colText = 'rgb(10,10,10)';
    this.colAccent = 'rgb(255,91,38)';
    this.frameMs = 0;
    this.cols = 0; this.rows = 0;
    this.inView = true;
    this.raf = 0;
    this.lastT = 0; this.acc = 0; this.step = 0;
    this.lastDrop = 0; this.lastPX = 0; this.lastPY = 0; this.lastPT = 0;
    this.tick = this.tick.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onDown = this.onDown.bind(this);
    this.onVis = this.update.bind(this);
    this.onTheme = () => requestAnimationFrame(() => { this.readColors(); if (!this.raf) this.draw(1); });
    this.onMotion = () => { this.bindPointer(); this.update(); if (this.reduced) this.draw(1); };
  }

  connectedCallback() {
    this.setAttribute('aria-hidden', 'true');
    this.mqMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.mqDark = matchMedia('(prefers-color-scheme: dark)');
    this.mqMotion.addEventListener('change', this.onMotion);
    this.mqDark.addEventListener('change', this.onTheme);
    this.mo = new MutationObserver(this.onTheme);
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this);
    this.io = new IntersectionObserver((e) => { this.inView = e[e.length - 1].isIntersecting; this.update(); });
    this.io.observe(this);
    document.addEventListener('visibilitychange', this.onVis);
    this.target = this.parentElement || window;
    this.readColors();
    this.bindPointer();
  }

  disconnectedCallback() {
    this.mqMotion.removeEventListener('change', this.onMotion);
    this.mqDark.removeEventListener('change', this.onTheme);
    this.mo.disconnect(); this.ro.disconnect(); this.io.disconnect();
    document.removeEventListener('visibilitychange', this.onVis);
    this.unbindPointer();
    cancelAnimationFrame(this.raf); this.raf = 0;
  }

  get reduced() { return this.mqMotion && this.mqMotion.matches; }

  bindPointer() {
    this.unbindPointer();
    if (this.reduced || !this.target) return;
    this.target.addEventListener('pointermove', this.onMove, { passive: true });
    this.target.addEventListener('pointerdown', this.onDown, { passive: true });
    this.bound = this.target;
  }

  unbindPointer() {
    if (!this.bound) return;
    this.bound.removeEventListener('pointermove', this.onMove);
    this.bound.removeEventListener('pointerdown', this.onDown);
    this.bound = null;
  }

  readColors() {
    this.colText = parseRGB(getComputedStyle(this.probeText).color) || this.colText;
    this.colAccent = parseRGB(getComputedStyle(this.probeAccent).color) || this.colAccent;
    const v3 = (c) => c.match(/[\d.]+/g).map((x) => x / 255);
    this.rgbText = v3(this.colText); this.rgbAccent = v3(this.colAccent);
    const cs = getComputedStyle(this);
    const f = parseFloat(cs.getPropertyValue('--wave-mask-from'));
    const t = parseFloat(cs.getPropertyValue('--wave-mask-to'));
    const from = Number.isFinite(f) ? f : 0.40;
    const to = Number.isFinite(t) ? t : 0.62;
    const k = parseFloat(cs.getPropertyValue('--wave-intensity'));
    this.intensity = Number.isFinite(k) ? Math.max(0, Math.min(k, 4)) : 1;
    if (from !== this.maskFrom || to !== this.maskTo) {
      this.maskFrom = from; this.maskTo = to;
      if (this.cols) { this.buildMask(); this.uploadStatic(); }
    }
  }

  resize() {
    const w = this.clientWidth, h = this.clientHeight;
    if (!w || !h) return;
    if (w === this.w && h === this.h) return;
    const sameGrid = this.w && Math.abs(w - this.w) < 2 && Math.abs(h - this.h) < 80; // mobile URL bar
    this.w = w; this.h = h;
    const dpr = Math.min(devicePixelRatio || 1, DPR_CAP);
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    if (!sameGrid || !this.cols) {
      const sp = Math.max(MIN_SPACING, Math.sqrt((w * h) / MAX_NODES));
      this.sp = sp;
      this.cols = Math.floor(w / sp) + 2;
      this.rows = Math.floor(h / sp) + 2;
      const n = this.cols * this.rows;
      this.u = new Float32Array(n);
      this.u0 = new Float32Array(n);
      this.tmp = new Float32Array(n);
      this.view = new Float32Array(n);
      this.damp = new Float32Array(n);
      for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) {
        const d = Math.min(i, j, this.cols - 1 - i, this.rows - 1 - j);
        const s = d < SPONGE ? (1 - d / SPONGE) : 0;
        this.damp[j * this.cols + i] = GAMMA + 0.22 * s * s;
      }
      // Ambient sources: right half, one high, one low, so the nodal
      // hyperbolas fan out across the open (unmasked) side.
      const narrow = w < 1024;
      this.srcs = [
        [Math.round(this.cols * (narrow ? 0.25 : 0.70)), Math.round(this.rows * 0.18), 1],
        [Math.round(this.cols * (narrow ? 0.75 : 0.86)), Math.round(this.rows * 0.80), DETUNE],
      ];
      this.step = 0;
      for (let k = 0; k < PREWARM; k++) this.simStep();
    }
    this.ox = (w - (this.cols - 1) * this.sp) / 2;
    this.oy = (h - (this.rows - 1) * this.sp) / 2;
    this.buildMask();
    this.uploadStatic();
    this.draw(1);
    this.canvas.classList.add('on');
    this.update();
  }

  buildMask() {
    const { cols, rows, sp } = this;
    this.mask = new Float32Array(cols * rows);
    const narrow = this.w < 1024;
    for (let j = 0; j < rows; j++) {
      const y = (this.oy + j * sp) / this.h;
      const vy = Math.min(1, y / 0.12, (1 - y) / 0.12); // soft top/bottom
      for (let i = 0; i < cols; i++) {
        const x = (this.ox + i * sp) / this.w;
        let m;
        if (narrow) m = 0.45;
        else {
          const t = Math.min(1, Math.max(0, (x - this.maskFrom) / (this.maskTo - this.maskFrom)));
          m = t * t * (3 - 2 * t);
        }
        this.mask[j * cols + i] = m * Math.max(0, vy);
      }
    }
  }

  simStep() {
    const { cols, rows, u, u0, tmp, damp } = this;
    const n = this.step++;
    // Sources: smooth ramp-in, Gaussian footprint (sigma ~1 cell).
    const ramp = Math.min(1, n / 120);
    for (const [si, sj, det] of this.srcs) {
      const f = SRC_AMP * ramp * Math.sin(OMEGA * det * n);
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const i = si + di, j = sj + dj;
        if (i < 1 || j < 1 || i >= cols - 1 || j >= rows - 1) continue;
        u[j * cols + i] += f * Math.exp(-(di * di + dj * dj) / 2);
      }
    }
    const k = R2 / 6;
    for (let j = 1; j < rows - 1; j++) {
      let p = j * cols + 1;
      for (let i = 1; i < cols - 1; i++, p++) {
        const lap = 4 * (u[p - 1] + u[p + 1] + u[p - cols] + u[p + cols])
          + u[p - cols - 1] + u[p - cols + 1] + u[p + cols - 1] + u[p + cols + 1]
          - 20 * u[p];
        const g = damp[p];
        tmp[p] = (2 * u[p] - (1 - g) * u0[p] + k * lap) / (1 + g);
      }
    }
    // rotate buffers: u0 <- u, u <- tmp
    this.u0 = u; this.u = tmp; this.tmp = u0;
  }

  drop(cx, cy, amp, sigma) {
    const { cols, rows, u, u0 } = this;
    const gi = (cx - this.ox) / this.sp, gj = (cy - this.oy) / this.sp;
    const R = Math.ceil(sigma * 3);
    const i0 = Math.round(gi), j0 = Math.round(gj);
    for (let j = j0 - R; j <= j0 + R; j++) {
      if (j < 1 || j >= rows - 1) continue;
      for (let i = i0 - R; i <= i0 + R; i++) {
        if (i < 1 || i >= cols - 1) continue;
        const d2 = (i - gi) ** 2 + (j - gj) ** 2;
        const v = amp * Math.exp(-d2 / (2 * sigma * sigma));
        u[j * cols + i] += v; u0[j * cols + i] += v; // displacement, zero velocity
      }
    }
  }

  local(e) {
    const r = this.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    return x < 0 || y < 0 || x > r.width || y > r.height ? null : [x, y];
  }

  onMove(e) {
    if (e.pointerType === 'touch' || !this.raf) return;
    const t = e.timeStamp;
    if (t - this.lastDrop < 55) return;
    const p = this.local(e);
    if (!p) return;
    const dt = Math.max(1, t - this.lastPT);
    const speed = Math.hypot(p[0] - this.lastPX, p[1] - this.lastPY) / dt; // px/ms
    this.lastPX = p[0]; this.lastPY = p[1]; this.lastPT = t;
    if (t - this.lastDrop > 400 || speed < 0.05) { this.lastDrop = t; return; } // first sample / resting
    this.lastDrop = t;
    this.drop(p[0], p[1], Math.min(0.55, 0.12 + speed * 0.25), 1.1);
  }

  onDown(e) {
    if (!this.raf) return;
    const p = this.local(e);
    if (p) this.drop(p[0], p[1], 1.6, 1.8);
  }

  update() {
    const run = this.isConnected && this.inView && !document.hidden && !this.reduced && this.cols > 0 && !this.lost;
    if (run && !this.raf) { this.lastT = 0; this.raf = requestAnimationFrame(this.tick); }
    else if (!run && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
  }

  tick(now) {
    this.raf = requestAnimationFrame(this.tick);
    const t0 = performance.now();
    const dt = this.lastT ? Math.min(0.1, (now - this.lastT) / 1000) : 0;
    this.lastT = now;
    this.acc += dt * STEPS_PER_SEC;
    let steps = 0;
    while (this.acc >= 1 && steps < 4) { this.simStep(); this.acc -= 1; steps++; }
    if (this.acc >= 1) this.acc = 0;
    this.draw(this.acc);
    this.frameMs = performance.now() - t0;
  }

  // Field -> per-dot data: [height, dI, dJ] interpolated between sim steps.
  fill(alpha) {
    const { cols, rows, u, u0, view, attr } = this;
    const n = cols * rows;
    for (let p = 0; p < n; p++) view[p] = u0[p] + (u[p] - u0[p]) * alpha;
    let k = 0;
    for (let j = 1; j < rows - 1; j++) for (let i = 1, p = j * cols + 1; i < cols - 1; i++, p++) {
      attr[k++] = view[p];
      attr[k++] = view[p + 1] - view[p - 1];
      attr[k++] = view[p + cols] - view[p - cols];
    }
  }

  draw(alpha) {
    if (!this.cols) return;
    this.fill(alpha);
    if (this.gl) this.drawGL(); else this.draw2D();
  }

  initGL() {
    const gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `
      attribute vec3 aPos;   // x, y (CSS px), mask
      attribute vec3 aWave;  // height, dI, dJ
      uniform vec2 uRes; uniform float uDpr, uSp, uGain;
      varying float vA, vC, vR;
      float th(float x){ float e = exp(-2.0 * abs(x)); return sign(x) * (1.0 - e) / (1.0 + e); }
      void main(){
        float v = th(aWave.x * uGain);
        float a = v > 0.0 ? v : -0.55 * v;          // troughs quieter than crests
        float q = aPos.z * (0.14 + 0.86 * a);
        vec2 g = vec2(th(aWave.y * uGain), th(aWave.z * uGain)) * uSp * 0.22; // refractive shimmer
        vec2 p = aPos.xy - g;
        float r = (0.45 + 1.2 * q) * uDpr;           // radius in device px
        vR = r; vA = q; vC = smoothstep(0.32, 0.75, v);
        gl_PointSize = aPos.z < 0.02 ? 0.0 : ceil(2.0 * r + 2.0);
        gl_Position = vec4(p / uRes * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
      }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform vec3 uText, uAccent; uniform float uAText, uAAccent;
      varying float vA, vC, vR;
      void main(){
        float d = length(gl_PointCoord - 0.5) * (2.0 * vR + 2.0);
        float cov = clamp(vR - d + 0.5, 0.0, 1.0);
        vec3 col = mix(uText, uAccent, vC * 0.85);
        float a = cov * vA * mix(uAText, uAAccent, vC);
        gl_FragColor = vec4(col * a, a);
      }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const U = (n) => gl.getUniformLocation(prog, n);
    this.U = { res: U('uRes'), dpr: U('uDpr'), sp: U('uSp'), gain: U('uGain'), text: U('uText'), accent: U('uAccent'), aT: U('uAText'), aA: U('uAAccent') };
    this.bPos = gl.createBuffer(); this.bWave = gl.createBuffer();
    const lp = gl.getAttribLocation(prog, 'aPos'), lw = gl.getAttribLocation(prog, 'aWave');
    gl.enableVertexAttribArray(lp); gl.bindBuffer(gl.ARRAY_BUFFER, this.bPos); gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(lw); gl.bindBuffer(gl.ARRAY_BUFFER, this.bWave); gl.vertexAttribPointer(lw, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    return gl;
  }

  // Static per-dot data (position + mask). Called after resize / mask change.
  uploadStatic() {
    const { cols, rows, sp, mask } = this;
    const n = (cols - 2) * (rows - 2);
    this.count = n;
    this.pos = new Float32Array(n * 3);
    this.attr = new Float32Array(n * 3);
    let k = 0;
    for (let j = 1; j < rows - 1; j++) for (let i = 1; i < cols - 1; i++) {
      this.pos[k++] = this.ox + i * sp; this.pos[k++] = this.oy + j * sp; this.pos[k++] = mask[j * cols + i];
    }
    const gl = this.gl;
    if (!gl) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bPos); gl.bufferData(gl.ARRAY_BUFFER, this.pos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bWave); gl.bufferData(gl.ARRAY_BUFFER, this.attr.byteLength, gl.DYNAMIC_DRAW);
  }

  drawGL() {
    const { gl, U } = this;
    if (gl.isContextLost()) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bWave); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.attr);
    gl.uniform2f(U.res, this.w, this.h);
    gl.uniform1f(U.dpr, this.dpr);
    gl.uniform1f(U.sp, this.sp);
    gl.uniform1f(U.gain, GAIN);
    gl.uniform3fv(U.text, this.rgbText);
    gl.uniform3fv(U.accent, this.rgbAccent);
    gl.uniform1f(U.aT, A_TEXT * this.intensity);
    gl.uniform1f(U.aA, A_ACCENT * this.intensity);
    gl.drawArrays(gl.POINTS, 0, this.count);
  }

  // Fallback without WebGL: square dots bucketed by intensity, one fill per bucket.
  draw2D() {
    const { ctx, pos, attr, dpr, sp } = this;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const paths = [];
    for (let k = 0; k < this.count; k++) {
      const m = pos[k * 3 + 2];
      if (m < 0.02) continue;
      const v = Math.tanh(attr[k * 3] * GAIN);
      const q = m * (0.14 + 0.86 * (v > 0 ? v : -0.55 * v));
      const b = Math.round(q * (LEVELS - 1));
      if (b <= 0) continue;
      const idx = b + (v > 0.5 ? LEVELS : 0);
      const r = 0.45 + 1.2 * (b / (LEVELS - 1));
      const x = pos[k * 3] - Math.tanh(attr[k * 3 + 1] * GAIN) * sp * 0.22;
      const y = pos[k * 3 + 1] - Math.tanh(attr[k * 3 + 2] * GAIN) * sp * 0.22;
      (paths[idx] || (paths[idx] = new Path2D())).rect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let b = 1; b < LEVELS; b++) {
      const q = b / (LEVELS - 1);
      if (paths[b]) { ctx.globalAlpha = A_TEXT * this.intensity * q; ctx.fillStyle = this.colText; ctx.fill(paths[b]); }
      if (paths[b + LEVELS]) { ctx.globalAlpha = A_ACCENT * this.intensity * q; ctx.fillStyle = this.colAccent; ctx.fill(paths[b + LEVELS]); }
    }
    ctx.globalAlpha = 1;
  }
}

if (!customElements.get('wave-field')) customElements.define('wave-field', WaveField);
