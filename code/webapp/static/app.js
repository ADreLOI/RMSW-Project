"use strict";
// USV·PAC research lab. The browser only draws: every value comes from the
// local Python engine (/api/*), which simulates, verifies and stores runs.
const $ = (id) => document.getElementById(id);
const t = (key, vars) => I18N.t(key, vars);
const transport = window.LabConnection;
const CORE = ["S1", "S2", "S3", "S4-T", "S4-P"];
const EXTRA = ["S4-E", "S4-K", "S4-G", "S4-L", "S4-M", "S4-O"];
const ALL = [...CORE, ...EXTRA];
const VIEWS = ["map", "coastal", "coastal-75", "coastal-42", "campaign-report", "coastal-radio", "coastal-jobs", "link", "log", "core", "extension", "runs", "guide", "presentation"];
const LEGACY_VIEWS = { "coastal-radio": "coastal", "coastal-results": "coastal-75", mission: "map", evidence: "core", activity: "runs" };
const LENGTHS = [2, 5, 10];

const root = getComputedStyle(document.documentElement);
const token = (name) => root.getPropertyValue(`--${name}`).trim();
const COLORS = Object.fromEntries(ALL.map((p) => [p, token(`policy-${p}`)]));
const BOAT = [token("usv-1"), token("usv-2")];
const BOAT_SOFT = [token("usv-1-soft"), token("usv-2-soft")];
const INK = token("foreground"), MUTED = token("muted-foreground"), LINE = token("border");
const DANGER = token("danger"), WARNING = token("warning"), ACCENT = token("accent");
const LINK = { connected: token("link-connected"), fade: token("link-fade"), budget: token("link-budget"), range: token("link-range") };
const LINK_DASH = { connected: [], fade: [6, 4], budget: [2, 3, 8, 3], range: [1.5, 3.5] };
const UI_FONT = "Inter, 'Segoe UI', system-ui, sans-serif";

const state = {
  catalog: null, ext: null, traces: {}, active: "S4-T", dataset: "core", t: 0, playing: false,
  slowdown: true, view: "map", slide: 0, jobs: [], generation: 0, currentJob: null, selectedJob: null,
  motionPaused: false, tour: null, deck: "final", seminarFigure: "outcomes", margin: 4, demoTried: false, demoLoading: false,
};
const store = {
  get(key) { try { return localStorage.getItem(`usvpac.${key}`); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(`usvpac.${key}`, value); } catch { /* private mode */ } },
};
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const locale = () => (I18N.lang === "it" ? "it-IT" : "en-GB");
const fmt = (n, digits = 0) => (n == null || Number.isNaN(+n) ? "—" : Number(n).toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const policyName = (p) => t(`policy.${p}`);
const activeTrace = () => state.traces[state.active];
const datasetPolicies = (dataset = state.dataset) => (dataset === "extension" ? ALL : CORE);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const condLabel = (slow, length) => `${slow ? t("cond.slowdown") : t("cond.balanced")} · L=${length}`;

let toastTimer;
function toast(message, error = false) {
  $("toast").textContent = message;
  $("toast").classList.toggle("error", error);
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), error ? 12000 : 5500);
}
async function api(url, body) {
  const generation = connectionGeneration;
  const options = body ? { method: "POST", headers: { "Content-Type": "application/json", "X-Lab-Token": state.catalog.token }, body: JSON.stringify(body) } : {};
  const response = await transport.request(url, options);
  const result = await response.json();
  if (generation !== connectionGeneration) throw Error(t("remote.changed"));
  if (!response.ok) throw Error(result.error || `Request failed (${response.status})`);
  return result;
}

/* ---------- navigation ---------- */
function locationView() {
  const name = location.hash.slice(1);
  return ({"coastal-results": "coastal-75", map: "coastal", guide: "coastal", "survey-guide": "coastal", "archive-map": "map", "archive-guide": "guide"})[name] || name || "coastal";
}
const coastalView = name => ["coastal", "coastal-radio"].includes(name);
function view(name, { scroll = true } = {}) {
  name = LEGACY_VIEWS[name] || name;
  if (!VIEWS.includes(name)) name = "coastal";
  state.view = name;
  document.body.dataset.view = name;
  const inArchive = ["map", "link", "log", "runs", "extension", "guide"].includes(name);
  const surveyDetail = ["coastal-radio", "coastal-jobs", "campaign-report"].includes(name);
  $("back-to-grid").hidden = !inArchive;
  $("back-to-survey").hidden = !surveyDetail;
  $("run-status-bar").hidden = !inArchive;
  $("tour-button").hidden = !inArchive;
  if (name !== "coastal") CoastalView.stop();
  if (coastalView(name)) {
    $("coastal-title").setAttribute("data-i18n", "nav." + name);
    $("coastal-title").textContent = t(`nav.${name}`);
    const lead = $("coastal-title").nextElementSibling;
    lead.dataset.i18n = name === "coastal-radio" ? "coastal.radioLead" : "coastal.lead";
    lead.textContent = t(lead.dataset.i18n);
    CoastalView.open();
  }
  const section = coastalView(name) ? "coastal" : name === "coastal-jobs" ? "runs" : name;
  if (section === "runs") {
    $("job-detail").hidden = true;
    state.selectedJob = null;
    renderJobList(state.jobs || []);
    const heading = $("runs-title");
    heading.dataset.i18nHtml = name === "runs" ? "runs.title" : "nav.coastal-jobs";
    heading.innerHTML = t(heading.dataset.i18nHtml);
    heading.nextElementSibling.dataset.i18n = name === "runs" ? "runs.lead" : "coastal.historyLead";
    heading.nextElementSibling.textContent = t(heading.nextElementSibling.dataset.i18n);
  }
  document.querySelectorAll(".view").forEach((e) => e.classList.toggle("active", e.id === `view-${section}`));
  document.querySelectorAll(".nav-item").forEach((e) => {
    const parent = (inArchive && e.dataset.view === "core") || (surveyDetail && e.dataset.view === "coastal");
    const on = e.dataset.view === name || parent;
    e.classList.toggle("active", on);
    if (on) e.setAttribute("aria-current", parent ? "location" : "page"); else e.removeAttribute("aria-current");
  });
  const hash = ({map: "archive-map", guide: "archive-guide"})[name] || name;
  history.replaceState(null, "", `#${hash}`);
  document.title = `${t(`nav.${name}`)} · USV·PAC`;
  closeMenu();
  if (CoastalView.isReport(name)) CoastalView.openReport(name);
  if (name === "presentation") renderSlide();
  if (name === "extension") loadExtension();
  if (name === "core" && state.catalog) renderEvidence();
  if (name === "guide") renderGuide();
  if (["map", "link", "log"].includes(name)) { renderMissionCharts(); drawAll(); }
  syncFields();
  if (scroll) window.scrollTo({ top: 0, behavior: "instant" });
}
function closeMenu() {
  document.body.classList.remove("menu-open");
  $("menu-button").setAttribute("aria-expanded", "false");
  $("scrim").hidden = true;
}

/* ---------- setup & loading ---------- */
function request() {
  return { seed: +$("seed").value, length: +$("length").value, slowdown: state.slowdown, exponent: +$("exponent").value, timeout: +$("timeout").value, policy: "all" };
}
const nameFor = (policy, req = request()) => `${req.seed}-${Number(req.slowdown)}-${req.length}-${policy}`;
const urlForTrace = (policy, dataset = state.dataset, req = request()) => `/api/trace?dataset=${encodeURIComponent(dataset)}&run=${encodeURIComponent(nameFor(policy, req))}`;
function traceMatches(data, req, dataset) {
  return data && data.dataset === dataset && data.result.seed === req.seed && data.result.slowdown === req.slowdown &&
    data.result.fade_length === req.length && data.result.path_exponent === req.exponent && data.config.timeout_s === req.timeout;
}
function fillPolicySelect() {
  const current = state.active;
  const option = (p) => `<option value="${p}">${p} · ${esc(policyName(p))}</option>`;
  $("policy").innerHTML = state.dataset === "extension"
    ? `<optgroup label="${esc(t("setup.coreGroup"))}">${CORE.map(option).join("")}</optgroup><optgroup label="${esc(t("setup.extGroup"))}">${EXTRA.map(option).join("")}</optgroup>`
    : CORE.map(option).join("");
  $("policy").value = datasetPolicies().includes(current) ? current : "S4-T";
  $("run-all").querySelector("span").textContent = t("setup.runAll");
  $("run-all").disabled = $("run-one").disabled = state.dataset === "extension" || (transport.static && !transport.online);
  document.querySelectorAll("[data-action]").forEach((button) => { button.disabled = transport.static && !transport.online; });
  $("run-all").title = state.dataset === "extension" ? t("setup.extNoRun") : "";
}
function setSetup(req) {
  $("seed").value = req.seed;
  $("length").value = req.length;
  $("exponent").value = req.exponent ?? 2;
  $("timeout").value = req.timeout ?? 7200;
  state.slowdown = req.slowdown;
  $("progress-description").textContent = state.slowdown ? t("setup.slowHint") : t("setup.balancedHint");
  document.querySelectorAll("[data-slow]").forEach((e) => e.setAttribute("aria-pressed", String((e.dataset.slow === "true") === state.slowdown)));
}
async function loadSelected(reset = false) {
  const generation = ++state.generation;
  const policy = $("policy").value;
  try {
    const req = request(), dataset = state.dataset;
    const trace = traceMatches(state.traces[policy], req, dataset) ? state.traces[policy] : await api(urlForTrace(policy));
    if (generation !== state.generation) return;
    if (Object.values(state.traces).some((d) => !traceMatches(d, req, dataset))) state.traces = {};
    state.traces[policy] = prepare(trace);
    state.active = policy;
    if (reset) state.t = 0;
    afterLoad();
  } catch (error) {
    if (generation === state.generation) toast(t("toast.loadFailed", { message: error.message }), true);
  }
}
function prepare(trace) {
  // Derived indexes over recorded events only: second-observation time per cell and session lookup.
  if (trace.secondSeen) return trace;
  const counts = new Array(trace.first_seen.length).fill(0);
  trace.secondSeen = new Array(trace.first_seen.length).fill(null);
  for (const [at, , cell] of trace.observations) if (++counts[cell] === 2) trace.secondSeen[cell] = at;
  trace.sessionAt = new Map(trace.sessions.map((s) => [s.t, s]));
  return trace;
}
function refreshHero() {
  // Hero facts read the loaded trace and extension; re-render them once those arrive.
  if (state.view !== "guide") return;
  $("guide-numbers").innerHTML = heroNumbers(studyFacts());
  rollNumbers($("guide-numbers"));
}
function afterLoad() {
  refreshHero();
  activateTrace();
  renderComparison();
  renderMissionCharts();
  renderEvents();
  drawAll();
}
function activateTrace() {
  const trace = activeTrace();
  if (!trace) return;
  const r = trace.result;
  $("active-policy").innerHTML = `<i class="policy-swatch" style="--c:${COLORS[trace.policy]}"></i>${esc(trace.policy)} <span>${esc(policyName(trace.policy))}</span>`;
  const maximum = Math.max(...Object.values(state.traces).map((d) => d.result.stop_s));
  $("timeline").max = maximum;
  $("duration-display").textContent = clock(maximum);
  state.t = Math.min(state.t, maximum);
  $("timeline").value = state.t;
  const source = { core: t("source.core"), extension: t("source.extension") }[trace.dataset] || t("source.bundle");
  $("source-label").textContent = t("source.label", { source, seed: r.seed, condition: condLabel(r.slowdown, r.fade_length), n: r.path_exponent });
  $("raw-download").href = `/api/raw?dataset=${encodeURIComponent(trace.dataset)}&run=${encodeURIComponent(trace.name)}`;
}

/* ---------- replay geometry ---------- */
function frameAt(trace, at) {
  const frames = trace.frames;
  let low = 0, high = frames.length - 1;
  while (low < high) { const mid = Math.ceil((low + high) / 2); if (frames[mid].t <= at) low = mid; else high = mid - 1; }
  return frames[low];
}
function sessionBefore(trace, at) {
  const list = trace.sessions;
  let low = 0, high = list.length - 1, found = null;
  while (low <= high) { const mid = (low + high) >> 1; if (list[mid].t <= at) { found = list[mid]; low = mid + 1; } else high = mid - 1; }
  return found;
}
function trackAt(trace, at) {
  const time = Math.min(Math.max(0, at), trace.result.stop_s);
  const a = trace.tracks[Math.floor(time)] || trace.tracks.at(-1);
  const b = trace.tracks[Math.ceil(time)] || a;
  const fraction = time - Math.floor(time);
  return [time, ...a.slice(1, 5).map((v, i) => v + fraction * (b[i + 1] - v)), a[5], a[6]];
}
function canvasContext(canvas) {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(box.width * scale), height = Math.round(box.height * scale);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { ctx, width: box.width, height: box.height };
}
function localKnowledge(trace, frame, at, boat) {
  const known = new Set(frame.known?.[boat] || []);
  for (const [time, id, cell] of trace.observations) if (time > frame.t && time <= at && boat === id) known.add(cell);
  return known;
}
function taskStateAt(trace, at) {
  const states = trace.motion_states;
  if (states?.length) {
    let low = 0, high = states.length - 1;
    while (low < high) { const mid = Math.ceil((low + high) / 2); if (states[mid].t <= at) low = mid; else high = mid - 1; }
    return { ...states[low], exact: true };
  }
  return { ...frameAt(trace, at), exact: false };
}
function linkState(session) {
  if (!session) return null;
  if (session.budget_failure) return "budget";
  if (session.radio) return "connected";
  return session.distance_failure ? "range" : "fade";
}

