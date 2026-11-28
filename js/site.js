// Portfolio v5: theme (circular reveal), floating header + reading progress, chapter tints, demo progress toasts, nav indicator,
// Accra clock, copy email toast, reveals (incl. per-word headings), count-ups, magnetic buttons, project panel chip + parallax,
// About photo (hidden if missing), HCI heuristics and drag-to-scroll. No dependencies.
(() => {
  "use strict";
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const darkMQ = matchMedia("(prefers-color-scheme: dark)");

  /* ---------- Theme ---------- */
  const themeBtn = document.getElementById("theme");
  const themeMetas = document.querySelectorAll('meta[name="theme-color"]');
  const isDark = () => (root.dataset.theme || (darkMQ.matches ? "dark" : "light")) === "dark";
  const syncTheme = () => {
    const dark = isDark();
    if (themeBtn) {
      themeBtn.setAttribute("aria-pressed", String(dark));
    }
    // An explicit choice overrides both media-scoped metas; otherwise each follows its own scheme.
    themeMetas.forEach((m) => {
      const forScheme = /dark/.test(m.media) ? "#0B0B0C" : "#FAFAF9";
      m.setAttribute("content", root.dataset.theme ? (dark ? "#0B0B0C" : "#FAFAF9") : forScheme);
    });
  };
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = isDark() ? "light" : "dark";
      const apply = () => {
        // Skip the 600ms tint easing for this flip so the reveal shows the new colours at once.
        root.classList.add("theme-flip");
        setTimeout(() => root.classList.remove("theme-flip"), 700);
        root.dataset.theme = next;
        try { localStorage.setItem("theme", next); } catch (e) { /* storage blocked: lasts for this page */ }
        syncTheme();
      };
      if (!document.startViewTransition || reduced.matches) { apply(); return; }
      // Circular reveal of the new theme, growing out of the toggle.
      const r = themeBtn.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const vt = document.startViewTransition(apply);
      vt.ready.then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
          { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)", pseudoElement: "::view-transition-new(root)" }
        );
      }).catch(() => {});
    });
  }
  darkMQ.addEventListener("change", syncTheme);
  syncTheme();

  /* ---------- Header: hairline after 8px, inset floating bar after 80px, reading progress ---------- */
  const header = document.getElementById("site-header");
  if (header) {
    const hin = header.querySelector(".header-in");
    const brand = header.querySelector(".brand");
    const nav = header.querySelector(".nav");
    const bar = document.createElement("div");
    bar.className = "hbar";
    bar.setAttribute("aria-hidden", "true");
    const prog = document.createElement("span");
    prog.className = "hbar-prog";
    bar.append(prog);
    header.prepend(bar);
    // Offsets that slide the brand and the controls inside the bar. Layout boxes only (offset* ignore
    // transforms), so measuring never fights the animation.
    const fit = () => {
      if (!hin || !brand || !nav) return;
      const hw = header.clientWidth, bw = bar.offsetWidth;
      const left = (hw - bw) / 2, right = left + bw;
      const padL = hw < 600 ? 14 : 20, padR = 6;
      const brandLeft = hin.offsetLeft + brand.offsetLeft;
      const navRight = hin.offsetLeft + nav.offsetLeft + nav.offsetWidth;
      let l = left + padL - brandLeft, r = right - padR - navRight;
      // Never squeeze the brand and the controls closer than 12px (narrow phones).
      const gap0 = hin.offsetLeft + nav.offsetLeft - (brandLeft + brand.offsetWidth);
      const over = 12 - (gap0 - (l - r));
      if (over > 0) { l = Math.max(left + 2 - brandLeft, l - over / 2); r = Math.min(right - 2 - navRight, r + over / 2); }
      header.style.setProperty("--hxl", l.toFixed(1) + "px");
      header.style.setProperty("--hxr", r.toFixed(1) + "px");
    };
    let floating = null, ticking = 0;
    const update = () => {
      ticking = 0;
      const y = window.scrollY;
      header.classList.toggle("is-scrolled", y > 8);
      const f = y > 80;
      if (f !== floating) { floating = f; header.classList.toggle("is-floating", f); }
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      prog.style.transform = "scaleX(" + p.toFixed(4) + ")";
    };
    const onScroll = () => { if (!ticking) ticking = requestAnimationFrame(update); };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", () => { fit(); onScroll(); }, { passive: true });
    fit();
    update();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    addEventListener("load", () => { fit(); onScroll(); });
  }

  /* ---------- Accra time (Africa/Accra is GMT, no DST) ---------- */
  const clocks = document.querySelectorAll(".accra-time");
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit", hour12: false });
  } catch (e) {
    fmt = { format: (d) => d.toISOString().slice(11, 16) };
  }
  const tileTimes = document.querySelectorAll(".tile-time");
  const tick = () => {
    const now = new Date();
    const hm = fmt.format(now);
    const t = hm + " GMT";
    clocks.forEach((el) => { el.textContent = t; el.setAttribute("datetime", now.toISOString()); });
    tileTimes.forEach((el) => { el.textContent = hm; });
  };
  tick();
  setTimeout(() => { tick(); setInterval(tick, 60000); }, (60 - new Date().getSeconds()) * 1000 + 50);

  /* ---------- Toast + copy email ---------- */
  const toast = document.getElementById("toast");
  const toastMsg = toast && toast.querySelector(".toast-msg");
  let toastTimer;
  const say = (msg, ok = true) => {
    if (!toast || !toastMsg) return;
    clearTimeout(toastTimer);
    toast.classList.remove("is-on");
    toastMsg.textContent = "";
    // Next frame: re-trigger the pop and make the live region announce repeats.
    requestAnimationFrame(() => {
      toast.classList.toggle("is-err", !ok);
      toastMsg.textContent = msg;
      toast.classList.add("is-on");
      toastTimer = setTimeout(() => {
        toast.classList.remove("is-on");
        setTimeout(() => { if (!toast.classList.contains("is-on")) toastMsg.textContent = ""; }, 400);
      }, 2600);
    });
  };
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  };
  /* ---------- Demo progress (Zeigarnik / goal gradient). Counts real completions only; persists nothing. ---------- */
  const EXPERIMENTS = ["door-code", "vm-desk", "pluck-string"];
  const done = new Set();
  document.addEventListener("demo-complete", (e) => {
    const d = (e && e.detail) || {};
    if (!EXPERIMENTS.includes(d.id) || done.has(d.id)) return;
    done.add(d.id);
    if (done.size === EXPERIMENTS.length) { say("All 3 experiments done. Thanks for playing."); return; }
    const label = String(d.label || "Done").replace(/[.\s]+$/, "");
    say(label + ". " + done.size + " of 3 experiments done.");
  });

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.dataset.copy;
      const ok = await copyText(text);
      say(ok ? "Email copied: " + text : "Couldn’t copy. The address is " + text, ok);
    });
  });

  /* ---------- About photo: shown only once img/me.jpg actually loads; removed if it fails (no placeholder) ---------- */
  const photo = document.getElementById("about-photo");
  if (photo) {
    const img = photo.querySelector("img");
    const check = () => {
      if (!photo.isConnected || !img) return;
      if (img.complete && img.naturalWidth > 0) photo.hidden = false;
      else if (img.complete) photo.remove();
    };
    if (img) img.addEventListener("error", () => photo.remove());
    check();
    addEventListener("load", check);
  }

  /* ---------- Chapter tints: the band crossing the middle of the viewport tints the page ---------- */
  const chapters = [...document.querySelectorAll("[data-chapter]")];
  if (chapters.length && "IntersectionObserver" in window) {
    const live = new Set();
    const tio = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? live.add(e.target) : live.delete(e.target)));
      const on = chapters.filter((c) => live.has(c)).pop();
      if (on) document.body.dataset.chapter = on.dataset.chapter;
      else delete document.body.dataset.chapter;
    }, { rootMargin: "-46% 0px -53% 0px" });
    chapters.forEach((c) => tio.observe(c));
  }

  /* ---------- Per-word heading rise ---------- */
  // Visible words live in aria-hidden spans; an sr-only copy keeps the heading one sentence for screen readers.
  if (!reduced.matches) {
    document.querySelectorAll(".sec-title, .chapter-title, .contact-title").forEach((h) => {
      const host = h.closest("[data-reveal]");
      if (!host) return;
      const text = h.textContent.trim().replace(/\s+/g, " ");
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = text;
      const vis = document.createElement("span");
      vis.setAttribute("aria-hidden", "true");
      text.split(" ").forEach((word, i) => {
        if (i) vis.append(" ");
        const w = document.createElement("span");
        w.className = "w";
        const inner = document.createElement("span");
        inner.className = "w-in";
        inner.style.setProperty("--i", i);
        inner.textContent = word;
        w.append(inner);
        vis.append(w);
      });
      h.replaceChildren(sr, vis);
      h.classList.add("is-split");
      host.classList.add("split-host");
    });
  }

  /* ---------- Scroll reveal ---------- */
  const revealEls = document.querySelectorAll("[data-reveal]");
  if (!("IntersectionObserver" in window) || reduced.matches) {
    revealEls.forEach((el) => el.classList.add("is-in"));
  } else {
    const io = new IntersectionObserver((entries) => {
      const entering = entries.filter((e) => e.isIntersecting);
      entering.forEach((e, i) => {
        e.target.style.transitionDelay = i * 80 + "ms";
        e.target.classList.add("is-in");
        io.unobserve(e.target);
        setTimeout(() => { e.target.style.transitionDelay = ""; }, 900 + i * 80);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealEls.forEach((el) => io.observe(el));
  }

  /* ---------- Count-up for evidence numbers (only the digits move; final text is the source text) ---------- */
  const nums = [...document.querySelectorAll(".stat-num")].filter((el) => /\d/.test(el.textContent));
  if (nums.length && "IntersectionObserver" in window && !reduced.matches) {
    const run = (el) => {
      const final = el.textContent;
      const parts = final.split(/(\d+)/); // odd indexes are digit runs
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = final;
      const vis = document.createElement("span");
      vis.setAttribute("aria-hidden", "true");
      el.replaceChildren(sr, vis);
      const dur = 1100, t0 = performance.now();
      const frame = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - t, 4);
        vis.textContent = parts.map((p, i) => (i % 2 ? String(Math.round(+p * e)) : p)).join("");
        if (t < 1) requestAnimationFrame(frame);
        else el.textContent = final;
      };
      requestAnimationFrame(frame);
    };
    const cio = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { cio.unobserve(e.target); run(e.target); } });
    }, { threshold: 0.6 });
    nums.forEach((el) => cio.observe(el));
  }

  /* ---------- Pause decorative CSS loops while offscreen ---------- */
  if ("IntersectionObserver" in window) {
    const lio = new IntersectionObserver((entries) => {
      entries.forEach((e) => e.target.classList.toggle("is-paused", !e.isIntersecting));
    });
    document.querySelectorAll("[data-loop]").forEach((el) => lio.observe(el));
  }

  /* ---------- Nav indicator: follows the active section and hover, on a spring ---------- */
  const navList = document.querySelector(".nav ul");
  if (navList) {
    const links = [...navList.querySelectorAll('a[href^="#"]')];
    const ind = document.createElement("span");
    ind.className = "nav-ind";
    ind.setAttribute("aria-hidden", "true");
    navList.parentElement.append(ind); // sibling of the list, so the list keeps only <li> children
    let boxes = [];
    const measure = () => {
      boxes = links.map((a) => ({ x: a.offsetLeft, w: a.offsetWidth }));
      if (links[0]) ind.style.top = links[0].offsetTop + links[0].offsetHeight + "px";
    };
    const sp = { x: 0, w: 0, vx: 0, vw: 0, tx: 0, tw: 0, raf: 0, last: 0, placed: false };
    const K = 420, C = 2 * Math.sqrt(K) * 0.72; // slightly under-damped: a small, quick settle
    const draw = () => { ind.style.transform = `translateX(${sp.x.toFixed(2)}px) scaleX(${(Math.max(0, sp.w) / 100).toFixed(4)})`; };
    const step = (now) => {
      const dt = Math.min(0.032, (now - sp.last) / 1000 || 0.016);
      sp.last = now;
      sp.vx += (K * (sp.tx - sp.x) - C * sp.vx) * dt; sp.x += sp.vx * dt;
      sp.vw += (K * (sp.tw - sp.w) - C * sp.vw) * dt; sp.w += sp.vw * dt;
      draw();
      const settled = Math.abs(sp.tx - sp.x) < 0.1 && Math.abs(sp.vx) < 0.1 && Math.abs(sp.tw - sp.w) < 0.1 && Math.abs(sp.vw) < 0.1;
      if (settled) { sp.x = sp.tx; sp.w = sp.tw; draw(); sp.raf = 0; } else sp.raf = requestAnimationFrame(step);
    };
    let active = -1, hover = -1;
    const go = () => {
      const i = hover >= 0 ? hover : active;
      ind.classList.toggle("is-on", i >= 0);
      if (i < 0 || !boxes[i]) return;
      sp.tx = boxes[i].x; sp.tw = boxes[i].w;
      if (!sp.placed || reduced.matches) { // first show: appear in place, no slide from 0
        sp.placed = true; sp.x = sp.tx; sp.w = sp.tw; sp.vx = sp.vw = 0; draw(); return;
      }
      if (!sp.raf) { sp.last = performance.now(); sp.raf = requestAnimationFrame(step); }
    };
    links.forEach((a, i) => {
      a.addEventListener("pointerenter", () => { hover = i; go(); });
      a.addEventListener("focus", () => { hover = i; go(); });
      a.addEventListener("blur", () => { hover = -1; go(); });
    });
    navList.addEventListener("pointerleave", () => { hover = -1; go(); });
    const setActive = (i) => {
      if (i === active) return;
      active = i;
      links.forEach((a, j) => (j === i ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
      go();
    };
    // Which nav item owns which section.
    const owner = {};
    links.forEach((a, i) => { owner[a.getAttribute("href").slice(1)] = i; });
    owner.hci = owner.more = owner.work;
    const sections = ["top", "work", "hci", "more", "about", "contact"].map((id) => document.getElementById(id)).filter(Boolean);
    const visible = new Set();
    const pick = () => {
      // Bottom of the page always means Contact (the footer can be shorter than the viewport band).
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) return setActive(owner.contact ?? -1);
      const ids = sections.filter((s) => visible.has(s)).map((s) => s.id);
      const id = ids[ids.length - 1];
      setActive(id && id in owner ? owner[id] : -1);
    };
    if ("IntersectionObserver" in window) {
      const sio = new IntersectionObserver((entries) => {
        entries.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
        pick();
      }, { rootMargin: "-40% 0px -55% 0px" });
      sections.forEach((s) => sio.observe(s));
      addEventListener("scroll", () => { if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) pick(); }, { passive: true });
    }
    measure();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); sp.placed = false; go(); });
    addEventListener("resize", () => { measure(); sp.placed = false; go(); }, { passive: true });
  }

  /* ---------- Project panels: click opens the case study; cursor chip; scroll parallax ---------- */
  const panels = [...document.querySelectorAll(".chapter .media")];
  const chipSVG = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5v9M2 6.5l4 4 4-4"/></svg>';
  panels.forEach((media) => {
    const details = media.closest(".chapter").querySelector("details.case");
    if (!details) return;
    const summary = details.querySelector("summary");
    media.classList.add("is-clickable");
    media.addEventListener("click", () => {
      details.open = true;
      summary.focus({ preventScroll: true });
      summary.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "start" });
    });
    details.addEventListener("toggle", () => media.classList.toggle("is-open", details.open));

    // Decorative chip that trails the pointer (fine pointers only, never under reduced motion).
    const chip = document.createElement("span");
    chip.className = "media-chip";
    chip.setAttribute("aria-hidden", "true");
    chip.innerHTML = "<span>View case study</span>" + chipSVG;
    media.append(chip);
    const c = { x: 0, y: 0, tx: 0, ty: 0, raf: 0, last: 0, rect: null };
    const place = () => { chip.style.transform = `translate3d(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px, 0)`; };
    const follow = (now) => {
      const dt = Math.min(0.05, (now - c.last) / 1000 || 0.016);
      c.last = now;
      const k = 1 - Math.exp(-dt * 16);
      c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k;
      place();
      c.raf = Math.abs(c.tx - c.x) + Math.abs(c.ty - c.y) > 0.2 ? requestAnimationFrame(follow) : 0;
    };
    const can = (e) => e.pointerType === "mouse" && finePointer.matches && !reduced.matches;
    media.addEventListener("pointerenter", (e) => {
      if (!can(e)) return;
      c.rect = media.getBoundingClientRect();
      c.x = c.tx = e.clientX - c.rect.left; c.y = c.ty = e.clientY - c.rect.top;
      place();
      media.classList.add("has-chip", "chip-on");
    }, { passive: true });
    media.addEventListener("pointermove", (e) => {
      if (!c.rect || !can(e)) return;
      c.tx = e.clientX - c.rect.left; c.ty = e.clientY - c.rect.top;
      if (!c.raf) { c.last = performance.now(); c.raf = requestAnimationFrame(follow); }
    }, { passive: true });
    media.addEventListener("pointerleave", () => {
      c.rect = null;
      media.classList.remove("chip-on", "chip-down", "has-chip");
    }, { passive: true });
    media.addEventListener("pointerdown", () => media.classList.add("chip-down"), { passive: true });
    media.addEventListener("pointerup", () => media.classList.remove("chip-down"), { passive: true });
    // Rect goes stale on scroll while hovering.
    addEventListener("scroll", () => { if (c.rect) c.rect = media.getBoundingClientRect(); }, { passive: true });
  });

  // Parallax: only panels on screen are touched; reads happen before writes in one frame.
  if (panels.length && "IntersectionObserver" in window && !reduced.matches) {
    const onScreen = new Set();
    let pending = 0;
    const update = () => {
      pending = 0;
      const vh = innerHeight;
      const reads = [...onScreen].map((m) => [m, m.getBoundingClientRect()]);
      reads.forEach(([m, r]) => {
        const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2)));
        const phone = m.classList.contains("media-bambo");
        m.style.setProperty("--py1", (p * (phone ? -10 : -18)).toFixed(2) + "px");
        if (phone) m.style.setProperty("--py2", (p * -24).toFixed(2) + "px");
      });
    };
    const schedule = () => { if (!pending && onScreen.size) pending = requestAnimationFrame(update); };
    const pio = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? onScreen.add(e.target) : onScreen.delete(e.target)));
      schedule();
    });
    panels.forEach((m) => pio.observe(m));
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule, { passive: true });
  }

  /* ---------- Magnetic buttons (fine pointer only) ---------- */
  document.querySelectorAll("[data-magnetic]").forEach((el) => {
    const max = parseFloat(el.dataset.magneticStrength) || 10;
    el.addEventListener("pointermove", (e) => {
      if (!finePointer.matches || reduced.matches || e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      el.classList.add("is-magnet");
      el.style.setProperty("--mx", (Math.max(-1, Math.min(1, dx)) * max).toFixed(2) + "px");
      el.style.setProperty("--my", (Math.max(-1, Math.min(1, dy)) * max).toFixed(2) + "px");
    });
    el.addEventListener("pointerleave", () => {
      el.classList.remove("is-magnet");
      el.style.setProperty("--mx", "0px");
      el.style.setProperty("--my", "0px");
    });
  });

  /* ---------- HCI heuristics ---------- */
  const heur = document.querySelector("[data-heur]");
  const phones = document.getElementById("phones");
  const status = document.getElementById("heur-status");
  if (heur && phones) {
    const screens = [...phones.querySelectorAll("[data-screen]")];
    const buttons = [...heur.querySelectorAll("button[data-screens]")];
    const names = { dashboard: "Dashboard", "course-selection": "Course selection", validation: "Validation", hostel: "Hostel waitlist", offline: "Offline" };
    const clear = () => {
      buttons.forEach((b) => b.setAttribute("aria-pressed", "false"));
      screens.forEach((s) => s.classList.remove("is-on", "is-dim"));
      if (status) status.textContent = "";
    };
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const wasOn = btn.getAttribute("aria-pressed") === "true";
        clear();
        if (wasOn) return;
        btn.setAttribute("aria-pressed", "true");
        const ids = btn.dataset.screens.split(/\s+/);
        screens.forEach((s) => s.classList.add(ids.includes(s.dataset.screen) ? "is-on" : "is-dim"));
        if (status) {
          const how = btn.parentElement.querySelector(".heur-how");
          const shown = ids.map((id) => names[id] || id).join(", ");
          status.innerHTML = "";
          const b = document.createElement("b");
          b.textContent = btn.textContent + ". ";
          status.append(b, (how ? how.textContent + " " : "") + "Shown on: " + shown + ".");
        }
        // Bring the first matching screen into view inside the row without moving the page.
        const first = screens.find((s) => ids.includes(s.dataset.screen));
        if (first && phones.scrollWidth > phones.clientWidth) {
          const left = first.offsetLeft - parseFloat(getComputedStyle(phones).paddingLeft || 0);
          phones.scrollTo({ left, behavior: reduced.matches ? "auto" : "smooth" });
        }
      });
    });
  }

  /* ---------- Drag to scroll the phone row (mouse only; touch scrolls natively) ---------- */
  if (phones) {
    let drag = null;
    phones.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || phones.scrollWidth <= phones.clientWidth) return;
      drag = { x: e.clientX, left: phones.scrollLeft, moved: false, id: e.pointerId };
    });
    phones.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 4) {
        drag.moved = true;
        phones.classList.add("is-dragging");
        phones.setPointerCapture(drag.id);
      }
      if (drag.moved) phones.scrollLeft = drag.left - dx;
    });
    const end = () => {
      if (!drag) return;
      phones.classList.remove("is-dragging");
      drag = null;
    };
    phones.addEventListener("pointerup", end);
    phones.addEventListener("pointercancel", end);
    phones.addEventListener("dragstart", (e) => e.preventDefault());
  }
})();

/* Hero tiles land on a spring: the page's one authored entrance.
   CSS fade-up stays as the fallback if this module can't load. */
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const slots = [...document.querySelectorAll(".tile-slot")];
  if (!slots.length || !("animate" in Element.prototype)) return;
  import("./vendor/motion.mjs").then(({ animate, spring, stagger }) => {
    if (scrollY > innerHeight * 0.5) return; // arrived mid-page: the hero is off screen, keep the CSS state
    slots.forEach((s) => s.getAnimations().forEach((a) => a.cancel()));
    animate(
      slots,
      { opacity: [0, 1], y: [36, 0], scale: [0.96, 1] },
      { type: spring, stiffness: 220, damping: 22, mass: 0.9, delay: stagger(0.08, { startDelay: 0.22 }) }
    );
  }).catch(() => {});
})();
