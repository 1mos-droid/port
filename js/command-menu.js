// <command-menu>: a ⌘K / Ctrl+K command palette built from the live page.
// Opens with ⌘K, Ctrl+K, "/" (outside text fields), el.open(), or a click on any [data-command-menu].

const I = {
  hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  down: '<path d="M12 3v12m-5-5 5 5 5-5M4 21h16"/>',
  theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
  out: '<path d="M7 17 17 7M8 7h9v9"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

const CSS = `
:host{--c-s:var(--surface,var(--sheet-bg,#151517));--c-s2:var(--surface-2,#1E1E21);--c-l:var(--line,var(--rule,#232326));
--c-t:var(--text,var(--ink,#EDEDEC));--c-t2:var(--text-2,var(--muted,#9A9A98));--c-a:var(--accent,#FF5B26);
--f-s:var(--font-sans,ui-sans-serif,system-ui,sans-serif);--f-m:var(--font-mono,ui-monospace,monospace)}
dialog{box-sizing:border-box;width:min(640px,92vw);max-width:none;max-height:none;margin:18vh auto auto;padding:0;
border:1px solid var(--c-l);border-radius:16px;background:var(--c-s);color:var(--c-t);font:14px/1.4 var(--f-s);overflow:hidden;
box-shadow:0 32px 96px -16px rgba(0,0,0,.5),0 12px 32px -12px rgba(0,0,0,.35);animation:in .16s cubic-bezier(.2,.7,.1,1)}
dialog::backdrop{background:rgba(8,8,10,.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:fi .16s ease-out}
dialog.out{animation:out .12s ease-in forwards}dialog.out::backdrop{animation:fo .12s ease-in forwards}
@keyframes in{from{opacity:0;transform:scale(.98)}}@keyframes out{to{opacity:0;transform:scale(.98)}}
@keyframes fi{from{opacity:0}}@keyframes fo{to{opacity:0}}
.q{display:flex;align-items:center;gap:12px;height:56px;padding:0 18px;border-bottom:1px solid var(--c-l);color:var(--c-t2)}
input{flex:1;min-width:0;height:100%;border:0;outline:0;background:none;color:var(--c-t);font:16px var(--f-s);letter-spacing:-.01em}
input::placeholder{color:var(--c-t2)}
.l{position:relative;max-height:min(52vh,400px);overflow:auto;overscroll-behavior:contain;padding:6px 0 8px;scrollbar-width:thin}
.g{font:500 11px var(--f-m);letter-spacing:.04em;text-transform:uppercase;color:var(--c-t2);padding:12px 22px 6px}
.o{position:relative;z-index:1;display:flex;align-items:center;gap:12px;height:44px;margin:0 8px;padding:0 14px;border-radius:10px;cursor:pointer;user-select:none}
.o svg{flex:none;color:var(--c-t2);transition:color .15s}.o[aria-selected=true] svg{color:var(--c-t)}
.t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.f .t{color:var(--c-t2)}mark{background:none;color:var(--c-t);font-weight:600}
.h{font:11px var(--f-m);letter-spacing:.04em;color:var(--c-t2);display:flex;align-items:center;gap:8px}
.e{opacity:0;transition:opacity .15s}.o[aria-selected=true] .e{opacity:1}
.ok .h,.ok svg{color:var(--c-t)}
.bar{position:absolute;z-index:0;top:0;left:8px;right:8px;height:44px;border-radius:10px;background:var(--c-s2);
transition:transform .2s cubic-bezier(.3,.8,.2,1),opacity .15s;will-change:transform}

.bar[hidden]{display:block;opacity:0}.bar.n{transition:none}
.x{padding:28px 22px;color:var(--c-t2);text-align:center}
.ft{display:flex;gap:18px;align-items:center;height:40px;padding:0 18px;border-top:1px solid var(--c-l);font:11px var(--f-m);color:var(--c-t2)}
kbd{font:inherit;display:inline-block;min-width:10px;text-align:center;padding:1px 5px;margin-right:4px;border:1px solid var(--c-l);border-radius:5px;background:var(--c-s2);color:var(--c-t)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (prefers-reduced-motion:reduce){dialog,dialog::backdrop,dialog.out,dialog.out::backdrop{animation:none}.bar,.e,.o svg{transition:none}}
@media (max-width:480px){.ft span:last-child{display:none}}`;

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Read text the way assistive tech does: skip aria-hidden decoration (e.g. the per-word heading spans).
const txt = (el) => {
  if (!el) return "";
  const c = el.cloneNode(true);
  c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return c.textContent.replace(/\s+/g, " ").trim();
};
const fold = (s) => [...s].map((c) => c.normalize("NFD")[0].toLowerCase()).join("");
const deepActive = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function match(q, s) {
  const t = fold(s), at = t.indexOf(q);
  if (at > -1) return { score: 100 - at + (at === 0 || t[at - 1] === " " ? 20 : 0), idx: [...q].map((_, i) => at + i) };
  const cs = q.replace(/\s+/g, "");
  let i = 0, prev = -2, score = 0; const idx = [];
  for (const c of cs) {
    const j = t.indexOf(c, i); if (j < 0) return null;
    score += (j === prev + 1 ? 3 : 1) + (j === 0 || t[j - 1] === " " ? 2 : 0);
    idx.push(j); prev = j; i = j + 1;
  }
  return { score, idx };
}

class CommandMenu extends HTMLElement {
  constructor() {
    super();
    const r = this.attachShadow({ mode: "open" });
    r.innerHTML = `<style>${CSS}</style><dialog aria-label="Command menu">
<div class="q">${svg("search")}<input type="text" role="combobox" aria-expanded="true" aria-controls="lb" aria-autocomplete="list" aria-label="Search commands" placeholder="Type a command or search…" autocomplete="off" spellcheck="false"></div>
<div class="l" id="lb" role="listbox" aria-label="Commands"><div class="bar" hidden></div><div class="w"></div></div>
<div class="ft"><span><kbd>↑</kbd><kbd>↓</kbd>navigate</span><span><kbd>↵</kbd>select</span><span><kbd>esc</kbd>close</span></div>
<div class="sr" role="status" aria-live="polite"></div></dialog>`;
    this.d = r.querySelector("dialog"); this.in = r.querySelector("input"); this.l = r.querySelector(".l");
    this.w = r.querySelector(".w"); this.bar = r.querySelector(".bar"); this.st = r.querySelector("[role=status]");
    this.items = []; this.shown = []; this.a = -1;
    this.in.addEventListener("input", () => this.render());
    this.in.addEventListener("keydown", (e) => this.key(e));
    this.d.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); this.close(); } });
    this.d.addEventListener("cancel", (e) => { e.preventDefault(); this.close(); });
    this.d.addEventListener("close", () => this.d.classList.remove("out"));
    this.d.addEventListener("click", (e) => { if (e.target === this.d) this.close(); });
    this.l.addEventListener("pointermove", (e) => { const o = e.target.closest(".o"); if (o) this.set(+o.dataset.i, false); });
    this.l.addEventListener("click", (e) => { const o = e.target.closest(".o"); if (o) this.run(this.shown[+o.dataset.i]); });
    this.onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); this.d.open ? this.close() : this.open(); }
      else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !this.d.open) {
        const a = deepActive();
        if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
        e.preventDefault(); this.open();
      }
    };
    this.onClick = (e) => { if (e.target.closest && e.target.closest("[data-command-menu]")) { e.preventDefault(); this.open(); } };
  }
  connectedCallback() { document.addEventListener("keydown", this.onKey); document.addEventListener("click", this.onClick); }
  disconnectedCallback() { document.removeEventListener("keydown", this.onKey); document.removeEventListener("click", this.onClick); }

  collect() {
    const out = [], q = (s) => document.querySelector(s);
    const secs = [...document.querySelectorAll("main section[id]")].filter((s) => !s.parentElement.closest("article, section[id]"));
    const c = q("#contact"); if (c && !secs.includes(c)) secs.push(c);
    secs.forEach((s, n) => {
      const h = s.querySelector("h1, h2, h3");
      out.push({ g: "Navigate", t: s.id === "top" ? "Top of page" : (txt(h) || s.getAttribute("aria-label") || s.id), k: s.id + (n ? "" : " top home intro"), h: "Section", i: "hash", go: () => this.goto(s, h) });
    });
    let ps = [...document.querySelectorAll("[data-project]")];
    if (!ps.length) ps = [...new Set(document.querySelectorAll("#work article, .project"))];
    ps.forEach((p) => {
      const h = p.querySelector("h3, h2");
      out.push({ g: "Projects", t: (p.dataset.project || "").trim() || txt(h), k: "project case study " + txt(p.querySelector("p")), h: "Project", i: "box",
        go: () => { const d = p.querySelector("details"); if (d) d.open = true; this.goto(p, h); } });
    });
    const mail = q('a[href^="mailto:"]');
    if (mail) {
      const em = decodeURIComponent(mail.getAttribute("href").slice(7).split("?")[0]);
      out.push({ g: "Actions", t: "Copy email", k: em + " contact mail", h: em, i: "copy", copy: em });
    }
    const pdf = q('a[href$=".pdf" i]');
    if (pdf) out.push({ g: "Actions", t: "Download résumé", k: "resume cv pdf", h: "PDF", i: "down", go: () => this.link(pdf.href, pdf.getAttribute("download")) });
    const tb = q("[data-theme-toggle]") || q('button[aria-label*="theme" i]');
    if (tb) out.push({ g: "Actions", t: "Toggle theme", k: "dark light mode appearance", h: "Theme", i: "theme", go: () => tb.click() });
    const links = [...document.querySelectorAll("a[href]")];
    const gh = links.filter((a) => /github\.com\//.test(a.href));
    const ghp = gh.find((a) => new URL(a.href).pathname.split("/").filter(Boolean).length === 1) || gh[0];
    if (ghp) out.push({ g: "Actions", t: "Open GitHub", k: "code repos", h: "↗", i: "out", go: () => this.link(ghp.href) });
    const li = links.find((a) => /linkedin\.com\//.test(a.href));
    if (li) out.push({ g: "Actions", t: "Open LinkedIn", k: "profile cv", h: "↗", i: "out", go: () => this.link(li.href) });
    return out;
  }

  goto(el, h) {
    const t = h || el, hd = document.querySelector("body > header, header");
    const pos = hd && /sticky|fixed/.test(getComputedStyle(hd).position) ? hd.offsetHeight : 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - pos - 16, behavior: reduced() ? "auto" : "smooth" });
    if (!t.hasAttribute("tabindex") && !t.matches("a[href],button,input,select,textarea")) t.setAttribute("tabindex", "-1");
    t.focus({ preventScroll: true });
  }
  link(href, dl) {
    const a = document.createElement("a"); a.href = href;
    if (dl != null) a.download = dl; else { a.target = "_blank"; a.rel = "noopener"; }
    document.body.append(a); a.click(); a.remove();
  }

  open() {
    if (this.d.open) return;
    this.ret = deepActive();
    this.items = this.collect(); this.in.value = "";
    this.d.classList.remove("out"); this.d.showModal();
    this.render(); this.in.focus();
  }
  async close(keepFocus) {
    if (!this.d.open || this.closing) return;
    this.closing = true;
    if (!reduced()) { this.d.classList.add("out"); await wait(120); }
    this.d.close(); this.closing = false;
    if (!keepFocus && this.ret && this.ret.isConnected) this.ret.focus({ preventScroll: true });
  }

  render() {
    const q = fold(this.in.value.trim());
    let list = this.items.map((it, n) => {
      if (!q) return { it, n, s: 0, idx: [] };
      const m = match(q, it.t); if (m) return { it, n, s: m.score, idx: m.idx };
      const k = match(q, it.k); return k ? { it, n, s: k.score / 2, idx: [] } : null;
    }).filter(Boolean);
    const groups = [...new Set(this.items.map((x) => x.g))];
    if (q) list.sort((a, b) => groups.indexOf(a.it.g) - groups.indexOf(b.it.g) || b.s - a.s || a.n - b.n);
    this.shown = list.map((x) => x.it);
    this.w.textContent = ""; this.l.classList.toggle("f", !!q);
    let grp, gi = 0;
    list.forEach((x, i) => {
      if (x.it.g !== grp) {
        grp = x.it.g; const g = document.createElement("div"); g.setAttribute("role", "group");
        const hd = document.createElement("div"); hd.className = "g"; hd.id = "g" + gi; hd.textContent = grp;
        g.setAttribute("aria-labelledby", "g" + gi++); g.append(hd); this.w.append(g);
      }
      const o = document.createElement("div");
      o.className = "o"; o.id = "o" + i; o.dataset.i = i; o.setAttribute("role", "option"); o.setAttribute("aria-selected", "false");
      const t = document.createElement("span"); t.className = "t";
      [...x.it.t].forEach((ch, j) => { if (x.idx.includes(j)) { const m = document.createElement("mark"); m.textContent = ch; t.append(m); } else t.append(ch); });
      const h = document.createElement("span"); h.className = "h";
      h.innerHTML = `<span></span><span class="e" aria-hidden="true">↵</span>`; h.firstChild.textContent = x.it.h;
      o.innerHTML = svg(x.it.i); o.append(t, h); this.w.lastChild.append(o);
    });
    if (!list.length) { const e = document.createElement("div"); e.className = "x"; e.textContent = `No results for “${this.in.value.trim()}”`; this.w.append(e); }
    this.st.textContent = list.length ? `${list.length} result${list.length > 1 ? "s" : ""}` : "No results";
    this.bar.classList.add("n"); this.bar.dataset.on = ""; this.set(list.length ? 0 : -1);
    requestAnimationFrame(() => this.bar.classList.remove("n"));
  }

  set(i, scroll = true) {
    if (i === this.a && this.bar.dataset.on) return;
    const prev = this.w.querySelector("[aria-selected=true]"); if (prev) prev.setAttribute("aria-selected", "false");
    this.a = i; const o = i > -1 && this.shadowRoot.getElementById("o" + i);
    this.bar.hidden = !o; this.bar.dataset.on = o ? "1" : "";
    if (!o) { this.in.removeAttribute("aria-activedescendant"); return; }
    o.setAttribute("aria-selected", "true"); this.in.setAttribute("aria-activedescendant", o.id);
    this.bar.style.transform = `translateY(${o.offsetTop}px)`;
    if (scroll) {
      const l = this.l, g = o.parentElement.firstChild, top = o === g.nextSibling ? g.offsetTop : o.offsetTop - 6;
      if (top < l.scrollTop) l.scrollTop = top;
      else if (o.offsetTop + o.offsetHeight + 8 > l.scrollTop + l.clientHeight) l.scrollTop = o.offsetTop + o.offsetHeight + 8 - l.clientHeight;
    }
  }

  key(e) {
    const n = this.shown.length, k = e.key;
    if (k === "Tab") return e.preventDefault();
    if (!n) return;
    if (k === "ArrowDown" || k === "ArrowUp") { e.preventDefault(); this.set((this.a + (k === "ArrowDown" ? 1 : -1) + n) % n); }
    else if (k === "Home" || k === "End") { e.preventDefault(); this.set(k === "Home" ? 0 : n - 1); }
    else if (k === "Enter") { e.preventDefault(); if (!e.isComposing && this.a > -1) this.run(this.shown[this.a]); }
  }

  async run(it) {
    if (!it || this.closing) return;
    if (it.copy) {
      try { await navigator.clipboard.writeText(it.copy); }
      catch { const ta = document.createElement("textarea"); ta.value = it.copy; this.d.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      const o = this.shadowRoot.getElementById("o" + this.shown.indexOf(it));
      if (o) { o.classList.add("ok"); o.querySelector("svg").outerHTML = svg("check"); o.querySelector(".h span").textContent = "Copied"; }
      this.st.textContent = "Email copied";
      await wait(700); return this.close();
    }
    const nav = it.g !== "Actions";
    await this.close(nav);
    it.go();
  }
}

if (!customElements.get("command-menu")) customElements.define("command-menu", CommandMenu);