/* ---------- map ---------- */
function drawMap(canvas, trace, time, { mini = false, paper = false, snapshot = false } = {}) {
  const surface = snapshot ? { ctx: canvas.getContext("2d"), width: canvas.width, height: canvas.height } : canvasContext(canvas);
  if (!surface || !trace) return;
  const { ctx, width, height } = surface;
  const c = trace.config;
  const at = Math.min(time, trace.result.stop_s);
  const frame = frameAt(trace, at), track = trackAt(trace, at), tasks = taskStateAt(trace, at);
  const padX = mini ? 6 : width < 420 ? 34 : 50, padY = mini ? 6 : 34;
  const cell = Math.min((width - 2 * padX) / c.width, (height - 2 * padY) / c.height);
  const ox = (width - c.width * cell) / 2, oy = (height - c.height * cell) / 2;
  const project = (x, y) => [ox + (x / c.cell_m) * cell, oy + (c.height - y / c.cell_m) * cell];
  const cellXY = (id) => [ox + (id % c.width) * cell, oy + (c.height - 1 - Math.floor(id / c.width)) * cell];
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const layer = mini || snapshot ? "global" : $("knowledge").value;
  const known = layer === "global" ? null : localKnowledge(trace, frame, at, +layer);
  const showRepeats = !mini && !snapshot && $("show-redundant").checked && layer === "global";
  for (let id = 0; id < c.width * c.height; id++) {
    const seen = known ? known.has(id) : trace.first_seen[id] != null && trace.first_seen[id] <= at;
    const [x, y] = cellXY(id);
    ctx.fillStyle = seen ? token("cell-observed") : token("cell-unobserved");
    ctx.fillRect(x, y, cell, cell);
    ctx.strokeStyle = token("cell-line");
    ctx.lineWidth = 0.6;
    ctx.strokeRect(x + 0.3, y + 0.3, cell - 0.6, cell - 0.6);
    if (seen && !mini) {
      ctx.fillStyle = token("cell-observed-dot");
      ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, Math.max(0.9, cell * 0.05), 0, Math.PI * 2); ctx.fill();
    }
    if (showRepeats && trace.secondSeen[id] != null && trace.secondSeen[id] <= at) {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, cell, cell); ctx.clip();
      ctx.strokeStyle = token("cell-redundant"); ctx.lineWidth = 1;
      for (let k = -cell; k < cell; k += 5) { ctx.beginPath(); ctx.moveTo(x + k, y + cell); ctx.lineTo(x + k + cell, y); ctx.stroke(); }
      ctx.restore();
    }
  }
  if ((mini || snapshot || $("show-queues").checked) && tasks.queues)
    tasks.queues.forEach((queue, boat) => {
      ctx.setLineDash(tasks.exact ? [] : [3, 2]);
      for (const [index, id] of queue.entries()) {
        const [x, y] = cellXY(id);
        ctx.fillStyle = BOAT_SOFT[boat];
        ctx.fillRect(x + cell * 0.14, y + cell * 0.14, cell * 0.72, cell * 0.72);
        ctx.strokeStyle = BOAT[boat]; ctx.lineWidth = mini ? 0.8 : 1.4;
        ctx.strokeRect(x + cell * 0.14, y + cell * 0.14, cell * 0.72, cell * 0.72);
        if (!mini && cell >= 17) {
          ctx.fillStyle = BOAT[boat]; ctx.font = `600 ${Math.min(10, cell * 0.42)}px ${UI_FONT}`; ctx.textAlign = "center";
          ctx.fillText(index + 1, x + cell / 2, y + cell * 0.66); ctx.textAlign = "left";
        }
      }
      ctx.setLineDash([]);
      if (tasks.targets?.[boat] != null) {
        const [x, y] = cellXY(tasks.targets[boat]);
        ctx.strokeStyle = BOAT[boat]; ctx.lineWidth = mini ? 1 : 1.8;
        ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
        ctx.beginPath();
        ctx.moveTo(x + cell * 0.3, y + cell * 0.3); ctx.lineTo(x + cell * 0.7, y + cell * 0.7);
        ctx.moveTo(x + cell * 0.7, y + cell * 0.3); ctx.lineTo(x + cell * 0.3, y + cell * 0.7);
        ctx.stroke();
      }
    });
  if (mini || snapshot || $("show-trails").checked)
    for (let boat = 0; boat < 2; boat++) {
      ctx.beginPath(); ctx.strokeStyle = BOAT[boat]; ctx.globalAlpha = mini ? 0.45 : 0.7; ctx.lineWidth = mini ? 1 : 1.5;
      let previous = null;
      // Keep every recorded turn; decimating the polyline would cut corners.
      for (let i = 0; i <= Math.floor(at) && i < trace.tracks.length; i++) {
        const point = project(trace.tracks[i][1 + boat * 2], trace.tracks[i][2 + boat * 2]);
        if (!previous) ctx.moveTo(...point); else if (point[0] !== previous[0] || point[1] !== previous[1]) ctx.lineTo(...point);
        previous = point;
      }
      ctx.lineTo(...project(track[1 + boat * 2], track[2 + boat * 2]));
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  const points = [project(track[1], track[2]), project(track[3], track[4])];
  const session = frame.terminal ? null : trace.sessionAt.get(frame.t);
  const status = linkState(session);
  if (status) {
    // The channel is evaluated only at exchanges: anchor the link to the sampled positions.
    const radioPoints = frame.xy?.map((xy) => project(...xy)) || points;
    ctx.beginPath(); ctx.strokeStyle = LINK[status]; ctx.lineWidth = mini ? 0.9 : 1.6; ctx.setLineDash(LINK_DASH[status]);
    ctx.moveTo(...radioPoints[0]); ctx.lineTo(...radioPoints[1]); ctx.stroke(); ctx.setLineDash([]);
    if (!mini) radioPoints.forEach(([x, y]) => { ctx.lineWidth = 1; ctx.strokeRect(x - 3, y - 3, 6, 6); });
  }
  points.forEach(([x, y], boat) => {
    ctx.beginPath(); ctx.fillStyle = BOAT[boat]; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = mini ? 1 : 2;
    if (snapshot) {
      ctx.moveTo(x, y - 21); ctx.lineTo(x + 13, y - 3); ctx.lineTo(x + 11, y + 17);
      ctx.lineTo(x - 11, y + 17); ctx.lineTo(x - 13, y - 3); ctx.closePath();
    } else ctx.arc(x, y, mini ? 4.2 : 9, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    if (!mini) { ctx.fillStyle = "#ffffff"; ctx.font = `700 ${snapshot ? 16 : 10}px ${UI_FONT}`; ctx.textAlign = "center"; ctx.fillText(boat + 1, x, y + (snapshot ? 7 : 3.5)); ctx.textAlign = "left"; }
  });
  if (!mini) {
    ctx.font = `11px ${UI_FONT}`; ctx.fillStyle = paper ? "#000" : MUTED; ctx.textAlign = "center";
    for (let x = 0; x <= c.width; x += 5) ctx.fillText(`${x * c.cell_m}`, ox + x * cell, oy + c.height * cell + 16);
    ctx.textAlign = "right";
    for (let y = 0; y <= c.height; y += 4) ctx.fillText(`${y * c.cell_m}`, ox - 8, oy + (c.height - y) * cell + 3);
    ctx.font = `600 10px ${UI_FONT}`; ctx.textAlign = "left"; ctx.fillText("y [m]", 6, oy - 12);
    ctx.textAlign = "right"; ctx.fillText("x [m]", ox + c.width * cell, oy + c.height * cell + 29); ctx.textAlign = "left";
  }
}

/* ---------- per-frame updates ---------- */
function drawAll() {
  const trace = activeTrace();
  if (!trace) return;
  const at = Math.min(state.t, trace.result.stop_s), frame = frameAt(trace, at);
  if (state.view === "map" || state.view === "presentation") {
    drawMap($("map"), trace, state.t);
    document.querySelectorAll(".compare-card").forEach((card) => {
      const data = state.traces[card.dataset.policy];
      drawMap(card.querySelector("canvas"), data, state.t, { mini: true });
      const seen = data.first_seen.filter((v) => v != null && v <= Math.min(state.t, data.result.stop_s)).length;
      card.querySelector(".compare-coverage").textContent = `${fmt((100 * seen) / data.first_seen.length, 1)}%`;
      card.querySelector(".compare-clock").textContent = state.t >= data.result.stop_s ? t("cmp.final", { time: clock(data.result.stop_s) }) : t("cmp.at", { time: clock(state.t) });
    });
  }
  const observed = trace.first_seen.filter((v) => v != null && v <= at).length;
  $("map-clock").textContent = `${clock(at)}${at >= trace.result.stop_s ? ` · ${t("map.end")}` : ""}`;
  $("time-display").textContent = clock(state.t);
  $("timeline").value = state.t;
  updateHeader(trace, at);
  renderKpis(trace, at, observed);
  renderStateContext(trace, at, frame, observed);
  if (state.view === "link" || state.view === "presentation") { renderForecast(trace, at); renderBudgetNow(trace, at); }
  document.querySelectorAll(".time-cursor").forEach((line) => {
    const x = +line.dataset.left + ((+line.dataset.right - +line.dataset.left) * state.t) / +line.dataset.duration;
    const clamped = Math.min(+line.dataset.right, x);
    line.setAttribute("x1", clamped); line.setAttribute("x2", clamped);
  });
  const slideMap = $("slide-map");
  if (slideMap) drawMap(slideMap, trace, state.t);
  updateSlideLive();
}
function updateHeader(trace, at) {
  const r = trace.result, timeout = trace.config.timeout_s;
  $("hdr-dataset").textContent = { core: t("hdr.core"), extension: t("hdr.extension") }[trace.dataset] || t("hdr.bundle");
  const chip = $("hdr-policy");
  chip.style.setProperty("--c", COLORS[trace.policy]);
  chip.querySelector("b").textContent = `${trace.policy} · ${policyName(trace.policy)}`;
  $("hdr-elapsed").textContent = clock(at);
  $("hdr-timeout").textContent = clock(timeout);
  $("hdr-progress").setAttribute("aria-valuenow", Math.round(at));
  $("hdr-progress").setAttribute("aria-valuemax", timeout);
  $("hdr-progress-fill").style.width = `${(100 * at) / timeout}%`;
  $("hdr-progress-end").style.left = `${(100 * r.stop_s) / timeout}%`;
  const ended = at >= r.stop_s, out = $("hdr-outcome");
  out.hidden = !ended;
  out.className = `chip outcome-chip ${r.complete ? "ok" : "censored"}`;
  out.textContent = r.complete ? t("outcome.complete") : t("outcome.censored", { s: fmt(timeout) });
}
function sumWork(result, key) {
  return Object.values(result.work || {}).reduce((total, w) => total + (w[key] || 0), 0);
}
function kpi(label, value, unit, note, cls = "") {
  return `<article class="kpi ${cls}"><span class="kpi-label">${esc(label)}</span><strong class="num">${value}${unit ? `<em>${esc(unit)}</em>` : ""}</strong><small>${note}</small></article>`;
}
function renderKpis(trace, at, observed) {
  const r = trace.result, c = trace.config, done = at >= r.stop_s;
  const sessions = trace.sessions.filter((s) => s.t <= at);
  const attempted = sessions.reduce((a, s) => a + (s.attempted || 0), 0), delivered = sessions.reduce((a, s) => a + (s.delivered || 0), 0);
  const bytes = sessions.reduce((a, s) => a + (s.bytes_attempted || 0), 0);
  const repeats = trace.secondSeen ? trace.observations.filter(([time]) => time <= at).length - observed : null;
  const last = sessions.at(-1);
  const condition = `${t("kpi.seed")} ${r.seed} · ${condLabel(r.slowdown, r.fade_length)}`;
  const completion = r.complete
    ? kpi(t("kpi.completion"), roll("kpi-completion", r.completion_s), "s", done ? condition : t("kpi.finalOutcome"), "ok")
    : kpi(t("kpi.completion"), t("kpi.censored"), "", t("kpi.censoredNote", { s: fmt(c.timeout_s) }), "censored");
  $("kpis").innerHTML = [
    kpi(t("kpi.coverage"), roll("kpi-coverage", (100 * observed) / trace.first_seen.length, 1), "%", t("kpi.cells", { n: observed, total: trace.first_seen.length }) + `<span class="meter"><i style="width:${(100 * observed) / trace.first_seen.length}%"></i></span>`),
    completion,
    kpi(t("kpi.redundant"), roll("kpi-redundant", repeats), t("kpi.obs"), t("kpi.redundantNote", { final: r.redundant })),
    kpi(t("kpi.messages"), roll("kpi-messages", attempted), t("kpi.datagrams"), t("kpi.delivered", { n: fmt(delivered) })),
    kpi(t("kpi.bytes"), roll("kpi-bytes", bytes / 1000, 1), "kB", t("kpi.bytesNote")),
    kpi(t("kpi.missing"), last?.missing ? roll("kpi-missing", 100 * Math.max(...last.missing), 1) : "—", "%", t("kpi.missingNote", { mean: r.missing_mean?.[0] == null ? "—" : fmt(50 * (r.missing_mean[0] + r.missing_mean[1]), 1) })),
    kpi(t("kpi.cpu"), roll("kpi-cpu", sumWork(r, "cpu_ns") / 1e6, 2), "ms", t("kpi.cpuNote")),
    kpi(t("kpi.ops"), roll("kpi-ops", sumWork(r, "arithmetic") / 1000, 1), t("kpi.thousand"), t("kpi.opsNote")),
    kpi(t("kpi.ram"), t("kpi.notRecorded"), "", t("kpi.ramNote"), "na"),
  ].join("");
  rollNumbers($("kpis"));
}
function renderStateContext(trace, at, frame, observed) {
  const c = trace.config, tasks = taskStateAt(trace, at), track = trackAt(trace, at), layer = $("knowledge").value;
  const session = frame.terminal ? null : trace.sessionAt.get(frame.t), status = linkState(session);
  $("map-layer").innerHTML = `${esc(layer === "global" ? t("map.layerObserver") : t("map.layerBoat", { n: +layer + 1 }))}${status ? ` · <span class="link-pill ${status}">${esc(t(`link.${status}`))}</span>` : ""}`;
  const onset = trace.scenario.onset_s, end = onset + c.slowdown_s, slow = trace.scenario.slowdown;
  const phase = !slow ? t("phase.balanced") : at < onset ? t("phase.scheduled", { a: fmt(onset), b: fmt(end) })
    : at < end ? t("phase.active", { v: fmt(c.speed_mps * c.slowdown_factor, 1), b: fmt(end) }) : t("phase.ended", { b: fmt(end) });
  $("slowdown-note").textContent = phase + (slow && trace.result.stop_s < onset ? ` · ${t("phase.before")}` : "");
  $("slowdown-note").classList.toggle("active", slow && at >= onset && at < end);
  $("jump-slowdown").hidden = !slow || onset > trace.result.stop_s;
  const key = `${trace.raw_sha256}:${Math.floor(at)}:${layer}:${I18N.lang}`;
  if ($("boat-states").dataset.key === key) return;
  $("boat-states").dataset.key = key;
  $("boat-states").innerHTML = [0, 1].map((boat) => {
    const known = localKnowledge(trace, frame, at, boat), gap = observed - known.size;
    const queue = tasks.queues?.[boat], target = tasks.targets?.[boat], mode = tasks.modes?.[boat]?.replaceAll("_", " ");
    const rows = [
      [t("boat.known"), `${known.size} / ${c.width * c.height}`],
      [t("boat.gap"), `${gap} <small>(${fmt((100 * gap) / (c.width * c.height), 1)}%)</small>`],
      [tasks.exact ? t("boat.target") : t("boat.sampledTarget"), target == null ? (queue == null ? t("boat.unavailable") : t("boat.none")) : t("boat.cell", { id: target })],
      [t("boat.queue"), queue == null ? t("boat.unavailable") : queue.length],
      ...(mode ? [[t("boat.activity"), esc(mode)], [t("boat.speed"), `${fmt(tasks.speed_mps[boat], 1)} m/s`]] : []),
    ];
    return `<article class="boat-card" style="--c:${BOAT[boat]}"><div class="boat-head"><span class="boat-badge">${boat + 1}</span><b>USV ${boat + 1}</b><span class="mono num">(${fmt(track[1 + boat * 2], 1)}, ${fmt(track[2 + boat * 2], 1)}) m</span></div><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join("")}</dl></article>`;
  }).join("");
}

/* ---------- comparison ---------- */
function renderComparison() {
  const entries = datasetPolicies().filter((p) => state.traces[p]);
  if (!entries.length) return;
  $("comparison").innerHTML = entries.map((p) => {
    const r = state.traces[p].result;
    return `<button class="compare-card ${p === state.active ? "selected" : ""}" data-policy="${p}" style="--c:${COLORS[p]}" aria-pressed="${p === state.active}" aria-label="${esc(t("cmp.inspect", { p, name: policyName(p) }))}">
      <span class="compare-top"><b><i class="policy-swatch"></i>${p}</b><span class="badge ${r.complete ? "ok" : "censored"}">${r.complete ? t("outcome.complete") : t("outcome.censoredShort")}</span></span>
      <span class="compare-name">${esc(policyName(p))}</span><canvas aria-hidden="true"></canvas>
      <span class="compare-bottom"><strong class="compare-coverage num">0%</strong><span class="compare-clock num"></span></span>
      <span class="compare-final num">${esc(t("cmp.finalLine", { cov: fmt(100 * r.coverage, 1), s: fmt(r.stop_s), end: r.complete ? t("cmp.toFinish") : t("cmp.cutoff") }))}</span></button>`;
  }).join("");
}
async function loadComparison(policies) {
  if (!Array.isArray(policies)) policies = datasetPolicies();
  const generation = ++state.generation, dataset = state.dataset, req = request();
  $("load-comparison").disabled = true;
  const settled = await Promise.allSettled(policies.map((p) => api(urlForTrace(p, dataset, req))));
  $("load-comparison").disabled = false;
  if (generation !== state.generation) return;
  let missing = 0;
  if (settled.some((r) => r.status === "fulfilled") && Object.values(state.traces).some((d) => !traceMatches(d, req, dataset))) state.traces = {};
  settled.forEach((r, i) => { if (r.status === "fulfilled") state.traces[policies[i]] = prepare(r.value); else missing++; });
  if (missing) toast(t("toast.missingTraces", { n: missing }), true);
  if (!activeTrace()) state.active = datasetPolicies().find((p) => state.traces[p]) || state.active;
  $("policy").value = state.active;
  afterLoad();
}
function setTime(at) { state.t = Math.min(Math.max(0, at), +$("timeline").max); drawAll(); }
function setPlaying(on) {
  state.playing = on;
  $("play").classList.toggle("playing", on);
  $("play").setAttribute("aria-label", on ? t("play.pause") : t("play.play"));
  $("play").innerHTML = `<svg><use href="#i-${on ? "pause" : "play"}"/></svg>`;
  const slide = $("slide-play");
  if (slide) slide.textContent = on ? t("pres.pauseMission") : t("pres.playMission");
}
let lastFrame = 0, renderAt = 0;
function animate(timestamp) {
  const elapsed = Math.min((timestamp - lastFrame) / 1000, 0.1);
  lastFrame = timestamp;
  if (state.playing && !document.hidden) {
    state.t = Math.min(+$("timeline").max, state.t + elapsed * +$("speed").value);
    if (timestamp - renderAt > 40) { drawAll(); renderAt = timestamp; }
    if (state.t >= +$("timeline").max) setPlaying(false);
  }
  requestAnimationFrame(animate);
}

/* ---------- SVG charts (recorded numbers only) ---------- */
const W = 520;
// Full-width charts follow their container (520–1000 units) so text keeps a readable size.
const widthOf = (id) => ($(id).classList.contains("wide") ? Math.round(Math.min(1000, Math.max(W, $(id).clientWidth || W))) : W);
function text(x, y, value, cls = "lbl", anchor = "start", extra = "") {
  return `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}" ${extra}>${esc(value)}</text>`;
}
function chartShell(title, content, height = 250, width = W) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#fff"/><line x1="0" y1="0" x2="0" y2="5" stroke="currentColor" stroke-width="2"/></pattern></defs><style>text{font-family:${UI_FONT};font-variant-numeric:tabular-nums}.lbl{font-size:11px;fill:${MUTED}}.val{font-size:11px;fill:${INK};font-weight:600}.leg{font-size:10.5px;fill:${INK}}.axis{font-size:11px;fill:${INK};font-weight:600}.grid{stroke:${LINE};stroke-width:1}.time-cursor{stroke:${ACCENT};stroke-width:1.2;stroke-dasharray:3 3}</style>${content}</svg>`;
}
function yAxis(left, right, y, ticks, digits = 0) {
  return ticks.map((v) => `<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" class="grid"/>${text(left - 8, y(v) + 4, fmt(v, digits), "lbl", "end")}`).join("");
}
function niceTicks(max, count = 4) {
  const raw = max / count, step = 10 ** Math.floor(Math.log10(raw)), nice = [1, 2, 2.5, 5, 10].find((m) => m * step >= raw) * step;
  // The last tick always reaches the maximum, so no mark is drawn outside the axis.
  const ticks = [0];
  while (ticks.at(-1) < max - 1e-9) ticks.push(+(ticks.at(-1) + nice).toFixed(10));
  return ticks;
}
function cursorLine(left, right, top, bottom, duration) {
  return `<line class="time-cursor" data-left="${left}" data-right="${right}" data-duration="${duration}" x1="${left}" x2="${left}" y1="${top}" y2="${bottom}"/>`;
}
function attachSeek(id, left, right, duration, width = W) {
  $(id).querySelector("svg").addEventListener("click", (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setPlaying(false);
    setTime(((((event.clientX - rect.left) / rect.width) * width - left) / (right - left)) * duration);
  });
}
function renderMissionCharts() {
  const entries = datasetPolicies().filter((p) => state.traces[p]);
  const trace = activeTrace();
  if (!entries.length || !trace) return;
  const duration = Math.max(...entries.map((p) => state.traces[p].result.stop_s));
  // Coverage over time.
  const width = widthOf("coverage-chart"), left = 50, right = width - 20, top = 18, bottom = 188;
  const x = (at) => left + ((right - left) * at) / duration, y = (v) => bottom - ((bottom - top) * v) / 100;
  let content = yAxis(left, right, y, [0, 25, 50, 75, 100]) + text(left, 10, t("chart.coverage"), "axis");
  for (let i = 0; i <= 4; i++) content += text(x((duration * i) / 4), 206, fmt(((duration / 60) * i) / 4), "lbl", "middle");
  content += text(right, 222, t("chart.timeMin"), "lbl", "end");
  entries.forEach((p, i) => {
    const d = state.traces[p], first = d.first_seen.filter((v) => v != null).sort((a, b) => a - b);
    const pts = [[0, 0]];
    first.forEach((at, j) => pts.push([at, (j / d.first_seen.length) * 100], [at, ((j + 1) / d.first_seen.length) * 100]));
    pts.push([d.result.stop_s, d.result.coverage * 100]);
    content += `<path d="${pts.map(([a, v], j) => `${j ? "L" : "M"}${x(a).toFixed(1)},${y(v).toFixed(1)}`).join("")}" fill="none" stroke="${COLORS[p]}" stroke-width="${p === state.active ? 2.2 : 1.4}"><title>${esc(p)}</title></path>`;
    if (!d.result.complete) content += `<circle cx="${x(d.result.stop_s)}" cy="${y(d.result.coverage * 100)}" r="3.5" fill="#fff" stroke="${COLORS[p]}" stroke-width="1.6"><title>${esc(t("chart.censoredAt", { p }))}</title></circle>`;
    const lx = left + i * 80, ly = 238;
    content += `<line x1="${lx}" x2="${lx + 12}" y1="${ly - 4}" y2="${ly - 4}" stroke="${COLORS[p]}" stroke-width="2"/>${text(lx + 16, ly, p, "leg")}`;
  });
  content += cursorLine(left, right, top, bottom, duration);
  $("coverage-chart").innerHTML = chartShell(t("chart.coverageTitle"), content, 250, width);
  attachSeek("coverage-chart", left, right, duration, width);
  signalChart(trace, duration);
  budgetChart(trace, duration);
  renderLinkStates(trace);
  renderWarningKpis();
}
function signalChart(trace, duration) {
  const width = widthOf("signal-chart"), left = 50, right = width - 20, top = 18, bottom = 196;
  const sessions = trace.sessions, values = sessions.map((s) => s.r);
  const min = Math.floor(Math.min(trace.config.threshold_dbm - 10, ...values) / 10) * 10, max = Math.ceil(Math.max(-60, ...values) / 10) * 10;
  const x = (at) => left + ((right - left) * at) / duration, y = (v) => bottom - ((bottom - top) * (v - min)) / (max - min);
  let content = "";
  // Shade contiguous fade episodes (pre-generated scenario state, recorded per exchange).
  const step = trace.config.exchange_s;
  let start = null;
  sessions.forEach((s, i) => {
    if (s.fade && start == null) start = s.t;
    const next = sessions[i + 1];
    if (start != null && (!next || !next.fade)) {
      content += `<rect x="${x(start - step / 2)}" y="${top}" width="${Math.max(1, x(s.t + step / 2) - x(start - step / 2))}" height="${bottom - top}" fill="${token("muted")}"/>`;
      start = null;
    }
  });
  const ticks = []; for (let v = min; v <= max; v += 10) ticks.push(v);
  content += yAxis(left, right, y, ticks) + text(left, 10, t("chart.signal"), "axis");
  for (let i = 0; i <= 4; i++) content += text(x((duration * i) / 4), 214, fmt(((duration / 60) * i) / 4), "lbl", "middle");
  content += text(right, 230, t("chart.timeMin"), "lbl", "end");
  content += `<line x1="${left}" x2="${right}" y1="${y(trace.config.threshold_dbm)}" y2="${y(trace.config.threshold_dbm)}" stroke="${DANGER}" stroke-width="1.2" stroke-dasharray="5 3"/>${text(right - 2, y(trace.config.threshold_dbm) - 5, `${trace.config.threshold_dbm} dBm`, "lbl", "end")}`;
  for (const s of sessions) {
    const status = linkState(s);
    content += status === "connected"
      ? `<circle cx="${x(s.t)}" cy="${y(s.r)}" r="1.9" fill="${COLORS[trace.policy]}"><title>${s.t} s · ${fmt(s.r, 1)} dBm · ${esc(t(`link.${status}`))}</title></circle>`
      : `<circle cx="${x(s.t)}" cy="${y(s.r)}" r="2" fill="#fff" stroke="${COLORS[trace.policy]}" stroke-width="1"><title>${s.t} s · ${fmt(s.r, 1)} dBm · ${esc(t(`link.${status}`))}</title></circle>`;
  }
  for (const s of sessions.filter((e) => e.warning))
    content += `<path d="M${x(s.t)},${top + 2} l4,7 h-8z" fill="${WARNING}"><title>${esc(t("chart.warningAt", { t: s.t }))}</title></path>`;
  content += cursorLine(left, right, top, bottom, duration);
  $("signal-chart").innerHTML = chartShell(t("chart.signalTitle", { p: trace.policy }), content, 240, width);
  attachSeek("signal-chart", left, right, duration, width);
}
function budgetChart(trace, duration) {
  const left = 50, right = 500, top = 18, bottom = 170, c = trace.config;
  const x = (at) => left + ((right - left) * at) / duration, y = (v) => bottom - ((bottom - top) * v) / 100;
  let content = yAxis(left, right, y, [0, 25, 50, 75, 100]) + text(left, 10, t("chart.budget"), "axis");
  for (let i = 0; i <= 4; i++) content += text(x((duration * i) / 4), 188, fmt(((duration / 60) * i) / 4), "lbl", "middle");
  content += text(right, 204, t("chart.timeMin"), "lbl", "end");
  for (const s of trace.sessions) {
    if (s.budget_failure) content += `<rect x="${x(s.t) - 1}" y="${top}" width="2" height="${bottom - top}" fill="${LINK.budget}" opacity=".5"/>`;
    const bytes = (100 * (s.bytes_attempted || 0)) / c.max_bytes, grams = (100 * (s.attempted || 0)) / c.max_datagrams;
    if (s.attempted) content += `<circle cx="${x(s.t)}" cy="${y(grams)}" r="1.8" fill="${INK}"><title>${s.t} s · ${s.attempted}/${c.max_datagrams} ${esc(t("chart.datagrams"))}</title></circle><rect x="${x(s.t) - 1.6}" y="${y(bytes) - 1.6}" width="3.2" height="3.2" fill="${ACCENT}"><title>${s.t} s · ${s.bytes_attempted}/${c.max_bytes} B</title></rect>`;
  }
  content += `<circle cx="${left + 4}" cy="226" r="2.5" fill="${INK}"/>${text(left + 12, 230, t("chart.datagramShare", { n: c.max_datagrams }), "leg")}<rect x="${left + 170}" y="223" width="6" height="6" fill="${ACCENT}"/>${text(left + 182, 230, t("chart.byteShare", { n: c.max_bytes }), "leg")}<rect x="${left + 330}" y="222" width="3" height="10" fill="${LINK.budget}" opacity=".5"/>${text(left + 338, 230, t("link.budget"), "leg")}`;
  content += cursorLine(left, right, top, bottom, duration);
  $("budget-chart").innerHTML = chartShell(t("chart.budgetTitle"), content, 240);
  attachSeek("budget-chart", left, right, duration);
}
function renderBudgetNow(trace, at) {
  const s = sessionBefore(trace, at), c = trace.config;
  if (!s) { $("budget-now").innerHTML = `<p class="muted">${esc(t("budget.none"))}</p>`; return; }
  const status = linkState(s);
  const offeredBytes = s.offered_bytes ?? s.bytes_attempted ?? 0, offeredGrams = s.offered_datagrams ?? s.attempted ?? 0;
  const meter = (label, value, max) => `<div class="budget-meter"><span>${esc(label)}</span><span class="meter ${value > max ? "over" : ""}"><i style="width:${Math.min(100, (100 * value) / max)}%"></i></span><b class="num">${fmt(value)} / ${fmt(max)}</b></div>`;
  $("budget-now").innerHTML = `<p><span class="link-pill ${status}">${esc(t(`link.${status}`))}</span> <span class="muted num">${esc(t("budget.at", { t: fmt(s.t) }))}</span></p>${meter(t("budget.datagrams"), offeredGrams, c.max_datagrams)}${meter(t("budget.bytes"), offeredBytes, c.max_bytes)}`;
}
function renderLinkStates(trace) {
  const counts = { connected: 0, fade: 0, budget: 0, range: 0 };
  trace.sessions.forEach((s) => counts[linkState(s)]++);
  const total = trace.sessions.length || 1;
  $("link-states").innerHTML = Object.entries(counts).map(([k, n]) => `<div class="link-state ${k}"><span class="link-pill ${k}">${esc(t(`link.${k}`))}</span><strong class="num">${roll(`link-${k}`, n)}</strong><small class="num">${fmt((100 * n) / total, 1)}% · ${esc(t(`link.${k}Note`))}</small></div>`).join("");
}
function renderWarningKpis() {
  if (!state.catalog) return;
  const rows = state.catalog.warnings || [];
  $("warning-kpis").innerHTML = rows.length ? rows.map((r) => {
    const lead = r.lead_s?.length ? r.lead_s.reduce((a, b) => a + b, 0) / r.lead_s.length : null;
    const p = r.method === "trend" ? "S4-T" : "S4-P";
    return `<article class="kpi" style="--c:${COLORS[p]}"><span class="kpi-label"><i class="policy-swatch"></i>${p} · ${esc(t(`method.${r.method}`))}</span><div class="kpi-row"><span>${esc(t("wq.precision"))}<b class="num">${roll(`wq-${p}-p`, r.precision, 3)}</b></span><span>${esc(t("wq.recall"))}<b class="num">${roll(`wq-${p}-r`, r.recall, 3)}</b></span><span>F1<b class="num">${roll(`wq-${p}-f`, r.f1, 3)}</b></span><span>${esc(t("wq.lead"))}<b class="num">${roll(`wq-${p}-l`, lead, 1)} s</b></span></div><small class="num">${esc(t("wq.counts", { tp: r.true_positives, fp: r.false_positives, fn: r.false_negatives }))}</small></article>`;
  }).join("") : `<p class="muted">${esc(t("kpi.notRecorded"))}</p>`;
}
function renderForecast(trace, at) {
  const session = trace.sessions.findLast((s) => s.t <= at && s.committed && s.projected?.length);
  if (session) {
    const count = trace.sessions.filter((s) => s.t <= session.t && s.committed).length;
    const method = trace.policy === "S4-T" && count >= trace.config.window ? t("fc.trend") : t("fc.persistence");
    $("forecast-description").textContent = t("fc.description", { method, issued: fmt(session.t), ago: fmt(at - session.t, 1), n: Math.min(count, trace.config.window), reserve: session.warning ? t("fc.long") : t("fc.short") });
  }
  const key = `${trace.raw_sha256}:${session?.k ?? "none"}:${I18N.lang}`;
  if ($("forecast-chart").dataset.key === key) return;
  $("forecast-chart").dataset.key = key;
  const statusEl = $("forecast-status");
  if (!session) {
    const usesForecast = trace.policy.startsWith("S4");
    $("forecast-chart").innerHTML = `<div class="empty small"><strong>${esc(usesForecast ? t("fc.noneYet") : t("fc.notUsed"))}</strong><p>${esc(usesForecast ? t("fc.noneYetHint") : t("fc.notUsedHint"))}</p></div>`;
    statusEl.textContent = t("fc.noForecast"); statusEl.className = "badge";
    $("forecast-description").textContent = t("fc.noFuture");
    return;
  }
  const c = trace.config, issued = session.t, delta = c.exchange_s;
  const history = trace.sessions.filter((s) => s.t <= issued && s.committed).slice(-c.window);
  const margin = trace.margins?.[trace.policy === "S4-P" ? "persistence" : "trend"] ?? 0;
  const lower = Math.floor(Math.min(c.threshold_dbm - 5, ...history.map((s) => s.r), ...session.projected) / 5) * 5;
  const upper = Math.ceil(Math.max(c.threshold_dbm + 10, ...history.map((s) => s.r), ...session.projected) / 5) * 5;
  const earliest = history[0]?.t ?? issued, latest = issued + (c.horizon + 1) * delta;
  const left = 52, right = 500, top = 22, bottom = 178;
  const x = (at2) => left + ((right - left) * (at2 - earliest)) / (latest - earliest), y = (r) => bottom - ((bottom - top) * (r - lower)) / (upper - lower);
  let content = `<rect x="${x(issued)}" y="${top}" width="${right - x(issued)}" height="${bottom - top}" fill="${token("accent-soft")}"/>`;
  const ticks = []; for (let v = lower; v <= upper; v += 5) ticks.push(v);
  content += yAxis(left, right, y, ticks) + text(left, 12, t("chart.signal"), "axis");
  content += `<line x1="${left}" x2="${right}" y1="${y(c.threshold_dbm)}" y2="${y(c.threshold_dbm)}" stroke="${DANGER}" stroke-dasharray="5 3"/>`;
  content += `<line x1="${x(issued)}" x2="${right}" y1="${y(c.threshold_dbm + margin)}" y2="${y(c.threshold_dbm + margin)}" stroke="${WARNING}" stroke-dasharray="2 3"/>`;
  for (const h of history) content += `<circle cx="${x(h.t)}" cy="${y(h.r)}" r="3.3" fill="${COLORS[trace.policy]}"><title>${h.t} s: ${fmt(h.r, 1)} dBm</title></circle>`;
  const forecasts = [[issued, session.r], ...session.projected.map((r, i) => [issued + delta * (i + 1), r])];
  content += `<path d="${forecasts.map(([a, r], i) => `${i ? "L" : "M"}${x(a)},${y(r)}`).join(" ")}" stroke="${COLORS[trace.policy]}" stroke-width="2" stroke-dasharray="5 4" fill="none"/>`;
  session.projected.forEach((r, i) => {
    const a = issued + delta * (i + 1);
    content += `<circle cx="${x(a)}" cy="${y(r)}" r="3.8" fill="#fff" stroke="${COLORS[trace.policy]}" stroke-width="1.7"><title>+${delta * (i + 1)} s: ${fmt(r, 2)} dBm</title></circle>${text(x(a), 196, `+${delta * (i + 1)} s`, "lbl", "middle")}`;
  });
  content += `<line x1="${x(issued)}" x2="${x(issued)}" y1="${top}" y2="${bottom}" stroke="${MUTED}"/>${text(x(issued), 212, t("fc.issued", { t: issued }), "lbl", "middle")}`;
  content += text(left, 236, t("fc.legend"), "leg") + text(right, 236, t("fc.cutoff", { c: c.threshold_dbm, m: margin }), "leg", "end");
  $("forecast-chart").innerHTML = chartShell(t("fc.chartTitle", { p: trace.policy, t: issued }), content, 246);
  statusEl.textContent = session.warning ? t("fc.positive") : t("fc.negative");
  statusEl.className = `badge ${session.warning ? "warn" : ""}`;
}

