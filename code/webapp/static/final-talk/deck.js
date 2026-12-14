"use strict";
// Final presentation (15 Dec 2026).
// Text and numbers come from the final report (75-date coastal campaign); the
// animated boats replay recorded positions exported by
// code/simulator/scripts/export_final_talk.py. Nothing here simulates a mission.
const FinalTalk = (() => {
  const SLIDES = ["cover", "problem", "background", "setup", "strategies", "results1", "results2", "conclusions", "future", "questions"];
  const POLICIES = ["S1", "S2", "S3", "S4-P", "S4-T", "S5"];
  const COLOR = { S1: "#64748b", S2: "#c2410c", S3: "#a16207", "S4-P": "#7c3aed", "S4-T": "#1d4ed8", S5: "#be185d" };
  const BOAT = ["#d9622b", "#168f89"];
  // Strategies slide: a short cut of each recorded mission, [from, to, caption key] in
  // recorded seconds. Times are read from narrows.json (The Narrows, 6 Jul 2026, 2.4 GHz):
  // S2 and S4-P lose the link at 4333 s and both boats stand still from about 4450 s to 13290 s;
  // S4-T is warned at 3604 s and 3802 s and keeps working; S3 sails through the outage at
  // 9907-10657 s; S5 boats close from 188 m to 10 m at 2110-2410 s and again at 3730-3910 s.
  // The fourth item says what the note points at on the map (see Scene.annotate):
  // boats = ring each boat, link = the radio line between them, warn = the warned boats,
  // meet = the meeting of the two boats, gaps = lines still unsurveyed. The fifth is its tone.
  const CLIPS = {
    S1: [[5400, 8100, "S1.a", ["boats"], "info"], [25900, 27000, "S1.b", ["gaps"], "bad"]],
    S2: [[3500, 5600, "S2.a", ["link", "boats"], "bad"], [13100, 13800, "S2.b", ["link"], "good"], [26300, 27000, "S2.c", ["gaps"], "bad"]],
    S3: [[9750, 10900, "S3.a", ["link", "boats"], "good"], [20000, 20527, "S3.b", ["boats"], "good"]],
    "S4-P": [[4250, 5600, "S4-P.a", ["link", "boats"], "bad"], [13150, 13650, "S4-P.b", ["warn"], "warn"]],
    "S4-T": [[3450, 4100, "S4-T.a", ["warn"], "warn"], [4250, 5600, "S4-T.b", ["boats"], "good"], [20100, 20603, "S4-T.c", ["boats"], "good"]],
    S5: [[2050, 2500, "S5.a", ["meet"], "info"], [3550, 4000, "S5.a", ["meet"], "info"], [24000, 24435, "S5.b", ["boats"], "good"]],
  };
  const TONE = { info: "#1d4ed8", good: "#15803d", bad: "#dc2626", warn: "#d97706" };
  const CUT_HOLD = 1.4; // real seconds the last frame of a clip stays before the cut
  const L = (key, vars) => I18N.t("ft." + key, vars);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (v, d = 0) => Number(v).toLocaleString(I18N.lang === "it" ? "it-IT" : "en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
  const hm = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
  const reduced = () => document.body.classList.contains("motion-paused") || matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- recorded replay: data, geometry, drawing ---------- */
  let data = null, mapImage = null, pending = null;
  function load() {
    if (data) return Promise.resolve(data);
    pending ??= Promise.all([
      fetch("./final-talk/narrows.json").then((r) => { if (!r.ok) throw Error(r.status); return r.json(); }),
      new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = "./final-talk/narrows-map.png"; }),
    ]).then(([d, img]) => {
      d.rowGap = rowGap(d.lines);
      d.box = bbox(d);
      for (const m of Object.values(d.missions)) m.finish.sort((a, b) => a[0] - b[0]);
      data = d; mapImage = img; return d;
    }).catch((e) => { pending = null; throw e; });
    return pending;
  }
  function rowGap(lines) {
    const rows = [...new Set(Object.values(lines).map((l) => l[0][0]))].sort((a, b) => a - b);
    const gaps = rows.slice(1).map((r, i) => r - rows[i]).filter((g) => g > 0).sort((a, b) => a - b);
    return gaps[Math.floor(gaps.length / 2)] || 8;
  }
  function bbox(d) {
    let s0 = Infinity, s1 = -Infinity, e0 = Infinity, e1 = -Infinity;
    for (const l of Object.values(d.lines)) for (const [s, e] of l) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); e0 = Math.min(e0, e); e1 = Math.max(e1, e); }
    const pad = 110;
    return { s0: s0 - pad, s1: s1 + pad, e0: e0 - pad, e1: e1 + pad };
  }

  // A scene draws one mission on one canvas. All scenes share one animation loop.
  const scenes = new Set();
  let frame = 0, last = 0;
  function loop(now) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    for (const s of [...scenes]) {
      if (!s.canvas.isConnected) { scenes.delete(s); continue; }
      s.step(dt);
    }
    frame = scenes.size ? requestAnimationFrame(loop) : 0;
    if (!frame) last = 0;
  }
  function addScene(s) { scenes.add(s); if (!frame) frame = requestAnimationFrame(loop); return s; }

  class Scene {
    constructor(canvas, policy, opts = {}) {
      this.canvas = canvas;
      this.opts = { speed: 300, fit: "contain", loop: true, trail: 240, hud: null, onTick: null, ...opts };
      this.playing = opts.autoplay !== false;
      this.cover = document.createElement("canvas");
      this.setPolicy(policy);
      this.resize();
      this.ro = new ResizeObserver(() => { this.resize(); this.draw(); });
      this.ro.observe(canvas);
    }
    setPolicy(policy) {
      this.policy = policy;
      this.m = data.missions[policy];
      this.restart();
    }
    clips() { return this.opts.clips?.[this.policy] || null; }
    restart() {
      this.clip = 0; this.hold = 0; this.clipT0 = performance.now(); this.slot = null;
      this.t = this.clips()?.[0][0] ?? 0;
      this.painted = 0; this.dirty = true; this.draw();
    }
    // Jump to recorded time t; the map is repainted from scratch when going back.
    seek(t) { if (t < this.t) this.dirty = true; this.t = t; }
    resize() {
      const r = this.canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      if (!r.width) return;
      this.canvas.width = Math.round(r.width * dpr);
      this.canvas.height = Math.round(r.height * dpr);
      this.cover.width = this.canvas.width; this.cover.height = this.canvas.height;
      const b = data.box, w = this.canvas.width, h = this.canvas.height;
      const sx = w / (b.e1 - b.e0), sy = h / (b.s1 - b.s0);
      this.k = this.opts.fit === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
      this.ox = (w - (b.e1 - b.e0) * this.k) / 2 - b.e0 * this.k;
      this.oy = (h - (b.s1 - b.s0) * this.k) / 2 - b.s0 * this.k;
      if (this.opts.fit === "cover" && this.opts.shiftX) this.ox += this.opts.shiftX * w;
      this.dpr = dpr; this.painted = 0; this.dirty = true;
    }
    px([s, e]) { return [this.ox + e * this.k, this.oy + s * this.k]; }
    at(t) {
      const m = this.m, step = data.step_s, n = m.t.length;
      const i = Math.max(0, Math.min(n - 2, Math.floor(t / step))), f = Math.max(0, Math.min(1, (t - m.t[i]) / step));
      const a = m.xy[i], b = m.xy[i + 1] || a;
      const p = [0, 1].map((k) => [a[2 * k] + (b[2 * k] - a[2 * k]) * f, a[2 * k + 1] + (b[2 * k + 1] - a[2 * k + 1]) * f]);
      return { i, p, contact: m.contact[Math.min(n - 1, f > 0.5 ? i + 1 : i)] };
    }
    heading(i, k) {
      const xy = this.m.xy;
      for (let j = Math.min(xy.length - 1, i + 1); j > 0; j--) {
        const a = xy[j - 1], b = xy[j], ds = b[2 * k] - a[2 * k], de = b[2 * k + 1] - a[2 * k + 1];
        if (Math.abs(ds) + Math.abs(de) > 0.5) return Math.atan2(ds, de);
      }
      return 0;
    }
    paintPasses(t) {
      const c = this.cover.getContext("2d"), m = this.m;
      if (this.dirty) { c.clearRect(0, 0, this.cover.width, this.cover.height); this.painted = 0; this.pathAt = 0; this.dirty = false; }
      c.lineCap = "butt";
      c.lineWidth = Math.max(1, data.rowGap * this.k);
      while (this.painted < m.finish.length && m.finish[this.painted][0] <= t) {
        const [, boat, id] = m.finish[this.painted++];
        const [a, b] = data.lines[id];
        c.strokeStyle = boat ? "rgba(22,143,137,.42)" : "rgba(217,98,43,.38)";
        c.beginPath(); c.moveTo(...this.px(a)); c.lineTo(...this.px(b)); c.stroke();
      }
    }
    // The route each boat has sailed stays on the map as a thin line.
    paintPath(i) {
      const c = this.cover.getContext("2d"), xy = this.m.xy;
      c.lineWidth = 1.4 * this.dpr; c.lineJoin = "round"; c.lineCap = "round";
      for (const k of [0, 1]) {
        if (this.pathAt >= i) break;
        c.strokeStyle = k ? "rgba(13,110,105,.8)" : "rgba(190,80,30,.8)";
        c.beginPath(); c.moveTo(...this.px([xy[this.pathAt][2 * k], xy[this.pathAt][2 * k + 1]]));
        for (let j = this.pathAt + 1; j <= i; j++) c.lineTo(...this.px([xy[j][2 * k], xy[j][2 * k + 1]]));
        c.stroke();
      }
      this.pathAt = Math.max(this.pathAt || 0, i);
    }
    step(dt) {
      const clips = this.clips();
      if (clips && this.playing && !reduced()) {
        const [, to] = clips[this.clip];
        if (this.t < to) this.t = Math.min(to, this.t + dt * this.opts.speed);
        else if ((this.hold += dt) >= CUT_HOLD) {
          this.hold = 0;
          if (this.clip + 1 < clips.length) { this.seek(clips[++this.clip][0]); this.clipT0 = performance.now(); this.slot = null; }
          else { this.clip = 0; this.seek(clips[0][0]); this.clipT0 = performance.now(); this.slot = null; }
        }
      } else if (this.playing && !reduced()) {
        this.t += dt * this.opts.speed;
        const end = this.m.end_s;
        if (this.t >= end) {
          if (this.opts.loop) { this.t = this.opts.loopHold && this.t < end + this.opts.loopHold * this.opts.speed ? this.t : 0; if (this.t === 0) this.dirty = true; }
          else { this.t = end; this.playing = false; this.opts.onEnd?.(this); }
        }
      } else if (reduced() && this.t === 0) {
        this.t = Math.min(this.m.end_s, this.opts.still ?? this.m.end_s * 0.55);
      }
      this.draw();
    }
    draw() {
      if (!this.k) return;
      const g = this.canvas.getContext("2d"), W = this.canvas.width, H = this.canvas.height, d = this.dpr;
      const t = Math.min(this.t, this.m.end_s);
      g.clearRect(0, 0, W, H);
      g.imageSmoothingEnabled = true;
      const cell = data.step * this.k;
      g.drawImage(mapImage, this.ox - cell / 2, this.oy - cell / 2, data.cols * cell, data.rows * cell);
      this.paintPasses(t);
      const now = this.at(t);
      this.paintPath(now.i);
      g.drawImage(this.cover, 0, 0);
      // wakes: the last few recorded minutes of each boat
      const step = data.step_s, from = Math.max(0, now.i - Math.round(this.opts.trail / step));
      for (const k of [0, 1]) {
        for (let j = from; j < now.i; j++) {
          const a = this.px([this.m.xy[j][2 * k], this.m.xy[j][2 * k + 1]]), b = this.px([this.m.xy[j + 1][2 * k], this.m.xy[j + 1][2 * k + 1]]);
          const alpha = (j - from) / Math.max(1, now.i - from);
          g.strokeStyle = k ? `rgba(22,143,137,${0.85 * alpha})` : `rgba(217,98,43,${0.85 * alpha})`;
          g.lineWidth = (1 + 2.2 * alpha) * d;
          g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
        }
      }
      // radio link between the boats
      const [p0, p1] = now.p.map((p) => this.px(p));
      g.save();
      g.lineWidth = 1.6 * d;
      g.setLineDash(now.contact ? [2 * d, 4 * d] : [7 * d, 5 * d]);
      g.strokeStyle = now.contact ? "rgba(45,125,70,.75)" : "rgba(203,65,65,.9)";
      g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke();
      g.restore();
      // forecast warnings: amber ring for 60 recorded seconds
      const warned = this.m.warnings.some((w) => w <= t && t - w < 60);
      [p0, p1].forEach((p, k) => {
        if (!now.contact) ring(g, p, (10 + 5 * Math.sin(performance.now() / 160)) * d, "rgba(203,65,65,.55)", d);
        if (warned) ring(g, p, 15 * d, "rgba(180,83,9,.75)", d);
        boat(g, p, this.heading(now.i, k), BOAT[k], d * (this.opts.boatScale || 1));
      });
      if (this.opts.note) this.annotate(g, now, t, [p0, p1]);
      this.opts.onTick?.(this, t, now);
    }
    // Montage note: a card placed away from the boats, joined by a leader to what it talks about,
    // which is drawn on the map (rings, the radio line, the meeting, unsurveyed lines).
    annotate(g, now, t, [p0, p1]) {
      const clips = this.clips(), note = this.opts.note;
      if (!clips) { note.hidden = true; return; }
      const [, , key, targets, tone] = clips[this.clip], color = TONE[tone], d = this.dpr;
      const text = `${this.clip + 1}/${clips.length}`;
      if (note.dataset.key !== `${this.policy}/${this.clip}`) {
        note.dataset.key = `${this.policy}/${this.clip}`;
        note.innerHTML = `<span class="ft-note-step mono">${text}</span><span>${esc(L("cut." + key))}</span>`;
        note.style.setProperty("--tone", color);
        note.hidden = false;
        note.classList.remove("ft-note-in"); void note.offsetWidth; note.classList.add("ft-note-in");
      }
      const a = reduced() ? 1 : Math.min(1, (performance.now() - this.clipT0) / 650), ease = 1 - (1 - a) ** 3;
      const pulse = reduced() ? 0 : Math.sin(performance.now() / 260);
      const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      const avoid = [p0, p1];
      let anchor = null, reach = 0;
      g.save();
      g.lineCap = "round";
      for (const target of targets) {
        if (target === "link") {
          const c = now.contact ? "22,163,74" : "220,38,38";
          g.strokeStyle = `rgba(${c},${0.22 * ease})`; g.lineWidth = 12 * d;
          g.beginPath(); g.moveTo(...p0); g.lineTo(p0[0] + (p1[0] - p0[0]) * ease, p0[1] + (p1[1] - p0[1]) * ease); g.stroke();
          anchor ??= mid; reach ||= 8 * d;
        } else if (target === "boats" || target === "warn") {
          const c = target === "warn" ? TONE.warn : color, r = (21 + 1.5 * pulse) * d;
          for (const p of [p0, p1]) {
            g.fillStyle = c + "1f"; g.beginPath(); g.arc(...p, r, 0, Math.PI * 2); g.fill();
            g.strokeStyle = c; g.lineWidth = 2.4 * d;
            g.beginPath(); g.arc(...p, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ease); g.stroke();
          }
          if (!anchor) { anchor = "nearest"; reach = r + 3 * d; }
        } else if (target === "meet") {
          const r = Math.max(26 * d, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 2 + 22 * d);
          g.strokeStyle = color; g.lineWidth = 2.2 * d; g.setLineDash([6 * d, 5 * d]);
          g.beginPath(); g.arc(...mid, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ease); g.stroke(); g.setLineDash([]);
          g.fillStyle = color + "14"; g.beginPath(); g.arc(...mid, r, 0, Math.PI * 2); g.fill();
          anchor ??= mid; reach ||= r + 3 * d;
        } else if (target === "gaps") {
          const done = new Set(this.m.finish.filter((f) => f[0] <= t).map((f) => String(f[2])));
          const open = Object.entries(data.lines).filter(([id]) => !done.has(id)).map(([, l]) => l.map((q) => this.px(q)));
          g.strokeStyle = `rgba(220,38,38,${(0.55 + 0.2 * pulse) * ease})`; g.lineWidth = Math.max(3 * d, data.rowGap * this.k);
          for (const [u, v] of open) { g.beginPath(); g.moveTo(...u); g.lineTo(...v); g.stroke(); }
          if (open.length && !anchor) {
            const c = open.map(([u, v]) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]);
            anchor = [c.reduce((s, q) => s + q[0], 0) / c.length, c.reduce((s, q) => s + q[1], 0) / c.length];
            reach = 6 * d; avoid.push(...c);
          }
        }
      }
      // Place the card in the free corner farthest from the boats and the target; keep it there
      // unless a boat comes close, so it does not jump around.
      const W = this.canvas.width, H = this.canvas.height, bw = note.offsetWidth * d, bh = note.offsetHeight * d, pad = 10 * d;
      const top = 40 * d, bottom = H - 44 * d - bh;
      const slots = [[pad, top], [W - bw - pad, top], [pad, (H - bh) / 2], [W - bw - pad, (H - bh) / 2], [W - bw - pad, bottom], [(W - bw) / 2, bottom], [(W - bw) / 2, top]];
      const clear = ([x, y]) => Math.min(...[...avoid, Array.isArray(anchor) ? anchor : null].filter(Boolean).map(([px, py]) => Math.hypot(Math.max(x - px, 0, px - x - bw), Math.max(y - py, 0, py - y - bh))));
      if (this.slot == null || clear(slots[this.slot]) < 34 * d) {
        let best = 0;
        slots.forEach((q, i) => { if (clear(q) > clear(slots[best])) best = i; });
        this.slot = best;
      }
      const [bx, by] = slots[this.slot];
      note.style.transform = `translate(${bx / d}px, ${by / d}px)`;
      // Rings on both boats: the leader goes to the boat nearer the card, so it never crosses the other.
      if (anchor === "nearest") anchor = [p0, p1].sort((u, v) => Math.hypot(u[0] - bx - bw / 2, u[1] - by - bh / 2) - Math.hypot(v[0] - bx - bw / 2, v[1] - by - bh / 2))[0];
      if (anchor) {
        // Leader from the nearest point of the card to the edge of the highlighted target.
        const sx = Math.max(bx, Math.min(anchor[0], bx + bw)), sy = Math.max(by, Math.min(anchor[1], by + bh));
        const dx = anchor[0] - sx, dy = anchor[1] - sy, len = Math.hypot(dx, dy);
        if (len > reach + 12 * d) {
          const ux = dx / len, uy = dy / len, ex = anchor[0] - ux * reach, ey = anchor[1] - uy * reach;
          const fx = sx + (ex - sx) * ease, fy = sy + (ey - sy) * ease;
          g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 4.5 * d;
          g.beginPath(); g.moveTo(sx, sy); g.lineTo(fx, fy); g.stroke();
          g.strokeStyle = color; g.lineWidth = 2 * d;
          g.beginPath(); g.moveTo(sx, sy); g.lineTo(fx, fy); g.stroke();
          if (ease > 0.95) {
            const h = 9 * d, w = 5 * d;
            g.fillStyle = color; g.beginPath();
            g.moveTo(ex, ey); g.lineTo(ex - ux * h - uy * w, ey - uy * h + ux * w); g.lineTo(ex - ux * h + uy * w, ey - uy * h - ux * w); g.closePath(); g.fill();
          }
        }
      }
      g.restore();
    }
  }
  function ring(g, [x, y], r, color, d) {
    g.save(); g.strokeStyle = color; g.lineWidth = 2 * d; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.restore();
  }
  // A small twin-hull survey boat seen from above; bow points along the heading.
  function boat(g, [x, y], heading, color, s) {
    g.save();
    g.translate(x, y); g.rotate(heading); g.scale(s, s);
    g.shadowColor = "rgba(15,23,42,.35)"; g.shadowBlur = 4; g.shadowOffsetY = 1;
    g.fillStyle = "#ffffff";
    g.beginPath(); g.ellipse(0, 0, 13, 9, 0, 0, Math.PI * 2); g.fill();
    g.shadowColor = "transparent";
    g.fillStyle = color;
    for (const side of [-4.6, 4.6]) { g.beginPath(); g.moveTo(-9, side - 1.8); g.lineTo(6, side - 1.8); g.quadraticCurveTo(11, side, 6, side + 1.8); g.lineTo(-9, side + 1.8); g.closePath(); g.fill(); }
    g.fillStyle = "#1f2937"; g.fillRect(-5, -3.2, 7, 6.4);
    g.fillStyle = "#ffffff"; g.fillRect(-3.5, -1.6, 3, 3.2);
    g.restore();
  }

  /* ---------- small building blocks ---------- */
  const ref = (label, url) => `<a class="ft-ref" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
  const REF = {
    galceran: ref("Galceran & Carreras 2013", "https://doi.org/10.1016/j.robot.2013.09.004"),
    lagoudakis: ref("Lagoudakis et al. 2005", "https://www.roboticsproceedings.org/rss01/p45.html"),
    amigoni: ref("Amigoni et al. 2017", "https://doi.org/10.1109/MIS.2017.4531226"),
    hollinger: ref("Hollinger & Singh 2010", "https://doi.org/10.1109/ROBOT.2010.5509175"),
    dasilva: ref("da Silva et al. 2024", "https://doi.org/10.1109/IROS58592.2024.10802343"),
    tan: ref("Tan et al. 2024 (IR²)", "https://doi.org/10.1109/IROS58592.2024.10801761"),
    parasuraman: ref("Parasuraman et al. 2023", "https://doi.org/10.1016/j.adhoc.2022.103014"),
    cerar: ref("Cerar et al. 2021", "https://doi.org/10.1109/COMST.2021.3053615"),
    kanto: ref("Kanto & Watabe 2024", "https://doi.org/10.1109/NOMS59830.2024.10575638"),
    hyndman: ref("Hyndman & Athanasopoulos 2021", "https://otexts.com/fpp3/simple-methods.html"),
    yamamoto: ref("Yamamoto et al. 2019", "https://doi.org/10.3390/jmse7090290"),
    swan: ref("Booij et al. 1999 (SWAN)", "https://doi.org/10.1029/98JC02622"),
    vrx: ref("VRX (WAM-V model)", "https://github.com/osrf/vrx/tree/jazzy"),
    ns3: ref("ns-3 Wi-Fi", "https://www.nsnam.org/docs/release/3.45/models/html/wifi-design.html"),
    coap: ref("CoAP, RFC 7252", "https://doi.org/10.17487/RFC7252"),
  };
  const POLICY_REF = { S1: ["galceran"], S2: ["lagoudakis"], S3: ["lagoudakis", "amigoni"], "S4-P": ["hyndman"], "S4-T": ["parasuraman"], S5: ["hollinger", "dasilva"] };
  const head = (key) => `<h2 class="slide-h ft-h reveal">${esc(L(key + ".title"))}</h2>`;
  const mapBox = (id, extra = "", inner = "") => `<div class="ft-map ${extra}">${inner}<canvas data-ft-scene="${id}" aria-label="${esc(L("map.aria"))}"></canvas><div class="ft-hud mono" data-ft-hud="${id}"></div><p class="ft-map-empty" hidden>${esc(L("map.missing"))}</p></div>`;
  const bar = (value, max, color, label) => `<span class="ft-bar"><i style="width:${(100 * value) / max}%;background:${color}"></i></span><span class="ft-bar-v mono">${label}</span>`;

  /* ---------- slides ---------- */
  function cover(event) {
    const date = event ? new Date(event.from + "T12:00:00").toLocaleDateString(I18N.lang === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
    return `<div class="ft-cover">
      <div class="ft-cover-map" aria-hidden="true">${mapBox("cover", "bleed")}</div>
      <div class="ft-cover-text reveal">
        <p class="slide-kicker">KTH · II2202${date ? " · " + esc(date) : ""}</p>
        <h2 class="slide-hero ft-hero">${L("cover.title")}</h2>
        <p class="slide-authors"><b>Andrea Lo Iacono</b> · <b>Ettore Mugisha Cirillo</b></p>
      </div>
    </div>`;
  }
  function problem() {
    const items = ["why", "goal", "hyp", "limits"];
    return `${head("problem")}<div class="ft-split reveal">
      <div>${mapBox("problem")}<p class="slide-caption">${esc(L("problem.caption"))}</p></div>
      <ul class="ft-list">${items.map((k) => `<li class="ft-${k}"><span class="ft-lab">${esc(L(`problem.${k}.h`))}</span><b>${esc(L(`problem.${k}.b`))}</b></li>`).join("")}</ul>
    </div>`;
  }
  function background() {
    const fields = [
      ["coverage", ["galceran"]],
      ["alloc", ["lagoudakis", "hollinger", "dasilva"]],
      ["link", ["parasuraman", "hyndman", "kanto"]],
      ["marine", ["yamamoto", "swan", "vrx"]],
    ];
    return `${head("bg")}<div class="ft-fields reveal">${fields.map(([k, refs], i) => `<section class="ft-field">
        <span class="ft-n mono">${String(i + 1).padStart(2, "0")}</span>
        <h3>${esc(L(`bg.${k}.h`))}</h3>
        <p class="ft-took"><span>${esc(L("bg.took"))}</span>${esc(L(`bg.${k}.took`))}</p>
        <div class="ft-refs">${refs.map((r) => REF[r]).join("")}</div>
      </section>`).join("")}</div>
      <p class="ft-take reveal">${esc(L("bg.gap"))}</p>`;
  }
  function setup() {
    const site = (slug, name, stats) => `<figure class="ft-site"><img class="ft-site-${slug}" src="./coastal-review/survey-${slug}.png" alt="${esc(name)}"><figcaption><b>${esc(name)}</b><span class="mono">${esc(stats)}</span></figcaption></figure>`;
    const card = (k, big, small) => `<section class="ft-card ft-kcard"><span class="ft-lab">${esc(L(`setup.${k}.h`))}</span><strong>${big}</strong><span>${small}</span></section>`;
    return `${head("setup")}<div class="ft-setup reveal">
      <div class="ft-sites">${site("rainsford", "Rainsford Island", L("setup.rainsford"))}${site("the-narrows", "The Narrows", L("setup.narrows"))}</div>
      <div class="ft-cards">
        ${card("boats", "2 × WAM-V 16", esc(L("setup.boats")))}
        ${card("radio", "2.4 · 5 GHz", esc(L("setup.radio")))}
        ${card("env", esc(L("setup.env.big")), esc(L("setup.env")))}
        ${card("design", num(1650), esc(L("setup.design")))}
      </div>
    </div>
    <p class="ft-foot reveal">${esc(L("setup.success"))} · ${[REF.vrx, REF.yamamoto, REF.swan].join(" ")}</p>`;
  }
  function strategies() {
    return `${head("pol")}<div class="ft-sim reveal">
      <div>${mapBox("policy", "", `<p class="ft-note" data-ft-note aria-live="polite" hidden></p><span class="ft-legend on-map"><i style="background:${BOAT[0]}"></i>USV 1 <i style="background:${BOAT[1]}"></i>USV 2 <i class="dash ok"></i>${esc(L("pol.contact"))} <i class="dash lost"></i>${esc(L("pol.lost"))} <i class="ring"></i>${esc(L("pol.warning"))}</span>`)}
        <div class="ft-controls"><button class="button primary small" data-ft-play>${esc(L("pol.pause"))}</button></div>
      </div>
      <div class="ft-policies" role="group" aria-label="${esc(L("pol.group"))}">${POLICIES.map((p) => `<button class="ft-policy${p === "S1" ? " active" : ""}" data-ft-policy="${p}" aria-pressed="${p === "S1"}" style="--c:${COLOR[p]}">
          <span class="ft-code mono">${p}</span>
          <span class="ft-pbody"><span class="ft-pname"><b>${esc(L(`pol.${p}.name`))}</b>${POLICY_REF[p].map((r) => REF[r]).join("")}</span><small>${esc(L(`pol.${p}.rule`))}</small></span>
          <span class="ft-outcome mono" data-ft-outcome="${p}"></span>
        </button>`).join("")}
        <p class="ft-foot">${esc(L("pol.note"))}</p>
      </div>
    </div>`;
  }
  /* ---------- results: charts from the campaign table (coastal-review/primary.json) ---------- */
  let rows = null, rowsPending = null;
  function loadRows() {
    rowsPending ??= fetch("./coastal-review/primary.json").then((r) => { if (!r.ok) throw Error(r.status); return r.json(); })
      .then((d) => (rows = d.campaigns["coastal-all75"]))
      .catch((e) => { rowsPending = null; throw e; });
    return rowsPending;
  }
  const SCEN = [["the-narrows", "2.4", "The Narrows · 2.4 GHz"], ["the-narrows", "5", "The Narrows · 5 GHz"], ["rainsford", "2.4", "Rainsford · 2.4 GHz"], ["rainsford", "5", "Rainsford · 5 GHz"]];
  const pick = (site, prof, pol) => rows.rows.filter((r) => r.site === site && r.policy === pol && (r.profile === prof || (pol === "S1" && r.profile === "independent")));
  const done = (r) => r.full != null && r.full <= r.limit;

  // Tabs: one group of buttons switches the visible pane; state survives re-rendering of the chart.
  const tabState = {};
  function tabs(group, items, chosen = items[0][0]) {
    tabState[group] ??= chosen;
    return `<div class="ft-tabs" role="tablist">${items.map(([k, label]) => `<button role="tab" class="ft-tab${tabState[group] === k ? " active" : ""}" data-ft-tab="${group}" data-ft-key="${k}" aria-selected="${tabState[group] === k}">${esc(label)}</button>`).join("")}</div>`;
  }
  const chartBox = (id) => `<div class="ft-chart" data-ft-chart="${id}"><p class="ft-chart-wait">…</p></div>`;

  // Share of the 75 dates with full coverage by elapsed time (one step per date).
  // Axis names: y title rotated along the left edge, x title centred under the tick labels.
  const axes = (W, H, l, r, t, b, xTitle, yTitle) =>
    `<text x="${(l + W - r) / 2}" y="${H - 6}" text-anchor="middle" class="ax-t">${esc(xTitle)}</text>` +
    `<text transform="translate(14 ${(t + H - b) / 2}) rotate(-90)" text-anchor="middle" class="ax-t">${esc(yTitle)}</text>`;
  function curveChart(site, prof, policies) {
    const W = 520, H = 270, l = 70, r = 14, t = 14, b = 52;
    const all = rows.rows.filter((q) => q.site === site && done(q)).map((q) => q.full);
    const minH = Math.max(0, Math.floor(Math.min(...all) / 1800) / 2 - 0.5), maxH = site === "rainsford" ? Math.ceil(Math.max(...all) / 1800) / 2 : 7.5;
    const x = (s) => l + ((Math.min(Math.max(s, minH * 3600), maxH * 3600) - minH * 3600) / ((maxH - minH) * 3600)) * (W - l - r), y = (f) => t + (1 - f) * (H - t - b);
    let g = "";
    for (let h = minH; h <= maxH + 1e-9; h += 0.5) g += `<line x1="${x(h * 3600)}" x2="${x(h * 3600)}" y1="${t}" y2="${H - b}" class="grid"/><text x="${x(h * 3600)}" y="${H - b + 16}" text-anchor="${h === minH ? "start" : h >= maxH - 1e-9 ? "end" : "middle"}">${hm(h * 3600)}</text>`;
    for (const f of [0, .25, .5, .75, 1]) g += `<line x1="${l}" x2="${W - r}" y1="${y(f)}" y2="${y(f)}" class="grid"/><text x="${l - 6}" y="${y(f) + 4}" text-anchor="end">${f * 100}%</text>`;
    if (site !== "rainsford") g += `<line x1="${x(27000)}" x2="${x(27000)}" y1="${t}" y2="${H - b}" class="limit"/><text x="${x(27000) - 4}" y="${H - b - 6}" text-anchor="end" class="limit-t">450 min</text>`;
    const legend = [];
    policies.forEach((p, i) => {
      const ts = pick(site, prof, p).filter(done).map((r) => r.full).sort((a, c) => a - c);
      let d = `M${x(minH * 3600)},${y(0)}`;
      ts.forEach((s, k) => { d += `H${x(s)}V${y((k + 1) / 75)}`; });
      d += `H${x(maxH * 3600)}`;
      g += `<path d="${d}" fill="none" stroke="${COLOR[p]}" stroke-width="${p === "S4-T" ? 3 : p === "S2" ? 4.5 : 2}" stroke-opacity="${p === "S2" ? 0.5 : 1}" ${p === "S4-P" ? 'stroke-dasharray="6 4"' : ""} class="ft-draw"/>`;
      legend.push(`<span><i style="background:${COLOR[p]}"></i>${p} <b class="mono">${ts.length}/75</b></span>`);
    });
    g += axes(W, H, l, r, t, b, L("ax.elapsed"), L("ax.share"));
    return `<svg viewBox="0 0 ${W} ${H}" class="ft-svg" role="img" aria-label="${esc(L("ch.curve"))}">${g}</svg><div class="ft-key">${legend.join("")}</div>`;
  }
  // Per-date difference in time to full coverage, S4-T minus S2, on dates both completed.
  function pairedChart(site, prof) {
    const a = pick(site, prof, "S4-T"), c = pick(site, prof, "S2");
    const byDate = new Map(c.map((r) => [r.date, r]));
    const diff = a.filter((r) => done(r) && byDate.has(r.date) && done(byDate.get(r.date))).map((r) => (r.full - byDate.get(r.date).full) / 60).sort((p, q) => p - q);
    if (!diff.length) return `<p class="ft-chart-wait">—</p>`;
    const W = 520, H = 270, l = 70, r = 14, t = 14, b = 34;
    const lo = Math.min(-40, Math.floor(Math.min(...diff) / 20) * 20), hi = Math.max(20, Math.ceil(Math.max(...diff) / 20) * 20);
    const x = (i) => l + ((i + 0.5) / diff.length) * (W - l - r), y = (v) => t + ((hi - v) / (hi - lo)) * (H - t - b);
    let g = "";
    for (let v = lo; v <= hi; v += 10) if (v % 20 === 0) g += `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? "zero" : "grid"}"/><text x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${v > 0 ? "+" : ""}${v}</text>`;
    diff.forEach((v, i) => { g += `<rect x="${x(i) - 2.4}" width="4.8" y="${Math.min(y(0), y(v))}" height="${Math.max(1.2, Math.abs(y(v) - y(0)))}" fill="${v < 0 ? COLOR["S4-T"] : v > 0 ? COLOR.S2 : "#94a3b8"}" class="ft-pop" style="--d:${i * 8}ms"/>`; });
    const mean = diff.reduce((s, v) => s + v, 0) / diff.length;
    // Dates are sorted, so bars below zero sit on the left and bars above it on the right:
    // the mean label goes on the side where its half of the chart is empty.
    g += `<line x1="${l}" x2="${W - r}" y1="${y(mean)}" y2="${y(mean)}" class="mean"/><text x="${mean < 0 ? W - r - 4 : l + 6}" y="${mean < 0 ? y(mean) + 18 : y(mean) - 7}" text-anchor="${mean < 0 ? "end" : "start"}" class="mean-t">${esc(L("ch.mean"))} ${num(mean, 2)} min</text>`;
    const less = diff.filter((v) => v < 0).length, tie = diff.filter((v) => v === 0).length, more = diff.length - less - tie;
    return `<svg viewBox="0 0 ${W} ${H}" class="ft-svg" role="img" aria-label="${esc(L("ch.paired"))}">${g}${axes(W, H, l, r, t, b, L("ax.dates", { n: diff.length }), L("ax.diff"))}</svg>
      <div class="ft-key"><span><i style="background:${COLOR["S4-T"]}"></i>${esc(L("ch.faster"))} <b class="mono">${less}</b></span><span><i style="background:#94a3b8"></i>${esc(L("ch.tie"))} <b class="mono">${tie}</b></span><span><i style="background:${COLOR.S2}"></i>${esc(L("ch.slower"))} <b class="mono">${more}</b></span></div>`;
  }
  // RQ3 trade-off: one point per predictor and scenario. x = share of issued warnings not
  // followed by an outage; y = share of outages that a warning announced. Counts are the
  // report's (WARN below, the same sums as coastal-review/primary.json references); the
  // predictors ran at one fixed setting each, so there is one point, not a curve.
  const SHAPE = ["circle", "square", "triangle", "diamond"];
  function marker(shape, x, y, color) {
    const s = 7;
    if (shape === "circle") return `<circle cx="${x}" cy="${y}" r="${s}" fill="${color}"/>`;
    if (shape === "square") return `<rect x="${x - s * .85}" y="${y - s * .85}" width="${s * 1.7}" height="${s * 1.7}" fill="${color}"/>`;
    if (shape === "triangle") return `<polygon points="${x},${y - s * 1.1} ${x + s},${y + s * .75} ${x - s},${y + s * .75}" fill="${color}"/>`;
    return `<polygon points="${x},${y - s * 1.15} ${x + s * 1.05},${y} ${x},${y + s * 1.15} ${x - s * 1.05},${y}" fill="${color}"/>`;
  }
  function markerKey(shape) { return `<svg class="ft-mk" viewBox="-9 -9 18 18" aria-hidden="true">${marker(shape, 0, 0, "#64748b")}</svg>`; }
  function warnScatter() {
    const W = 520, H = 270, l = 70, r = 16, t = 14, b = 52, xMax = 0.5;
    const x = (v) => l + (v / xMax) * (W - l - r), y = (v) => t + (1 - v) * (H - t - b);
    let g = `<rect x="${x(0)}" y="${y(1)}" width="${x(0.1) - x(0)}" height="${y(0.8) - y(1)}" class="ideal"/><text x="${x(0) + 6}" y="${y(1) + 16}" class="ideal-t">${esc(L("ax.ideal"))}</text>`;
    for (let v = 0; v <= xMax + 1e-9; v += 0.1) g += `<line x1="${x(v)}" x2="${x(v)}" y1="${t}" y2="${H - b}" class="grid"/><text x="${x(v)}" y="${H - b + 16}" text-anchor="${v === 0 ? "start" : v >= xMax - 1e-9 ? "end" : "middle"}">${Math.round(v * 100)}%</text>`;
    for (const v of [0, .25, .5, .75, 1]) g += `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${v * 100}%</text>`;
    WARN.forEach((w, i) => {
      for (const [p, [hit, out, fal, iss]] of [["S4-P", w.P], ["S4-T", w.T]]) {
        g += `<g class="ft-pt"><title>${esc(`${p} · ${w.label}: ${num((100 * hit) / out, 1)}% / ${num((100 * fal) / iss, 1)}%`)}</title>${marker(SHAPE[i], x(fal / iss), y(hit / out), COLOR[p])}</g>`;
      }
    });
    g += axes(W, H, l, r, t, b, L("ax.false"), L("ax.caught"));
    return `<svg viewBox="0 0 ${W} ${H}" class="ft-svg" role="img" aria-label="${esc(L("ch.scatter"))}">${g}</svg>
      <div class="ft-key"><span><i style="background:${COLOR["S4-P"]}"></i>S4-P</span><span><i style="background:${COLOR["S4-T"]}"></i>S4-T</span>${WARN.map((w, i) => `<span>${markerKey(SHAPE[i])}${esc(w.label)}</span>`).join("")}</div>`;
  }
  // Longest queue over 75 dates, in survey lines held by one boat (each line ID is 4 bytes).
  function memoryChart(site, prof) {
    const pols = ["S2", "S3", "S4-P", "S4-T", "S5"];
    const peak = pols.map((p) => Math.max(...pick(site, prof, p).map((r) => (r.peakBytes || 0) / 4)));
    const max = Math.max(...peak);
    return `<div class="ft-wh ft-mem"><div class="ft-row ft-axrow"><span></span><span>${esc(L("ax.lines"))}</span><span></span></div>${pols.map((p, i) => `<div class="ft-row"><span class="mono" style="color:${COLOR[p]}">${p}</span>${bar(peak[i], max * 1.05, COLOR[p], `${num(peak[i])} | ${num(4 * peak[i])} B`)}<span></span></div>`).join("")}</div>`;
  }

  function results1() {
    const scen = (g) => `<div class="ft-chips">${SCEN.slice(0, 3).map(([s, p, label], i) => `<button class="ft-chip${(tabState[g] ?? 0) === i ? " active" : ""}" data-ft-scen="${g}" data-ft-i="${i}">${esc(label)}</button>`).join("")}</div>`;
    return `${head("r1")}<div class="ft-two reveal">
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r1.rq1"))}</p>
        ${tabs("r1", [["curve", L("tab.curve")], ["paired", L("tab.paired")], ["numbers", L("tab.numbers")]])}
        ${scen("r1s")}
        ${chartBox("r1")}
        <p class="ft-take small">${esc(L("r1.take1"))}</p>
      </section>
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r1.rq3"))}</p>
        ${tabs("r3", [["scatter", L("tab.scatter")], ["rates", L("tab.counts3")]])}
        <div class="ft-chips" data-ft-chips="r3s">${WARN.map((w, i) => `<button class="ft-chip${(tabState.r3s ?? 2) === i ? " active" : ""}" data-ft-scen="r3s" data-ft-i="${i}">${esc(w.label)}</button>`).join("")}</div>
        ${chartBox("r3")}
        <p class="ft-take small">${esc(L("r1.take3"))}</p>
      </section>
    </div>`;
  }
  const WARN = [
    { label: "Rainsford · 2.4", site: "rainsford", prof: "2.4", T: [420, 1108, 286, 706, 2.51], P: [47, 1108, 12, 59, 1.23] },
    { label: "Rainsford · 5", site: "rainsford", prof: "5", T: [352, 601, 273, 625, 2.88], P: [14, 601, 8, 22, 1.0] },
    { label: "The Narrows · 2.4", site: "the-narrows", prof: "2.4", T: [469, 1088, 178, 647, 2.05], P: [56, 1088, 10, 66, 1.16] },
    { label: "The Narrows · 5", site: "the-narrows", prof: "5", T: [266, 637, 131, 397, 2.21], P: [32, 637, 6, 38, 1.0] },
  ];
  function warnBox(i) {
    const w = WARN[i];
    // Each cell: share and count on one line, its own bar directly underneath.
    const cell = (a, n, color) => `<div class="ft-wcell"><span class="ft-wv mono"><b>${num((100 * a) / n, 0)}%</b> <small>${num(a)}/${num(n)}</small></span><span class="ft-bar"><i style="width:${(100 * a) / n}%;background:${color}"></i></span></div>`;
    const row = (p, [hit, out, fal, iss, lead]) => `<div class="ft-wrow"><span class="ft-code mono" style="color:${COLOR[p]}">${p}</span>
      ${cell(hit, out, COLOR[p])}${cell(fal, iss, "#b45309")}
      <div class="ft-lead mono">${num(lead, 1)} s</div></div>`;
    return `<div class="ft-wtable"><div class="ft-whead mono"><span></span><span>${esc(L("r1.detected"))}</span><span>${esc(L("r1.false"))}</span><span>${esc(L("r1.lead"))}</span></div>${row("S4-P", w.P)}${row("S4-T", w.T)}</div>`;
  }
  function rq1Numbers(i) {
    const [site, prof] = SCEN[i];
    const n = (p) => pick(site, prof, p).filter(done).length;
    const empty = (p) => pick(site, prof, p).filter((r) => r.no_pass_offline > 0).length;
    return `<div class="ft-heroes two"><div><strong>${n("S2")} → ${n("S4-T")}</strong><span>${esc(L("r1.h1b"))}</span></div><div><strong>${empty("S2")} → ${empty("S4-T")}</strong><span>${esc(L("r1.h3"))}</span></div></div>
      <div class="ft-row ft-axrow"><span></span><span>${esc(L("r1.bars"))}</span><span></span></div>
      ${["S2", "S4-P", "S4-T"].map((p) => `<div class="ft-row"><span class="mono" style="color:${COLOR[p]}">${p}</span>${bar(n(p), 75, COLOR[p], `${n(p)}/75`)}</div>`).join("")}`;
  }
  function results2() {
    const pairs = [["complete", "75/75", "73/75"], ["time", "", "+15 min"], ["energy", "", `+${num(1.3, 1)} kWh`], ["queue", "532 B", "280 B"]];
    return `${head("r2")}<div class="ft-two reveal">
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r2.rq2"))}</p>
        ${tabs("r2", [["curve", L("tab.curve")], ["table", L("tab.table")], ["memory", L("tab.memory")]])}
        ${chartBox("r2")}
        <div hidden data-ft-table><table class="ft-vs"><thead><tr><th></th><th style="--c:${COLOR.S3}">S3</th><th style="--c:${COLOR["S4-T"]}">S4-T</th></tr></thead>
        <tbody>${pairs.map(([k, a, b]) => `<tr><th scope="row">${esc(L("r2." + k))}</th><td class="mono">${a ? esc(a) : `<span class="ft-ref0">${esc(L("r2.ref"))}</span>`}</td><td class="mono">${esc(b)}</td></tr>`).join("")}</tbody></table><p class="ft-foot">${esc(L("r2.note"))}</p></div>
        <p class="ft-take small">${esc(L("r2.take2"))}</p>
      </section>
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r2.energyTitle"))}</p>
        ${tabs("e", [["wh", L("tab.wh")], ["split", L("tab.split")]])}
        ${chartBox("e")}
        <p class="ft-take small">${esc(L("r2.takeE"))}</p>
      </section>
    </div>`;
  }
  function energyPane(which) {
    if (which === "split") {
      const parts = [["prop", 30.39, "#334155"], ["sonar", 0.617, "#0e7490"], ["comm", 0.114, "#2670df"]], total = 31.12;
      // Shares in tenths of a percent, rounded by largest remainder so that they add up to 100.0%.
      const sum = parts.reduce((a, [, v]) => a + v, 0), raw = parts.map(([, v]) => (1000 * v) / sum);
      const share = raw.map(Math.floor);
      raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).slice(0, 1000 - share.reduce((a, b) => a + b, 0)).forEach(([, i]) => share[i]++);
      return `<p class="ft-sub">${esc(L("r2.split"))}</p><div class="ft-stack big">${parts.map(([k, v, c]) => `<i style="flex:${Math.max(v / total, 0.012)};background:${c}" title="${esc(L("r2.part." + k))}"></i>`).join("")}</div>
        <div class="ft-stack-key">${parts.map(([k, v, c]) => `<span><i style="background:${c}"></i>${esc(L("r2.part." + k))} <b class="mono">${num(v, 2)} kWh · ${num(share[parts.findIndex((q) => q[0] === k)] / 10, 1)}%</b></span>`).join("")}</div>`;
    }
    const wh = [["S1", 895.8, 0], ["S2", 715.7, 58], ["S3", 676.5, 75], ["S4-P", 716.2, 58], ["S4-T", 703.2, 73], ["S5", 804.7, 75, "802–807"]];
    return `<div class="ft-wh"><div class="ft-row ft-axrow"><span></span><span>${esc(L("ax.wh"))}</span><span></span><span>${esc(L("ax.full"))}</span></div>${wh.map(([p, v, c, label]) => `<div class="ft-row"><span class="mono" style="color:${COLOR[p]}">${p}</span>${bar(v, 900, COLOR[p], label || num(v, 0))}<span class="ft-done mono">${c}/75</span></div>`).join("")}</div><p class="ft-foot">${esc(L("r2.whKey"))}</p>`;
  }
  function fillCharts(root) {
    const put = (id, html) => { const el = root.querySelector(`[data-ft-chart="${id}"]`); if (el) el.innerHTML = html; };
    const r1 = root.querySelector('[data-ft-chart="r1"]');
    if (r1) {
      const [site, prof] = SCEN[tabState.r1s ?? 0], mode = tabState.r1;
      put("r1", mode === "curve" ? curveChart(site, prof, ["S2", "S4-P", "S4-T"]) : mode === "paired" ? pairedChart(site, prof) : rq1Numbers(tabState.r1s ?? 0));
    }
    if (root.querySelector('[data-ft-chart="r3"]')) {
      const w = WARN[tabState.r3s ?? 2];
      const chips = root.querySelector('[data-ft-chips="r3s"]');
      if (chips) chips.hidden = tabState.r3 !== "rates";
      put("r3", tabState.r3 === "rates" ? warnBox(tabState.r3s ?? 2) : warnScatter());
    }
    if (root.querySelector('[data-ft-chart="r2"]')) {
      const table = root.querySelector("[data-ft-table]"), mode = tabState.r2;
      table.hidden = mode !== "table";
      root.querySelector('[data-ft-chart="r2"]').hidden = mode === "table";
      if (mode === "curve") put("r2", curveChart("the-narrows", "2.4", ["S2", "S3", "S4-T", "S5"]));
      if (mode === "memory") put("r2", `<p class="ft-sub">${esc(L("r2.memKey"))}</p>` + memoryChart("the-narrows", "2.4"));
    }
    if (root.querySelector('[data-ft-chart="e"]')) put("e", energyPane(tabState.e));
  }
  function wireResults(root) {
    root.querySelectorAll("[data-ft-tab]").forEach((b) => b.addEventListener("click", () => {
      tabState[b.dataset.ftTab] = b.dataset.ftKey;
      root.querySelectorAll(`[data-ft-tab="${b.dataset.ftTab}"]`).forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-selected", String(on)); });
      fillCharts(root);
    }));
    root.querySelectorAll("[data-ft-scen]").forEach((b) => b.addEventListener("click", () => {
      tabState[b.dataset.ftScen] = +b.dataset.ftI;
      root.querySelectorAll(`[data-ft-scen="${b.dataset.ftScen}"]`).forEach((x) => x.classList.toggle("active", x === b));
      fillCharts(root);
    }));
    const e = root.querySelector('[data-ft-chart="e"]');
    if (e) e.innerHTML = energyPane(tabState.e);
    loadRows().then(() => fillCharts(root)).catch(() => root.querySelectorAll(".ft-chart-wait").forEach((p) => { p.textContent = L("ch.missing"); }));
  }
  function conclusions() {
    return `${head("concl")}<ol class="ft-concl reveal">${[1, 2, 3, 4].map((n) => `<li><span class="ft-n mono">${n}</span><div><b>${esc(L(`concl.${n}.h`))}</b><p>${esc(L(`concl.${n}.b`))}</p></div></li>`).join("")}</ol>`;
  }
  function future() {
    const items = ["field", "sweep", "learned", "battery", "range", "adaptive"];
    return `${head("future")}<div class="ft-future reveal">${items.map((k, i) => `<section class="ft-card ft-fcard"><span class="ft-n mono">${String(i + 1).padStart(2, "0")}</span><h3>${esc(L(`future.${k}.h`))}</h3><p>${esc(L(`future.${k}.b`))}</p></section>`).join("")}</div>`;
  }
  function questions() {
    return `<div class="ft-questions">
      <div class="ft-q-map" aria-hidden="true">${mapBox("questions", "bleed")}</div>
      <div class="ft-q-text reveal"><h2 class="slide-hero">${esc(L("q.title"))}</h2>
      <p class="slide-authors">Andrea Lo Iacono · Ettore Mugisha Cirillo</p><p class="mono ft-repo">github.com/ADreLOI/RMSW-Project</p></div>
    </div>`;
  }
  const RENDER = { cover, problem, background, setup, strategies, results1, results2, conclusions, future, questions };

  /* ---------- mounting: start the scenes and wire the interactive slides ---------- */
  let policyScene = null;
  function hud(el, policyLabel) {
    return (scene, t) => {
      if (!el) return;
      const m = scene.m, done = m.finish.filter((f) => f[0] <= t).length;
      const out = m.outages.filter((o) => o[0] <= t).length;
      el.innerHTML = `${policyLabel ? `<b>${esc(scene.policy)}</b> · ` : ""}${hm(t)} h · ${done}/${m.passes[1]} ${esc(L("hud.passes"))} · ${out} ${esc(L("hud.outages"))}`;
    };
  }
  function outcome(p) {
    const m = data.missions[p];
    return m.complete ? `<span class="ok">✓ ${hm(m.full_s)} h</span>` : `<span class="bad">× ${num(m.coverage * 100, 1)}% ${esc(L("pol.at"))} ${hm(m.end_s)} h</span>`;
  }
  function mount(root, key) {
    const wants = root.querySelectorAll("[data-ft-scene]");
    if (wants.length) {
      load().then(() => {
        for (const canvas of wants) {
          if (!canvas.isConnected) continue;
          const id = canvas.dataset.ftScene, h = root.querySelector(`[data-ft-hud="${id}"]`);
          if (id === "cover") addScene(new Scene(canvas, "S3", { speed: 520, fit: "cover", trail: 420, boatScale: 1.25, still: 9000 }));
          else if (id === "questions") addScene(new Scene(canvas, "S4-T", { speed: 520, fit: "cover", trail: 420, boatScale: 1.15, still: 15000 }));
          else if (id === "problem") addScene(new Scene(canvas, "S2", { speed: 420, trail: 300, onTick: hud(h, false), still: 7900 }));
          else if (id === "policy") {
            const chosen = root.querySelector("[data-ft-policy].active")?.dataset.ftPolicy || "S1";
            policyScene = addScene(new Scene(canvas, chosen, { speed: 360, loop: false, trail: 300, clips: CLIPS, note: root.querySelector("[data-ft-note]"), onTick: hud(h, true), onEnd: () => syncPlay(root) }));
            for (const p of POLICIES) { const o = root.querySelector(`[data-ft-outcome="${p}"]`); if (o) o.innerHTML = outcome(p); }
          }
        }
      }).catch(() => wants.forEach((c) => { c.closest(".ft-map").querySelector(".ft-map-empty").hidden = false; }));
    }
    if (key === "strategies") wireStrategies(root);
    if (key === "results1" || key === "results2") wireResults(root);
  }
  function syncPlay(root) {
    const b = root.querySelector("[data-ft-play]");
    if (b && policyScene) b.textContent = L(policyScene.playing ? "pol.pause" : "pol.play");
  }
  function wireStrategies(root) {
    root.querySelectorAll("[data-ft-policy]").forEach((b) => b.addEventListener("click", () => {
      root.querySelectorAll("[data-ft-policy]").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
      if (!policyScene?.canvas.isConnected) return;
      policyScene.setPolicy(b.dataset.ftPolicy);
      policyScene.playing = true; syncPlay(root);
    }));
    root.querySelector("[data-ft-play]")?.addEventListener("click", () => {
      if (!policyScene) return;
      const c = policyScene.clips();
      if (c ? !policyScene.playing && policyScene.clip === c.length - 1 && policyScene.t >= c.at(-1)[1] : policyScene.t >= policyScene.m.end_s) policyScene.restart();
      policyScene.playing = !policyScene.playing; syncPlay(root);
    });
    root.querySelector("[data-ft-restart]")?.addEventListener("click", () => { if (policyScene) { policyScene.restart(); policyScene.playing = true; syncPlay(root); } });
    root.querySelectorAll("[data-ft-speed]").forEach((b) => b.addEventListener("click", () => {
      root.querySelectorAll("[data-ft-speed]").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
      if (policyScene) policyScene.opts.speed = +b.dataset.ftSpeed;
    }));
  }

  // Only the PDF exporter requests the appendix. Keep the talk and its slide numbers intact.
  const STILL = { cover: ["S3", 9000], questions: ["S4-T", 15000], problem: ["S2", 7900] };
  function printPlan(appendix) {
    const defaults = {
      strategies: { policy: "S4-T" },
      results1: { r1: "curve", r1s: 0, r3: "scatter" },
      results2: { r2: "curve", e: "wh" },
    };
    const pages = SLIDES.map((key) => ({ key, ...defaults[key] }));
    if (!appendix) return pages;
    for (const policy of POLICIES) {
      if (policy !== defaults.strategies.policy) pages.push({ key: "strategies", policy });
    }
    // RQ1 offers three scenarios. RQ3 offers four, in a different order.
    for (const [r1s, [site, prof]] of SCEN.slice(0, 3).entries()) {
      const r3s = WARN.findIndex((w) => w.site === site && w.prof === prof);
      for (const r1 of ["curve", "paired", "numbers"]) {
        if (r1s === 0 && r1 === "curve") continue;
        pages.push({ key: "results1", r1, r1s, r3: "rates", r3s });
      }
    }
    // Retain the labelled Rainsford 2.4 GHz panel alongside the last warning table.
    pages.push({ key: "results1", r1: "numbers", r1s: 2, r3: "rates", r3s: 1 });
    pages.push({ key: "results2", r2: "table", e: "split" }, { key: "results2", r2: "memory", e: "wh" });
    return pages;
  }

  // Measure the real, translated controls. Links use sheet-relative fractions, independent of DPI.
  function printIndex(container, pages) {
    const sheets = [...container.querySelectorAll(".ft-sheet")];
    const index = sheets.map((sheet, i) => {
      const page = pages[i], box = sheet.getBoundingClientRect(), links = [];
      for (const b of sheet.querySelectorAll("[data-ft-policy], [data-ft-tab], [data-ft-scen], [data-ft-back]")) {
        const r = b.getBoundingClientRect();
        if (!r.width || !r.height || b.classList.contains("active")) continue;
        const d = b.dataset;
        const group = d.ftTab || d.ftScen || (d.ftPolicy ? "policy" : "back");
        const value = d.ftKey ?? d.ftPolicy ?? Number(d.ftI);
        const matches = (p) => p.key === page.key && (group === "back" || p[group] === value);
        // Keep the selected chart when switching scenarios, or the scenario when switching charts.
        const keep = { r1: "r1s", r1s: "r1", r3s: "r1" }[group];
        let target = pages.findIndex((p) => matches(p) && (!keep || p[keep] === page[keep])
          && (value !== "rates" || p.r1 === "numbers"));
        if (target < 0) target = pages.findIndex(matches);
        if (target < 0) throw Error(`Missing PDF destination: ${group} ${value}`);
        links.push({ target: target + 1, rect: [(r.left - box.left) / box.width, (box.bottom - r.bottom) / box.height,
          (r.right - box.left) / box.width, (box.bottom - r.top) / box.height] });
      }
      return { ...page, links };
    });
    return index;
  }

  function appendIndex(container, index) {
    const manifest = document.createElement("script");
    manifest.type = "application/json";
    manifest.id = "ft-pdf-index";
    manifest.textContent = JSON.stringify(index);
    container.append(manifest);
  }

  async function printSheets(container, event, download = false) {
    await load(); await loadRows();
    const params = new URLSearchParams(location.search);
    const appendix = download || params.get("appendix") === "1", selected = download ? 0 : Number(params.get("sheet"));
    const pages = printPlan(appendix);
    const saved = { ...tabState };
    const pad = (n) => String(n).padStart(2, "0");
    container.replaceChildren();
    try {
      for (const [i, page] of pages.entries()) {
        const sheet = document.createElement("section");
        sheet.className = "deck ft-deck ft-sheet";
        container.append(sheet);
        // Keep sheet numbering for the existing ?sheet=N capture hook.
        if (selected && i + 1 !== selected) continue;
        for (const k of Object.keys(tabState)) delete tabState[k];
        const extra = i >= SLIDES.length, { key } = page;
        if (key === "results1" || key === "results2") Object.assign(tabState, page);
        const back = SLIDES.indexOf(key) + 1;
        const label = extra ? `<span class="wordmark" data-ft-back>← Slide ${back}</span>` : '<span class="wordmark">USV·PAC</span>';
        const count = extra ? `A${pad(i + 1 - SLIDES.length)} / A${pad(pages.length - SLIDES.length)}` : `${pad(i + 1)} / ${pad(SLIDES.length)}`;
        sheet.innerHTML = `<div class="deck-head">${label}<span class="deck-section">${esc(L("section." + key))}</span><span class="deck-count mono">${count}</span></div><div class="deck-body${key === "cover" || key === "questions" ? " ft-full" : ""}" data-ft-sheet="${key}">${RENDER[key](event)}</div>`;
        renderPrintBody(sheet.querySelector("[data-ft-sheet]"), page);
      }
    } finally {
      for (const k of Object.keys(tabState)) delete tabState[k];
      Object.assign(tabState, saved);
    }
    if (appendix && !selected) {
      await document.fonts.ready;
      const index = printIndex(container, pages);
      if (download) return index;
      appendIndex(container, index);
    }
  }

  function renderPrintBody(body, { key, policy: chosen }) {
    for (const canvas of body.querySelectorAll("[data-ft-scene]")) {
      const id = canvas.dataset.ftScene, h = body.querySelector(`[data-ft-hud="${id}"]`);
      const fit = id === "cover" || id === "questions" ? { fit: "cover", trail: 420, boatScale: 1.2 } : { trail: 300 };
      const [policy, t] = STILL[id] || [chosen, data.missions[chosen].end_s];
      const scene = addScene(new Scene(canvas, policy, { ...fit, autoplay: false, loop: false, onTick: id === "policy" || id === "problem" ? hud(h, id === "policy") : null }));
      scene.seek(t); scene.draw();
    }
    if (key === "strategies") {
      body.querySelector(".ft-h").textContent = I18N.lang === "it" ? "Sei strategie, un allocatore" : "Six strategies, one allocator";
      body.querySelectorAll("[data-ft-policy]").forEach((b) => {
        b.classList.toggle("active", b.dataset.ftPolicy === chosen);
        b.setAttribute("aria-pressed", String(b.dataset.ftPolicy === chosen));
      });
      for (const p of POLICIES) {
        const o = body.querySelector(`[data-ft-outcome="${p}"]`);
        if (o) o.innerHTML = outcome(p);
      }
    }
    if (key === "results1" || key === "results2") fillCharts(body);
  }

  // Capture the screen layout in the browser. SVG images cannot load external resources,
  // so embed the local fonts, maps and frozen replay canvases before rasterising each page.
  async function assetUrl(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error(`PDF asset ${url}: ${response.status}`);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function sheetStyles() {
    const rules = [];
    for (const sheet of document.styleSheets) {
      if (!sheet.href || new URL(sheet.href).origin !== location.origin) continue;
      for (const rule of sheet.cssRules) {
        if (rule instanceof CSSMediaRule) continue;
        const css = rule.cssText;
        const src = rule instanceof CSSFontFaceRule && css.match(/url\(["']?([^"')]+)["']?\)/);
        rules.push(src ? assetUrl(new URL(src[1], sheet.href)).then((url) => css.replace(src[0], `url("${url}")`)) : css);
      }
    }
    const style = document.createElement("style");
    // SVG documents do not inherit the surrounding dashboard's body font.
    style.textContent = (await Promise.all(rules)).join("\n") +
      "\n.ft-sheet { margin:0; font-family:var(--font-sans); line-height:1.5; font-feature-settings:'cv11','ss01'; }";
    return new XMLSerializer().serializeToString(style);
  }

  async function sheetMarkup(sheet) {
    const copy = sheet.cloneNode(true);
    const maps = sheet.querySelectorAll("canvas");
    copy.querySelectorAll("canvas").forEach((el, i) => {
      const img = document.createElement("img");
      img.src = maps[i].toDataURL();
      img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
      el.replaceWith(img);
    });
    await Promise.all([...copy.querySelectorAll("img")].map(async (img) => {
      if (!img.src.startsWith("data:")) img.src = await assetUrl(img.src);
    }));
    return new XMLSerializer().serializeToString(copy);
  }

  // Share the embedded fonts across a few pages at a time. Only one page-sized
  // canvas is needed and the SVG's height stays below common browser texture limits.
  async function sheetStrip(sheets, styles) {
    const height = 648 * sheets.length;
    const html = (await Promise.all(sheets.map(sheetMarkup))).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2304" height="${height * 2}" viewBox="0 0 1152 ${height}" style="width:2304px;height:${height * 2}px;stroke:none;fill:black">
      <foreignObject width="1152" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml">${styles}${html}</div></foreignObject></svg>`;
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    return img;
  }

  function sheetJpeg(img, row, canvas) {
    const { width, height } = canvas;
    canvas.getContext("2d").drawImage(img, 0, row * height, width, height, 0, 0, width, height);
    return new Promise((resolve, reject) => canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(Error("JPEG encoding failed")), "image/jpeg", 0.92));
  }

  // The PDF contains one JPEG and one drawing command per page, plus internal links.
  // Record byte offsets as we append the binary streams so no server or CDN is needed.
  function linkedPdf(images, index) {
    const chunks = [], offsets = [0];
    let length = 0;
    function write(value) {
      const chunk = typeof value === "string" ? new TextEncoder().encode(value) : value;
      chunks.push(chunk);
      length += chunk.size ?? chunk.byteLength;
    }
    function object(id, ...parts) {
      offsets[id] = length;
      write(`${id} 0 obj\n`);
      parts.forEach(write);
      write("\nendobj\n");
    }
    const pageRef = (i) => `${3 + 3 * i} 0 R`;
    write("%PDF-1.4\n%âãÏÓ\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => pageRef(i)).join(" ")}] >>`);
    images.forEach((image, i) => {
      const id = 3 + 3 * i;
      const links = index[i].links.map(({ target, rect }) => {
        const box = rect.map((v, j) => (v * (j % 2 ? 486 : 864)).toFixed(2)).join(" ");
        return `<< /Type /Annot /Subtype /Link /Rect [${box}] /Border [0 0 0] /Dest [${pageRef(target - 1)} /Fit] >>`;
      });
      object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 864 486] /Resources << /XObject << /S ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R /Annots [${links.join(" ")}] >>`);
      object(id + 1, `<< /Type /XObject /Subtype /Image /Width 2304 /Height 1296 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>\nstream\n`, image, "\nendstream");
      const draw = "q 864 0 0 486 0 0 cm /S Do Q";
      object(id + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    });
    const start = length;
    write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (const offset of offsets.slice(1)) write(`${String(offset).padStart(10, "0")} 00000 n \n`);
    write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    return new Blob(chunks, { type: "application/pdf" });
  }

  async function downloadPdf(container, event, progress) {
    const [index, styles] = await Promise.all([printSheets(container, event, true), sheetStyles()]);
    const canvas = document.createElement("canvas"), images = [];
    canvas.width = 2304;
    canvas.height = 1296;
    const sheets = [...container.querySelectorAll(".ft-sheet")];
    const batch = 5;
    progress(0, sheets.length);
    for (let i = 0; i < sheets.length; i += batch) {
      const group = sheets.slice(i, i + batch);
      const strip = await sheetStrip(group, styles);
      for (let j = 0; j < group.length; j++) {
        images.push(await sheetJpeg(strip, j, canvas));
        progress(images.length, sheets.length);
      }
    }
    return linkedPdf(images, index);
  }

  // Arrow keys on the strategies slide move through the strategies first; at either end the
  // deck moves on to the neighbouring slide (the caller does that when this returns false).
  function stepPolicy(root, dir) {
    const buttons = [...root.querySelectorAll("[data-ft-policy]")];
    if (!buttons.length) return false;
    const next = buttons.findIndex((b) => b.classList.contains("active")) + dir;
    if (next < 0 || next >= buttons.length) return false;
    buttons[next].click();
    return true;
  }
  // Coming back from the next slide, start from the last strategy.
  function lastPolicy(root) {
    const buttons = [...root.querySelectorAll("[data-ft-policy]")];
    buttons.forEach((b, i) => { const on = i === buttons.length - 1; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); });
  }

  return {
    slides: SLIDES,
    stepPolicy,
    lastPolicy,
    printSheets,
    downloadPdf,
    render(key, event) { return RENDER[key](event); },
    mount,
    section: (key) => L("section." + key),
  };
})();
