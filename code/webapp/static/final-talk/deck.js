"use strict";
// Final presentation (tutor meeting 11 Dec 2026 and final seminar).
// Text and numbers come from the final report (75-date coastal campaign); the
// animated boats replay recorded positions exported by
// code/simulator/scripts/export_final_talk.py. Nothing here simulates a mission.
const FinalTalk = (() => {
  const SLIDES = ["cover", "problem", "background", "setup", "strategies", "results1", "results2", "conclusions", "future", "questions"];
  const POLICIES = ["S1", "S2", "S3", "S4-P", "S4-T", "S5"];
  const COLOR = { S1: "#64748b", S2: "#c2410c", S3: "#a16207", "S4-P": "#7c3aed", "S4-T": "#1d4ed8", S5: "#be185d" };
  const BOAT = ["#d9622b", "#168f89"];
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
    restart() { this.t = 0; this.painted = 0; this.dirty = true; this.draw(); }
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
      if (this.dirty) { c.clearRect(0, 0, this.cover.width, this.cover.height); this.painted = 0; this.dirty = false; }
      c.lineCap = "butt";
      c.lineWidth = Math.max(1, data.rowGap * this.k);
      while (this.painted < m.finish.length && m.finish[this.painted][0] <= t) {
        const [, boat, id] = m.finish[this.painted++];
        const [a, b] = data.lines[id];
        c.strokeStyle = boat ? "rgba(22,143,137,.42)" : "rgba(217,98,43,.38)";
        c.beginPath(); c.moveTo(...this.px(a)); c.lineTo(...this.px(b)); c.stroke();
      }
    }
    step(dt) {
      if (this.playing && !reduced()) {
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
      g.drawImage(this.cover, 0, 0);
      const now = this.at(t);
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
      this.opts.onTick?.(this, t, now);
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
    const site = (slug, name, stats) => `<figure class="ft-site"><img src="./coastal-review/survey-${slug}.png" alt="${esc(name)}"><figcaption><b>${esc(name)}</b><span class="mono">${esc(stats)}</span></figcaption></figure>`;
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
      <div>${mapBox("policy", "", `<span class="ft-legend on-map"><i style="background:${BOAT[0]}"></i>USV 1 <i style="background:${BOAT[1]}"></i>USV 2 <i class="dash ok"></i>${esc(L("pol.contact"))} <i class="dash lost"></i>${esc(L("pol.lost"))} <i class="ring"></i>${esc(L("pol.warning"))}</span>`)}
        <div class="ft-controls"><button class="button primary small" data-ft-play>${esc(L("pol.pause"))}</button><button class="button secondary small" data-ft-restart>${esc(L("pol.restart"))}</button>${[180, 360, 720].map((v) => `<button class="button secondary small${v === 360 ? " active" : ""}" data-ft-speed="${v}" aria-pressed="${v === 360}">${v}×</button>`).join("")}</div>
      </div>
      <div class="ft-policies" role="group" aria-label="${esc(L("pol.group"))}">${POLICIES.map((p) => `<button class="ft-policy${p === "S4-T" ? " active" : ""}" data-ft-policy="${p}" aria-pressed="${p === "S4-T"}" style="--c:${COLOR[p]}">
          <span class="ft-code mono">${p}</span>
          <span class="ft-pbody"><span class="ft-pname"><b>${esc(L(`pol.${p}.name`))}</b>${POLICY_REF[p].map((r) => REF[r]).join("")}</span><small>${esc(L(`pol.${p}.rule`))}</small></span>
          <span class="ft-outcome mono" data-ft-outcome="${p}"></span>
        </button>`).join("")}
        <p class="ft-foot">${esc(L("pol.note"))}</p>
      </div>
    </div>`;
  }
  function results1() {
    const rq1 = [["2.4 GHz", { S2: 58, "S4-P": 58, "S4-T": 73 }], ["5 GHz", { S2: 70, "S4-P": 71, "S4-T": 75 }]];
    return `${head("r1")}<div class="ft-two reveal">
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r1.rq1"))}</p>
        <div class="ft-heroes two">
          <div><strong>58 → 73</strong><span>${esc(L("r1.h1"))}</span></div>
          <div><strong>−8.6<small> min</small></strong><span>${esc(L("r1.h2"))}</span></div>
        </div>
        ${rq1.map(([band, v]) => `<div class="ft-group"><span class="mono ft-gl">The Narrows · ${band}</span>${["S2", "S4-P", "S4-T"].map((p) => `<div class="ft-row"><span class="mono" style="color:${COLOR[p]}">${p}</span>${bar(v[p], 75, COLOR[p], `${v[p]}/75`)}</div>`).join("")}</div>`).join("")}
        <p class="ft-foot">${esc(L("r1.rainsford"))}</p>
        <p class="ft-take small">${esc(L("r1.take1"))}</p>
      </section>
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r1.rq3"))}</p>
        <div class="slide-chips ft-chips" role="group">${WARN.map((w, i) => `<button class="button secondary small${i === 2 ? " active" : ""}" data-ft-warn="${i}" aria-pressed="${i === 2}">${esc(w.label)}</button>`).join("")}</div>
        <div data-ft-warnbox>${warnBox(2)}</div>
        <p class="ft-take small">${esc(L("r1.take3"))}</p>
      </section>
    </div>`;
  }
  const WARN = [
    { label: "Rainsford · 2.4", T: [420, 1108, 286, 706, 2.51], P: [47, 1108, 12, 59, 1.23] },
    { label: "Rainsford · 5", T: [352, 601, 273, 625, 2.88], P: [14, 601, 8, 22, 1.0] },
    { label: "The Narrows · 2.4", T: [469, 1088, 178, 647, 2.05], P: [56, 1088, 10, 66, 1.16] },
    { label: "The Narrows · 5", T: [266, 637, 131, 397, 2.21], P: [32, 637, 6, 38, 1.0] },
  ];
  function warnBox(i) {
    const w = WARN[i];
    const row = (p, [hit, out, fal, iss, lead]) => `<div class="ft-wrow"><span class="ft-code mono" style="color:${COLOR[p]}">${p}</span>
      <div>${bar(hit, out, COLOR[p], `${num((100 * hit) / out, 0)}%`)}</div>
      <div>${bar(fal, iss, "#b45309", `${num((100 * fal) / iss, 0)}%`)}</div>
      <div class="ft-lead mono">${num(lead, 1)} s</div></div>`;
    return `<div class="ft-wtable"><div class="ft-whead mono"><span></span><span>${esc(L("r1.detected"))}</span><span>${esc(L("r1.false"))}</span><span>${esc(L("r1.lead"))}</span></div>${row("S4-P", w.P)}${row("S4-T", w.T)}</div>`;
  }
  function results2() {
    const pairs = [["complete", "75/75", "73/75"], ["time", "", "+15 min"], ["energy", "", "+1.3 kWh"], ["queue", "532 B", "280 B"]];
    const wh = [["S1", 895.8, 0], ["S2", 715.7, 58], ["S3", 676.5, 75], ["S4-P", 716.2, 58], ["S4-T", 703.2, 73], ["S5", 804.7, 75, "802–807"]];
    const parts = [["prop", 30.39, "#334155"], ["sonar", 0.617, "#0e7490"], ["comm", 0.114, "#2670df"]];
    const total = 31.12;
    return `${head("r2")}<div class="ft-two reveal">
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r2.rq2"))}</p>
        <table class="ft-vs"><thead><tr><th></th><th style="--c:${COLOR.S3}">S3</th><th style="--c:${COLOR["S4-T"]}">S4-T</th></tr></thead>
        <tbody>${pairs.map(([k, a, b]) => `<tr><th scope="row">${esc(L("r2." + k))}</th><td class="mono">${a ? esc(a) : `<span class="ft-ref0">${esc(L("r2.ref"))}</span>`}</td><td class="mono">${esc(b)}</td></tr>`).join("")}</tbody></table>
        <p class="ft-foot">${esc(L("r2.note"))}</p>
        <p class="ft-take small">${esc(L("r2.take2"))}</p>
      </section>
      <section class="ft-panel">
        <p class="ft-rq">${esc(L("r2.energyTitle"))}</p>
        <div class="ft-wh">${wh.map(([p, v, c, label]) => `<div class="ft-row"><span class="mono" style="color:${COLOR[p]}">${p}</span>${bar(v, 900, COLOR[p], label || num(v, 0))}<span class="ft-done mono">${c}/75</span></div>`).join("")}</div>
        <p class="ft-sub">${esc(L("r2.split"))}</p>
        <div class="ft-stack">${parts.map(([k, v, c]) => `<i style="flex:${Math.max(v / total, 0.012)};background:${c}" title="${esc(L("r2.part." + k))}"></i>`).join("")}</div>
        <div class="ft-stack-key">${parts.map(([k, v, c]) => `<span><i style="background:${c}"></i>${esc(L("r2.part." + k))} <b class="mono">${num((100 * v) / total, v < 0.2 ? 1 : 0)}%</b></span>`).join("")}</div>
        <p class="ft-take small">${esc(L("r2.takeE"))}</p>
      </section>
    </div>`;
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
            policyScene = addScene(new Scene(canvas, "S4-T", { speed: 360, loop: false, trail: 300, onTick: hud(h, true), onEnd: () => syncPlay(root) }));
            for (const p of POLICIES) { const o = root.querySelector(`[data-ft-outcome="${p}"]`); if (o) o.innerHTML = outcome(p); }
          }
        }
      }).catch(() => wants.forEach((c) => { c.closest(".ft-map").querySelector(".ft-map-empty").hidden = false; }));
    }
    if (key === "strategies") wireStrategies(root);
    if (key === "results1") root.querySelectorAll("[data-ft-warn]").forEach((b) => b.addEventListener("click", () => {
      root.querySelectorAll("[data-ft-warn]").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
      root.querySelector("[data-ft-warnbox]").innerHTML = warnBox(+b.dataset.ftWarn);
    }));
  }
  function syncPlay(root) {
    const b = root.querySelector("[data-ft-play]");
    if (b && policyScene) b.textContent = L(policyScene.playing ? "pol.pause" : "pol.play");
  }
  function wireStrategies(root) {
    root.querySelectorAll("[data-ft-policy]").forEach((b) => b.addEventListener("click", () => {
      root.querySelectorAll("[data-ft-policy]").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
      if (!policyScene) return;
      policyScene.setPolicy(b.dataset.ftPolicy);
      policyScene.playing = true; syncPlay(root);
    }));
    root.querySelector("[data-ft-play]")?.addEventListener("click", () => {
      if (!policyScene) return;
      if (policyScene.t >= policyScene.m.end_s) policyScene.restart();
      policyScene.playing = !policyScene.playing; syncPlay(root);
    });
    root.querySelector("[data-ft-restart]")?.addEventListener("click", () => { if (policyScene) { policyScene.restart(); policyScene.playing = true; syncPlay(root); } });
    root.querySelectorAll("[data-ft-speed]").forEach((b) => b.addEventListener("click", () => {
      root.querySelectorAll("[data-ft-speed]").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
      if (policyScene) policyScene.opts.speed = +b.dataset.ftSpeed;
    }));
  }

  return {
    slides: SLIDES,
    render(key, event) { return RENDER[key](event); },
    mount,
    section: (key) => L("section." + key),
  };
})();