/* ---------- bar / contrast charts for studies ---------- */
function barChart(id, data, { title, unit = "", max, digits = 0, ticks, secondary = false, labels = true }) {
  const left = 50, right = 505, top = 22, bottom = 186;
  ticks = ticks || niceTicks(max ?? Math.max(1, ...data.map((d) => d.hi ?? Math.max(d.value, d.other || 0))) * 1.12);
  max = max ?? ticks.at(-1);
  const y = (v) => bottom - ((bottom - top) * v) / max, spacing = (right - left) / data.length;
  let content = text(left, 11, unit, "axis") + yAxis(left, right, y, ticks, max <= 1 ? 2 : 0);
  data.forEach((d, i) => {
    const center = left + spacing * (i + 0.5), width = Math.min(40, spacing * 0.56), color = d.color || COLORS[d.name] || ACCENT;
    const w = secondary ? width * 0.48 : width, x0 = secondary ? center - w - 1 : center - w / 2;
    const fill = d.censored ? "url(#hatch)" : color;
    content += `<rect x="${x0}" y="${y(d.value)}" width="${w}" height="${Math.max(0, bottom - y(d.value))}" rx="1.5" fill="${fill}" stroke="${color}" stroke-width="${d.censored ? 1.2 : 0}" style="color:${color}"><title>${esc(d.name)}: ${fmt(d.value, digits)} ${esc(unit)}</title></rect>`;
    if (secondary) content += `<rect x="${center + 1}" y="${y(d.other)}" width="${w}" height="${Math.max(0, bottom - y(d.other))}" rx="1.5" fill="${color}" opacity=".35"><title>${esc(d.name)} · ${esc(t("chart.delivered"))}: ${fmt(d.other, digits)}</title></rect>`;
    if (d.lo != null) content += `<path d="M${center},${y(d.lo)}V${y(d.hi)}M${center - 4},${y(d.lo)}H${center + 4}M${center - 4},${y(d.hi)}H${center + 4}" stroke="${INK}" stroke-width="1.1" fill="none"/>`;
    if (labels) content += text(center, Math.max(16, y(d.hi ?? Math.max(d.value, d.other || 0)) - 6), d.label ?? fmt(d.value, digits), "val", "middle");
    content += text(center, 202, d.name, "lbl", "middle");
  });
  if (data.some((d) => d.censored)) content += `<rect x="${left}" y="216" width="10" height="10" fill="url(#hatch)" stroke="${MUTED}" style="color:${MUTED}"/>${text(left + 15, 225, t("chart.censoredLegend"), "leg")}`;
  if (secondary) content += `<rect x="${left}" y="232" width="8" height="8" fill="${MUTED}"/>${text(left + 12, 240, t("chart.attempted"), "leg")}<rect x="${left + 110}" y="232" width="8" height="8" fill="${MUTED}" opacity=".35"/>${text(left + 122, 240, t("chart.delivered"), "leg")}`;
  $(id).innerHTML = chartShell(title, content, 248);
}
function contrastChart(id, rows, title, bound, axis) {
  const width = widthOf(id), left = 150, right = width - 20, rowH = 34, top = 30, height = top + rows.length * rowH + 50;
  bound = bound ?? (Math.max(axis ? 0 : 1, ...rows.map((r) => Math.max(Math.abs(r.ci_low_s), Math.abs(r.ci_high_s)))) || 1) * 1.12;
  const x = (v) => left + ((right - left) * (v + bound)) / (2 * bound), bottom = top + rows.length * rowH;
  const digits = axis ? (bound < 0.1 ? 3 : 2) : 0;
  let content = text(left, 14, axis?.label ?? t("chart.contrastAxis"), "axis");
  for (const v of [-bound, -bound / 2, 0, bound / 2, bound]) content += `<line x1="${x(v)}" x2="${x(v)}" y1="${top - 6}" y2="${bottom}" class="grid"/>${text(x(v), bottom + 16, fmt(v, digits), "lbl", "middle")}`;
  content += `<line x1="${x(0)}" x2="${x(0)}" y1="${top - 6}" y2="${bottom}" stroke="${INK}"/>`;
  rows.forEach((r, i) => {
    const yy = top + rowH * (i + 0.5), first = r.comparison.split(" minus ")[0], color = COLORS[first] || INK;
    content += text(8, yy + 4, r.comparison.replace(" minus ", " − "), "leg");
    content += `<path d="M${x(r.ci_low_s)},${yy}H${x(r.ci_high_s)}M${x(r.ci_low_s)},${yy - 5}V${yy + 5}M${x(r.ci_high_s)},${yy - 5}V${yy + 5}" stroke="${color}" stroke-width="1.5"/><circle cx="${x(r.mean_difference_s)}" cy="${yy}" r="4" fill="${color}"><title>${fmt(r.mean_difference_s, axis ? digits : 1)} ${esc(axis?.unit ?? "s")} [${fmt(r.ci_low_s, axis ? digits : 1)}, ${fmt(r.ci_high_s, axis ? digits : 1)}]</title></circle>`;
  });
  content += text(left, bottom + 34, axis?.left ?? t("chart.favoursFirst"), "leg") + text(right, bottom + 34, axis?.right ?? t("chart.favoursSecond"), "leg", "end");
  $(id).innerHTML = chartShell(title, content, height, width);
}

/* ---------- core study ---------- */
// One headline cell per policy: completed / runs and restricted mean time, both rolling.
function headlineCell(policy, key, done, total, mean) {
  return `<div class="headline-cell ${done < total ? "censored" : ""}" style="--c:${COLORS[policy]}"><span class="policy-tag"><i class="policy-swatch"></i>${policy}</span><strong>${roll(`${key}-done`, done)}<em>/ ${total}</em></strong><small>${esc(done < total ? t("headline.censored", { n: total - done }) : t("headline.complete"))}</small><span class="headline-time num">${roll(`${key}-mean`, mean)} s</span></div>`;
}
const truthy = (v) => v === true || String(v).toLowerCase() === "true";
function conditionRows() {
  return state.catalog.runs.filter((r) => r.slowdown === ($("study-slow").value === "true") && r.fade_length === +$("study-length").value);
}
function renderEvidence() {
  const c = state.catalog;
  if (!c) return;
  if (state.view === "core") StudyFindings.grid(c);
  const slow = $("study-slow").value === "true", length = +$("study-length").value;
  const match = (r) => truthy(r.slowdown) === slow && +r.fade_length === length;
  const summaries = (c.tables["condition-summary"] || []).filter(match).sort((a, b) => CORE.indexOf(a.policy) - CORE.indexOf(b.policy));
  const rows = conditionRows();
  $("condition-label").textContent = t("core.runsInCondition", { n: rows.length });
  const completed = (p) => rows.filter((r) => r.policy === p && r.complete).length, perPolicy = (p) => rows.filter((r) => r.policy === p).length;
  $("core-headline").innerHTML = summaries.map((r) => headlineCell(r.policy, `core-${r.policy}`, completed(r.policy), perPolicy(r.policy), +r.restricted_mean_s)).join("");
  rollNumbers($("core-headline"));
  barChart("time-chart", summaries.map((r) => ({ name: r.policy, value: +r.restricted_mean_s, lo: +r.ci_low_s, hi: +r.ci_high_s, censored: completed(r.policy) < perPolicy(r.policy), label: `${completed(r.policy)}/${perPolicy(r.policy)}` })),
    { title: t("ct.chartTitle"), unit: t("chart.restricted"), max: 8000, ticks: [0, 2000, 4000, 6000, 8000] });
  barChart("completion-chart", CORE.map((p) => ({ name: p, value: completed(p) })), { title: t("cc.chartTitle"), unit: t("chart.completedOf", { n: 30 }), max: 33, ticks: [0, 10, 20, 30] });
  contrastChart("contrast-chart", (c.tables["paired-contrasts"] || []).filter(match).map((r) => ({ ...r, ci_low_s: +r.ci_low_s, ci_high_s: +r.ci_high_s, mean_difference_s: +r.mean_difference_s })), t("pc.chartTitle"));
  barChart("bytes-chart", summaries.map((r) => ({ name: r.policy, value: +r.attempted_bytes / 1000, other: +r.delivered_bytes / 1000 })), { title: t("cb.chartTitle"), unit: t("chart.payload"), secondary: true, digits: 1 });
  warningChart();
  workChart();
  renderRuns();
  document.querySelectorAll("#view-core .figure-link").forEach((a) => (a.href = `/api/figure?name=${a.dataset.figure}&slowdown=${slow}&length=${length}`));
  $("verified-count").textContent = t("core.verified", { n: fmt(c.verification.raw_runs_reconstructed) });
  $("design-hash").textContent = c.design.sha256;
  $("provenance-json").textContent = JSON.stringify({ evaluation: c.evaluation, analysis: c.analysis, verification: c.verification, environment: c.environment }, null, 2);
  const timings = c.benchmark.timings || {}, memory = c.benchmark.process_memory || [];
  const cards = [["trend", "S4-T"], ["persistence", "S4-P"], ["allocation", null]].map(([k]) =>
    kpi(t(`hb.${k}`), fmt(timings[k]?.median_cpu_ns / 1000, 1), "µs", t("hb.perDecision")));
  cards.push(kpi(t("hb.peak"), memory.length ? `${fmt(Math.min(...memory.map((r) => r.peak_process_rss_bytes)) / 1048576, 1)}–${fmt(Math.max(...memory.map((r) => r.peak_process_rss_bytes)) / 1048576, 1)}` : t("kpi.notRecorded"), memory.length ? "MiB" : "", t("hb.peakNote")));
  $("host-metrics").innerHTML = cards.join("");
}
function warningChart() {
  const rows = state.catalog.warnings || [], metrics = ["precision", "recall", "f1"];
  const top = 22, bottom = 186, y = (v) => bottom - (bottom - top) * v;
  let content = text(50, 11, t("chart.score"), "axis") + yAxis(50, 505, y, [0, 0.25, 0.5, 0.75, 1], 2);
  rows.forEach((row, j) => metrics.forEach((m, i) => {
    const value = row[m], x0 = 110 + i * 140 + j * 32, p = row.method === "trend" ? "S4-T" : "S4-P";
    if (value != null) content += `<rect x="${x0}" y="${y(value)}" width="26" height="${bottom - y(value)}" fill="${COLORS[p]}" rx="1.5"><title>${p} ${m}: ${fmt(value, 3)}</title></rect>${text(x0 + 13, y(value) - 6, fmt(value, 2), "val", "middle")}`;
  }));
  metrics.forEach((m, i) => (content += text(139 + i * 140, 202, t(`wq.${m}`), "lbl", "middle")));
  content += `<rect x="150" y="220" width="8" height="8" fill="${COLORS["S4-T"]}"/>${text(162, 228, `S4-T · ${t("method.trend")}`, "leg")}<rect x="290" y="220" width="8" height="8" fill="${COLORS["S4-P"]}"/>${text(302, 228, `S4-P · ${t("method.persistence")}`, "leg")}`;
  $("warning-chart").innerHTML = chartShell(t("cw.chartTitle"), content, 244);
}
function workChart() {
  const resources = state.catalog.tables["component-resources"] || [], components = ["allocation", "forecast", "resync"];
  const shades = [INK, MUTED, LINE];
  const totals = CORE.map((p) => components.map((c) => +(resources.find((r) => r.policy === p && r.component === c)?.mean_arithmetic || 0) / 1000));
  const ticks = niceTicks(Math.max(1, ...totals.map((v) => v.reduce((a, b) => a + b, 0))) * 1.08), maximum = ticks.at(-1);
  const y = (v) => 186 - (164 * v) / maximum;
  let content = text(50, 11, t("chart.arith"), "axis") + yAxis(50, 505, y, ticks);
  totals.forEach((values, i) => {
    let acc = 0;
    values.forEach((v, j) => {
      content += `<rect x="${80 + i * 88}" y="${y(acc + v)}" width="38" height="${(164 * v) / maximum}" fill="${shades[j]}" stroke="#fff" stroke-width=".5"><title>${CORE[i]} ${components[j]}: ${fmt(v * 1000)}</title></rect>`;
      acc += v;
    });
    content += text(99 + i * 88, 202, CORE[i], "lbl", "middle");
  });
  components.forEach((c, i) => (content += `<rect x="${90 + i * 120}" y="220" width="8" height="8" fill="${shades[i]}" stroke="${MUTED}" stroke-width=".5"/>${text(102 + i * 120, 228, t(`work.${c}`), "leg")}`));
  $("work-chart").innerHTML = chartShell(t("ck.chartTitle"), content, 244);
}
function runRow(r, dataset, extra) {
  const name = nameFor(r.policy, { seed: r.seed, slowdown: r.slowdown, length: r.fade_length });
  return `<tr><td class="num">${r.seed}</td><td><span class="policy-tag" style="--c:${COLORS[r.policy]}"><i class="policy-swatch"></i>${r.policy}</span></td><td><span class="badge ${r.complete ? "ok" : "censored"}">${r.complete ? t("outcome.complete") : t("outcome.censoredShort")}</span></td><td class="num">${fmt(r.restricted_s)}${r.complete ? "" : " *"}</td><td class="num">${extra(r)}</td><td class="num">${r.redundant}</td><td class="num">${fmt(r.attempted_bytes / 1000, 1)}</td><td><button class="text-button" data-replay="${name}" data-dataset="${dataset}">${esc(t("re.replay"))} ↗</button></td></tr>`;
}
function renderRuns() {
  const outcome = $("outcome-filter").value;
  const rows = conditionRows().filter((r) => outcome === "all" || r.complete === (outcome === "complete"));
  $("runs-body").innerHTML = rows.map((r) => runRow(r, "core", (x) => `${fmt(100 * x.coverage, 1)}%`)).join("");
  $("runs-count").textContent = t("re.count", { n: rows.length });
}

/* ---------- extension ---------- */
async function loadExtension() {
  if (state.ext || !state.catalog) { if (state.ext) renderExtension(); return; }
  if (!state.catalog.extension_available) { $("ext-missing").hidden = false; $("ext-content").hidden = true; return; }
  try {
    state.ext = await api("/api/extension");
    const profiles = [...new Set(state.ext.hardware.map((r) => r.profile))];
    $("ext-profile").innerHTML = profiles.map((p) => `<option value="${p}">${esc(p.toUpperCase())}</option>`).join("");
    renderExtension();
    refreshHero();
  } catch (error) {
    $("ext-missing").hidden = false; $("ext-missing").textContent = error.message; $("ext-content").hidden = true;
  }
}
function renderExtension() {
  const e = state.ext;
  if (!e) return;
  const slow = $("ext-slow").value === "true", length = +$("ext-length").value;
  const match = (r) => r.slowdown === slow && r.fade_length === length;
  const policies = e.design.policies;
  const summary = policies.map((p) => e.summary.find((r) => match(r) && r.policy === p)).filter(Boolean);
  const runs = e.runs.filter(match);
  $("ext-condition-label").textContent = t("core.runsInCondition", { n: runs.length });
  barChart("ext-time-chart", summary.map((r) => {
    const done = Math.round(r.completion_proportion * r.n);
    return { name: r.policy, value: r.restricted_mean_s, lo: r.ci_low_s, hi: r.ci_high_s, censored: done < r.n, label: `${done}/${r.n}` };
  }), { title: t("ext.timeTitle"), unit: t("chart.restricted"), max: 8000, ticks: [0, 2000, 4000, 6000, 8000], labels: true });
  // Recovery trips (bars) and idle seconds (dots, right scale).
  {
    const left = 50, right = 470, top = 22, bottom = 186, spacing = (right - left) / summary.length;
    const tripTicks = niceTicks(Math.max(1, ...summary.map((r) => r.recovery_trips)) * 1.1), idleTicks = niceTicks(Math.max(1, ...summary.map((r) => r.idle_s)) * 1.1);
    const tripMax = tripTicks.at(-1), idleMax = idleTicks.at(-1);
    const y = (v) => bottom - ((bottom - top) * v) / tripMax, yi = (v) => bottom - ((bottom - top) * v) / idleMax;
    let content = text(left, 11, t("ext.trips"), "axis") + yAxis(left, right, y, tripTicks, tripMax < 5 ? 1 : 0) + text(505, 11, t("ext.idle"), "axis", "end");
    idleTicks.forEach((v) => (content += text(right + 8, yi(v) + 4, fmt(v), "lbl")));
    summary.forEach((r, i) => {
      const cx = left + spacing * (i + 0.5);
      content += `<rect x="${cx - 12}" y="${y(r.recovery_trips)}" width="24" height="${bottom - y(r.recovery_trips)}" fill="${COLORS[r.policy]}" rx="1.5"><title>${r.policy}: ${fmt(r.recovery_trips, 2)}</title></rect><circle cx="${cx}" cy="${yi(r.idle_s)}" r="3.5" fill="#fff" stroke="${INK}" stroke-width="1.4"><title>${r.policy} idle: ${fmt(r.idle_s)} s</title></circle>${text(cx, 202, r.policy, "lbl", "middle")}`;
    });
    content += `<rect x="${left}" y="220" width="8" height="8" fill="${MUTED}"/>${text(left + 12, 228, t("ext.tripsLegend"), "leg")}<circle cx="${left + 184}" cy="224" r="3.5" fill="#fff" stroke="${INK}" stroke-width="1.4"/>${text(left + 192, 228, t("ext.idleLegend"), "leg")}`;
    $("ext-recovery-chart").innerHTML = chartShell(t("ext.recTitle"), content, 244);
  }
  const contrasts = e.contrasts.filter((r) => match(r) && r.role !== "predictor");
  $("ext-headline").innerHTML = summary.map((r) => headlineCell(r.policy, `ext-${r.policy}`, Math.round(r.completion_proportion * r.n), r.n, r.restricted_mean_s)).join("");
  rollNumbers($("ext-headline"));
  contrastChart("ext-contrast-chart", contrasts, t("ext.contrastTitle"));
  document.querySelectorAll("#view-extension .figure-link").forEach((a) => (a.href = `/api/figure?name=${a.dataset.figure}&slowdown=${slow}&length=${length}`));
  renderPredictors();
  renderHardware();
  renderMapAccuracy(slow, length);
  renderExtRuns(runs);
}
const predictorPolicy = (predictor) => Object.entries(state.ext.design.policy_predictors).find(([, v]) => v === predictor)?.[0];
function renderPredictors() {
  const e = state.ext, rows = e.warning.filter((w) => w.split === "extension-2000");
  const left = 50, right = 500, top = 18, bottom = 186;
  const costs = rows.map((r) => r.arithmetic_per_decision + r.transcendental_per_decision);
  const lo = Math.floor(Math.log10(Math.max(0.5, Math.min(...costs)))), hi = Math.ceil(Math.log10(Math.max(...costs)));
  const x = (v) => left + ((right - left) * (Math.log10(Math.max(v, 10 ** lo)) - lo)) / (hi - lo || 1), y = (v) => bottom - (bottom - top) * v;
  let content = text(left, 11, t("ext.f1"), "axis") + yAxis(left, right, y, [0, 0.25, 0.5, 0.75, 1], 2);
  for (let d = lo; d <= hi; d++) content += `<line x1="${x(10 ** d)}" x2="${x(10 ** d)}" y1="${top}" y2="${bottom}" class="grid"/>${text(x(10 ** d), 202, fmt(10 ** d), "lbl", "middle")}`;
  content += text(right, 218, t("ext.opsAxis"), "lbl", "end");
  rows.forEach((r) => {
    const p = predictorPolicy(r.predictor), cx = x(r.arithmetic_per_decision + r.transcendental_per_decision), cy = y(r.f1);
    content += r.predictor === "fade-oracle"
      ? `<path d="M${cx - 5},${cy - 5}L${cx + 5},${cy + 5}M${cx + 5},${cy - 5}L${cx - 5},${cy + 5}" stroke="${COLORS[p]}" stroke-width="2"><title>${p} ${esc(r.label)}</title></path>${text(cx + 8, cy + 4, `${p} · ${t("ext.bound")}`, "leg")}`
      : `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${COLORS[p]}"><title>${p} ${esc(r.label)}: F1 ${fmt(r.f1, 3)}</title></circle>`;
  });
  const legend = rows.filter((r) => r.predictor !== "fade-oracle");
  legend.forEach((r, i) => { const p = predictorPolicy(r.predictor), lx = left + (i % 4) * 112, ly = 236 + Math.floor(i / 4) * 14; content += `<circle cx="${lx + 4}" cy="${ly - 4}" r="3.5" fill="${COLORS[p]}"/>${text(lx + 11, ly, p, "leg")}`; });
  $("ext-pq-chart").innerHTML = chartShell(t("ext.pqTitle"), content, 236 + Math.ceil(legend.length / 4) * 14);
  const split = $("ext-split").value;
  const table = e.warning.filter((w) => w.split === split);
  $("ext-predictor-table").innerHTML = `<thead><tr><th>${esc(t("ext.c.policy"))}</th><th>${esc(t("wq.precision"))}</th><th>${esc(t("wq.recall"))}</th><th>F1</th><th>${esc(t("wq.lead"))} [s]</th><th>${esc(t("ext.c.memory"))} [B]</th><th>${esc(t("ext.c.ops"))}</th><th>CPU [µs]</th></tr></thead><tbody>${table.map((r) => {
    const p = predictorPolicy(r.predictor);
    return `<tr><td><span class="policy-tag" style="--c:${COLORS[p]}"><i class="policy-swatch"></i>${p}</span> ${esc(r.label.replace(" (bound)", ""))}${r.predictor === "fade-oracle" ? ` <span class="badge warn">${esc(t("ext.boundBadge"))}</span>` : ""}</td><td>${fmt(r.precision, 3)}</td><td>${fmt(r.recall, 3)}</td><td>${fmt(r.f1, 3)}</td><td>${fmt(r.mean_lead_s, 1)}</td><td>${fmt(r.memory_bytes)}</td><td>${fmt(r.arithmetic_per_decision + r.transcendental_per_decision, 1)}</td><td>${fmt(r.cpu_us_per_decision, 2)}</td></tr>`;
  }).join("")}</tbody>`;
}
function renderHardware() {
  const profile = $("ext-profile").value, rows = state.ext.hardware.filter((r) => r.profile === profile);
  $("ext-hardware-table").innerHTML = `<thead><tr><th>${esc(t("ext.c.policy"))}</th><th>${esc(t("ext.c.cycles"))}</th><th>${esc(t("ext.c.latency"))} [µs]</th><th>${esc(t("ext.c.duty"))} [%]</th><th>${esc(t("ext.c.memfrac"))} [%]</th><th>${esc(t("ext.c.energy"))} [µJ]</th></tr></thead><tbody>${rows.map((r) => {
    const p = predictorPolicy(r.predictor);
    return `<tr><td><span class="policy-tag" style="--c:${COLORS[p]}"><i class="policy-swatch"></i>${p}</span></td><td>${fmt(r.cycles_low)}–${fmt(r.cycles_high)}</td><td>${fmt(r.latency_us_low, 1)}–${fmt(r.latency_us_high, 1)}</td><td>${fmt(r.duty_cycle_percent_high, 5)}</td><td>${fmt(r.memory_fraction_percent, 3)}</td><td>${fmt(r.projected_energy_uj_low, 2)}–${fmt(r.projected_energy_uj_high, 2)}</td></tr>`;
  }).join("")}</tbody>`;
}
function renderMapAccuracy(slow, length) {
  const curves = state.ext.map_curves.filter((c) => c.slowdown === slow && c.fade_length === length);
  const ticks = niceTicks(Math.max(0.5, ...curves.flatMap((c) => c.rmse_m)) * 1.05);
  const draw = (id, study, policies) => {
    const left = 46, right = 500, top = 16, bottom = 180, x = (v) => left + ((right - left) * v) / 4000, y = (v) => bottom - ((bottom - top) * v) / ticks.at(-1);
    let content = text(left, 10, t("ext.rmse"), "axis") + yAxis(left, right, y, ticks, 1);
    for (const v of [0, 1000, 2000, 3000, 4000]) content += text(x(v), 196, fmt(v), "lbl", "middle");
    content += text(right, 211, t("chart.timeS"), "lbl", "end");
    content += `<line x1="${left}" x2="${right}" y1="${y(0.5)}" y2="${y(0.5)}" stroke="${MUTED}" stroke-dasharray="2 3"/>`;
    policies.forEach((p, i) => {
      const c = curves.find((k) => k.study === study && k.policy === p);
      if (!c) return;
      const pts = c.t.map((at, j) => [at, c.rmse_m[j]]).filter(([at]) => at <= 4000);
      content += `<path d="${pts.map(([a, v], j) => `${j ? "L" : "M"}${x(a).toFixed(1)},${y(v).toFixed(1)}`).join("")}" fill="none" stroke="${COLORS[p]}" stroke-width="1.6"${p === "S4-O" ? ' stroke-dasharray="4 3"' : ""}><title>${p}</title></path>`;
      const lx = left + (i % 6) * 76, ly = 228 + Math.floor(i / 6) * 14;
      content += `<line x1="${lx}" x2="${lx + 12}" y1="${ly - 4}" y2="${ly - 4}" stroke="${COLORS[p]}" stroke-width="2"${p === "S4-O" ? ' stroke-dasharray="4 3"' : ""}/>${text(lx + 16, ly, p, "leg")}`;
    });
    $(id).innerHTML = chartShell(`${t("ext.mapTitle")} · ${study}`, content, 234 + Math.floor((policies.length - 1) / 6) * 14);
  };
  draw("ext-map-core", "core", CORE);
  draw("ext-map-ext", "extension", state.ext.design.policies);
  const rows = state.ext.maps;
  $("ext-map-table").innerHTML = `<thead><tr><th>${esc(t("ext.c.study"))}</th><th>${esc(t("ext.c.policy"))}</th><th>${esc(t("ext.c.finalRmse"))} [m]</th><th>RMSE 900 s [m]</th><th>RMSE 1800 s [m]</th><th>${esc(t("ext.c.reached"))}</th><th>${esc(t("ext.c.median"))} [s]</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.study === "core" ? t("ext.studyCore") : t("ext.studyExt"))}</td><td><span class="policy-tag" style="--c:${COLORS[r.policy]}"><i class="policy-swatch"></i>${r.policy}</span></td><td>${fmt(r.final_rmse_m, 3)}</td><td>${fmt(r.rmse_900_m, 3)}</td><td>${fmt(r.rmse_1800_m, 3)}</td><td>${r.reached_0_5_m} / ${r.runs}</td><td>${r.median_time_to_0_5_m_s == null ? esc(t("ext.never")) : fmt(r.median_time_to_0_5_m_s)}</td></tr>`).join("")}</tbody>`;
}
function renderExtRuns(runs) {
  const select = $("ext-run-policy");
  if (!select.options.length) select.innerHTML = state.ext.design.policies.map((p) => `<option value="${p}">${p} · ${esc(policyName(p))}</option>`).join("");
  const rows = runs.filter((r) => r.policy === select.value);
  $("ext-runs-body").innerHTML = rows.map((r) => runRow(r, "extension", (x) => fmt(x.recovery_trips))).join("");
}

/* ---------- export ---------- */
function downloadBlob(content, type, filename) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportChart(id) {
  // Paper theme: white background, black text, serif type, 3x raster.
  const target = $(id);
  const svg = target?.matches("svg") ? target : target?.querySelector("svg");
  if (!svg) return;
  const copy = svg.cloneNode(true);
  copy.querySelectorAll(".time-cursor").forEach((e) => e.remove());
  const [, , w, h] = copy.getAttribute("viewBox").split(" ").map(Number);
  copy.setAttribute("width", w); copy.setAttribute("height", h);
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = "text{font-family:'Times New Roman',Times,serif!important;fill:#000!important}.grid{stroke:#d9d9d9!important}";
  copy.append(style);
  const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  background.setAttribute("width", "100%"); background.setAttribute("height", "100%"); background.setAttribute("fill", "#fff");
  copy.prepend(background);
  const trace = activeTrace(), r = trace?.result;
  const mission = ["coverage-chart", "signal-chart", "budget-chart", "forecast-chart"].includes(id);
  const filename = svg.dataset.filename || (mission ? `${id}-${trace?.dataset}-seed${r?.seed}-slow${Number(r?.slowdown)}-L${r?.fade_length}.png` : `${id}.png`);
  const image = new Image(), scale = 3;
  image.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = w * scale; canvas.height = h * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale); ctx.drawImage(image, 0, 0);
    canvas.toBlob((blob) => (blob ? downloadBlob(blob, "image/png", filename) : toast(t("toast.exportFailed"), true)), "image/png");
    URL.revokeObjectURL(image.src);
  };
  image.onerror = () => toast(t("toast.exportFailed"), true);
  image.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" }));
  toast(t("toast.exported"));
}
function saveMap() {
  const trace = activeTrace();
  if (!trace) return;
  const canvas = $("map"), output = document.createElement("canvas"), scale = canvas.width / canvas.getBoundingClientRect().width;
  output.width = Math.max(canvas.width, 900); output.height = canvas.height + 120 * scale;
  const ctx = output.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, output.width, output.height);
  ctx.drawImage(canvas, (output.width - canvas.width) / 2, 0);
  const at = Math.min(state.t, trace.result.stop_s), c = trace.config;
  ctx.fillStyle = "#000"; ctx.font = `${14 * scale}px 'Times New Roman', serif`;
  ctx.fillText(`USV·PAC · ${trace.policy} ${policyName(trace.policy)} · ${t("kpi.seed")} ${trace.result.seed} · ${condLabel(trace.result.slowdown, trace.result.fade_length)} · t = ${fmt(at, 1)} s`, 20 * scale, canvas.height + 28 * scale);
  ctx.font = `${12 * scale}px 'Times New Roman', serif`;
  ctx.fillText(`${c.width * c.cell_m} × ${c.height * c.cell_m} m · ${c.cell_m} m ${t("map.cells")} · n = ${c.path_exponent} · ${t("map.snapshotLegend")}`, 20 * scale, canvas.height + 50 * scale);
  ctx.font = `${10 * scale}px Consolas, monospace`;
  ctx.fillText(`raw SHA-256 ${trace.raw_sha256}`, 20 * scale, canvas.height + 72 * scale);
  output.toBlob((blob) => (blob ? downloadBlob(blob, "image/png", `map-${trace.dataset}-${trace.name}-${at.toFixed(0)}s.png`) : toast(t("toast.exportFailed"), true)), "image/png");
}

/* ---------- jobs ---------- */
async function submit(action, selected = false) {
  try {
    if (transport.static && !transport.online) throw Error(t("remote.required"));
    if (!state.catalog) return;
    let req = {};
    if (action === "run") {
      if (!$("run-form").reportValidity()) return;
      req = request(); req.policy = selected ? $("policy").value : "all";
    }
    const record = await api("/api/jobs", { action, request: req });
    state.currentJob = record.id;
    $("run-progress").hidden = false;
    $("run-status").textContent = t("job.queued", { action: t(`job.action.${record.action}`), id: record.id });
    toast(action === "run" ? t("toast.runQueued") : t("toast.workflowQueued"));
    await refreshJobs();
  } catch (error) { toast(error.message, true); }
}
const handledJobs = new Set();
function jobTitle(j) {
  return j.action === "run" ? `${j.request.policy === "all" ? t("job.allPolicies") : j.request.policy} · ${t("kpi.seed")} ${j.request.seed} · ${condLabel(j.request.slowdown, j.request.length)}` : t(`job.action.${j.action}`);
}
function jobProgress(j) {
  if (!["running", "queued", "packaging"].includes(j.status)) return "";
  const campaign = j.action === "coastal-campaign";
  const label = esc(t(campaign ? "job.verifiedMissions" : "job.progress"));
  if (!(j.total > 0)) return `<progress aria-label="${label}"></progress>`;
  const done = Math.min(j.total, Math.max(0, j.done || 0));
  const percent = (done / j.total).toLocaleString(locale(), { style: "percent", maximumFractionDigits: 1 });
  return `<div class="job-progress"><progress value="${done}" max="${j.total}" aria-label="${label}"></progress><strong class="num">${percent}</strong></div>`;
}
function renderJobList(records) {
  const jobs = state.view === "coastal-jobs" ? records.filter(j => ["coastal","coastal-campaign"].includes(j.action)) : records;
  $("jobs-list").innerHTML = jobs.length ? jobs.map((j) => {
    const icon = j.status === "passed" ? "✓" : ["failed", "interrupted"].includes(j.status) ? "!" : "↻";
    let message = j.message;
    if (j.action === "coastal-campaign" && j.message === "Verifying coastal missions") {
      message = t("job.verifiedCount", { done: j.done, total: j.total });
    }
    const progress = jobProgress(j);
    return `<div class="job-row ${j.status}" data-job="${j.id}" tabindex="0" role="button" aria-label="${esc(t("job.inspect", { id: j.id }))}"><span class="job-state" aria-hidden="true">${icon}</span><div><h3>${esc(jobTitle(j))} <span class="badge ${j.status === "passed" ? "ok" : ["failed", "interrupted"].includes(j.status) ? "censored" : ""}">${esc(t(`job.status.${j.status}`))}</span></h3><p>${esc(message)}</p>${progress}<p class="mono small">${esc(t("job.id", { id: j.id }))}</p></div><time class="num">${esc(new Date(j.created_utc).toLocaleString(locale()))}</time></div>`;
  }).join("") : `<div class="empty">${esc(t("job.empty"))}</div>`;
}
let lastFieldCheck = 0;
async function refreshJobs() {
  const jobs = await api("/api/jobs");
  state.jobs = jobs;
  CoastalView.updateJobs(jobs);
  const fields = state.catalog?.coastal_campaign;
  if (fields && fields.fields < fields.dates && Date.now() - lastFieldCheck > 60000) {
    lastFieldCheck = Date.now();
    const catalog = await api("/api/catalog");
    state.catalog.coastal_campaign = catalog.coastal_campaign;
    renderConnections();
  }
  $("job-count").textContent = jobs.length;
  renderJobList(jobs);
  const current = jobs.find((j) => j.id === state.currentJob);
  if (current) {
    $("run-status").textContent = `${t(`job.status.${current.status}`)} · ${current.message}`;
    $("run-meter").max = current.total || 1; $("run-meter").value = current.done || 0;
    if (["passed", "failed", "interrupted"].includes(current.status) && !handledJobs.has(current.id)) {
      handledJobs.add(current.id);
      if (current.status === "passed") {
        toast(t("toast.runDone"));
        if (["run", "smoke", "full"].includes(current.action)) await openCompleted(current.id);
      } else toast(current.message, true);
    }
  }
  if (state.selectedJob && jobs.some((j) => j.id === state.selectedJob && ["running", "queued", "packaging"].includes(j.status))) await inspectJob(state.selectedJob);
}
async function openCompleted(identity) {
  const job = await api(`/api/job?id=${identity}`);
  if (!job.runs.length) return;
  const r = job.runs[0];
  const req = job.action === "run" ? job.request : { seed: r.seed, length: r.fade_length, slowdown: r.slowdown, exponent: r.path_exponent, timeout: 7200 };
  state.dataset = identity;
  fillPolicySelect();
  setSetup(req);
  state.traces = {}; state.t = 0; setPlaying(false);
  if (!job.runs.some((x) => x.policy === $("policy").value)) $("policy").value = job.runs[0].policy;
  state.active = $("policy").value;
  await loadComparison(CORE.filter((p) => job.runs.some((x) => x.policy === p)));
}
async function inspectJob(identity) {
  state.selectedJob = identity;
  const job = await api(`/api/job?id=${identity}`);
  if (state.selectedJob !== identity) return;
  $("job-detail").hidden = false;
  $("job-title").textContent = `${jobTitle(job)} · ${job.id}`;
  const link = (name, label) => `<a class="button secondary small" href="/api/download?dataset=${identity}&name=${encodeURIComponent(name)}"><svg><use href="#i-download"/></svg>${esc(label)}</a>`;
  $("job-downloads").innerHTML = ["passed", "failed", "interrupted"].includes(job.status)
    ? link("evidence.zip", t("job.zip")) + (job.action === "coastal" ? link("coastal-replay.json", t("job.replay")) : link("provenance.json", t("job.provenance"))) +
      (job.runs.length && job.status === "passed" ? link("figures/paired-mission.png", t("job.figure")) + `<button class="button primary small" data-open-job="${identity}">${esc(t("job.replay"))} ↗</button>` : "")
    : "";
  if (job.action === "coastal-campaign") {
    $("job-downloads").innerHTML = job.status === "passed"
      ? link("campaign/paired-contrasts.csv", t("coastal.campaignResults")) + link("campaign/campaign.json", t("job.provenance"))
      : job.status === "failed" ? link("error.log", t("coastal.errorLog")) : "";
  }
  $("job-log").textContent = job.test_log || JSON.stringify({ status: job.status, request: job.request, message: job.message, runs: job.runs.map((r) => ({ policy: r.policy, complete: r.complete, coverage: r.coverage, restricted_s: r.restricted_s })), provenance: job.provenance }, null, 2);
}

/* ---------- events ---------- */
document.addEventListener('change', event => {
  const selector = event.target.closest('[data-feedback-select]');
  if (selector) selectFeedback(selector.closest('.dec-meeting'), selector.dataset.feedbackSelect);
});
function renderEvents() {
  const trace = activeTrace();
  if (!trace) return;
  const filter = $("event-filter").value;
  const rows = trace.sessions.filter((e) => filter === "all" || (filter === "warning" && e.warning) || (filter === "failed" && !e.radio) || (filter === "budget" && e.budget_failure) || (filter === "commit" && e.committed));
  $("events-body").innerHTML = rows.map((e) => {
    const status = linkState(e);
    const decision = e.warning ? t("log.d.warning") : e.committed ? t("log.d.allocate") : t("log.d.none");
    return `<tr class="clickable" data-session="${e.k}" tabindex="0" aria-label="${esc(t("log.rowLabel", { t: e.t }))}"><td class="num">${fmt(e.t)}</td><td class="num">${fmt(e.r, 1)}</td><td><span class="link-pill ${status}">${esc(t(`link.${status}`))}</span></td><td>${e.warning ? `<span class="warn-mark" aria-hidden="true">▲</span> ` : ""}${esc(decision)}</td><td class="num">${fmt(e.bytes_attempted)}</td></tr>`;
  }).join("");
  $("event-count").textContent = t("log.count", { shown: rows.length, total: trace.sessions.length, ticks: fmt(trace.event_counts.tick) });
  $("event-json").textContent = t("log.hint");
}
function inspectEvent(row) {
  const session = activeTrace()?.sessions.find((e) => e.k === +row.dataset.session);
  if (!session) return;
  setPlaying(false); setTime(session.t);
  $("event-json").textContent = JSON.stringify(session, null, 2);
  document.querySelectorAll("#events-body tr").forEach((e) => e.classList.toggle("selected", e === row));
}

/* ---------- guide, architecture, reference ---------- */
const ARCH = [
  ["browser", "arch.browser", "arch.browserSub"],
  ["post", "arch.post", "arch.postSub"],
  ["queue", "arch.queue", "arch.queueSub"],
  ["workflow", "arch.workflow", "arch.workflowSub"],
  ["model", "arch.model", "arch.modelSub"],
  ["results", "arch.results", "arch.resultsSub"],
  ["replay", "arch.replay", "arch.replaySub"],
];
function renderGuide() {
  // Architecture: two lanes (browser / Python on this PC), seven numbered steps.
  const boxW = 156, boxH = 66, xs = [20, 196, 372, 548, 724];
  const pos = [[xs[0], 36], [xs[0], 176], [xs[1], 176], [xs[2], 176], [xs[3], 176], [xs[4], 176], [xs[4], 36]];
  const mid = (i) => pos[i][0] + boxW / 2;
  let svg = `<svg viewBox="0 0 900 262" xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10z" fill="${MUTED}"/></marker></defs>`;
  svg += `<rect x="6" y="8" width="888" height="108" rx="8" fill="${token("accent-soft")}" stroke="${LINE}"/><text x="18" y="25" class="lane">${esc(t("arch.laneBrowser"))}</text>`;
  svg += `<rect x="6" y="146" width="888" height="110" rx="8" fill="${token("muted")}" stroke="${LINE}"/><text x="18" y="163" class="lane">${esc(t("arch.lanePython"))}</text>`;
  const arrow = (d, dashed = false) => `<path d="${d}" fill="none" stroke="${MUTED}" stroke-width="1.3"${dashed ? ' stroke-dasharray="4 3"' : ""} marker-end="url(#arrow)"/>`;
  svg += arrow(`M${mid(0)},${pos[0][1] + boxH} V${pos[1][1] - 2}`);
  for (const i of [1, 2, 3, 4]) svg += arrow(`M${pos[i][0] + boxW},${pos[i][1] + boxH / 2} H${pos[i + 1][0] - 2}`);
  svg += arrow(`M${mid(5)},${pos[5][1]} V${pos[6][1] + boxH + 2}`);
  svg += arrow(`M${pos[6][0]},${pos[6][1] + boxH / 2} H${pos[0][0] + boxW + 2}`, true);
  ARCH.forEach(([id, title, sub], i) => {
    const [x, y] = pos[i], python = i > 0 && i < 6;
    svg += `<g><rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="6" fill="#fff" stroke="${python ? INK : ACCENT}" stroke-width="${python ? 1 : 1.4}"/><circle cx="${x + 15}" cy="${y + 16}" r="9" fill="${python ? INK : ACCENT}"/><text x="${x + 15}" y="${y + 20}" text-anchor="middle" class="n">${i + 1}</text><text x="${x + 30}" y="${y + 21}" class="h">${esc(t(title))}</text><text x="${x + 10}" y="${y + 40}" class="s">${esc(t(sub))}</text><text x="${x + 10}" y="${y + 55}" class="m">${esc(t(`arch.${id}Code`))}</text></g>`;
  });
  svg += `<style>text{font-family:${UI_FONT}}.lane{font-size:10px;letter-spacing:.08em;fill:${MUTED};font-weight:600;text-transform:uppercase}.h{font-size:12px;font-weight:700;fill:${INK}}.s{font-size:9.5px;fill:${MUTED}}.m{font-size:9.5px;fill:${INK};font-family:'DM Mono','Cascadia Mono',Consolas,monospace}.n{font-size:10px;fill:#fff;font-weight:700}</style></svg>`;
  $("architecture").innerHTML = svg;
  $("arch-steps").innerHTML = ARCH.map(([id], i) => `<li><b>${i + 1}. ${esc(t(`arch.${id}`))}</b> ${esc(t(`arch.${id}Long`))}</li>`).join("");
  $("guide-numbers").innerHTML = heroNumbers(studyFacts());
  $("first-steps").innerHTML = FIRST_RUN.map((key, i) => `<li data-step="${i}"><span class="mono step-no">${String(i + 1).padStart(2, "0")}</span><div><b>${esc(t(`tourstep.${key}.t`))}</b><p>${esc(t(`tourstep.${key}.b`))}</p><button class="text-button" data-tour-start="first" data-tour-index="${i}">${esc(t("guide.show"))} ↗</button></div></li>`).join("");
  $("policy-concepts").innerHTML = ALL.map((p) => `<div><dt><span class="policy-tag" style="--c:${COLORS[p]}"><i class="policy-swatch"></i>${p}</span> ${esc(policyName(p))}</dt><dd>${esc(t(`policyLong.${p}`))}</dd></div>`).join("");
  const groups = {};
  for (const step of TOUR_FULL) (groups[step.view] ||= []).push(step);
  $("feature-reference").innerHTML = Object.entries(groups).map(([v, steps]) => `<section><h3><button class="text-button" data-view="${v}">${esc(t(`nav.${v}`))} ↗</button></h3><dl>${steps.map((s) => `<div><dt>${esc(t(`tourstep.${s.key}.t`))}</dt><dd>${esc(t(`tourstep.${s.key}.b`))}</dd></div>`).join("")}</dl></section>`).join("");
  setStep(0);
  if (stepObserver) document.querySelectorAll("#first-steps li").forEach((li) => stepObserver.observe(li));
  observeReveal($("view-guide"));
  startField($("guide-field"));
}

// Scroll timeline: the big serif step number follows the step in the middle of the screen.
function setStep(index) {
  const key = FIRST_RUN[index];
  $("step-big").innerHTML = roll("step", index + 1, 0);
  $("step-title").textContent = t(`tourstep.${key}.t`);
  document.querySelectorAll("#first-steps li").forEach((li) => li.classList.toggle("active", +li.dataset.step === index));
  rollNumbers($("step-big"));
}
const stepObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) setStep(+entry.target.dataset.step);
}, { rootMargin: "-45% 0px -45% 0px" }) : null;

/* ---------- tour ---------- */
const TOUR_FULL = [
  { view: "guide", key: "welcome", sel: ".guide-hero" },
  { view: "map", key: "status", sel: '[data-tour="run-status"]' },
  { view: "map", key: "setup", sel: '[data-tour="setup"]' },
  { view: "map", key: "condition", sel: '[data-tour="condition"]' },
  { view: "map", key: "run", sel: '[data-tour="run"]' },
  { view: "map", key: "map", sel: '[data-tour="map"]' },
  { view: "map", key: "mapTools", sel: '[data-tour="map-tools"]' },
  { view: "map", key: "legend", sel: '[data-tour="legend"]' },
  { view: "map", key: "playback", sel: '[data-tour="playback"]' },
  { view: "map", key: "kpis", sel: '[data-tour="kpis"]' },
  { view: "map", key: "compare", sel: '[data-tour="compare"]' },
  { view: "map", key: "snapshot", sel: '[data-tour="snapshot"]' },
  { view: "link", key: "signal", sel: '[data-tour="signal"]' },
  { view: "link", key: "budget", sel: '[data-tour="budget"]' },
  { view: "link", key: "forecast", sel: '[data-tour="forecast"]' },
  { view: "link", key: "warningQuality", sel: '[data-tour="warning-quality"]' },
  { view: "log", key: "log", sel: '[data-tour="log"]' },
  { view: "core", key: "coreFilter", sel: '[data-tour="core-filter"]' },
  { view: "core", key: "coreTime", sel: '[data-tour="core-time"]' },
  { view: "extension", key: "extFilter", sel: '[data-tour="ext-filter"]' },
  { view: "extension", key: "extTime", sel: '[data-tour="ext-time"]' },
  { view: "extension", key: "extPredictors", sel: '[data-tour="ext-predictors"]' },
  { view: "extension", key: "extMap", sel: '[data-tour="ext-map"]' },
  { view: "runs", key: "workflows", sel: '[data-tour="workflows"]' },
  { view: "runs", key: "jobs", sel: '[data-tour="jobs"]' },
  { view: "presentation", key: "deck", sel: "#deck" },
  { view: "map", key: "lang", sel: '[data-tour="lang"]' },
  { view: "map", key: "tourButton", sel: '[data-tour="tour-button"]' },
];
const FIRST_RUN = ["setup", "condition", "run", "jobs", "playback", "map", "kpis", "compare", "signal", "log", "coreTime", "snapshot"];
function tourSteps(kind) {
  return kind === "first" ? FIRST_RUN.map((key) => TOUR_FULL.find((s) => s.key === key)) : TOUR_FULL;
}
function startTour(kind = "full", index = 0) {
  state.tour = { kind, index, opener: document.activeElement };
  $("tour").hidden = false;
  document.body.classList.add("touring");
  showTourStep();
}
function endTour() {
  if (!state.tour) return;
  const opener = state.tour.opener;
  state.tour = null;
  $("tour").hidden = true;
  document.body.classList.remove("touring");
  store.set("toured", "1");
  opener?.focus?.();
}
function showTourStep() {
  const steps = tourSteps(state.tour.kind), step = steps[state.tour.index];
  if (state.view !== step.view) view(step.view, { scroll: false });
  const target = document.querySelector(step.sel);
  target?.scrollIntoView({ block: "center", behavior: reduced() || state.motionPaused ? "instant" : "smooth" });
  $("tour-meta").textContent = `${t(state.tour.kind === "first" ? "tour.firstRun" : "tour.full")} · ${String(state.tour.index + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}`;
  $("tour-title").textContent = t(`tourstep.${step.key}.t`);
  $("tour-body").textContent = t(`tourstep.${step.key}.b`);
  $("tour-prev").disabled = state.tour.index === 0;
  $("tour-next").textContent = state.tour.index === steps.length - 1 ? t("tour.finish") : t("tour.next");
  setTimeout(() => placeTour(target), reduced() || state.motionPaused ? 0 : 260);
  $("tour-next").focus({ preventScroll: true });
}
function placeTour(target) {
  if (!state.tour) return;
  const spot = $("tour-spot"), card = $("tour-card"), pad = 6;
  const rect = target?.getBoundingClientRect();
  if (!rect || !rect.width) { spot.style.cssText = "left:50%;top:50%;width:0;height:0"; } else {
    spot.style.left = `${rect.left - pad}px`; spot.style.top = `${rect.top - pad}px`;
    spot.style.width = `${rect.width + 2 * pad}px`; spot.style.height = `${rect.height + 2 * pad}px`;
  }
  if (innerWidth < 640) { card.style.left = "12px"; card.style.right = "12px"; card.style.top = "auto"; card.style.bottom = "12px"; return; }
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let top = rect ? rect.bottom + 14 : innerHeight / 2 - ch / 2;
  if (rect && top + ch > innerHeight - 12) top = Math.max(12, rect.top - ch - 14);
  if (rect && top < 12) top = Math.min(innerHeight - ch - 12, Math.max(12, rect.top + 12));
  const left = Math.min(innerWidth - cw - 12, Math.max(12, rect ? rect.left : innerWidth / 2 - cw / 2));
  card.style.right = card.style.bottom = "auto";
  card.style.left = `${left}px`; card.style.top = `${top}px`;
}
function tourMove(delta) {
  const steps = tourSteps(state.tour.kind), next = state.tour.index + delta;
  if (next >= steps.length) return endTour();
  state.tour.index = Math.max(0, next);
  showTourStep();
}

/* ---------- rolling numbers ---------- */
// Elements with data-roll="key" data-v="value" data-d="decimals" animate from their
// previous value to the new one. The final text is always fmt(value) exactly; values are
// interpolated monotonically (no overshoot). Reduced motion, the motion pause and live
// playback (values already change every frame) switch instantly.
const ROLLED = new Map(), ROLLING = new Map(), ROLL_TIMERS = new Map();
const ROLL_MS = 450;
const easeOut = (p) => 1 - (1 - p) ** 3;
function rollValue(from, to, progress) {
  return progress >= 1 ? to : from + (to - from) * easeOut(Math.max(0, progress));
}
function rollNumbers(rootNode, { from } = {}) {
  rootNode?.querySelectorAll("[data-roll]").forEach((el) => {
    const key = el.dataset.roll, target = +el.dataset.v, digits = +el.dataset.d || 0;
    const final = `${el.dataset.prefix || ""}${fmt(target, digits)}`;
    const start = from ?? ROLLED.get(key);
    ROLLED.set(key, target);
    cancelAnimationFrame(ROLLING.get(key));
    clearTimeout(ROLL_TIMERS.get(key));
    if (start == null || start === target || !Number.isFinite(start) || reduced() || state.motionPaused || state.playing) {
      el.textContent = final;
      return;
    }
    const began = performance.now();
    el.classList.add("rolling");
    let done = false;
    const finish = () => { done = true; el.textContent = final; el.classList.remove("rolling"); };
    // Hidden tabs pause animation frames; this timer still lands on the exact value.
    ROLL_TIMERS.set(key, setTimeout(finish, ROLL_MS + 60));
    const step = (now) => {
      if (done) return;
      const p = (now - began) / ROLL_MS;
      if (p >= 1 || !el.isConnected) return finish();
      el.textContent = `${el.dataset.prefix || ""}${fmt(rollValue(start, target, p), digits)}`;
      ROLLING.set(key, requestAnimationFrame(step));
    };
    ROLLING.set(key, requestAnimationFrame(step));
  });
}
const roll = (key, value, digits = 0, prefix = "") =>
  value == null || !Number.isFinite(+value) ? "—" : `<span data-roll="${key}" data-v="${value}" data-d="${digits}"${prefix ? ` data-prefix="${prefix}"` : ""}>${prefix}${fmt(value, digits)}</span>`;

/* ---------- USV digit field (guide & title slide) ---------- */
// A grid of monospace digits taken only from received-signal values [−dBm] recorded in the
// replayed mission. Darker digits draw a survey boat, pulsing radio rings and a moving sea
// line; digits near the pointer re-read the log faster. Without a trace the field stays empty.
const fields = new Map();
function signalDigits() {
  const sessions = activeTrace()?.sessions || [];
  return sessions.map((s) => String(Math.round(Math.abs(s.r)))).join("");
}
function startField(canvas, { snapshot = false } = {}) {
  if (!canvas || fields.has(canvas)) return;
  const box = snapshot ? { width: 480, height: 320 } : canvas.getBoundingClientRect();
  if (!box.width) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = box.width, h = box.height;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cw = 11, ch = 15, cols = Math.floor(w / cw), rows = Math.floor(h / ch);
  // Boat silhouette rasterised once at pixel resolution, then sampled per cell.
  const off = document.createElement("canvas");
  off.width = Math.ceil(w); off.height = Math.ceil(h);
  const o = off.getContext("2d");
  o.fillStyle = "#000";
  o.beginPath(); o.moveTo(0.2 * w, 0.6 * h); o.lineTo(0.8 * w, 0.6 * h); o.lineTo(0.7 * w, 0.73 * h); o.lineTo(0.3 * w, 0.73 * h); o.closePath(); o.fill();
  o.fillRect(0.4 * w, 0.48 * h, 0.2 * w, 0.12 * h);
  o.fillRect(0.485 * w, 0.26 * h, Math.max(cw, 0.03 * w), 0.22 * h);
  const mask = o.getImageData(0, 0, off.width, off.height).data;
  const mast = [0.5 * w, 0.26 * h];
  const cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * cw + cw / 2, y = r * ch + ch / 2;
    const hull = mask[(Math.floor(y) * off.width + Math.floor(x)) * 4 + 3] > 100;
    cells.push({ x, y, hull, i: (r * cols + c) * 7, next: 0 });
  }
  let pointer = null, elapsed = 0, previous = 0;
  if (!snapshot) {
    canvas.addEventListener("pointermove", (e) => { const b = canvas.getBoundingClientRect(); pointer = [e.clientX - b.left, e.clientY - b.top]; });
    canvas.addEventListener("pointerleave", () => (pointer = null));
  }
  const draw = (time) => {
    const digits = signalDigits(), still = snapshot || reduced() || state.motionPaused;
    if (!still && previous) elapsed += Math.min(time - previous, 50);
    previous = time;
    const s = elapsed / 1000;
    ctx.clearRect(0, 0, w, h);
    ctx.font = `500 11px ${root.getPropertyValue("--font-mono")}`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    if (digits.length) for (const cell of cells) {
      const near = pointer && Math.hypot(cell.x - pointer[0], cell.y - pointer[1]) < 64;
      if (!still && (near || s > cell.next)) { cell.i += near ? 1 : 3; cell.next = s + 1.5 + ((cell.i * 7919) % 400) / 100; }
      const d = Math.hypot(cell.x - mast[0], cell.y - mast[1]), angle = Math.abs(Math.atan2(cell.y - mast[1], Math.abs(cell.x - mast[0])));
      let ring = 0;
      for (let k = 0; k < 3; k++) {
        const radius = (0.07 + 0.055 * k) * w, pulse = still ? 1 : (Math.sin(s * 2.2 - k * 1.1) + 1) / 2;
        if (Math.abs(d - radius) < 6 && angle < 0.95 && cell.y < mast[1] + 0.06 * h && Math.abs(cell.x - mast[0]) > 0.03 * w) ring = Math.max(ring, 0.25 + 0.7 * pulse);
      }
      const sea = 0.84 * h + 0.025 * h * Math.sin(cell.x / (0.09 * w) + (still ? 0 : s * 1.1));
      const wave = Math.abs(cell.y - sea) < ch * 0.55;
      ctx.fillStyle = near ? ACCENT : cell.hull ? ACCENT : ring ? BOAT[1] : wave ? ACCENT : INK;
      ctx.globalAlpha = near ? 0.95 : cell.hull ? 0.92 : ring ? ring : wave ? 0.55 : 0.08;
      ctx.fillText(digits[cell.i % digits.length], cell.x, cell.y);
    }
    ctx.globalAlpha = 1;
    if (!snapshot && canvas.isConnected && canvas.offsetParent) fields.set(canvas, requestAnimationFrame(draw));
    else fields.delete(canvas);
  };
  if (snapshot) draw(0);
  else fields.set(canvas, requestAnimationFrame(draw));
}

/* ---------- scroll reveal and hero numbers ---------- */
const revealObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) {
    entry.target.classList.add("in");
    // Hero numbers count up from zero each time they enter the view.
    if (entry.target.matches(".hero-numbers")) rollNumbers(entry.target, { from: 0 });
    revealObserver.unobserve(entry.target);
  }
}, { threshold: 0.2 }) : null;
function observeReveal(rootNode) {
  rootNode.querySelectorAll(".scroll-reveal:not(.in), .hero-numbers").forEach((e) => {
    if (revealObserver && !reduced() && !state.motionPaused) revealObserver.observe(e);
    else { e.classList.add("in"); if (e.matches(".hero-numbers")) rollNumbers(e); }
  });
}
function heroNumbers(items) {
  return `<div class="hero-numbers">${items.map(([key, value, unit, label, prefix]) => `<div class="hero-num"><strong>${roll(`hero-${key}`, value, 0, prefix)}<em>${esc(unit)}</em></strong><span>${esc(label)}</span></div>`).join("")}</div>`;
}
function studyFacts() {
  const c = state.catalog;
  const trace = activeTrace();
  return [
    ["cells", trace ? trace.first_seen.length : null, t("hero.cellsUnit"), t("hero.cells")],
    ["core", c?.runs.length, t("hero.runsUnit"), t("hero.core")],
    ["ext", state.ext?.runs.length, t("hero.runsUnit"), t("hero.ext")],
    ["policies", state.ext ? state.ext.design.policies.length : CORE.length, "", t("hero.policies")],
    ["dbm", trace ? -trace.config.threshold_dbm : null, "dBm", t("hero.threshold"), "−"],
  ].filter((item) => item[1] != null);
}

/* ---------- presentation: one deck per scheduled event ---------- */
// Research-plan Section 3.1 milestones (provisional internal targets) and the meetings
// that own a deck. `status` records the evidence state from docs/archive/milestones-status-*.md
// ("done" = the artifact exists and its checks pass, not that both authors reviewed it).
const SCHEDULE = [
  { id: "plan", from: "2026-10-01", to: "2026-10-01", lead: "both", status: "done" },
  { id: "sources", from: "2026-10-02", to: "2026-10-07", lead: "both", status: "partial" },
  { id: "coverage", from: "2026-10-08", to: "2026-10-14", lead: "ettore", status: "done" },
  { id: "reactive", from: "2026-10-15", to: "2026-10-21", lead: "both", status: "done" },
  { id: "predictors", from: "2026-10-22", to: "2026-10-28", lead: "andrea", status: "done" },
  { id: "core", from: "2026-10-29", to: "2026-11-11", lead: "andrea", status: "done" },
  { id: "checkpoint", from: "2026-11-12", to: "2026-11-12", lead: "both", status: "event", deck: "checkpoint" },
  { id: "analysis", from: "2026-11-12", to: "2026-11-25", lead: "both", status: "progress" },
  { id: "final", from: "2026-11-26", to: null, lead: "both", status: "todo", deck: "final", versionDate: "2026-10-27" },
  { from: "2026-11-26", to: "2026-11-26", deck: "seminar" },
  { from: "2026-12-04", to: "2026-12-04", deck: "december" },
  { from: "2026-12-11", to: "2026-12-11", deck: "rehearsal" },
  { from: "2026-12-15", to: "2026-12-15", deck: "tutor-final" },
  { from: "2026-12-15", to: "2026-12-15", deck: "final-seminar" },
];
const finalTalk = { section: "talk.section.", slides: ["cover", "problem", "background", "rules", "field", "surveys", "alerts", "conclusions"] };
const presentationPanels = ["surveys","alerts","opening","maps","environment","channel","design","sources","overview","rqone","rqtwo","rqthree","questions","followup","duration","queue","revision","memory","cost","closing","batterydecision","allocation"];
const DECKS = {
  // Final presentation (final-talk/deck.js): replayed coastal missions and the final report's results.
  "tutor-final": { section: "ft.section.", slides: FinalTalk.slides },
  rehearsal: finalTalk,
  "final-seminar": finalTalk,
  december: { section: "dec.section.", slides: ["opening","maps","overview","rqone","rqtwo","rqthree","questions","batterydecision","allocation","channel"] },
  checkpoint: { section: "cp.section.", slides: ["recap", "policies", "algorithm", "data", "results", "warning", "procedure", "next"] },
  // The 27 October results deck, kept as the draft of the final presentation.
  final: { section: "pres.section.", slides: ["title", "question", "mechanism", "link", "outcome", "extension", "reproduce"] },
  seminar: { section: "seminar.section.", slides: ["title", "problem", "background", "method", "design", "evidence", "recovery", "conclusion", "questions"] },
};
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dayLabel = (iso, long = false) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale(), long ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short" }); };
const deckEvents = () => SCHEDULE.filter(e => e.deck).sort((a,b) => (a.versionDate || a.from).localeCompare(b.versionDate || b.from));
// Only the final presentation is offered in the picker and opened by default; older decks
// stay reachable through ?deck=<id>.
const PICKER_DECKS = new Set(["tutor-final"]);
function defaultDeck(today = isoToday()) {
  // The next offered event that still lies ahead (or is today); afterwards the last one.
  const events = deckEvents().filter(e => PICKER_DECKS.has(e.deck) && DECKS[e.deck].slides.length);
  return (events.find((e) => e.to !== null && e.to >= today) ?? events.filter((e) => e.from <= today).at(-1) ?? events[0]).deck;
}
const deckSlides = () => DECKS[state.deck].slides;
function chooseDeck(deck) {
  if (!Object.hasOwn(DECKS, deck) || deck === state.deck) return;
  state.deck = deck;
  state.slide = 0;
  const url = new URL(location.href);
  url.searchParams.set("deck", deck);
  history.replaceState(null, "", url);
  renderSlide();
}
function renderDeckPicker() {
  const today = isoToday();
  $("deck-picker").innerHTML = deckEvents().filter((e) => PICKER_DECKS.has(e.deck) || e.deck === state.deck).map((e) => {
    const when = e.to == null ? (e.from <= today ? "draft" : "upcoming") : e.to < today ? "past" : e.from <= today ? "today" : "upcoming";
    const date = dayLabel(e.versionDate || e.from);
    const badge = e.deck === "seminar" ? t("seminar.badge") : (e.deck === "final" || DECKS[e.deck] === finalTalk) ? t("pres.when.draft") : t(`pres.when.${when}`);
    return `<button class="deck-choice${e.deck === state.deck ? " active" : ""}" data-deck="${e.deck}" aria-pressed="${e.deck === state.deck}"><span class="mono">${esc(date)}</span><b>${esc(t(`pres.deck.${e.deck}`))}</b><small>${esc(badge)} · ${esc(t("pres.slideCount", { n: DECKS[e.deck].slides.length }))}</small></button>`;
  }).join("");
}
const chipRow = (keys) => `<div class="slide-chips">${keys.map((k) => `<span class="chip">${esc(t(k))}</span>`).join("")}</div>`;

/* Interactive mission slides: one paired scenario, all five core policies. */
const DEMO = { seed: 1000, slowdown: true, length: 5, exponent: 2, timeout: 7200 };
const SIM_SLIDES = new Set(["policies", "algorithm", "warning"]);
const demoKey = () => { const r = request(); return `${state.dataset}|${r.seed}|${r.slowdown}|${r.length}|${r.exponent}|${r.timeout}`; };
const DEMO_KEY = `core|${DEMO.seed}|${DEMO.slowdown}|${DEMO.length}|${DEMO.exponent}|${DEMO.timeout}`;
async function ensureDemo() {
  if (demoKey() === DEMO_KEY && (CORE.every((p) => state.traces[p]) || state.demoTried)) return;
  if (state.demoLoading) return;
  state.demoLoading = true;
  setPlaying(false);
  state.dataset = "core";
  fillPolicySelect();
  setSetup(DEMO);
  state.t = 0;
  await loadComparison(CORE);
  state.demoLoading = false;
  state.demoTried = true;
  if (state.view === "presentation" && SIM_SLIDES.has(deckSlides()[state.slide])) renderSlide();
}
function missionControls() {
  const speed = $("speed").value;
  return `<div class="sim-controls"><button id="slide-play" class="button primary small">${esc(state.playing ? t("pres.pauseMission") : t("pres.playMission"))}</button><button id="slide-restart" class="button secondary small">${esc(t("cp.sim.restart"))}</button>${["60", "240"].map((v) => `<button class="button secondary small${speed === v ? " active" : ""}" data-slide-speed="${v}" aria-pressed="${speed === v}">${v}×</button>`).join("")}<span class="mono sim-clock" id="slide-clock"></span></div>`;
}
function missionPanel() {
  const trace = activeTrace();
  return `<div class="sim-map"><canvas id="slide-map" class="slide-map" aria-label="${esc(t("map.canvas"))}"></canvas><p class="slide-caption"><span class="mono">${esc(t("cp.sim.scenario", { seed: DEMO.seed, length: DEMO.length }))}</span>${trace ? "" : ` · ${esc(t("cp.sim.loading"))}`}</p>${missionControls()}</div>`;
}
function policyResult(p) {
  const tr = state.traces[p];
  if (!tr) return `<span class="sim-result muted">${esc(t("cp.sim.missing"))}</span>`;
  return tr.result.complete ? `<span class="sim-result ok">✓ ${esc(clock(tr.result.completion_s))}</span>` : `<span class="sim-result bad">✗ ${esc(t("cp.sim.incomplete"))}</span>`;
}
function sessionAt(trace, at) {
  let found = null;
  for (const s of trace.sessions) { if (s.t > at) break; found = s; }
  return found;
}
function marginChart(trace, margin) {
  // Recorded S1 exchanges: received signal [dBm] per scheduled exchange. Persistence warns at a
  // received sample exactly when its own signal is below threshold + margin.
  const width = 520, left = 46, right = 508, top = 14, bottom = 178;
  const theta = trace.config.threshold_dbm, warn = theta + margin;
  const received = trace.sessions.filter((s) => s.radio), duration = trace.result.stop_s;
  const values = received.map((s) => s.r);
  const max = Math.ceil(Math.max(-82, ...values)), min = Math.floor(Math.min(theta - 1, ...values));
  const x = (at) => left + ((right - left) * at) / duration, y = (v) => bottom - ((bottom - top) * (v - min)) / (max - min);
  const ticks = []; for (let v = Math.ceil(min / 2) * 2; v <= max; v += 2) ticks.push(v);
  let c = yAxis(left, right, y, ticks) + text(left, 9, t("chart.signal"), "axis");
  for (const s of trace.sessions.filter((s) => !s.radio)) c += `<rect x="${x(s.t) - 1.5}" y="${bottom - 4}" width="3" height="4" fill="${token("border-strong")}"/>`;
  c += `<line x1="${left}" x2="${right}" y1="${y(theta)}" y2="${y(theta)}" stroke="${DANGER}" stroke-width="1.2" stroke-dasharray="5 3"/>`;
  c += `<line x1="${left}" x2="${right}" y1="${y(warn)}" y2="${y(warn)}" stroke="${WARNING}" stroke-width="1.6"/>`;
  for (const s of received) c += `<circle cx="${x(s.t)}" cy="${y(s.r)}" r="2.6" fill="${s.r < warn ? WARNING : token("accent")}" opacity="${s.r < warn ? 0.95 : 0.55}"><title>${clock(s.t)} · ${fmt(s.r, 2)} dBm · ${fmt(s.d, 0)} m</title></circle>`;
  for (let i = 0; i <= 4; i++) c += text(x((duration * i) / 4), 194, fmt(((duration / 60) * i) / 4), "lbl", "middle");
  c += text(right, 208, t("chart.timeMin"), "lbl", "end");
  return chartShell(t("cp.warn.chart"), c, 212, width);
}
function renderWarningLive() {
  const box = $("warn-live"), trace = state.traces.S1;
  if (!box) return;
  if (!trace) { box.innerHTML = `<div class="empty small">${esc(t(state.demoLoading ? "cp.sim.loading" : "cp.sim.missing"))}</div>`; return; }
  const m = state.margin, received = trace.sessions.filter((s) => s.radio);
  const share = received.filter((s) => s.r < trace.config.threshold_dbm + m).length / Math.max(1, received.length);
  $("warn-chart").innerHTML = marginChart(trace, m);
  $("warn-readout").innerHTML = `<strong class="num">${fmt(100 * share, 0)}%</strong><span>${esc(t("cp.warn.share", { m: fmt(m, 1), n: received.length }))}</span>`;
  $("warn-margin-value").textContent = `${fmt(m, 1)} dB`;
  $("warn-legend").innerHTML = `<span><i class="lg-line warn"></i>${esc(t("cp.warn.level", { v: fmt(trace.config.threshold_dbm + m, 2) }))}</span><span><i class="lg-line cut"></i>${esc(t("cp.warn.cutoff"))}</span><span><i class="lg-dot warn"></i>${esc(t("cp.warn.dotWarn"))}</span><span><i class="lg-dot ok"></i>${esc(t("cp.warn.dotOk"))}</span><span><i class="lg-tick"></i>${esc(t("cp.warn.dotLost"))}</span>`;
}
function updateSlideLive() {
  if (state.view !== "presentation" || state.deck !== "checkpoint") return;
  const key = deckSlides()[state.slide], trace = activeTrace();
  const clockBox = $("slide-clock");
  if (clockBox && trace) clockBox.textContent = `${t("cp.sim.policy", { p: trace.policy })} · ${clock(Math.min(state.t, trace.result.stop_s))}`;
  document.querySelectorAll("[data-slide-policy]").forEach((b) => { const on = b.dataset.slidePolicy === state.active; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); });
  if (key === "algorithm" && trace) {
    const at = Math.min(state.t, trace.result.stop_s), s = sessionAt(trace, at), frame = frameAt(trace, at);
    const predicts = trace.policy === "S4-T" || trace.policy === "S4-P";
    $("live-radio").textContent = s ? t(s.radio ? "cp.live.radioOk" : s.fade ? "cp.live.radioFade" : "cp.live.radioRange", { d: fmt(s.d, 0), r: fmt(s.r, 1) }) : "—";
    $("live-forecast").textContent = !predicts ? t("cp.live.noForecast") : s && s.radio ? t(s.warning ? "cp.live.warnOn" : "cp.live.warnOff") : t("cp.live.noSample");
    $("live-forecast").classList.toggle("warn", Boolean(predicts && s?.radio && s.warning));
    const queues = (s && s.t === frame.t ? s.queues : frame.queues) || frame.queues;
    $("live-alloc").textContent = queues ? t("cp.live.queues", { a: queues[0].length, b: queues[1].length }) : "—";
  }
}
function checkpointSlide(key, completed) {
  const head = (k) => `<h2 class="slide-h reveal">${esc(t(`cp.${k}.title`))}</h2>`;
  const pick = (k, n) => Array.from({ length: n }, (_, i) => `cp.${k}.i${i + 1}`);
  const tile = (k, value) => `<div class="big-tile"><strong class="num">${esc(value ?? t(`cp.${k}.v`))}</strong><span>${esc(t(`cp.${k}.b`))}</span></div>`;
  return {
    recap: () => `<div class="reveal"><p class="slide-kicker">${esc(t("cp.recap.kicker"))}</p><h2 class="slide-hero">${t("cp.recap.title")}</h2><p class="slide-lead">${esc(t("cp.recap.lead"))}</p></div><div class="slide-grid three reveal">${["rq1", "rq2", "rq3"].map((k) => `<div class="slide-rq"><span class="mono">${k.toUpperCase()}</span>${esc(t(`cp.recap.${k}`))}</div>`).join("")}</div>${heroNumbers(studyFacts())}`,
    policies: () => `${head("policies")}<div class="sim-split reveal">${missionPanel()}<div class="policy-pick">${CORE.map((p) => `<button class="policy-row" data-slide-policy="${p}" style="--c:${COLORS[p]}"><i class="policy-swatch"></i><span class="mono">${p}</span><span><b>${esc(policyName(p))}</b><small>${esc(t(`cp.pol.${p}`))}</small></span>${policyResult(p)}</button>`).join("")}<p class="slide-note">${esc(t("cp.policies.shared"))}</p></div></div>`,
    algorithm: () => `${head("algorithm")}<div class="sim-split reveal">${missionPanel()}<div class="pipeline">${[["radio", "live-radio"], ["forecast", "live-forecast"], ["alloc", "live-alloc"]].map(([k, id], i) => `<div class="pipe-step"><span class="pipe-n mono">${i + 1}</span><div><b>${esc(t(`cp.alg.${k}.t`))}</b><p class="pipe-live mono" id="${id}">—</p>${chipRow([`cp.alg.${k}.c1`, `cp.alg.${k}.c2`, `cp.alg.${k}.c3`])}</div></div>`).join("")}<p class="slide-note">${esc(t("cp.alg.found"))}</p></div></div>`,
    data: () => `${head("data")}<div class="slide-grid two reveal"><div class="data-col"><p class="slide-kicker">${esc(t("cp.data.used"))}</p>${chipRow(["cp.data.u1", "cp.data.u2", "cp.data.u3"])}</div><div class="data-col"><p class="slide-kicker">${esc(t("cp.data.found"))}</p>${chipRow(["cp.data.f1", "cp.data.f2"])}</div></div><p class="slide-lead reveal">${esc(t("cp.data.question"))}</p>`,
    results: () => `${head("results")}<div class="slide-split results reveal"><div id="slide-completion" class="slide-chart"></div><div class="big-tiles">${tile("res.s2", `${completed("S2")}/180`)}${tile("res.s3")}${tile("res.f1")}${tile("res.ext")}</div></div><p class="slide-note reveal">${esc(t("cp.results.note"))}</p>`,
    warning: () => `${head("warning")}<div class="sim-split warn-split reveal"><ol class="chain">${["c1", "c2", "c3", "c4", "c5"].map((k) => `<li><b>${esc(t(`cp.warn.${k}.t`))}</b><small>${esc(t(`cp.warn.${k}.b`))}</small></li>`).join("")}</ol><div id="warn-live" class="warn-live"><div id="warn-chart" class="slide-chart"></div><div id="warn-legend" class="warn-legend"></div><label class="warn-slider"><span>${esc(t("cp.warn.margin"))} <b id="warn-margin-value" class="mono"></b></span><input id="margin-slider" type="range" min="0" max="6" step="0.1" value="${state.margin}"></label><div id="warn-readout" class="warn-readout"></div><p class="slide-note">${esc(t("cp.warn.pilot"))}</p></div></div>`,
    procedure: () => `${head("procedure")}<div class="slide-grid three reveal">${["p1", "p2", "p3"].map((k) => `<div class="proc-card ${k}"><span class="mono">${esc(t(`cp.proc.${k}.k`))}</span><b>${esc(t(`cp.proc.${k}.t`))}</b><small>${esc(t(`cp.proc.${k}.b`))}</small></div>`).join("")}</div><p class="slide-lead reveal">${esc(t("cp.proc.message"))}</p>`,
    next: () => `${head("next")}<div class="slide-grid three reveal">${pick("next.plan", 3).map((k) => `<div class="proc-card next"><b>${esc(t(`${k}.t`))}</b><small>${esc(t(`${k}.b`))}</small></div>`).join("")}</div>`,
  }[key]();
}
const SEMINAR_FIGURES = {
  outcomes: { number: 1, name: "report-outcomes" },
  window: { number: 5, name: "report-window" },
  theory: { number: 6, name: "report-stall-model" },
  blackout: { number: 7, name: "report-blackout" },
};
const seminarSnapshots = new Map();
function seminarMission(at) {
  return `<figure class="slide-chart seminar-figure"><img data-seminar-mission="${at}" alt="${esc(t("seminar.mission.alt"))}" hidden><p class="empty small" role="status">${esc(t("pres.s6.loading"))}</p><figcaption class="slide-caption">${esc(t("seminar.mission.caption", { time: at }))}</figcaption></figure>`;
}
async function loadSeminarMission(img) {
  const at = Number(img.dataset.seminarMission);
  const status = img.nextElementSibling;
  try {
    if (!seminarSnapshots.has(at)) {
      const trace = prepare(await api(urlForTrace("S4-T", "core", DEMO)));
      const canvas = document.createElement("canvas");
      canvas.width = 860;
      canvas.height = 505;
      drawMap(canvas, trace, at, { paper: true, snapshot: true });
      seminarSnapshots.set(at, canvas.toDataURL("image/png"));
    }
    img.src = seminarSnapshots.get(at);
    await img.decode();
    img.hidden = false;
    status.hidden = true;
    return true;
  } catch {
    status.textContent = t("seminar.figureUnavailable");
    return false;
  }
}
function seminarFigure(figure, key) {
  const caption = t(`seminar.figure.${key}`);
  const url = `/api/figure?name=${figure.name}`;
  return `<figure class="slide-chart seminar-figure"><img data-seminar-chart="${esc(url)}" alt="${esc(caption)}" hidden><p class="empty small" role="status">${esc(t("pres.s6.loading"))}</p><figcaption class="slide-caption"><a href="${esc(url)}">${esc(t("seminar.figureLabel", { n: figure.number }))}</a> · ${esc(caption)}</figcaption></figure>`;
}
async function loadSeminarFigure(img) {
  const status = img.nextElementSibling;
  try {
    const result = await transport.request(img.dataset.seminarChart);
    if (!result.ok || !result.headers.get("Content-Type")?.startsWith("image/")) throw Error("Expected an image");
    const blob = await result.blob();
    if (!img.isConnected) return false;
    const url = URL.createObjectURL(blob);
    try {
      img.src = url;
      await img.decode();
      img.hidden = false;
      status.hidden = true;
      return true;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    status.textContent = t("seminar.figureUnavailable");
    return false;
  }
}
function seminarSlide(key, completed, figureKey = state.seminarFigure) {
  const copy = (part) => esc(t(`seminar.${key}.${part}`));
  const head = () => `<h2 class="slide-h reveal">${copy("title")}</h2>`;
  const list = (items) => `<ul class="slide-list reveal">${items.map((n) => `<li><b>${copy(`h${n}`)}</b>${copy(`p${n}`)}</li>`).join("")}</ul>`;
  return {
    title: () => `<div class="slide-title-grid seminar-title"><div class="reveal"><p class="slide-kicker">KTH · II2202</p><h2 class="slide-hero">${copy("title")}</h2><p class="slide-lead">${copy("lead")}</p><p class="slide-authors">Andrea Lo Iacono · Ettore Mugisha Cirillo</p></div><div class="digit-field slide-field seminar-boat" aria-hidden="true"><canvas data-seminar-boat></canvas><span class="field-caption mono">${esc(t("field.caption"))}</span></div></div>${heroNumbers(studyFacts())}`,
    problem: () => `${head()}<div class="slide-split seminar-evidence">${seminarMission(600)}${list([1, 2, 3])}</div>`,
    background: () => head() + list([1, 2, 3]),
    method: () => `${head()}<div class="slide-cols reveal">${CORE.map((p) => `<div class="slide-policy" style="--c:${COLORS[p]}"><span class="mono">${p}</span><b>${esc(policyName(p))}</b><small>${esc(t(`cp.pol.${p}`))}</small></div>`).join("")}</div><p class="slide-note reveal">${copy("note")}</p>`,
    design: () => head() + list([1, 2, 3]),
    evidence: () => `${head()}<div class="slide-chips reveal" role="group" aria-label="${esc(t("seminar.figures"))}">${Object.entries(SEMINAR_FIGURES).map(([id, f]) => `<button class="button secondary small" data-seminar-figure="${id}" aria-pressed="${figureKey === id}">${esc(t("seminar.figureTab", { n: f.number, label: t(`seminar.tab.${id}`) }))}</button>`).join("")}</div><div class="slide-split seminar-evidence reveal">${seminarFigure(SEMINAR_FIGURES[figureKey], figureKey)}<div>${figureKey === "outcomes" ? `<p class="slide-note mono">${CORE.map((p) => `${p} ${completed(p)}/180`).join(" · ")}</p>` : ""}<p class="slide-lead">${esc(t(`seminar.read.${figureKey}`))}</p></div></div>`,
    recovery: () => {
      const ext = state.ext;
      const counts = ext ? `${fmt(ext.runs.filter((r) => r.complete).length)}/${fmt(ext.runs.length)}` : "—";
      const interval = (control) => {
        const values = (ext?.contrasts ?? []).filter((r) => r.comparison === `S4-T minus ${control}`).map((r) => Math.abs(r.mean_difference_s));
        return values.length ? `${fmt(Math.min(...values), 1)}–${fmt(Math.max(...values), 1)}` : "—";
      };
      return `${head()}<div class="slide-split seminar-evidence reveal">${seminarFigure({ number: 8, name: "extension-mission-time" }, "recovery")}<div><p class="slide-lead">${esc(t("seminar.recovery.complete", { n: counts }))}</p><p class="slide-note">${esc(t("seminar.recovery.delta", { short: interval("S2"), long: interval("S3") }))}</p><a class="slide-caption" href="/api/download?dataset=extension&amp;name=paired-contrasts.csv">${esc(t("seminar.recovery.table"))}</a></div></div>`;
    },
    conclusion: () => head() + list([1, 2, 3]),
    questions: () => `<h2 class="slide-hero reveal">${copy("title")}</h2>`,
  }[key]();
}

// Static, self-contained SVG: the same labelled chart is shown in Results and exported.
function decemberBars(title, series, columns, options = {}) {
  const {width = 900, left = 165, valueSpace = 98} = options;
  const headingOffset = options.measure ? 30 : 0;
  const row = 38, top = 56 + headingOffset;
  const height = top + series.length * row + 12, col = (width-left)/columns.length;
  const text = (x,y,s,weight=400) => '<text x="'+x+'" y="'+y+'" font-weight="'+weight+'">'+esc(s)+'</text>';
  const labels = columns.map(c=>c.title).join(' · ');
  let graphic = options.measure ? text(12,21,options.measure,700) : '';
  columns.forEach((c,j) => { graphic += text(left+j*col,32+headingOffset,c.title,700); });
  series.forEach((item,i) => {
    const y = top + i*row;
    graphic += text(12,y+12,item.label,600);
    columns.forEach((c,j) => {
      const x = left+j*col, bar = col-valueSpace, value = item.values[j];
      if (typeof value !== "number") { graphic += text(x,y+12,c.format(value)); return; }
      const color = j%2 ? '#385b89' : '#117d79';
      if (c.segments) {
        const step = bar/c.max;
        for (let d=0; d<c.max; d++) graphic += '<rect x="'+(x+d*step)+'" y="'+y+'" width="'+
          (step-2)+'" height="12" fill="'+(d<value ? color : '#e1e9eb')+'"/>';
      } else {
        graphic += '<rect fill="#e1e9eb" x="'+x+'" y="'+y+'" width="'+bar+'" height="12"/>' +
          '<rect fill="'+color+'" x="'+x+'" y="'+y+'" width="'+(bar*value/c.max)+'" height="12"/>';
      }
      graphic += text(x+bar+9,y+12,c.format(value));
    });
  });
  const exportAttrs = options.exportName ? ' data-export-name="'+esc(options.exportName)+'" data-export-label="'+esc(options.exportLabel)+'"' : '';
  return '<svg class="dec-data-chart"'+exportAttrs+' xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+
    esc(title)+'" stroke="none"><title>'+esc(title)+'</title><desc>'+esc([options.measure, labels].filter(Boolean).join(' · ')+' · '+series.map(s=>s.label+' '+s.values.map((v,j)=>columns[j].format(v)).join(', ')).join('; '))+
    '</desc><rect width="100%" height="100%" fill="white"/><g fill="#183346" font-family="Arial, sans-serif" font-size="18">'+graphic+'</g></svg>';
}

const comparisonTopics = ['area', 'motion', 'boat', 'coverage', 'radio', 'strategies', 'campaign'];
let activeComparison = 'area';

function comparisonEvidence(key, side) {
  const before = side === 'before';
  const word = name => esc(t('dec.compare.' + name));
  const cite = (href, text) => '<a target="_blank" rel="noopener noreferrer" href="'+href+'">'+text+'</a>';
  const refs = (...links) => '<div class="dec-compare-refs">'+links.join(' · ')+'</div>';
  const txt = (x,y,s,size=18) => '<text x="'+x+'" y="'+y+'" font-size="'+size+'">'+s+'</text>';
  const line = (d,color='#176d79',width=3) => '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+width+'"/>';
  const draw = (shapes,caption) => '<figure class="dec-sketch"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 126" role="img" aria-label="'+
    caption+'" data-export-name="'+key+'-'+side+'" data-export-label="'+word(key)+' · '+word(side)+'"><title>'+caption+
    '</title><rect width="480" height="126" fill="#fff"/><g stroke="none" fill="#163443" font-family="Arial,sans-serif">'+shapes+
    '</g></svg><figcaption>'+caption+'</figcaption></figure>';
  const units = (values) => '<div class="dec-factor-row">'+values.map(([value,unit])=>
    '<div><strong>'+value+'</strong><span>'+unit+'</span></div>').join('<b aria-hidden="true">×</b>')+'</div>';
  if (key === 'motion') {
    if (before) return draw(line('M56 35H160V82H320V35H457')+txt(6,40,'2 m/s',15)+txt(6,87,'1 m/s',15)+
      txt(208,109,'300 s'),word('slowGraph'));
    // Significant wave height, in metres; first evaluation window in environment.npz.
    const hs=[.10,.08,.08,.06,.06,.07,.09,.08,.09,.10,.08,.09,.11,.11,.09,.11,.10,.12,.14,.14,.16,.17,.14,.14];
    const y=v=>91-v*360;
    const points=hs.map((v,i)=>(46+i*18)+','+y(v)).join(' ');
    return draw(line('M46 19V91H460','#92a9ad',1)+txt(2,26,(0.2).toLocaleString(locale())+' m',13)+txt(9,94,'0 m',13)+
      '<polyline points="'+points+'" fill="none" stroke="#097c78" stroke-width="4"/>'+
      txt(45,116,'08:00 UTC',14)+txt(373,116,'15:40 UTC',14),word('buoyGraph'))+
      refs(cite('https://stonelivinglab.org/data/','Stone Living Lab'),cite('https://doi.org/10.1029/98JC02622','Booij et al. · SWAN'));
  }
  if (key === 'boat') {
    if (before) return draw(line('M70 85H197V43H370','#617586')+
      '<circle cx="70" cy="85" r="8" fill="#116f79"/><circle cx="370" cy="43" r="8" fill="#116f79"/>'+
      txt(75,58,'2 m/s')+txt(204,93,'90° · 5 s'),word('pointBoat'));
    return draw('<rect y="49" width="480" height="65" fill="#dfedf2"/><path d="M248 52L149 110H347Z" fill="#75c5b9"/>'+
      '<path d="M145 36Q147 66 172 64Q192 63 196 37ZM299 37Q302 66 325 64Q346 61 349 36Z" fill="#596b76"/>'+
      line('M169 39L197 16H298L326 39M189 34H308','#234353',5)+
      '<rect x="239" y="38" width="17" height="15" rx="3" fill="#163443"/>'+
      line('M246 52L150 110M249 52L346 110','#0b827b',2)+line('M20 111H460','#876c45',4)+
      txt(15,35,'WAM-V 16',18)+txt(325,88,'Sonar',17),word('catamaran'))+
      refs(cite('https://doi.org/10.23919/OCEANS40490.2019.8962724','Bingham et al. · VRX'),
        cite('https://oceanpowertechnologies.com/products/unmanned-surface-vehicles/wam-v-16/',word('photoBoat')));
  }
  if (key === 'coverage') {
    let graphic='';
    if (before) {
      for(let j=0;j<3;j++) for(let i=0;i<8;i++) graphic+='<rect x="'+(80+i*40)+'" y="'+(5+j*38)+'" width="40" height="38" fill="white" stroke="#b6c6cb"/>';
      graphic+=line('M100 24H340V62H100','#2e6776',3);
      for(const row of [24,62]) for(let i=0;i<7;i++) graphic+='<circle cx="'+(100+40*i)+'" cy="'+row+'" r="4" fill="#146a75"/>';
    } else {
      for(const y of [26,60,94]) graphic+='<rect x="65" y="'+(y-14)+'" width="350" height="28" fill="#acdcd3"/>';
      graphic+=line('M65 26H415Q432 26 432 43Q432 60 415 60H65Q47 60 47 77Q47 94 65 94H415','#146a75',3);
    }
    return draw(graphic,word(before?'cellsGraph':'swathGraph'));
  }
  if (key === 'radio') {
    if (before) return draw(line('M25 25L100 35L150 47L218 45L280 75L345 88L450 96','#406375')+
      '<path d="M24 64H455" stroke="#aa6829" stroke-dasharray="6 5"/>'+txt(31,60,'−90 dBm',16),
      word('thresholdGraph'));
    const device = '<div class="dec-radio-unit"><b>BulletAC-IP67</b><span>TEW-AO57</span></div>';
    return '<div class="dec-radio-link">'+device+'<b aria-hidden="true">↔</b>'+device+'</div>'+
      '<div class="dec-profiles"><span><b>2.412 GHz</b>18 dBm · 5 dBi</span><span><b>5.240 GHz</b>16 dBm · 7 dBi</span></div>'+
      refs(cite('https://doi.org/10.3390/jmse7090290','Yamamoto et al. · '+word('tableOne')),
        cite('https://dl.ubnt.com/ds/Bullet_AC.pdf#page=7',word('photoRadio')));
  }
  if (key === 'strategies') {
    const keys = before ? ['S1','S2','S3','S4-P','S4-T'] : ['S1','S2','S3','S4-P','S4-T','S5'];
    const papers=[
      ['https://otexts.com/fpp3/simple-methods.html','Hyndman &amp; Athanasopoulos'],
      ['https://doi.org/10.1016/j.adhoc.2022.103014','Parasuraman et al.'],
      ['https://arxiv.org/abs/2309.13494','da Silva et al.']
    ];
    return '<div class="dec-strategy-keys">'+keys.map((p,i)=>{
      const source = !before && i>=3 ? cite(papers[i-3][0],papers[i-3][1]) : '';
      const base = i < 5 ? '<span class="dec-policy-base">'+word('policy.base'+i)+'</span>' : '';
      const detail = '<span class="'+(before ? 'dec-policy-old' : 'dec-policy-change')+'">'+word('policy.'+side+i)+'</span>';
      return '<div class="dec-policy-row"><b>'+p+'</b><div class="dec-policy-tags">'+base+detail+source+'</div></div>';
    }).join('')+'</div>';
  }
  if (key === 'campaign') return before ? units([['5',word('strategies')],['2',word('motionCases')],['3',word('fades')],['30',word('seeds')]]) :
    units([['2',word('sites')],['42',word('dates')],['11',word('perBlock')]])+
      '<div class="dec-matrix-key">S1 <b>1</b> + (S2 · S3 · S4-P · S4-T · S5) <b>× 2</b></div>';
  return '';
}

function studyComparison() {
  const label = key => esc(t('dec.compare.' + key));
  const buttons = comparisonTopics.map(key =>
    '<button type="button" data-compare-topic="'+key+'" aria-pressed="'+(key === activeComparison)+'">'+label(key)+'</button>');
  const map = (file, name) => '<figure><img src="./coastal-review/survey-'+file+'.png" alt="'+name+
    '"><figcaption>'+name+'</figcaption></figure>';
  const maps = '<div class="dec-compare-maps">'+map('rainsford','Rainsford Island')+map('the-narrows','The Narrows')+'</div>';
  const card = (key, side) => {
    let visual = comparisonEvidence(key, side);
    if (key === 'area') visual = side === 'before' ? '<div class="dec-grid" aria-hidden="true"></div>' : maps;
    return '<section class="dec-compare-card '+side+'"><p class="dec-compare-era">'+label(side)+'</p><h3>'+
      label(key+'.'+side+'.title')+'</h3>'+visual+'<p>'+label(key+'.'+side+'.text')+'</p></section>';
  };
  const panels = comparisonTopics.map(key => '<div class="dec-compare-pair" data-compare-panel="'+key+
    '"'+(key === activeComparison ? '' : ' hidden')+'>'+card(key,'before')+card(key,'after')+'</div>');
  return '<div class="dec-compare"><div class="dec-compare-switch" role="group" aria-label="'+
    label('choose')+'">'+buttons.join('')+'</div>'+panels.join('')+'</div>';
}

function chooseComparison(key) {
  if (!comparisonTopics.includes(key)) return;
  activeComparison = key;
  for (const button of document.querySelectorAll('[data-compare-topic]'))
    button.setAttribute('aria-pressed', String(button.dataset.compareTopic === key));
  for (const panel of document.querySelectorAll('[data-compare-panel]'))
    panel.hidden = panel.dataset.comparePanel !== key;
}

// Frozen primary campaign, coastal-review/primary.json. Each pair is the number
// of complete surveys and the sum of their times to full coverage, in seconds.
const surveyScenarios = [
  { site: 'Rainsford', ghz: 2.4, outcomes: [[42,594403],[42,343866],[42,336345],[42,343866],[42,343866],[42,420305]] },
  { site: 'Rainsford', ghz: 5, outcomes: [[42,594403],[42,343866],[42,336345],[42,343866],[42,343866],[42,420305]] },
  { site: 'The Narrows', ghz: 2.4, outcomes: [[0,0],[17,375354],[42,922263],[20,443193],[40,847575],[42,1075234]] },
  { site: 'The Narrows', ghz: 5, outcomes: [[0,0],[32,704884],[42,922263],[33,721554],[42,896133],[42,1075234]] }
];
const surveyPolicies = ['S1', 'S2', 'S3', 'S4-P', 'S4-T', 'S5'];
const referenceOutages = 2283;
// Predictor, timely warnings, false alarms on the same 168 reference routes.
const referenceWarnings = [['S4-P', 100, 17], ['S4-T', 1109, 915]];
function surveyOverviewRows(index) {
  const format = minutes => minutes.toLocaleString(locale(), {maximumFractionDigits: 1});
  return surveyScenarios[index].outcomes.map(([done, seconds], i) => {
    const unfinished = 42 - done;
    const restricted = (seconds / 60 + unfinished * 450) / 42;
    const name = esc(t('dec.overview.policy' + i));
    return '<tr><th scope="row"><b>' + surveyPolicies[i] + '</b> · ' + name + '</th><td>' +
      '<span class="dec-count-track" aria-hidden="true"><i style="width:' + (100 * done / 42) + '%"></i></span>' + done +
      '</td><td>' + unfinished + '</td><td>' + (done ? format(seconds / 60 / done) : '—') +
      '</td><td>' + format(restricted) + '</td></tr>';
  }).join('');
}
function surveyOverview() {
  const word = key => esc(t('dec.overview.' + key));
  const buttons = surveyScenarios.map(({site, ghz}, i) =>
    '<button type="button" data-survey-scenario="' + i + '" aria-pressed="' + (i === 0) + '">' +
    site + ' · ' + ghz.toLocaleString(locale()) + ' GHz</button>').join('');
  return '<div class="dec-overview"><div class="dec-compare-switch" role="group" aria-label="' + word('scenario') +
    '">' + buttons + '</div><table class="dec-table"><thead><tr>' + ['policy','done','unfinished','success','all'].map(k =>
      '<th scope="col">' + word(k) + '</th>').join('') + '</tr></thead><tbody>' + surveyOverviewRows(0) +
    '</tbody></table><p class="slide-caption">' + word('note') + '</p></div>';
}

const followupTables = {
  memory: [["S2",4,4,4],["S3",408,548,548],["S4-P",4,44,36],["S4-T",4,280,280],["S5",4,4,4]],
  sites: surveyScenarios.map(({site,ghz,outcomes}) => [site, ghz, ...outcomes.map(([completed]) => completed)]),
  mechanism: [[2,10,"2/30"],[5,16,"6/30"],[10,18,"3/30"]],
  waiting: [["S2",0,329.19,96.91],["S3",0,0,0],["S4-P",0,285.03,82.82],["S4-T",0,30.35,0],["S5",0,0.04,0]],
  cpu: [["S4-P",13.35,30.52],["S4-T",26.7,34.33]],
  radio: [["Rainsford","S4-P",2.426,0.153],["Rainsford","S4-T",2.426,0.153],["The Narrows","S4-P",7.197,0.454],["The Narrows","S4-T",6.405,0.404]],
  power: [[12,0.038,0.102],[15,0.077,0.205],[18,0.153,0.404]],
  duration: [["Rainsford","7 → 34",0,0],["The Narrows","9 → 98",-332,-332.24]],
  queue: [["S2",0,30,17],["S3",0,0,0],["S4-P",0,30,14],["S4-T",0,11,0],["S5",0,4,0]],
  meeting: [["Rainsford",2.4,4.16,5.19],["Rainsford",5,4.16,5.19],["The Narrows",2.4,8.89,35.1],["The Narrows",5,8.89,15.69]],
  revision: [["S2",29,0],["S3",42,0],["S4-P",31,0],["S4-T",41,0]],
  return: [[4,462,420],[6,814,730]],
  boards: [["Bullet AC",7,31.4,67.5],["Raspberry Pi 4",3.4,15.2,32.8],["Jetson Nano",10,44.8,96.4]],
  total: [["S1",27.4,"—","—"],["S2",19.17,33.06,33.02],["S3",19.46,32.83,32.76],["S4-P",19.17,33.06,33],["S4-T",19.17,32.96,32.92],["S5",22.34,38.42,38.37]],
};
function meetingChart(topic, headers) {
  const data = followupTables[topic];
  const title = t('dec.questions.' + topic + '.q');
  const label = key => t('dec.questions.' + topic + '.' + key);
  const number = value => value.toLocaleString(locale(), {maximumFractionDigits: 3});
  const options = {exportName: topic, exportLabel: title, width: 720, left: 80, valueSpace: 70};
  const wrap = svg => '<figure class="dec-question-chart">' + svg + '</figure>';

  if (['memory','cpu','queue','meeting','return','total'].includes(topic)) {
    const maximum = {memory:600, cpu:40, queue:42, meeting:40, return:924, total:40}[topic];
    const suffix = {memory:' B', cpu:' µs', queue:'/42 ' + t('dec.unit.days'), meeting:' km', return:'/924', total:' kWh'}[topic];
    options.measure = label('measure');
    options.width = 900;
    options.valueSpace = 115;
    const distance = topic === 'meeting';
    if (distance) options.left = 205;
    if (topic === 'return') options.left = 110;
    const series = data.map(row => {
      const rowLabel = distance ? row[0] + ' · ' + number(row[1]) + ' GHz' :
        topic === 'return' ? row[0] + ' ' + label('packs') : String(row[0]);
      return {label: rowLabel, values: row.slice(distance ? 2 : 1)};
    });
    const titles = ['meeting','return','total'].includes(topic) ? label('axis').split('|') : headers.slice(1);
    const columns = titles.map(title => ({title, max: maximum, format: value =>
      typeof value === 'number' ? number(value) + suffix : value}));
    return wrap(decemberBars(title, series, columns, options));
  }

  if (topic !== 'boards' && topic !== 'power') return '';
  const text = (x,y,value,anchor='start') => '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'">'+esc(String(value))+'</text>';
  const line = (x1,y1,x2,y2,stroke,width=1) =>
    '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+stroke+'" stroke-width="'+width+'"/>';
  const point = (x,y,color) => '<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+color+'"/>';
  const colors = ['#117d79','#385b89'];
  let drawing = '';
  if (topic === 'boards') {
    const x = wh => 177 + 4.35 * wh;
    drawing += text(8,25,label('axis'));
    for (const tick of [0,25,50,75,100]) {
      drawing += line(x(tick),49,x(tick),198,'#dbe3e5') + text(x(tick),220,tick,'middle');
    }
    data.forEach(([device,watts,min,max],i) => {
      const y = 80 + 53*i;
      drawing += text(8,y+5,device) + text(8,y+23,number(watts)+' W') +
        line(x(min),y,x(max),y,colors[0],5) + point(x(min),y,colors[0]) + point(x(max),y,colors[0]) +
        text(x(min),y-11,number(min)+' Wh','middle') + text(x(max),y-11,number(max)+' Wh','middle');
    });
  } else {
    const x = dbm => 96 + (dbm-12)*71;
    const y = joules => 195 - 310*joules;
    drawing += text(8,23,headers[0] + ' → ' + label('axis'));
    for (const tick of [0,.2,.4]) drawing += line(76,y(tick),554,y(tick),'#dbe3e5') + text(64,y(tick)+5,number(tick),'end');
    for (let site = 1; site <= 2; site++) {
      const color = colors[site-1];
      drawing += '<polyline fill="none" stroke="'+color+'" stroke-width="3" points="' +
        data.map(row=>x(row[0])+','+y(row[site])).join(' ')+'"/>';
      for (const row of data) {
        drawing += point(x(row[0]),y(row[site]),color) + text(x(row[0]),y(row[site])+(site===1 ? 19 : -10),number(row[site])+' J','middle');
      }
      drawing += text(567,y(data.at(-1)[site])+5,site === 1 ? 'Rainsford' : 'The Narrows');
    }
    for (const row of data) drawing += text(x(row[0]),232,row[0]+' dBm','middle');
  }
  const description = data.map(row=>row.map(v=>typeof v==='number'?number(v):v).join(' · ')).join('; ');
  return wrap('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 245" role="img" aria-label="'+esc(title)+
    '" data-export-name="'+topic+'" data-export-label="'+esc(title)+'"><title>'+esc(title)+'</title><desc>'+
    esc(headers.join(' · ')+' · '+description)+'</desc><rect width="100%" height="100%" fill="white"/>'+
    '<g fill="#183346" font-family="Arial, sans-serif" font-size="16">'+drawing+'</g></svg>');
}

const feedbackGroups = {
  scenarios: ['sites','duration','revision'],
  disconnection: ['queue','waiting','meeting'],
  resources: ['memory','cpu','radio','power','return','boards','total'],
  model: ['mechanism'],
  times: ['completed']
};
const projectExtensions = ['return','boards','total'];

function selectFeedback(root, group) {
  const selector = root.querySelector('[data-feedback-select="' + group + '"]');
  const topic = selector ? selector.value : feedbackGroups[group][0];
  for (const button of root.querySelectorAll('[data-feedback-group]'))
    button.setAttribute('aria-pressed', String(button.dataset.feedbackGroup === group));
  for (const field of root.querySelectorAll('[data-feedback-field]'))
    field.hidden = field.dataset.feedbackField !== group;
  for (const panel of root.querySelectorAll('[data-meeting-panel]'))
    panel.hidden = panel.dataset.meetingPanel !== topic;
}

function meetingQuestions() {
  const groups = Object.entries(feedbackGroups);
  const topics = groups.flatMap(([,items]) => items);
  const word = (topic, field) => esc(t('dec.questions.' + topic + '.' + field));
  const buttons = groups.map(([group],i) => '<button type="button" data-feedback-group="' + group +
    '" aria-pressed="' + (i === 0) + '">' + word('group',group) + '</button>').join('');
  const fields = groups.map(([group,items],i) => {
    if (items.length < 2) return '';
    const option = key => '<option value="' + key + '">' + word(key,'label') + '</option>';
    const main = items.filter(k=>!projectExtensions.includes(k)).map(option).join('');
    const extras = items.filter(k=>projectExtensions.includes(k)).map(option).join('');
    return '<label class="dec-feedback-field" data-feedback-field="'+group+'"'+(i ? ' hidden' : '')+'>'+
      word('group','measure')+' <select data-feedback-select="'+group+'">'+main+
      (extras ? '<optgroup label="'+word('group','extra')+'">'+extras+'</optgroup>' : '')+'</select></label>';
  }).join('');
  const panels = topics.map((topic,i) => {
    const headers = t('dec.questions.' + topic + '.headers').split('|');
    const data = topic === 'completed' ? surveyPolicies.map((policy,i) => [policy, ...surveyScenarios.map(({outcomes}) => {
      const [count,seconds] = outcomes[i];
      return count ? (seconds/60/count).toLocaleString(locale(), {maximumFractionDigits:1}) + ' min · ' + count + '/42' : '— · 0/42';
    })]) : followupTables[topic];
    const rows = data.map(row => '<tr>' + row.map((value,j) => {
      let cell = typeof value === 'number' ? value.toLocaleString(locale(), {maximumFractionDigits: 3}) : esc(value);
      if (j > 0 && topic === 'queue') cell += '/42 ' + esc(t('dec.unit.days'));
      if (j > 0 && topic === 'waiting') cell += ' min';
      if (j > 0 && topic === 'total' && typeof value === 'number') cell += ' kWh';
      if (j > 0 && topic === 'return') cell += '/924';
      if (j > 1 && topic === 'sites') cell += '/42';
      return j === 0 ? '<th scope="row">' + cell + '</th>' : '<td>' + cell + '</td>';
    }).join('') + '</tr>').join('');
    const table = '<table class="dec-table" aria-label="'+word(topic,'q')+'"><thead><tr>' +
      headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table>';
    const chart = meetingChart(topic, headers);
    const evidence = chart ? chart + '<details class="dec-data-details"><summary>'+esc(t('dec.visual.data'))+'</summary>'+table+'</details>' : table;
    return '<section class="dec-answer" data-meeting-panel="' + topic + '"' + (i ? ' hidden' : '') + '>' +
      '<div class="dec-answer-copy"><h3>' + word(topic,'q') + '</h3><p>' + word(topic,'a') + '</p></div>' +
      '<div class="dec-answer-data">' + evidence + '<p class="slide-caption">' + word(topic,'scope') + '</p></div></section>';
  }).join('');
  return '<div class="dec-meeting"><div class="dec-compare-switch" role="group" aria-label="' +
    esc(t('dec.questions.1')) + '">' + buttons + '</div>' + fields + panels + '</div>';
}

function coastalExhibit(key) {
  const copy = (i) => esc(t('dec.' + key + '.' + i));
  const lead = (i) => '<p class="slide-lead reveal">' + copy(i) + '</p>';
  const table = (headers, rows) => '<table class="dec-table"><thead><tr>' + headers.map(i =>
    '<th scope="col">' + copy(i) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(row =>
    '<tr>' + row.map(value => '<td>' + value + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  const number = (n, digits = 0) => n.toLocaleString(locale(), { maximumFractionDigits: digits });
  const tag = (name) => esc(t('dec.visual.' + name));
  const links = '<p class="dec-citations"><a href="https://doi.org/10.3390/jmse7090290">Yamamoto et al. (2019)</a> · <a href="https://doi.org/10.1029/98JC02622">Booij et al. (1999)</a></p>';
  const metric = (value, label) => '<div class="dec-metric"><strong>'+value+'</strong><span>'+label+'</span></div>';
  const tile = (value, label, body) => '<section class="dec-tile">'+metric(value,label)+'<p>'+body+'</p></section>';
  const strip = (value) => '<p class="dec-take">'+value+'</p>';
  const details = (headers, rows) => '<details class="dec-data-details"><summary>'+tag('data')+'</summary>'+table(headers,rows)+'</details>';
  const bar = (series, columns) => decemberBars(t('dec.'+key+'.1'),series,columns);
  const fraction = v => number(v)+'/42';
  const unit = (label,max,format) => ({title:label,max,format});
  const span = (label,values) => ({label,values});
  if (key === 'surveys') {
    const header = ['<th scope="col">'+copy('scenario')+'</th>', ...surveyPolicies.map(p => '<th scope="col">'+p+'</th>')];
    const rows = surveyScenarios.map(({site, ghz, outcomes}) =>
      '<tr><th scope="row">'+site+' · '+number(ghz,1)+' GHz</th>'+outcomes.map(([done]) =>
        '<td><span class="dec-count-track" aria-hidden="true"><i style="width:'+100*done/42+'%"></i></span>'+fraction(done)+'</td>').join('')+'</tr>');
    return '<table class="dec-table talk-outcomes"><caption>'+copy('caption')+'</caption><thead><tr>'+header.join('')+
      '</tr></thead><tbody>'+rows.join('')+'</tbody></table>'+strip(copy('time'))+'<p class="slide-caption">'+copy('repeat')+'</p>';
  }
  if (key === 'alerts') {
    const series = referenceWarnings.map(([label, hits, falseAlarms]) => ({
      label, values: [100*hits/referenceOutages, 100*hits/(hits+falseAlarms)]
    }));
    const counts = referenceWarnings.map(([label,hits,falseAlarms]) =>
      [label,number(hits)+' / '+number(referenceOutages),number(hits)+' / '+number(hits+falseAlarms),number(falseAlarms)]);
    return lead('routes')+decemberBars(t('dec.alerts.1'),series,['recall','precision'].map(k =>
      unit(t('dec.alerts.'+k),100,v => number(v,1)+'%')))+table(['predictor','recall','precision','false'],counts);
  }
  if (key === 'opening') {
    const charts = [['core', 2, 4], ['recovery', 3, 5]];
    return '<div class="dec-opening-plots">' + charts.map(([file, description, label]) =>
      '<figure><img src="./coastal-review/opening-' + file + '-' + I18N.lang +
      '.png" width="960" height="520" alt="' + copy(description) + '" data-download-label="' +
      copy(label) + '"><figcaption class="slide-caption">' + copy(file+'Unit') + '</figcaption></figure>').join('') + '</div>';
  }
  if (key === 'maps') return studyComparison();
  if (key === 'questions') return meetingQuestions();
  if (key === 'overview') return surveyOverview();
  if (key === 'environment') return '<div class="dec-triptych">'+
    tile('2 × WAM-V',copy(2),copy(3))+tile('SWAN',copy(4),copy(5))+tile('Bullet AC',copy(6),copy(7))+'</div>'+links;
  if (key === 'channel') return '<ol class="dec-signal">'+[2,4,6].map((n,i)=>
    '<li><span class="dec-signal-mark" aria-hidden="true">'+['∿','1 − (1 − p)⁸','&lt; 50%'][i]+'</span><h3>'+copy(n)+'</h3><p>'+copy(n+1)+'</p></li>').join('')+'</ol>';
  if (key === 'design') return '<div class="dec-equation">'+
    metric('42',tag('dates'))+'<b>×</b>'+metric('2',tag('areas'))+'<b>×</b>'+metric('11',tag('missionsPerBlock'))+'<b>=</b>'+metric('924',tag('missions'))+
    '</div><div class="dec-policy-line">'+[3,5,7].map(n=>'<section><h3>'+copy(n)+'</h3><p>'+copy(n+1)+'</p></section>').join('')+'</div>';
  if (key === 'sources') return '<div class="dec-source-index">'+table([2,3],[
    ['S1 / S2 / S3',copy(4)],
    ['S4-P · <a href="https://otexts.com/fpp3/simple-methods.html">Hyndman &amp; Athanasopoulos</a>',copy(5)],
    ['S4-T · <a href="https://doi.org/10.1016/j.adhoc.2022.103014">Parasuraman et al.</a>',copy(6)],
    ['S5 · <a href="https://arxiv.org/abs/2309.13494">da Silva et al.</a>',copy(7)]
  ])+'</div>'+strip(copy(8));
  if (key === 'rqone') {
    const rows=[['Rainsford','S2',42,136.5],['Rainsford','S4-T',42,136.5],['The Narrows','S2',17,368],['The Narrows','S4-T',40,353.2]];
    const comparisons=['Rainsford','The Narrows'].map(site=>span(site,rows.filter(r=>r[0]===site).map(r=>r[2])));
    const completedMaps = n => fraction(n) + ' ' + t('dec.unit.maps');
    return lead(2)+decemberBars(t('dec.rqone.1'),comparisons,[unit(t('dec.rqone.s2'),42,completedMaps),unit(t('dec.rqone.s4'),42,completedMaps)],{valueSpace:130})+
      details([3,4,5,6],rows.map(([site,p,n,min])=>[site,p,fraction(n),number(min,1)]))+strip(copy(7));
  }
  if (key === 'rqtwo') {
    const compared = ['S3', 'S4-P', 'S4-T'];
    const mapsUnit = esc(t('dec.unit.maps'));
    const rows = surveyScenarios.map(({site, ghz, outcomes}) => {
      const cells = compared.map(policy => {
        const [done, seconds] = outcomes[surveyPolicies.indexOf(policy)];
        const mean = (seconds / 60 + (42 - done) * 450) / 42;
        return '<span class="dec-time-bar" aria-hidden="true"><i style="width:' + (100 * mean / 450) +
          '%"></i></span><b>' + number(mean,1) + ' min</b> <small>' + number(seconds / 60 / done, 1) + ' min · ' + fraction(done) + ' ' + mapsUnit + '</small>';
      });
      return [site + ' · ' + number(ghz,1) + ' GHz', ...cells];
    });
    const paired = copy('paired');
    return lead(2) + '<div class="dec-times">' + table(['area','s3','s4p','s4t'], rows) + '</div>' + strip(copy(3)) +
      '<details class="dec-data-details"><summary>' + paired + '</summary><figure class="slide-chart seminar-figure">' +
      '<img src="./coastal-review/primary-' + I18N.lang + '.png" alt="' + paired + '"></figure></details>';
  }
  if (key === 'rqthree') {
    const outages = referenceOutages;
    const scores = referenceWarnings;
    const percent = value => number(value, 1) + '%';
    const rates = scores.map(([policy,hits,falseAlarms]) =>
      span(policy, [100 * hits / outages, 100 * hits / (hits + falseAlarms)]));
    const counts = scores.map(([policy,hits,falseAlarms]) =>
      [policy, number(outages), number(hits), number(hits + falseAlarms), number(falseAlarms)]);
    return lead(2) + bar(rates, [unit(t('dec.rqthree.recall'),100,percent), unit(t('dec.rqthree.precision'),100,percent)]) +
      strip(copy(8)) + details([3,'outages',4,'alerts',5], counts);
  }
  if (key === 'followup') return '<div class="dec-study-band">'+metric(number(2352),tag('cases'))+'<p>'+copy(2)+'</p></div>'+
    '<div class="dec-triptych">'+tile('12 · 15 · 18 dBm',copy(3),copy(4))+tile('Q1 ↔ Q3',copy(5),copy(6))+
    tile('50%',copy(7),copy(8))+'</div>';
  if (key === 'duration') {
    const rows=[['Rainsford','7 → 34 s',0,0],['The Narrows','9 → 98 s',-332,-332.24]];
    const sec=v=>number(v,2)+' s';
    return lead(2)+'<div class="dec-pair">'+rows.map(([site,window,s2,s4])=>
      '<section class="dec-tile"><h3>'+site+'</h3>'+metric(window,tag('blackout'))+
      '<div class="dec-inline-values"><span>S2 <b>'+sec(s2)+'</b></span><span>S4-T <b>'+sec(s4)+'</b></span></div></section>').join('')+'</div>'+
      details([4,5,6],rows.map(([site,,s2,s4])=>[site,sec(s2),sec(s4)]))+strip(copy(3));
  }
  if (key === 'queue') {
    const series=[['S2',30],['S3',0],['S4-P',30],['S4-T',11],['S5',4]].map(([p,v])=>span(p,[v]));
    return lead(2)+bar(series,[{...unit(t('dec.visual.daysWithout'),42,fraction),segments:true}])+strip(copy(3));
  }
  if (key === 'revision') {
    const rows=[['S2',29,0],['S3',42,0],['S4-P',31,0],['S4-T',41,0]];
    return lead(2)+'<div class="dec-result-split">'+bar(rows.map(([p,days])=>span(p,[days])),[unit(t('dec.revision.6'),42,fraction)])+
      '<aside>'+metric('0',copy(7))+'</aside></div>'+details([5,6,7],rows.map(([p,v,s])=>[p,fraction(v),s]))+strip(copy(4));
  }
  if (key === 'memory') {
    const rows=[['S2',.62,1],['S3',38.98,137],['S4-P',.67,11],['S4-T',18.09,70]];
    return lead(2)+bar(rows.map(([p,avg,peak])=>span(p,[avg,peak])),[unit(t('dec.memory.4'),140,v=>number(v,2)),unit(t('dec.memory.5'),140,number)])+
      details([3,4,5,6],rows.map(([p,avg,peak])=>[p,number(avg,2),peak,(peak*4)+' B']))+strip('<b>137 × 4 B = 548 B.</b> '+copy(7));
  }
  if (key === 'cost') {
    const rows=[['S2',17,417.7,7.28,.459],['S3',42,367.8,6.42,.405],['S4-P',20,412.8,7.20,.454],['S4-T',40,366.7,6.41,.404]];
    return lead(2)+bar(rows.map(([p,,on,tx,rf])=>span(p,[on,tx,rf])),[unit(t('dec.cost.6'),450,v=>number(v,1)),unit(t('dec.cost.7'),8,v=>number(v,2)),unit(t('dec.cost.8'),.5,v=>number(v,3))])+
      details([4,5,6,7,8],rows.map(([p,done,on,tx,rf])=>[p,fraction(done),number(on,1),number(tx,2),number(rf,3)]))+strip(copy(3));
  }

  if (key === 'batterydecision') {
    const source = '<a href="https://oceanpowertechnologies.com/products/unmanned-surface-vehicles/wam-v-16/" target="_blank" rel="noopener noreferrer">' + copy('source') + '</a>';
    return '<div class="dec-pair">' + tile('450 min',copy(2),copy(3)) +
      tile('14 / 21 kWh',copy(4),copy(5)) + '</div>' + strip(copy(6)) + '<p class="dec-citations">' + source + '</p>';
  }
  if (key === 'allocation') {
    return '<div class="dec-pair">' + tile(copy(2),copy(3),copy(4)) +
      tile(copy(5),copy(6),copy(7) + ' <a href="https://www.roboticsproceedings.org/rss01/p45.pdf" target="_blank" rel="noopener noreferrer">Lagoudakis et al. (2005)</a>') + '</div>' +
      '<table class="dec-table"><caption>' + copy(8) + '</caption><thead><tr>' +
      [9,10,11,12].map(i=>'<th scope="col">'+copy(i)+'</th>').join('') +
      '</tr></thead><tbody><tr><th scope="row">A</th><td>600 m</td><td>100 m</td><td>700 m</td></tr>' +
      '<tr><th scope="row">B</th><td>200 m</td><td>180 m</td><td><strong>380 m</strong></td></tr></tbody></table>' +
      strip(copy(13));
  }
  if (key === 'closing') return '<div class="dec-pair dec-decisions">'+
    tile('S3',copy(2),copy(3))+tile('S4-T',copy(4),copy(5))+'</div>';
}

function decemberSlide(key) {
  const title='<h2 class="slide-h reveal">'+esc(t('dec.'+key+'.1'))+'</h2>';
  const exhibit = coastalExhibit(key);
  if (key === 'opening') return '<header class="dec-opening-head"><p class="slide-kicker">KTH · II2202</p>'+
    title+'</header>'+exhibit+'<p class="dec-opening-authors">Andrea Lo Iacono · Ettore Mugisha Cirillo</p>';
  return title+exhibit;
}

function finalTalkSlide(key) {
  const word = name => esc(t('talk.' + name));
  const heading = label => '<h2 class="slide-h">'+label+'</h2>';
  const item = (label, body) => '<li><b>'+label+'</b><span>'+body+'</span></li>';
  const note = name => '<p class="dec-take">'+word(name)+'</p>';
  const map = (slug, label) => '<figure><img src="./coastal-review/survey-'+slug+'.png" alt="'+label+'"><figcaption>'+label+'</figcaption></figure>';
  if (key === 'cover') {
    const event = SCHEDULE.find(e => e.deck === state.deck);
    return '<div class="slide-title-grid"><header><p class="slide-kicker">KTH · II2202 · '+esc(dayLabel(event.from,true))+
      '</p><h2 class="slide-hero">'+word('title')+'</h2><p class="slide-authors">Andrea Lo Iacono · Ettore Mugisha Cirillo</p></header>'+
      '<div class="talk-map">'+map('the-narrows','The Narrows · Boston Harbor')+'</div></div>';
  }
  if (key === 'surveys' || key === 'alerts') return heading(esc(t('dec.'+key+'.1')))+coastalExhibit(key);
  const title = heading(word(key+'.title'));
  if (key === 'problem') return title+'<div class="slide-split"><div>'+comparisonEvidence('coverage','after')+
    '<p class="slide-note">'+word('problem.context')+'</p></div><ul class="slide-list">'+[1,2,3].map(n =>
      item('RQ'+n,word('rq'+n))).join('')+'</ul></div>';
  if (key === 'background') {
    const papers = [
      ['allocation', 'Lagoudakis et al. (2005)', 'https://www.roboticsproceedings.org/rss01/p45.html'],
      ['signal', 'Parasuraman et al. (2023)', 'https://doi.org/10.1016/j.adhoc.2022.103014'],
    ];
    return title+'<div class="dec-pair">'+papers.map(([topic, author, url]) =>
      '<section class="dec-tile"><h3>'+word('background.'+topic)+'</h3><p>'+word('background.'+topic+'.finding')+
      '</p><p><a href="'+url+'" target="_blank" rel="noopener noreferrer">'+author+'</a></p></section>'
    ).join('')+'</div>'+note('background.question');
  }
  if (key === 'rules') return title+'<div class="dec-pair">'+[['S2','S3','S1'],['S4-P','S4-T','S5']].map(group =>
    '<ul class="slide-list">'+group.map(p => item(p,word('rule.'+p))).join('')+'</ul>').join('')+'</div>'+
    '<p class="slide-caption">'+word('rules.source')+'</p>';
  if (key === 'field') return title+'<div class="slide-split"><div class="dec-compare-maps">'+map('rainsford','Rainsford Island')+
    map('the-narrows','The Narrows')+'</div><table class="dec-table"><caption>'+word('field.radio')+'</caption><thead><tr>'+
    ['band','power','gain'].map(k=>'<th scope="col">'+word('field.'+k)+'</th>').join('')+'</tr></thead><tbody>'+
    [[2.412,18,5],[5.240,16,7]].map(([ghz,dbm,dbi])=>'<tr><td>'+ghz.toLocaleString(locale(),{minimumFractionDigits:3})+
    ' GHz</td><td>'+dbm+' dBm</td><td>'+dbi+' dBi</td></tr>').join('')+'</tbody></table></div>'+note('field.design')+
    '<p class="slide-caption">'+word('field.success')+'</p>';
  return title+'<div class="dec-pair">'+['conclusion','next'].map(k =>
    '<section class="dec-tile"><h3>'+word(k+'.label')+'</h3><p>'+word(k+'.body')+'</p></section>').join('')+'</div>';
}

function renderSlide() {
  renderDeckPicker();
  const empty = !deckSlides().length;
  const showSlides = !empty && (state.deck === "december" || state.deck === "tutor-final" || DECKS[state.deck] === finalTalk || Boolean(state.catalog));
  const notice = $("deck-empty");
  notice.hidden = showSlides;
  notice.textContent = t(empty ? "pres.empty" : "pres.waitForData");
  $("seminar-pdf").hidden = state.deck !== "seminar";
  $("deck-pdf").hidden = state.deck !== "tutor-final";
  for (const control of [$("fullscreen"), $("deck"), $("slide-dots").parentElement, $("view-presentation").querySelector(".footnote")]) {
    control.hidden = !showSlides;
  }
  if (!showSlides) return;
  const d = state.catalog, all = d?.runs || [], completed = (p) => all.filter((r) => r.policy === p && r.complete).length;
  const SLIDES = deckSlides(), deck = DECKS[state.deck];
  const key = SLIDES[state.slide], ext = state.ext;
  const clone = (id) => $(id)?.innerHTML || `<div class="empty small">${esc(t("pres.openView"))}</div>`;
  const body = {
    title: () => `<div class="slide-title-grid"><div class="reveal"><p class="slide-kicker">${esc(t("pres.s1.kicker"))}</p><h2 class="slide-hero">${t("pres.s1.title")}</h2><p class="slide-lead">${esc(t("pres.s1.lead"))}</p><p class="slide-authors">Andrea Lo Iacono · Ettore Mugisha Cirillo</p><p class="slide-note">${esc(t("pres.s1.note"))}</p></div><div class="digit-field slide-field" aria-hidden="true"><canvas id="slide-field"></canvas><span class="field-caption mono">${esc(t("field.caption"))}</span></div></div>${heroNumbers(studyFacts())}`,
    question: () => `<h2 class="slide-h reveal">${esc(t("pres.s2.title"))}</h2><div class="slide-facts reveal"><div><strong class="num">${roll("s2-boats", 2)}</strong><span>${esc(t("pres.s2.boats"))}</span></div><div><strong class="num">${roll("s2-cells", 240)}</strong><span>${esc(t("pres.s2.cells"))}</span></div><div><strong class="num">${roll("s2-ex", 10)} s</strong><span>${esc(t("pres.s2.exchange"))}</span></div><div><strong class="num">${roll("s2-dbm", 90, 0, "−")} dBm</strong><span>${esc(t("pres.s2.threshold"))}</span></div></div><div class="slide-cols reveal">${CORE.map((p) => `<div class="slide-policy" style="--c:${COLORS[p]}"><span class="mono">${p}</span><b>${esc(policyName(p))}</b><small>${esc(t(`policyLong.${p}`))}</small></div>`).join("")}</div>`,
    mechanism: () => `<h2 class="slide-h reveal">${esc(t("pres.s3.title"))}</h2><div class="slide-split reveal"><div><canvas id="slide-map" class="slide-map" aria-label="${esc(t("map.canvas"))}"></canvas><p class="slide-caption"><button id="slide-play" class="button primary small">${esc(state.playing ? t("pres.pauseMission") : t("pres.playMission"))}</button> <span class="mono">${esc(state.active)} · ${esc(t("kpi.seed"))} ${activeTrace()?.result.seed ?? "—"}</span></p></div><ul class="slide-list">${["S2", "S3", "S4-T"].map((p) => `<li style="--c:${COLORS[p]}"><b><i class="policy-swatch"></i>${p} · ${esc(policyName(p))}</b>${esc(t(`policyLong.${p}`))}</li>`).join("")}</ul></div>`,
    link: () => `<h2 class="slide-h reveal">${esc(t("pres.s4.title"))}</h2><div class="slide-chart reveal">${clone("signal-chart")}</div><p class="slide-lead reveal">${esc(t("pres.s4.lead"))}</p>`,
    outcome: () => `<h2 class="slide-h reveal">${esc(t("pres.s5.title"))}</h2><div class="slide-split reveal"><div id="slide-completion" class="slide-chart"></div><div><div class="slide-chart">${clone("contrast-chart")}</div><p class="slide-lead">${esc(t("pres.s5.lead", { s1: completed("S1"), s2: completed("S2"), s3: completed("S3"), t4: completed("S4-T"), p4: completed("S4-P") }))}</p></div></div>`,
    extension: () => ext ? `<h2 class="slide-h reveal">${esc(t("pres.s6.title"))}</h2><div class="slide-split reveal"><div class="slide-chart">${clone("ext-time-chart")}</div><div class="slide-chart">${clone("ext-pq-chart")}</div></div><p class="slide-lead reveal">${esc(t("pres.s6.lead"))}</p>` : `<h2 class="slide-h">${esc(t("pres.s6.title"))}</h2><div class="empty">${esc(t("pres.s6.loading"))}</div>`,
    reproduce: () => `<h2 class="slide-h reveal">${esc(t("pres.s7.title"))}</h2><div class="slide-facts reveal"><div><strong class="num">${roll("s7-runs", all.length)}</strong><span>${esc(t("pres.s7.runs"))}</span></div><div><strong class="num">${roll("s7-logs", d.verification.raw_runs_reconstructed)}</strong><span>${esc(t("pres.s7.logs"))}</span></div><div><strong class="num">${ext ? roll("s7-ext", ext.runs.length) : "—"}</strong><span>${esc(t("pres.s7.ext"))}</span></div></div><ul class="slide-list reveal"><li><b>${esc(t("pres.s7.freeze"))}</b>${esc(t("pres.s7.freezeText"))}</li><li><b>${esc(t("pres.s7.bundle"))}</b>${esc(t("pres.s7.bundleText"))}</li><li><b>${esc(t("pres.s7.again"))}</b><code>python -m usv_sim.workflow --preset full --workers 4</code></li></ul>`,
  }[key];
  $("slide-number").textContent = `${String(state.slide + 1).padStart(2, "0")} / ${String(SLIDES.length).padStart(2, "0")}`;
  $("deck-section").textContent = t(`${deck.section}${key}`);
  $("deck-progress").style.width = `${(100 * (state.slide + 1)) / SLIDES.length}%`;
  const slidesForDeck = {
    "tutor-final": () => FinalTalk.render(key, SCHEDULE.find((e) => e.deck === state.deck)),
    rehearsal: () => finalTalkSlide(key),
    "final-seminar": () => finalTalkSlide(key),
    december: () => decemberSlide(key),
    seminar: () => seminarSlide(key, completed),
    final: () => body(),
    checkpoint: () => checkpointSlide(key, completed),
  };
  const finalDeck = state.deck === "tutor-final";
  $("deck").classList.toggle("ft-deck", finalDeck);
  $("slide-content").classList.toggle("ft-full", finalDeck && (key === "cover" || key === "questions"));
  $("slide-content").innerHTML = slidesForDeck[state.deck]();
  if (finalDeck) FinalTalk.mount($("slide-content"), key);
  $("slide-content").querySelectorAll("[data-seminar-chart]").forEach(loadSeminarFigure);
  $("slide-content").querySelectorAll("[data-seminar-mission]").forEach(loadSeminarMission);
  $("slide-content").querySelectorAll(".reveal").forEach((e, i) => e.style.setProperty("--i", i));
  rollNumbers($("slide-content"), { from: 0 });
  $("slide-dots").innerHTML = SLIDES.map((s, i) => `<button class="${i === state.slide ? "active" : ""}" data-slide="${i}" aria-label="${esc(t("pres.goto", { n: i + 1, name: t(`${deck.section}${s}`) }))}" aria-current="${i === state.slide}"></button>`).join("");
  $("previous-slide").disabled = state.slide === 0;
  $("next-slide").disabled = state.slide === SLIDES.length - 1;
  if (key === "title") startField($("slide-field"));
  if (key === "title" && state.deck === "seminar") startField($("slide-content").querySelector("[data-seminar-boat]"));
  if (key === "mechanism") drawAll();
  if (key === "outcome" || key === "results") barChart("slide-completion", CORE.map((p) => ({ name: p, value: completed(p) })), { title: t("pres.s5.chart"), unit: t("chart.completedOf", { n: 180 }), max: 200, ticks: [0, 60, 120, 180] });
  if (state.deck === "checkpoint" && SIM_SLIDES.has(key)) { ensureDemo(); drawAll(); renderWarningLive(); updateSlideLive(); }
  if (key === "extension" && !ext) loadExtension().then(() => state.view === "presentation" && deckSlides()[state.slide] === "extension" && renderSlide());
  if (key === "recovery" && !ext) loadExtension().then(() => {
    if (state.ext && state.view === "presentation" && deckSlides()[state.slide] === "recovery") renderSlide();
  });
}

async function prepareSeminarPrint() {
  await loadExtension();
  if (!state.catalog || !state.ext) throw Error("The seminar evidence is unavailable.");
  const completed = (policy) => state.catalog.runs.filter((r) => r.policy === policy && r.complete).length;
  const main = DECKS.seminar.slides;
  const page = (key, number, figureKey) => `<section class="deck seminar-sheet"><div class="deck-head"><span class="wordmark">USV·PAC</span><span class="deck-section">${esc(t(`seminar.section.${key}`))}</span><span class="deck-count mono">${number}</span></div><div class="deck-body">${seminarSlide(key, completed, figureKey)}</div></section>`;
  const printable = $("seminar-print");
  const supplements = ["window", "theory", "blackout"];
  printable.innerHTML = main.map((key, i) => page(key, `${String(i + 1).padStart(2, "0")} / 09`, "outcomes")).join("")
    + supplements.map((key, i) => page("evidence", `A${i + 1}`, key)).join("");
  await document.fonts.ready;
  startField(printable.querySelector("[data-seminar-boat]"), { snapshot: true });
  const loaded = await Promise.all([
    ...[...printable.querySelectorAll("[data-seminar-chart]")].map(loadSeminarFigure),
    ...[...printable.querySelectorAll("[data-seminar-mission]")].map(loadSeminarMission),
  ]);
  if (!loaded.every(Boolean)) throw Error("At least one report figure failed to load.");
  document.documentElement.dataset.seminarPrint = "ready";
}
function presentationFocus(on) {
  state.presentationFocus = on;
  document.body.classList.toggle("presentation-focus", on);
  $("exit-presentation").hidden = !on;
  drawAll();
}
function exitPresentationFocus() {
  presentationFocus(false);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

/* ---------- language & motion ---------- */
function setLang(lang) {
  I18N.set(lang);
  store.set("lang", lang);
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  I18N.apply(document);
  if (lastSample) drawLiveSample(lastSample);
  fillPolicySelect();
  setSetup(request());
  setPlaying(state.playing);
  renderConnections();
  if (state.catalog) { renderEvidence(); refreshJobs().catch(() => {}); }
  $("ext-run-policy").innerHTML = "";
  if (state.ext) renderExtension();
  if (activeTrace()) { $("boat-states").dataset.key = ""; $("forecast-chart").dataset.key = ""; afterLoad(); }
  if (state.view === "guide") renderGuide();
  if (coastalView(state.view)) CoastalView.open();
  if (CoastalView.isReport(state.view)) CoastalView.openReport(state.view);
  if (state.view === "presentation") renderSlide();
  if (state.tour) showTourStep();
  document.title = `${t(`nav.${state.view}`)} · USV·PAC`;
}
function setMotion(paused) {
  state.motionPaused = paused;
  store.set("motion", paused ? "paused" : "on");
  document.body.classList.toggle("motion-paused", paused);
  $("motion-toggle").setAttribute("aria-pressed", String(paused));
  $("motion-toggle").setAttribute("aria-label", paused ? t("motion.resume") : t("motion.pause"));
  $("motion-toggle").title = paused ? t("motion.resume") : t("motion.pause");
}
function syncFields() {
  if (state.view === "guide") startField($("guide-field"));
  if (state.view === "presentation") startField($("slide-field"));
}

/* ---------- events ---------- */
document.addEventListener("click", async (event) => {
  const scenario = event.target.closest('[data-survey-scenario]');
  if (scenario) {
    const root = scenario.closest('.dec-overview');
    for (const button of root.querySelectorAll('[data-survey-scenario]'))
      button.setAttribute('aria-pressed', String(button === scenario));
    root.querySelector('tbody').innerHTML = surveyOverviewRows(Number(scenario.dataset.surveyScenario));
    return;
  }
  const groupButton = event.target.closest('[data-feedback-group]');
  if (groupButton) {
    selectFeedback(groupButton.closest('.dec-meeting'), groupButton.dataset.feedbackGroup);
    return;
  }
  const comparison = event.target.closest("[data-compare-topic]");
  if (comparison) { chooseComparison(comparison.dataset.compareTopic); return; }
  const nav = event.target.closest("button[data-view], a[data-view]");
  if (nav && !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) {
    event.preventDefault();
    if (nav.dataset.view !== state.view) history.pushState(null, "", nav.getAttribute("href") || "#"+nav.dataset.view);
    view(nav.dataset.view);
  }
  const lang = event.target.closest("[data-lang]");
  if (lang) setLang(lang.dataset.lang);
  const slow = event.target.closest("[data-slow]");
  if (slow) { setSetup({ ...request(), slowdown: slow.dataset.slow === "true" }); setupChanged(); }
  const card = event.target.closest(".compare-card");
  if (card) { $("policy").value = card.dataset.policy; await loadSelected(); }
  const session = event.target.closest("[data-session]");
  if (session) inspectEvent(session);
  const chart = event.target.closest(".chart-export");
  if (chart) exportChart(chart.dataset.chart);
  const action = event.target.closest("[data-action]");
  if (action) await submit(action.dataset.action);
  const job = event.target.closest("[data-job]");
  if (job) inspectJob(job.dataset.job).catch((e) => toast(e.message, true));
  const open = event.target.closest("[data-open-job]");
  if (open) { await openCompleted(open.dataset.openJob); view("map"); }
  const replay = event.target.closest("[data-replay]");
  if (replay) {
    const parts = replay.dataset.replay.split("-");
    state.dataset = replay.dataset.dataset || "core";
    fillPolicySelect();
    setSetup({ seed: +parts[0], slowdown: parts[1] === "1", length: +parts[2], exponent: 2, timeout: 7200 });
    $("policy").value = parts.slice(3).join("-");
    state.traces = {};
    await loadSelected(true);
    view("map");
  }
  const deckChoice = event.target.closest("[data-deck]");
  if (deckChoice) chooseDeck(deckChoice.dataset.deck);
  const seminarFigureChoice = event.target.closest("[data-seminar-figure]");
  if (seminarFigureChoice && Object.hasOwn(SEMINAR_FIGURES, seminarFigureChoice.dataset.seminarFigure)) {
    state.seminarFigure = seminarFigureChoice.dataset.seminarFigure;
    renderSlide();
    document.querySelector(`[data-seminar-figure="${state.seminarFigure}"]`)?.focus();
  }
  const slide = event.target.closest("[data-slide]");
  if (slide) { state.slide = +slide.dataset.slide; renderSlide(); }
  if (event.target.closest("#slide-play")) { if (!state.playing && state.t >= +$("timeline").max) state.t = 0; setPlaying(!state.playing); }
  if (event.target.closest("#slide-restart")) { setPlaying(false); setTime(0); }
  const speed = event.target.closest("[data-slide-speed]");
  if (speed) { $("speed").value = speed.dataset.slideSpeed; document.querySelectorAll("[data-slide-speed]").forEach((b) => { const on = b === speed; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); }); }
  const slidePolicy = event.target.closest("[data-slide-policy]");
  if (slidePolicy && state.traces[slidePolicy.dataset.slidePolicy]) { state.active = slidePolicy.dataset.slidePolicy; $("policy").value = state.active; afterLoad(); }
  const tourStart = event.target.closest("[data-tour-start]");
  if (tourStart) startTour(tourStart.dataset.tourStart, +tourStart.dataset.tourIndex || 0);
});
document.addEventListener("keydown", (event) => {
  if (state.tour) {
    if (event.key === "Escape") endTour();
    else if (event.key === "ArrowRight") tourMove(1);
    else if (event.key === "ArrowLeft") tourMove(-1);
    else if (event.key === "Tab") {
      const focusable = [...$("tour-card").querySelectorAll("button:not([disabled])")];
      const index = focusable.indexOf(document.activeElement);
      event.preventDefault();
      focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
    }
    return;
  }
  if (event.key === "Escape" && document.body.classList.contains("menu-open")) closeMenu();
  if (["INPUT", "SELECT", "TEXTAREA"].includes(event.target.tagName)) return;
  if (event.key === "Enter") {
    const row = event.target.closest("[data-session]");
    if (row) inspectEvent(row);
    const job = event.target.closest("[data-job]");
    if (job) inspectJob(job.dataset.job).catch((e) => toast(e.message, true));
  }
  if (event.key === "Escape" && state.presentationFocus) exitPresentationFocus();
  if (state.view === "presentation" && deckSlides().length && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
    const dir = event.key === "ArrowRight" ? 1 : -1;
    if (state.deck === "tutor-final" && FinalTalk.stepPolicy($("slide-content"), dir)) return;
    state.slide = Math.min(deckSlides().length - 1, Math.max(0, state.slide + dir));
    renderSlide();
    if (dir < 0 && state.deck === "tutor-final") FinalTalk.lastPolicy($("slide-content"));
  }
});
function setupChanged() {
  // A run bundle holds one scenario only; other settings come from the retained studies.
  if (!["core", "extension"].includes(state.dataset)) { state.dataset = "core"; fillPolicySelect(); }
  setPlaying(false);
  if (+$("exponent").value === 2 && +$("timeout").value === 7200) loadSelected(true);
  else toast(t("toast.exploratory"));
}
$("policy").addEventListener("change", () => loadSelected());
for (const id of ["seed", "length", "exponent", "timeout"]) $(id).addEventListener("change", setupChanged);
for (const id of ["show-trails", "show-queues", "show-redundant", "knowledge"]) $(id).addEventListener("change", drawAll);
$("timeline").addEventListener("input", () => { setPlaying(false); setTime(+$("timeline").value); });
$("play").addEventListener("click", () => { if (state.t >= +$("timeline").max) state.t = 0; setPlaying(!state.playing); });
$("restart").addEventListener("click", () => { setPlaying(false); setTime(0); });
$("jump-slowdown").addEventListener("click", () => { const tr = activeTrace(); if (tr) { setPlaying(false); setTime(tr.scenario.onset_s); } });
$("jump-end").addEventListener("click", () => { const tr = activeTrace(); if (tr) { setPlaying(false); setTime(tr.result.stop_s); } });
$("load-comparison").addEventListener("click", () => loadComparison());
$("run-form").addEventListener("submit", (event) => { event.preventDefault(); submit("run"); });
$("run-one").addEventListener("click", () => submit("run", true));
$("event-filter").addEventListener("change", renderEvents);
$("event-search").addEventListener("change", () => {
  const target = +$("event-search").value;
  const rows = [...document.querySelectorAll("#events-body tr")];
  const trace = activeTrace();
  if (!rows.length || !trace) return;
  const best = rows.reduce((a, b) => (Math.abs(trace.sessions.find((s) => s.k === +b.dataset.session).t - target) < Math.abs(trace.sessions.find((s) => s.k === +a.dataset.session).t - target) ? b : a));
  best.scrollIntoView({ block: "center" }); best.focus(); inspectEvent(best);
});
for (const id of ["study-slow", "study-length"]) $(id).addEventListener("change", renderEvidence);
for (const id of ["ext-slow", "ext-length"]) $(id).addEventListener("change", renderExtension);
$("ext-split").addEventListener("change", renderPredictors);
$("ext-profile").addEventListener("change", renderHardware);
$("ext-run-policy").addEventListener("change", () => renderExtension());
$("outcome-filter").addEventListener("change", renderRuns);
$("snapshot").addEventListener("click", saveMap);
document.addEventListener("input", (event) => {
  if (event.target.id === "margin-slider") { state.margin = +event.target.value; renderWarningLive(); }
});
$("previous-slide").addEventListener("click", () => { state.slide = Math.max(0, state.slide - 1); renderSlide(); });
$("next-slide").addEventListener("click", () => { state.slide = Math.min(deckSlides().length - 1, state.slide + 1); renderSlide(); });
$("fullscreen").addEventListener("click", () => {
  presentationFocus(true);
  // Embedded browsers may deny native fullscreen; the focused layout still works.
  $("deck").requestFullscreen?.().catch(() => {});
});
$("exit-presentation").addEventListener("click", exitPresentationFocus);
// Batch export hook used by export_final_deck_pdf.py.
async function prepareDeckPrint() {
  const root = document.documentElement;
  root.dataset.deckPrint = "preparing";
  await FinalTalk.printSheets($("deck-print"), SCHEDULE.find((e) => e.deck === "tutor-final"));
  await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 700));
  root.dataset.deckPrint = "ready";
}
$("deck-pdf").addEventListener("click", async ({ currentTarget: button }) => {
  const lang = document.documentElement.lang === "it" ? "it" : "en";
  const container = $("deck-print");
  button.disabled = true;
  button.textContent = "PDF…";
  try {
    document.documentElement.dataset.deckPrint = "preparing";
    const event = SCHEDULE.find((e) => e.deck === "tutor-final");
    const pdf = await FinalTalk.downloadPdf(container, event, (i, n) => { button.textContent = `PDF · ${i}/${n}`; });
    const href = URL.createObjectURL(pdf);
    const link = Object.assign(document.createElement("a"), { href, download: `II2202-final-presentation-${lang}.pdf` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  } catch (error) {
    console.error("Final presentation export failed", error);
    toast(lang === "it" ? "Impossibile creare il PDF. Ricarica la pagina e riprova." : "PDF export failed. Reload the page and try again.", true);
  } finally {
    delete document.documentElement.dataset.deckPrint;
    container.replaceChildren();
    button.textContent = I18N.t("pres.pdf");
    button.disabled = false;
  }
});
// ?print=tutor-final lays the sheets out on load, for a headless browser's print-to-PDF.
if (new URLSearchParams(location.search).get("print") === "tutor-final") {
  // Export hook for scripts/export_final_deck_pdf: ?print=tutor-final&sheet=N pins one sheet to the
  // top-left corner of the window so a 1152 × 648 screenshot captures exactly that slide.
  const sheet = Number(new URLSearchParams(location.search).get("sheet"));
  prepareDeckPrint().then(() => {
    if (!sheet) return;
    document.querySelectorAll("#deck-print .ft-sheet").forEach((el, i) => { el.style.display = i === sheet - 1 ? "" : "none"; });
    Object.assign($("deck-print").style, { position: "fixed", left: "0", top: "0", zIndex: "99999", background: "#fff" });
  }).catch((e) => console.error(e));
}
addEventListener("afterprint", () => {
  if (!document.documentElement.dataset.deckPrint) return;
  delete document.documentElement.dataset.deckPrint;
  $("deck-print").innerHTML = "";
});
document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement) state.nativeFullscreen = true;
  else if (state.nativeFullscreen) { state.nativeFullscreen = false; presentationFocus(false); }
});
$("refresh-jobs").addEventListener("click", () => refreshJobs().catch((e) => toast(e.message, true)));
$("menu-button").addEventListener("click", () => {
  const open = !document.body.classList.contains("menu-open");
  document.body.classList.toggle("menu-open", open);
  $("menu-button").setAttribute("aria-expanded", String(open));
  $("scrim").hidden = !open;
});
$("scrim").addEventListener("click", closeMenu);
$("motion-toggle").addEventListener("click", () => setMotion(!state.motionPaused));
$("tour-button").addEventListener("click", () => startTour("full"));
$("start-tour").addEventListener("click", () => startTour("full"));
$("start-first-run").addEventListener("click", () => startTour("first"));
$("tour-next").addEventListener("click", () => tourMove(1));
$("tour-prev").addEventListener("click", () => tourMove(-1));
$("tour-close").addEventListener("click", endTour);
window.addEventListener("hashchange", () => { const name = locationView(); if (name !== state.view) view(name); });
let resizeTimer;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { renderMissionCharts(); if (state.catalog) renderEvidence(); if (state.ext) renderExtension(); drawAll(); if (state.tour) placeTour(document.querySelector(tourSteps(state.tour.kind)[state.tour.index].sel)); }, 80); });
window.addEventListener("scroll", () => { if (state.tour) placeTour(document.querySelector(tourSteps(state.tour.kind)[state.tour.index].sel)); }, { passive: true });

let initialized = false, gatewayOnline = null, lastSample = null;
let relayConnected = null, engineConnected = null, standalone = false;
function renderConnections() {
  CoastalView.setEngine(Boolean(engineConnected), Boolean(state.catalog?.coastal_jobs && (!transport.static || transport.online)), state.catalog ? state.catalog.coastal_all75 ?? null : undefined);
  for (const [service, connected] of [["engine", engineConnected], ["relay", relayConnected]]) {
    const card = $(service + "-card");
    const status = connected == null ? "check" : connected ? "on" : "off";
    card.dataset.status = status;
    card.textContent = t(`conn.${service}`);
    const label = card.textContent + " · " + t(`conn.${status}`);
    card.title = label;
    card.setAttribute("aria-label", label);
  }
}
let gatewaySession = null;
let connectionGeneration = 0;

function drawLiveSample(sample) {
  const canvas = $("live-grid"), ctx = canvas.getContext("2d");
  const [width, height] = sample.grid;
  const dx = canvas.width / width, dy = canvas.height / height;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = token("muted");
  for (const cell of sample.visited) {
    ctx.fillRect((cell % width) * dx, (height - 1 - Math.floor(cell / width)) * dy, dx - 1, dy - 1);
  }
  sample.xy.forEach(([x, y], i) => {
    ctx.fillStyle = BOAT[i];
    ctx.beginPath();
    ctx.arc(x / sample.cell_m * dx, canvas.height - y / sample.cell_m * dy, 5, 0, 2 * Math.PI);
    ctx.fill();
  });
  $("live-reading").textContent = t("live.reading", {policy: sample.policy, seed: sample.seed,
    time: clock(sample.t), cells: sample.visited.length, signal: fmt(sample.signal, 1),
    link: t(sample.radio ? "live.radioUp" : "live.radioDown")});
  $("live-sample").hidden = false;
}

async function connectDashboard(generation) {
  try {
    const catalog = await api("/api/catalog");
    if (generation !== connectionGeneration) return;
    state.catalog = catalog;
    if (state.view === "presentation") renderSlide();
    if (standalone) engineConnected = true;
    renderConnections();
    fillPolicySelect();
    renderEvidence();
    await refreshJobs();
    if (!initialized) {
      view(locationView());
      await loadSelected(true);
      if (generation !== connectionGeneration) return;
      initialized = true;
      requestAnimationFrame(animate);
      setInterval(() => {
        if (!document.hidden && state.catalog && (!transport.static || transport.online)) {
          refreshJobs().then(() => { if (standalone) { engineConnected = true; renderConnections(); } })
            .catch(() => { if (standalone) { engineConnected = false; renderConnections(); } });
        }
      }, 2500);
    }
    if (state.catalog.extension_available) loadExtension();
  } catch (error) {
    if (generation !== connectionGeneration) return;
    if (standalone) { engineConnected = false; renderConnections(); }
    toast(error.message, true);
    if (gatewayOnline) setTimeout(() => {
      if (generation === connectionGeneration) connectDashboard(generation);
    }, 3000);
  }
}

function gatewayState(online) {
  engineConnected = online;
  renderConnections();
  if (online === gatewayOnline) return;
  gatewayOnline = online;
  transport.setOnline(online);
  ++connectionGeneration;
  if (online) {
    connectDashboard(connectionGeneration);
  } else {
    state.catalog = null;
    state.ext = null;
    state.jobs = [];
    state.currentJob = state.selectedJob = null;
    $("run-progress").hidden = true;
    lastSample = null;
    $("live-sample").hidden = true;

    fillPolicySelect();
    if (transport.static) {
      state.dataset = "core";
      state.traces = {};
      state.demoTried = false;
      ++state.generation;
      connectDashboard(connectionGeneration).then(() => {
        loadSelected(true);
        if (state.view === "presentation") renderSlide();
      });
    }
  }
}

let liveSocket = null, liveEpoch = 0;
async function watchGateway(epoch = liveEpoch, delay = 2000) {
  let address;
  try { address = await transport.liveUrl(); }
  catch (error) {
    if (epoch !== liveEpoch) return;
    relayConnected = false;
    gatewayState(false);
    $("remote-status").textContent = error.message;
    if (!error.stopRetry) setTimeout(() => {
      if (epoch === liveEpoch) watchGateway(epoch, Math.min(delay * 2, 30000));
    }, delay);
    return;
  }
  if (epoch !== liveEpoch) return;
  const socket = new WebSocket(address);
  liveSocket = socket;
  socket.onopen = () => {
    if (epoch !== liveEpoch) return;
    relayConnected = true;
    renderConnections();
  };
  socket.onmessage = (message) => {
    if (epoch !== liveEpoch) return;
    const update = JSON.parse(message.data);
    if (update.online && gatewaySession !== update.session) {
      gatewayOnline = false;
      gatewaySession = update.session;
      state.ext = null;
      state.currentJob = state.selectedJob = null;
      handledJobs.clear();
    }
    gatewayState(update.online);
    if (transport.static) $("remote-status").textContent = t(update.online ? "engine.connected" : "remote.waiting");
    if (update.sample) {
      lastSample = update.sample;
      drawLiveSample(lastSample);
    }
  };
  socket.onclose = () => {
    if (epoch !== liveEpoch) return;
    relayConnected = false;
    gatewayState(false);
    if (transport.static) $("remote-status").textContent = t("remote.connecting");
    setTimeout(() => {
      if (epoch === liveEpoch) watchGateway(epoch, Math.min(delay * 2, 30000));
    }, delay);
  };
}

window.addEventListener("lab-connect", () => {
  ++liveEpoch;
  liveSocket?.close();
  relayConnected = false;
  gatewayState(false);
  $("remote-status").textContent = t("remote.connecting");
  watchGateway();
});
window.addEventListener("lab-disconnect", () => {
  ++liveEpoch;
  liveSocket?.close();
  relayConnected = false;
  gatewayState(false);
  $("remote-status").textContent = t("remote.hint");
});

async function init() {
  const saved = new URLSearchParams(location.search).get("lang") || store.get("lang");
  setLang(saved ||((navigator.language || "en").toLowerCase().startsWith("it") ? "it" : "en"));
  setMotion(store.get("motion") === "paused");
  // A deck link opens that deck; otherwise use the next scheduled presentation.
  const deck = new URLSearchParams(location.search).get("deck");
  state.deck = Object.hasOwn(DECKS, deck) ? deck : defaultDeck();
  transport.init();
  view(locationView());
  try {
    if (transport.static) {
      if (!transport.remote) { relayConnected = engineConnected = false; renderConnections(); }
      await connectDashboard(connectionGeneration);
    } else {
      const health = await api("/health").catch(() => ({}));
      relayConnected = health.service === "usv-web";
      standalone = health.service === "usv-standalone";
      engineConnected = Boolean(health.engine_connected);
      renderConnections();
      if (relayConnected) watchGateway();
      else await connectDashboard(connectionGeneration);
    }
    if (deck === "seminar" && new URLSearchParams(location.search).get("print") === "1") await prepareSeminarPrint();
  } catch (error) {
    if (standalone) { engineConnected = false; renderConnections(); }
    toast(error.message, true);
  }
  // Load published data first; relay startup must never delay the offline site.
  if (transport.publicAccess && transport.remote) watchGateway();
}
init();
