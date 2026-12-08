"use strict";

const CoastalView = (() => {
  const el = (name) => document.getElementById("coastal-" + name);
  const tr = (key, vars) => I18N.t("coastal." + key, vars);
  const policies = ["S1", "S2", "S3", "S4-P", "S4-T", "S5"];
  let payload, loading, run, timer, lastJob, customReplay;
  let engineReady = false, engineOnline = false, submitting = false, fetching = false, jobs = [], fault = "";
  let campaignInputs = null, campaignFault = "", acceptsDates = false;
  let caseList = [], selectionVersion = 0, sampledDistance, replayDay, replayLabel;
  const radioView = () => document.body.dataset.view === "coastal-radio";
  const separation = f => Math.hypot(f[1]-f[3], f[2]-f[4]);
  const reportCharts = [
    ["successRate", "%", r => r.full == null ? 0 : 100],
    ["restrictedTime", "min", r => (r.full ?? r.limit) / 60],
    ["repeatRate", "", r => r.repeats], ["orderTraffic", "kB", r => r.orders],
    ["macTraffic", "kB", r => r.mac], ["boatWait", "min", r => r.idle], ["hostCpu", "s", r => r.cpu],
    ["coverageEnd", "%", r => r.coverage], ["distance", "km", r => r.travel],
    ["offlineIdle", "min", r => r.no_pass_offline / 60]
  ];
  let campaignReport = null, reportError = "", reportVersion = 0;
  const archivedCampaign = "20261202T213759-2bb38233";
  let reviewLoading, reviewLanguage;
  function drawExhibits() {
    const list = el("exhibit-list");
    if (list.dataset.language === I18N.lang) return;
    const expanded = new Set(Array.from(list.querySelectorAll("details[open]"), d => d.dataset.key));
    const panels = [];
    for (const key of presentationPanels) {
      const content = coastalExhibit(key);
      if (!content) continue;
      const title = I18N.t("dec." + key + ".1");
      const panel = document.createElement("details");
      panel.dataset.key = key;
      panel.open = expanded.has(key);
      const summary = document.createElement("summary");
      summary.textContent = title;
      const figure = document.createElement("div");
      figure.className = "coastal-exhibit-content";
      figure.innerHTML = content;
      const links = document.createElement("div");
      links.className = "coastal-exhibit-downloads";
      const download = (label, action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button secondary small";
        button.textContent = label;
        button.setAttribute("aria-label", I18N.t("export.paper") + " · " + title + " (" + label + ")");
        button.addEventListener("click", action);
        links.append(button);
      };
      const table = figure.querySelector("table");
      if (table) download("CSV", () => {
        const selectedTable = figure.querySelector('[data-meeting-panel]:not([hidden]) table') || table;
        const lines = Array.from(selectedTable.rows, row => Array.from(row.cells, cell =>
          '"' + cell.textContent.trim().replaceAll('"','""') + '"').join(","));
        const scenario = figure.querySelector('[data-survey-scenario][aria-pressed="true"]')?.textContent;
        const topic = selectedTable.closest('[data-meeting-panel]')?.dataset.meetingPanel;
        const filename = [key, scenario, topic, I18N.lang].filter(Boolean).join("-");
        downloadBlob("\uFEFF" + lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8", filename + ".csv");
      });
      for (const svg of figure.querySelectorAll("svg")) {
        const chartName = svg.dataset.exportName;
        const action = () => downloadBlob(new XMLSerializer().serializeToString(svg),
          "image/svg+xml", [key, chartName, I18N.lang].filter(Boolean).join("-") + ".svg");
        if (chartName) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "button secondary small";
          button.textContent = "SVG";
          button.setAttribute("aria-label", I18N.t("export.paper") + " · " + svg.dataset.exportLabel);
          button.addEventListener("click", action);
          svg.closest("figure").append(button);
        } else download("SVG", action);
      }
      const images = figure.querySelectorAll("img");
      for (const img of images) {
        const link = document.createElement("a");
        link.className = "button secondary small";
        link.href = img.src;
        link.download = img.src.split("/").pop();
        const caption = img.dataset.downloadLabel || img.closest("figure")?.querySelector("figcaption")?.textContent;
        link.textContent = images.length > 1 ? caption + " · PNG" : "PNG";
        link.setAttribute("aria-label", I18N.t("export.paper") + " · " + (caption || title));
        links.append(link);
      }
      panel.append(summary, figure, links);
      panels.push(panel);
    }
    list.replaceChildren(...panels);
    list.dataset.language = I18N.lang;
  }
  async function reviewFile(name) {
    const response = await fetch("./coastal-review/" + name);
    if (!response.ok) throw Error(response.status);
    return response.json();
  }
  async function drawReview() {
    const section = el("review-sections");
    try {
      reviewLoading ??= reviewFile("review.json");
      const groups = await reviewLoading;
      const lang = I18N.lang;
      if (reviewLanguage === lang) return;
      const i = lang === "it" ? 1 : 0;
      const expanded = new Set(Array.from(section.querySelectorAll("details[open]"), d => d.dataset.key));
      const blocks = groups.map(group => {
        const details = document.createElement("details");
        details.dataset.key = group.key;
        details.open = expanded.has(group.key);
        const summary = document.createElement("summary");
        summary.textContent = group.title[i];
        const note = document.createElement("p");
        note.textContent = group.note[i];
        details.append(summary, note);
        for (const fig of group.figures) {
          const figure = document.createElement("figure");
          const caption = document.createElement("figcaption");
          const link = document.createElement("a");
          link.href = "./coastal-review/" + fig.key + "-" + lang + ".png";
          link.download = link.href.split("/").pop();
          link.className = "button secondary small";
          link.setAttribute("aria-label", I18N.t("export.paper") + " · " + fig.title[i]);
          link.textContent = "↓ PNG";
          caption.append(fig.title[i], link);
          const img = document.createElement("img");
          img.alt = fig.title[i]; img.loading = "lazy"; img.src = link.href;
          figure.append(caption,img); details.append(figure);
        }
        const wrapper = document.createElement("div");
        wrapper.className = "coastal-table";
        const table = document.createElement("table");
        const head = table.createTHead().insertRow();
        for (const key of group.headers) {
          const cell = document.createElement("th");
          cell.scope = "col"; cell.textContent = key.split("|")[i] || key.split("|")[0]; head.append(cell);
        }
        const body = table.createTBody();
        for (const row of group.rows) {
          body.append(tableRow(row.map(v => v == null ? "—" : typeof v === "number" ?
            v.toLocaleString(lang,{maximumFractionDigits:3}) : v)));
        }
        wrapper.append(table); details.append(wrapper);
        return details;
      });
      section.replaceChildren(...blocks);
      reviewLanguage = lang;
    } catch {
      reviewLoading = null;
      section.textContent = tr("noReport");
    }
  }
  const mean = values => values.reduce((a,b) => a+b, 0) / values.length;
  function reportFigure(container, key, title) {
    const id = "coastal-report-"+key;
    const card = document.createElement("article");
    card.className = "card chart-card";
    card.innerHTML = '<header class="card-head"><h2></h2><button class="icon-button chart-export" type="button"><svg aria-hidden="true"><use href="#i-download"/></svg></button></header><div class="chart"></div>';
    card.querySelector("h2").textContent = title;
    const button = card.querySelector("button");
    button.dataset.chart = id;
    button.setAttribute("aria-label", I18N.t("export.paper")+" · "+title);
    card.querySelector(".chart").id = id;
    el(container).append(card);
    return id;
  }
  function reportPlot(id,title,xmax,ymax,xLabel,yLabel,series,mode) {
    const left=64,right=494,top=32,bottom=186;
    const x=v=>left+(right-left)*v/xmax, y=v=>bottom-(bottom-top)*v/ymax;
    const number=v=>v.toLocaleString(I18N.lang,{maximumFractionDigits:1});
    let svg=text(left,16,yLabel,"axis");
    for (let i=0;i<=4;i++) {
      const frac=i/4;
      svg+=`<path class="grid" d="M${left} ${y(frac*ymax)}H${right}"/>`;
      svg+=text(left-6,y(frac*ymax)+4,number(frac*ymax),"axis","end");
      svg+=text(x(frac*xmax),bottom+16,number(frac*xmax),"axis","middle");
    }
    svg+=text((right+left)/2,bottom+36,xLabel,"axis","middle");
    series.forEach(({name,points},i)=>{
      const color=COLORS[name] || ["#146bc3","#a6480c"][i%2];
      if (mode==="step" && points.length) {
        const path=points.map(([a,b],n)=>n ? `H${x(a)}V${y(b)}` : `M${x(a)} ${y(b)}`).join("");
        svg+=`<path d="${path}" fill="none" stroke="${color}" stroke-width="2.2"><title>${esc(name)}</title></path>`;
      } else for (const [a,b,date] of points) {
        svg+=`<circle cx="${x(a)}" cy="${y(b)}" r="3.6" fill="${color}" opacity=".72"><title>${esc(name+" · "+date+" · "+number(a)+" kB · "+number(b)+" min")}</title></circle>`;
      }
      const lx=left+(i%6)*71;
      svg+=`<circle cx="${lx}" cy="242" r="3.5" fill="${color}"/>`+text(lx+6,246,name,"leg");
    });
    document.getElementById(id).innerHTML=chartShell(title,svg,258);
  }
  function pairedRadioFigure(records, site, source) {
    const rows = policies.slice(1).map(policy => {
      const byDay = new Map(records.filter(r => r.site === site && r.policy === policy && r.profile === "2.4").map(r => [r.date, r]));
      const paired = records.filter(r=>r.site === site && r.policy === policy && r.profile === "5" && byDay.has(r.date));
      return {policy, values:paired.map(r => {
        const other = byDay.get(r.date);
        return {day:r.date, minutes:((r.full ?? r.limit) - (other.full ?? other.limit)) / 60};
      })};
    });
    if (rows.some(row => !row.values.length)) return;
    const id = reportFigure("report-charts","radioPairs",tr("radioPairs"));
    const left=65, right=497, top=38, height=28;
    const limit=Math.max(1,...rows.flatMap(row=>row.values.map(d=>Math.abs(d.minutes))));
    const x=v => left+(right-left)*(1+v/limit)/2;
    const fmt=v=>v.toLocaleString(I18N.lang,{maximumFractionDigits:1});
    let svg=text(left,18,tr("radioDelta"),"axis");
    svg+=`<path class="grid" d="M${x(0)} ${top-12}v${rows.length*height}" stroke-dasharray="3 3"/>`;
    rows.forEach(({policy,values},i)=>{
      const y=top+i*height;
      svg+=text(left-8,y+4,policy,"axis","end");
      for (const [k,d] of values.entries()) {
        const yy=y+((k%5)-2)*2;
        svg+=`<circle cx="${x(d.minutes)}" cy="${yy}" r="2.6" fill="${COLORS[policy]}" opacity=".55"><title>${esc(d.day+" · "+fmt(d.minutes)+" min")}</title></circle>`;
      }
      const m=x(mean(values.map(d=>d.minutes)));
      svg+=`<path d="M${m} ${y-8}v16" stroke="#172c3c" stroke-width="2.3"/>`;
    });
    const labelY=top+rows.length*height+8;
    for (const n of [-limit,0,limit]) svg+=text(x(n),labelY,fmt(n),"axis","middle");
    svg+=text(left,labelY+24,tr("dateMark"),"axis");
    const box=document.getElementById(id);
    box.innerHTML=chartShell(tr("radioPairs"),svg,labelY+38);
    box.querySelector("svg").dataset.filename=["radio-pairs",site,source].join("-")+".png";
  }
  function tableRow(values) {
    const row = document.createElement("tr");
    values.forEach((v,i) => {
      const cell = document.createElement(i ? "td" : "th");
      if (!i) cell.scope = "row";
      cell.textContent = v;
      row.append(cell);
    });
    return row;
  }
  for (const button of document.querySelectorAll("[data-report-tab]")) {
    button.addEventListener("click", () => {
      for (const item of document.querySelectorAll("[data-report-tab]")) {
        const selected = item === button;
        item.setAttribute("aria-pressed",String(selected));
        el("panel-"+item.dataset.reportTab).hidden = !selected;
      }
    });
  }
  function drawReport() {
    if (!payload || document.body.dataset.view !== "coastal-results") return;
    drawReview();
    const source = el("report-source").value;
    const records = campaignReport?.rows;
    el("report-body").hidden = !records;
    if (!records) {
      el("report-status").textContent = reportError || tr(source ? "loading" : "awaitCampaign");
      return;
    }
    const {site,radio} = choice();
    const groups = policies.map(policy => records.filter(r => r.site === site && r.policy === policy &&
      r.profile === (policy === "S1" ? "independent" : radio)));
    if (groups.some(group => !group.length)) {
      el("report-body").hidden = true; el("report-status").textContent = tr("noReport"); return;
    }
    const trend = new Map(groups[policies.indexOf("S4-T")].map(r => [r.date,(r.full ?? r.limit)/60]));
    const label = source;
    el("report-status").textContent = tr("reportScope",{source:label,days:trend.size});
    const format = value => value.toLocaleString(I18N.lang,{maximumFractionDigits:2});
    el("rows").replaceChildren(...groups.map(group => {
      const successes = group.filter(r => r.full != null);
      return tableRow([group[0].policy, successes.length+" / "+group.length,
        successes.length ? format(mean(successes.map(r=>r.full/60))) : "—",
        percent(mean(group.map(r=>r.coverage)),100),
        format(mean(group.map(r => trend.get(r.date) - (r.full ?? r.limit)/60)))]);
    }));
    el("work-interruptions").replaceChildren(...groups.filter(group => group[0].policy !== "S1").map(group => {
      const measured = group.filter(r => Array.isArray(r.outages) && Number.isFinite(r.no_pass_offline));
      const withOutage = measured.filter(r => r.outages.some(([start,end]) => end > start));
      const affected = withOutage.filter(r => r.no_pass_offline > 0);
      return tableRow([group[0].policy, measured.length ? withOutage.length+" / "+measured.length : "—",
        withOutage.length ? affected.length+" / "+withOutage.length : "—",
        affected.length ? format(mean(affected.map(r => r.no_pass_offline/60))) : "—"]);
    }));
    el("forecasts").replaceChildren(...groups.filter(group => group.some(r => r.forecast)).map(group => {
      const forecasts = group.map(r=>r.forecast).filter(Boolean);
      const sum = key => forecasts.reduce((total,f)=>total+f[key],0);
      const leads = forecasts.flatMap(f=>f.lead_s);
      return tableRow([group[0].policy,sum("hits"),sum("misses"),sum("false_alarms"),
        leads.length ? format(mean(leads)) : "—",sum("hits_with_confirmed_reserve")]);
    }));
    const probes = campaignReport?.references?.filter(r=>r.site===site && r.profile===radio) || [];
    const reference = probes.length ? {scores:{}} : null;
    for (const probe of probes) {
      for (const [name,score] of Object.entries(probe.scores)) {
        const totals=reference.scores[name] ??= {hits:0,misses:0,false_alarms:0,lead_s:[]};
        for (const key of ["hits","misses","false_alarms"]) totals[key]+=score[key];
        totals.lead_s.push(...score.lead_s);
      }
    }
    el("reference-note").textContent = tr(reference ? "referenceNote" : "noReference");
    const rows = reference ? Object.entries(reference.scores).map(([name,f]) => {
      const rate = total => total ? percent(f.hits,total) : "—";
      return tableRow([tr(name),f.hits,f.misses,f.false_alarms,rate(f.hits+f.false_alarms),
        rate(f.hits+f.misses),f.lead_s.length ? format(mean(f.lead_s)) : "—"]);
    }) : [];
    el("reference-rows").replaceChildren(...rows);
    const rates = reference ? Object.entries(reference.scores).filter(([,f])=>f.hits+f.misses > 0) : [];
    el("reference-chart").replaceChildren();
    el("reference-export").hidden = !rates.length;
    if (rates.length) {
      barChart("coastal-reference-chart", rates.map(([name,f]) => ({
        name:tr(name), value:100*f.hits/(f.hits+f.misses), label:f.hits+" / "+(f.hits+f.misses)
      })), {title:tr("recall"),unit:tr("recall")+" (%)",max:100,ticks:[0,25,50,75,100]});
      el("reference-chart").querySelector("svg").dataset.filename = ["reference-recall",site,radio,source].join("-")+".png";
    }
    const intervals = campaignReport?.contrasts?.filter(r =>
      r.site === site && r.radio === radio && r.metric === "restricted_sonar_s" && r.mean_lower_95 != null);
    el("ci-card").hidden = !intervals?.length;
    if (intervals?.length) {
      contrastChart("coastal-ci", intervals.map(r=>({comparison:r.contrast,mean_difference_s:r.mean_difference,
        ci_low_s:r.mean_lower_95,ci_high_s:r.mean_upper_95})), tr("pairedCi"));
      el("ci").querySelector("svg").dataset.filename = ["paired-sonar",site,radio,source].join("-")+".png";
    }
    el("report-charts").replaceChildren();
    el("cost-charts").replaceChildren();
    const pairedMetrics = [
      {metric:"repeat_observations_per_pixel", chart:"pairedOverlap", section:"report-charts", factor:1, unit:tr("repeatsPerPixel")},
      {metric:"order_app_bytes", chart:"pairedOrders", section:"cost-charts", factor:0.001, unit:"kB"}
    ];
    for (const {metric,chart,section,factor,unit} of pairedMetrics) {
      const pairs = (campaignReport?.contrasts || []).filter(r=>r.site===site && r.radio===radio && r.metric===metric &&
        ["S4-T minus S2","S4-T minus S3"].includes(r.contrast) && Number.isFinite(r.mean_lower_95) && Number.isFinite(r.mean_upper_95));
      if (!pairs.length) continue;
      const id = reportFigure(section,chart,tr(chart));
      contrastChart(id,pairs.map(r=>({comparison:r.contrast,mean_difference_s:r.mean_difference*factor,
        ci_low_s:r.mean_lower_95*factor,ci_high_s:r.mean_upper_95*factor})),tr(chart), undefined,
        {label:tr("pairedUnit",{unit}),unit,left:tr("lowerTrend"),right:tr("higherTrend")});
      document.getElementById(id).querySelector("svg").dataset.filename=[chart,site,radio,source].join("-")+".png";
    }
    const byTime = groups.map(group=>{
      const successes=group.filter(r=>r.full!=null).map(r=>r.full/60).sort((a,b)=>a-b);
      const points=[[0,0],...successes.map((t,i)=>[t,100*(i+1)/group.length])];
      points.push([group[0].limit/60,points.at(-1)[1]]);
      return {name:group[0].policy,points};
    });
    const completion=reportFigure("report-charts","byTime",tr("byTime"));
    reportPlot(completion,tr("byTime"),groups[0][0].limit/60,100,tr("minutesElapsed"),tr("fullPercent"),byTime,"step");
    const costs=groups.map(group=>({name:group[0].policy,points:group.map(r=>[r.orders,(r.full ?? r.limit)/60,r.date.slice(0,10)])}));
    const tradeoff=reportFigure("cost-charts","tradeoff",tr("tradeoff"));
    reportPlot(tradeoff,tr("tradeoff"),Math.max(1,...groups.flat().map(r=>r.orders))*1.05,groups[0][0].limit/60,
      tr("ordersKb"),tr("restrictedMin"),costs,"points");
    pairedRadioFigure(records,site,source);
    const charts = [completion, tradeoff];
    const meetingGroups = [];
    for (const area of ["rainsford","the-narrows"]) for (const band of ["2.4","5"]) {
      const rows = records.filter(r=>r.site===area && r.profile===band && r.policy==="S5" && Number.isFinite(r.recovery));
      if (rows.length) meetingGroups.push({name:(area==="rainsford" ? "Rainsford" : "Narrows")+" · "+band,
                                          value:mean(rows.map(r=>r.recovery))});
    }
    if (meetingGroups.length) {
      const id=reportFigure("cost-charts","meetingCost",tr("meetingCost"));
      barChart(id,meetingGroups,{title:tr("meetingCost"),unit:"m",digits:1});
      charts.push(id);
    }
    el("warning-charts").replaceChildren();
    if (rates.length) {
      const curve = rates.map(([name, f]) => ({
        name: name === "motion" ? "S4-T" : "S4-P",
        points: [1,2,3,4,5].map(t => [t,100*f.lead_s.filter(seconds => seconds >= t).length/(f.hits+f.misses)])
      }));
      const id = reportFigure("warning-charts","leadCurve",tr("leadCurve"));
      reportPlot(id,tr("leadCurve"),5,100,tr("leadSeconds"),tr("detectedPct"),curve,"step");
      charts.push(id);
    }
    const outages = groups.slice(1).map(group => {
      const counts = new Map();
      let total = 0;
      for (const row of group) for (const [begin,finish] of (row.outages || [])) {
        if (finish == null) continue;
        const seconds = finish - begin;
        counts.set(seconds, 1 + (counts.get(seconds) || 0));
        total++;
      }
      let cumulative = 0;
      const points = [[0,0]];
      for (const [seconds,count] of Array.from(counts).sort((a,b)=>a[0]-b[0])) {
        cumulative += count;
        points.push([seconds,100*cumulative/total]);
      }
      return {name:group[0].policy,points};
    }).filter(series => series.points.length > 1);
    if (outages.length) {
      const id = reportFigure("cost-charts","outageCurve",tr("outageCurve"));
      reportPlot(id,tr("outageCurve"),Math.max(...outages.map(s=>s.points.at(-1)[0])),100,tr("secondsElapsed"),tr("resolvedPct"),outages,"step");
      charts.push(id);
    }
    const confirmed = groups.filter(group => group.some(row => row.forecast)).map(group => {
      const hits = group.reduce((n,r)=>n+(r.forecast?.hits || 0),0);
      const timely = group.reduce((n,r)=>n+(r.forecast?.hits_with_confirmed_reserve || 0),0);
      return {name:group[0].policy,value:hits ? 100*timely/hits : null,label:timely+" / "+hits};
    }).filter(r => r.value !== null);
    if (confirmed.length) {
      const id = reportFigure("warning-charts","orderSignal",tr("orderSignal"));
      barChart(id,confirmed,{title:tr("orderSignal"),unit:"%",max:100,ticks:[0,25,50,75,100]});
      charts.push(id);
    }
    for (const id of charts) document.getElementById(id).querySelector("svg").dataset.filename=[id,site,radio,source].join("-")+".png";
    for (const [key,unit,value] of reportCharts) {
      const measured = groups.map(group=>group.map(value).filter(Number.isFinite));
      if (measured.some(group=>!group.length)) continue;
      const id=reportFigure(["successRate","restrictedTime","repeatRate","coverageEnd"].includes(key) ? "report-charts" : "cost-charts",key,tr(key));
      const axis = unit === "%" ? {max:100,ticks:[0,25,50,75,100]} : {};
      barChart(id, groups.map((g,i)=>({name:g[0].policy,value:mean(measured[i])})),{title:tr(key),unit,digits:2,...axis});
      document.getElementById(id).querySelector("svg").dataset.filename = [key,site,radio,source].join("-")+".png";
    }
  }
  async function loadReport() {
    const version = ++reportVersion;
    const source = el("report-source").value;
    campaignReport = null; reportError = ""; drawReport();
    if (!source) return;
    try {
      const rows = source === archivedCampaign ? await reviewFile("primary.json") :
        await api("/api/download?dataset="+encodeURIComponent(source)+"&name=campaign%2Freport.json");
      if (version === reportVersion) campaignReport = rows;
    } catch {
      if (version === reportVersion) reportError = tr("noReport");
    }
    drawReport();
  }
  el("report-source").addEventListener("change",loadReport);
  function fileName(chart) {
    return [chart, run.site, replayDay.slice(0, 10), run.policy, run.profile, run.events_sha256.slice(0,8)].join("-") + ".png";
  }

  function clock(t) {
    return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
      .map((n) => String(n).padStart(2, "0")).join(":");
  }
  function percent(n, total) {
    const digits = n < total && n / total > 0.9999 ? 3 : 2;
    return (n / total).toLocaleString(I18N.lang, {style: "percent", maximumFractionDigits: digits});
  }
  function playbackIcon(playing) {
    const button = el("play");
    button.querySelector("use").setAttribute("href", playing ? "#i-pause" : "#i-play");
    button.title = tr(playing ? "pause" : "play");
    button.setAttribute("aria-label",button.title);
    el("rewind").title = tr("rewind");
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    playbackIcon(false);
  }
  const canvas = el("map");
  const camera = {zoom: 1, x: 0, y: 0};
  const pointers = new Map();
  const graph = el("history");
  let chartWidth = 760, chartEnd = 27000;
  const chartX = seconds => 51 + (chartWidth - 68) * seconds / chartEnd;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  function baseScale() {
    const [rows, cols] = payload.maps[run.site].shape;
    return Math.min((canvas.width - 32) / cols, (canvas.height - 32) / rows);
  }
  function applyCamera(zoom, x, y) {
    const [rows, cols] = payload.maps[run.site].shape;
    const k = baseScale() * zoom;
    const maxX = Math.max(0, (cols * k + 32 - canvas.width) / 2);
    const maxY = Math.max(0, (rows * k + 32 - canvas.height) / 2);
    Object.assign(camera, {zoom, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY)});
    draw();
  }
  function zoomBy(factor, anchor = [0, 0], move = [0, 0]) {
    const zoom = clamp(camera.zoom * factor, 1, 8), ratio = zoom / camera.zoom;
    applyCamera(zoom, anchor[0] + (camera.x - anchor[0]) * ratio + move[0],
      anchor[1] + (camera.y - anchor[1]) * ratio + move[1]);
  }
  function pointerPosition(event) {
    const bounds = canvas.getBoundingClientRect();
    return [(event.clientX - bounds.left) / bounds.width * canvas.width - canvas.width / 2,
      (event.clientY - bounds.top) / bounds.height * canvas.height - canvas.height / 2];
  }
  const span = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
  el("zoom-in").addEventListener("click", () => zoomBy(1.5));
  el("zoom-out").addEventListener("click", () => zoomBy(1/1.5));
  el("fit").addEventListener("click", () => applyCamera(1, 0, 0));
  canvas.addEventListener("wheel", event => {
    if (!run || !event.deltaY) return;
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1.2 : 1/1.2, pointerPosition(event));
  }, {passive: false});
  canvas.addEventListener("keydown", event => {
    if (!run) return;
    const move = {ArrowLeft:[50,0], ArrowRight:[-50,0], ArrowUp:[0,50], ArrowDown:[0,-50]}[event.key];
    if (move) applyCamera(camera.zoom, camera.x + move[0], camera.y + move[1]);
    else if (["+", "=", "-"].includes(event.key)) zoomBy(event.key === "-" ? 1/1.5 : 1.5);
    else if (event.key === "Home") applyCamera(1,0,0);
    else return;
    event.preventDefault();
  });
  canvas.addEventListener("pointerdown", event => {
    if (!run || event.button !== 0 || pointers.size === 2) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, pointerPosition(event));
    canvas.dataset.dragging = String(camera.zoom > 1);
  });
  canvas.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = pointerPosition(event);
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, next);
    const dx = next[0] - previous[0], dy = next[1] - previous[1];
    if (other) {
      const before = span(previous, other), after = span(next, other);
      if (before && after) zoomBy(after/before, [(previous[0]+other[0])/2, (previous[1]+other[1])/2], [dx/2, dy/2]);
    } else if (camera.zoom > 1) applyCamera(camera.zoom, camera.x + dx, camera.y + dy);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(type, event => {
      pointers.delete(event.pointerId);
      canvas.dataset.dragging = String(pointers.size > 0 && camera.zoom > 1);
    });
  }

  let weatherCache;
  function localWeather(site, date) {
    if (date === payload.date) return payload.water?.[site];
    const packed = payload.weatherByDay?.[date]?.[site];
    if (!packed) return null;
    if (weatherCache?.site === site && weatherCache.date === date) return weatherCache.field;
    const {points,times} = payload.water[site];
    const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    if (bytes.length !== points.length * times.length * 6) return null;
    const view = new DataView(bytes.buffer);
    let offset = 0;
    const next = () => { const v=view.getInt16(offset,true)/1000; offset+=2; return v; };
    const field = {points,times,samples:times.map(()=>points.map(()=>[next(),next(),next()]))};
    weatherCache = {site,date,field};
    return field;
  }
  function drawWater(ctx, t, scale, field) {
    const legend = el("water-legend");
    if (!field) { legend.textContent = tr("noWater"); return; }
    let h = field.times.findIndex(time=>time >= t);
    if (h < 0) h = field.times.length-1;
    const l = Math.max(0,h-1);
    const fraction = h===l ? 0 : (t-field.times[l])/(field.times[h]-field.times[l]);
    let min=Infinity, max=-Infinity, fastest=0;
    ctx.save();
    field.points.forEach(([row,col],i)=>{
      const interp = k => field.samples[l][i][k]*(1-fraction)+field.samples[h][i][k]*fraction;
      const x=col+.5,y=row+.5;
      if (field.samples[l][i][0]!=null && field.samples[h][i][0]!=null) {
        const height=interp(0);
        min=Math.min(min,height); max=Math.max(max,height);
        ctx.beginPath(); ctx.arc(x,y,Math.min(3.2,5/scale),0,2*Math.PI);
        ctx.fillStyle="hsl(270 75% "+(88-55*Math.min(height/0.8,1))+"%)"; ctx.fill();
      }
      const south=interp(1),east=interp(2),speed=Math.hypot(south,east);
      fastest=Math.max(fastest,speed);
      if (speed < 0.005) return;
      const length=Math.min(17,18*speed)/scale,angle=Math.atan2(south,east);
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      ctx.strokeStyle="#173848";ctx.lineWidth=1.3/scale;
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length,0);
      const tip=Math.min(length/2,3/scale);
      ctx.lineTo(length-tip,-tip);ctx.moveTo(length,0);ctx.lineTo(length-tip,tip);ctx.stroke();ctx.restore();
    });
    ctx.restore();
    const num=v=>v.toLocaleString(I18N.lang,{maximumFractionDigits:2});
    const labels=[];
    labels.push(Number.isFinite(min) ? tr("waveLegend",{min:num(min),max:num(max)}) : tr("noWater"));
    labels.push(tr("currentLegend",{speed:num(fastest)}));
    legend.textContent=labels.join(" · ");
  }
  function draw() {
    const idx = Number(el("time").value);
    const frame = run.frames[idx];
    const map = payload.maps[run.site];
    const ctx = canvas.getContext("2d");
    const [rows, cols] = map.shape;
    const scale = baseScale() * camera.zoom;
    const left = (canvas.width - cols * scale) / 2 + camera.x;
    const top = (canvas.height - rows * scale) / 2 + camera.y;
    el("zoom-in").disabled = camera.zoom >= 8;
    el("zoom-out").disabled = el("fit").disabled = camera.zoom <= 1;
    canvas.dataset.zoomed = String(camera.zoom > 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#f5f7f8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, left, top);
    for (const [strips, color] of [[map.emerged, "#c3ae87"], [map.target, "#c5e1ed"]]) {
      ctx.fillStyle = color;
      for (const [row, col, width] of strips) ctx.fillRect(col, row, width, 1.02);
    }
    if (el("content").classList.contains("awaiting-coastal-replay")) {
      const minutes = Number(el("weather-time").value);
      el("preview-time").textContent = minutes + " min";
      drawWater(ctx,minutes*60,scale,localWeather(run.site,el("date").value));
      canvas.setAttribute("aria-label",tr("noDateCase"));
      return;
    }
    // Each frame stores the size of the observed prefix, including after a backward seek.
    if (run.surveyed) {
      ctx.fillStyle = "#56b9b1";
      for (let i = 0; i < frame[5]; i++) {
        const cell = run.surveyed[i];
        ctx.fillRect(cell % cols, Math.floor(cell / cols), 1.02, 1.02);
      }
    }
    drawWater(ctx,frame[0],scale,run.water || localWeather(run.site,replayDay));
    for (const [offset, color] of [[1, "#124bae"], [3, "#a84809"]]) {
      const point = sample => [(sample[offset + 1] / map.step + .5), (sample[offset] / map.step + .5)];
      ctx.beginPath();
      for (let i = 0; i <= idx; i++) {
        const [px, py] = point(run.frames[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = color; ctx.lineWidth = 1.8 / scale; ctx.stroke();
    }
    for (const [offset, color, label] of [[1, "#124bae", "A"], [3, "#a84809", "B"]]) {
      const px = frame[offset + 1], py = frame[offset];
      // Orient the bow along the last recorded movement. At the start use the first movement.
      let bearing = 0;
      for (let i = idx ? idx - 1 : 1; i >= 0 && i < run.frames.length; i += idx ? -1 : 1) {
        const dx = (px - run.frames[i][offset + 1]) * (idx ? 1 : -1);
        const dy = (py - run.frames[i][offset]) * (idx ? 1 : -1);
        if (dx || dy) { bearing = Math.atan2(dx, -dy); break; }
      }
      ctx.save();
      ctx.translate(px / map.step + .5, py / map.step + .5);
      ctx.scale(1 / scale, 1 / scale);
      ctx.save(); ctx.rotate(bearing);
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(5.5, -2); ctx.lineTo(4.5, 8);
      ctx.lineTo(-4.5, 8); ctx.lineTo(-5.5, -2); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = "white"; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = "white"; ctx.fillRect(-2, -3, 4, 6);
      ctx.restore();
      ctx.font = "bold 13px system-ui"; ctx.textAlign = label === "A" ? "right" : "left";
      ctx.lineWidth = 3; ctx.strokeText(label, label === "A" ? -10 : 10, -5);
      ctx.fillStyle = color; ctx.fillText(label, label === "A" ? -10 : 10, -5); ctx.restore();
    }
    ctx.resetTransform();
    ctx.fillStyle = "#24384a"; ctx.font = "600 14px system-ui"; ctx.fillText("↑ N", 14, 23);
    if (run.site === "rainsford") {
      // The centre of this raster is inside the emerged island.
      const lx = left + cols / 2 * scale, ly = top + rows / 2 * scale;
      ctx.save(); ctx.textAlign = "center"; ctx.lineWidth = 3; ctx.strokeStyle = "#fff";
      ctx.strokeText("Rainsford Island", lx, ly); ctx.fillText("Rainsford Island", lx, ly); ctx.restore();
    }
    const metres = [200, 100, 50, 20, 10, 5].find(n => n / map.step * scale <= 100) || 5;
    const bar = metres / map.step * scale;
    ctx.fillRect(14, canvas.height - 14, bar, 2);
    ctx.fillText(metres + " m", 14, canvas.height - 19);
    el("covered").textContent = percent(frame[5], run.target_pixels);
    el("cell-count").textContent = tr("cells", {n: frame[5].toLocaleString(I18N.lang), total: run.target_pixels.toLocaleString(I18N.lang)});
    el("distance").textContent = Math.round(Math.hypot(frame[1]-frame[3],frame[2]-frame[4])).toLocaleString(I18N.lang) + " m";
    const progress = tr("at", {time: clock(frame[0]), coverage: percent(frame[5], run.target_pixels)});
    el("clock").textContent = clock(frame[0]) + " / " + clock(run.restricted_s);
    el("chart-readout").textContent = clock(frame[0]) + " · " + (radioView() ? el("distance").textContent : el("covered").textContent);
    for (const [boat, offset] of [["a",1],["b",3]]) {
      const fields = el("boat-" + boat).querySelectorAll("dd");
      const previous = run.frames[idx-1];
      const travelled = sampledDistance[offset];
      fields[0].textContent = Math.round(frame[offset+1]) + ", " + Math.round(frame[offset]) + " m";
      fields[1].textContent = Math.round(travelled[idx]).toLocaleString(I18N.lang) + " m";
      fields[2].textContent = previous ? ((travelled[idx]-travelled[idx-1]) / (frame[0]-previous[0])).toLocaleString(I18N.lang,{maximumFractionDigits:2}) + " m/s" : "—";
    }
    const cursor = el("cursor");
    const x = chartX(frame[0]);
    cursor.setAttribute("x1", x); cursor.setAttribute("x2", x);
    el("time").setAttribute("aria-valuetext", progress);
    canvas.setAttribute("aria-label", tr("mapAlt", {site: el("site").selectedOptions[0].text, policy: run.policy, progress}));
  }
  function drawHistory() {
    chartWidth = Math.max(250, Math.round(graph.getBoundingClientRect().width) || 760);
    const h = 212, bottom = 164, top = 12;
    const hours = Math.max(0.5, Math.ceil(run.restricted_s / 1800) / 2);
    chartEnd = hours * 3600;
    graph.setAttribute("viewBox", `0 0 ${chartWidth} ${h}`);
    graph.replaceChildren();
    function put(tag, attrs, label) {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
      if (label != null) node.textContent = label;
      graph.append(node);
    }
    const radio = radioView();
    const note = [tr(radio ? "radioCurve" : "coverCurve"), run.blackouts.length ? tr("radioBands") : "", tr("chartSeek")].filter(Boolean).join(" ");
    el("graph-title").textContent = tr(radio ? "radioDistance" : "curve");
    graph.dataset.filename = fileName(radio ? "radio" : "sonar");
    el("history-note").textContent = note;
    graph.setAttribute("aria-label", note);
    const values = run.frames.map(f => radio ? separation(f) : 100*f[5]/run.target_pixels);
    const ceiling = radio ? Math.max(100, Math.ceil(Math.max(...values)/100)*100) : 100;
    const y = value => bottom - (bottom-top) * value / ceiling;
    for (const [from,to] of run.blackouts) {
      put("rect", {x:chartX(from), y:top, width:chartX(to ?? run.restricted_s)-chartX(from), height:bottom-top, fill:"#dce1e6"});
    }
    for (const fraction of [0,.25,.5,.75,1]) {
      const value = fraction*ceiling;
      put("line", {x1:chartX(0),x2:chartX(chartEnd),y1:y(value),y2:y(value),stroke:"#d4dce4","stroke-width":1});
      put("text", {x:46,y:y(value)+4,"text-anchor":"end"}, value + (radio ? " m" : "%"));
    }
    const tickHours = hours <= 3 ? 0.5 : 1;
    const step = chartWidth < 450 ? tickHours * 2 : tickHours;
    const tick = hr => put("text", {x:chartX(hr*3600),y:bottom+20,"text-anchor":"middle"}, hr.toLocaleString(I18N.lang));
    for (let hr = 0; hr < hours; hr += step) if (hr === 0 || hours-hr >= step/2) tick(hr);
    tick(hours);
    put("text", {x:(chartX(0)+chartX(chartEnd))/2,y:h-5,"text-anchor":"middle"},tr("axisTime"));
    put("polyline", {points:run.frames.map((f,i)=>chartX(f[0]).toFixed(2)+","+y(values[i]).toFixed(2)).join(" "),
      fill:"none", stroke:"#124bae","stroke-width":2.5});
    const cx = chartX(run.frames[Number(el("time").value)]?.[0] || 0);
    put("line", {id:"coastal-cursor", class:"time-cursor", x1:cx, x2:cx, y1:top,y2:bottom,stroke:"#233648","stroke-width":1,"stroke-dasharray":"3 3"});
  }
  new ResizeObserver(() => {
    const width = Math.round(graph.getBoundingClientRect().width);
    if (run && width > 0 && Math.max(250,width) !== chartWidth) drawHistory();
  }).observe(graph);
  function show(reset) {
    if (!el("date").options.length) {
      for (const day of payload.calendar || [payload.date]) el("date").add(new Option(day.slice(0,16).replace("T"," ")+" UTC",day));
    }
    const site = el("site").value, band = el("radio").value;
    const runs = policies.map((policy) => payload.runs.find((r) =>
      r.site === site && r.policy === policy && r.profile === (policy === "S1" ? "independent" : band)));
    const pilot = runs.find((r) => r.policy === el("policy").value);
    const useJob = customReplay && (customReplay.date || payload.date) === el("date").value && customReplay.site === site && customReplay.policy === pilot.policy && customReplay.profile === pilot.profile;
    if (run?.site !== site) { Object.assign(camera, {zoom: 1, x: 0, y: 0}); pointers.clear(); }
    const next = useJob ? customReplay : pilot;
    if (run !== next) {
      sampledDistance = {};
      for (const offset of [1,3]) {
        let total = 0;
        sampledDistance[offset] = next.frames.map((f,i,frames) => {
          if (i) total += Math.hypot(f[offset]-frames[i-1][offset],f[offset+1]-frames[i-1][offset+1]);
          return total;
        });
      }
    }
    run = next;
    replayDay = run.date || payload.date;
    replayLabel = tr(useJob ? (run.date && customReplay.campaignId ? "batch" : "newReplay") : "pilotReplay") + " · " + replayDay.slice(0,10) + " · " + run.policy + (run.policy === "S1" ? "" : " · " + run.profile + " GHz");
    el("geography").textContent = tr(site === "rainsford" ? "islandNote" : "channelNote");
    el("map-name").textContent = el("site").selectedOptions[0].text;
    el("radio").disabled = run.policy === "S1" && document.body.dataset.view === "coastal";
    const waiting = !useJob && el("date").value !== payload.date;
    el("content").classList.toggle("awaiting-coastal-replay",waiting);
    el("preview-clock").hidden = !waiting || !payload.weatherByDay?.[el("date").value]?.[site];
    el("source").textContent = waiting ? tr("noDateCase") : replayLabel;
    el("result-source").textContent = replayLabel;
    el("back-pilot").hidden = !useJob;
    drawReport();
    for (const boat of ["a","b"]) {
      const list = el("boat-" + boat).querySelector("dl");
      list.replaceChildren(...["gridPosition","travelled","sampleSpeed"].flatMap(key => {
        const label = document.createElement("dt"); label.textContent = tr(key);
        return [label, document.createElement("dd")];
      }));
    }
    renderOutages();
    el("full-time").textContent = run.first_full_area_s == null ? tr("partial") : clock(run.first_full_area_s);
    updateActions();
    el("time").max = run.frames.length - 1;
    if (reset || waiting) { stop(); el("time").value = 0; }
    drawHistory();
    el("method").textContent = tr(run.policy);
    playbackIcon(Boolean(timer));
    draw();
  }
  async function open() {
    if (document.body.dataset.view === "coastal-results") drawExhibits();
    if (!payload) {
      el("status").textContent = tr("loading");
      try {
        loading ??= fetch("./coastal-pilot.json").then((response) => {
          if (!response.ok) throw Error(response.status);
          return response.json();
        });
        payload = await loading;
      } catch {
        loading = null; el("status").textContent = tr("fail"); return;
      }
    }
    el("status").textContent = "";
    el("content").hidden = false;
    show(!run);
  }
  function choice() {
    const selected = {site: el("site").value, radio: el("radio").value, policy: el("policy").value};
    if (el("date").value && el("date").value !== payload?.date) selected.date = el("date").value;
    return selected;
  }
  function frameAt(t) {
    let lo = 0, hi = run.frames.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo+hi)/2);
      if (run.frames[mid][0] <= t) lo = mid; else hi = mid;
    }
    return lo;
  }
  function seekMap(seconds) {
    stop(); view("coastal"); el("time").value = frameAt(seconds); draw();
  }
  function chartSeconds(event) {
    const box = graph.getBoundingClientRect();
    const x = (event.clientX-box.left)*chartWidth/box.width;
    return clamp((x-51)/(chartWidth-68)*chartEnd,0,run.restricted_s);
  }
  graph.addEventListener("click", event => seekMap(chartSeconds(event)));
  function inspectFrame(index) {
    el("time").value = clamp(index,0,run.frames.length-1);
    const frame = run.frames[Number(el("time").value)];
    const x = chartX(frame[0]);
    el("cursor").setAttribute("x1",x); el("cursor").setAttribute("x2",x);
    el("chart-readout").textContent = clock(frame[0]) + " · " + (radioView() ? Math.round(separation(frame))+" m" : percent(frame[5],run.target_pixels));
  }
  graph.addEventListener("pointermove", event => inspectFrame(frameAt(chartSeconds(event))));
  graph.addEventListener("keydown", event => {
    if (event.key === "Enter") seekMap(run.frames[Number(el("time").value)][0]);
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") inspectFrame(Number(el("time").value)+(event.key === "ArrowLeft" ? -1 : 1));
    else return;
    event.preventDefault();
  });
  function renderOutages() {
    el("log-note").textContent = tr(run.policy === "S1" ? "noIndependentLink" : run.blackouts.length ? "logSeek" : "noOutages");
    el("outages").replaceChildren(...run.blackouts.map(([start,end]) => {
      const row = document.createElement("tr");
      const first = row.insertCell(), button = document.createElement("button");
      button.type = "button"; button.className = "text-button"; button.textContent = clock(start);
      button.addEventListener("click", () => seekMap(start)); first.append(button);
      row.insertCell().textContent = end == null ? tr("stillDown") : clock(end);
      row.insertCell().textContent = (end == null ? "≥ " : "") + clock((end ?? run.restricted_s)-start);
      return row;
    }));
  }
  async function loadDates() {
    const id = el("batch").value;
    caseList = []; el("open-case").disabled = true;
    el("case-status").textContent = "";
    if (!id) return;
    try {
      const manifest = await api("/api/download?dataset="+encodeURIComponent(id)+"&name=campaign%2Fcampaign.json");
      if (id !== el("batch").value) return;
      caseList = manifest.cases;

      el("open-case").disabled = !caseList.length;
    } catch (error) { if (id === el("batch").value) el("case-status").textContent = error.message; }
  }
  el("batch").addEventListener("change", loadDates);
  el("batch-picker").addEventListener("toggle", () => {
    if (el("batch-picker").open && !caseList.length) loadDates();
  });
  el("open-case").addEventListener("click", async () => {
    const id = el("batch").value, date = el("date").value;
    const {site,policy,radio} = choice();
    const idx = caseList.findIndex(([s,d,r,p])=>s===site && d===date && p===policy && r===(p==="S1"?"independent":radio));
    if (idx < 0) { el("case-status").textContent = tr("noDateCase"); return; }
    const version = ++selectionVersion;
    el("open-case").disabled = true; el("case-status").textContent = tr("readingReplay");
    try {
      const result = await api("/api/trace?dataset="+encodeURIComponent(id)+"&case="+idx);
      if (version === selectionVersion && el("batch").value === id && el("date").value === date) {
        customReplay = {...result,campaignId:id}; show(true);
      }
      el("case-status").textContent = "";
    } catch (error) { el("case-status").textContent = error.message; }
    finally { el("open-case").disabled = !caseList.length; }
  });
  function updateActions() {
    const scenario = choice();
    lastJob = jobs.find(j => j.action === "coastal" && j.request.site === scenario.site
      && (j.request.date || payload?.date) === (scenario.date || payload?.date) && j.request.policy === scenario.policy && (scenario.policy === "S1" || j.request.radio === scenario.radio));
    const busy = lastJob && ["running", "queued", "packaging"].includes(lastJob.status);
    const unsupportedDay = Boolean(scenario.date && !acceptsDates);
    el("run").disabled = !engineReady || submitting || Boolean(busy) || unsupportedDay;
    el("open-job").hidden = !engineReady || lastJob?.status !== "passed";
    el("open-job").disabled = fetching;
    el("job-status").textContent = fault || (engineReady && unsupportedDay ? tr("datedEngine") : "") || (!engineReady ? tr(engineOnline ? (["localhost", "127.0.0.1"].includes(location.hostname) ? "localUpdateEngine" : "updateEngine") : "needsEngine") : lastJob
      ? I18N.t("job.status." + lastJob.status) + " · " + lastJob.id : "");
    const batch = jobs.find(j => j.action === "coastal-campaign");
    const complete = jobs.filter(j => j.action === "coastal-campaign" && j.status === "passed");
    const select = el("batch");
    const reports = el("report-source");
    const availableReports = Array.from(new Set([...complete.map(j=>j.id),archivedCampaign]));
    if (Array.from(reports.options,o=>o.value).join(",") !== availableReports.join(",")) {
      const previous = reports.value;
      reports.replaceChildren(...availableReports.map(id=>new Option(id,id)));
      reports.value = availableReports.includes(previous) ? previous : availableReports[0];
      if (reports.value !== previous) loadReport();
    }
    el("batch-picker").hidden = !engineReady || !complete.length;
    if (Array.from(select.options,o=>o.value).join(",") !== complete.map(j=>j.id).join(",")) {
      const previous = select.value;
      select.replaceChildren(...complete.map(j=>new Option(j.id,j.id)));
      if (complete.some(j=>j.id===previous)) select.value = previous;
      if (previous !== select.value) {
        caseList = [];
        if (el("batch-picker").open) loadDates();
      }
    }
    const active = batch && ["queued", "running", "packaging"].includes(batch.status);
    el("campaign").disabled = !engineReady || !campaignInputs || campaignInputs.fields !== campaignInputs.dates || submitting || Boolean(active);
    const notes = [];
    if (engineReady && !campaignInputs) notes.push(tr("campaignUpdate"));
    if (engineReady && campaignInputs && campaignInputs.fields !== campaignInputs.dates)
      notes.push(tr("campaignFields", campaignInputs));
    if (batch) notes.push(I18N.t("job.status." + batch.status) + " · " + tr("campaignProgress", batch));
    if (batch?.status === "failed") notes.push(batch.message);
    el("campaign-status").textContent = campaignFault || notes.join(" ");
  }
  function setEngine(online, supported, inputs, supportsDates) {
    acceptsDates = supportsDates;
    campaignInputs = inputs;
    engineOnline = online;
    engineReady = online && supported;
    if (!engineReady) jobs = [];
    updateActions();
  }
  function updateJobs(records) { jobs = records; updateActions(); }
  async function launch(button, action, request) {
    if (el(button).disabled) return;
    submitting = true; fault = ""; campaignFault = ""; updateActions();
    try {
      const record = await api("/api/jobs", {action, request});
      jobs = [record, ...jobs.filter(j => j.id !== record.id)];
    } catch (e) {
      const message = tr("submitError") + " " + e.message;
      if (button === "campaign") campaignFault = message;
      else fault = message;
    }
    finally { submitting = false; updateActions(); }
  }
  el("run").addEventListener("click", () => launch("run", "coastal", choice()));
  el("campaign").addEventListener("click", () => launch("campaign", "coastal-campaign", {}));
  el("open-job").addEventListener("click", async () => {
    if (!lastJob || fetching) return;
    const id = lastJob.id, version = ++selectionVersion;
    fetching = true; fault = ""; updateActions();
    try {
      const result = await api("/api/download?dataset=" + encodeURIComponent(id) + "&name=coastal-replay.json");
      if (lastJob?.id === id && selectionVersion === version) { customReplay = result; show(true); }
    } catch (e) { fault = tr("loadError") + " " + e.message; }
    finally { fetching = false; updateActions(); }
  });
  for (const id of ["site", "policy", "radio","date"]) el(id).addEventListener("change", () => {
    selectionVersion++; customReplay = null; fault = ""; show(true);
  });
  el("weather-time").addEventListener("input", draw);
  el("time").addEventListener("input", () => { stop(); draw(); });
  el("back-pilot").addEventListener("click", () => { selectionVersion++; customReplay = null; el("date").value = payload.date; show(true); });
  el("rewind").addEventListener("click", () => { stop(); el("time").value = 0; draw(); });
  el("save-map").addEventListener("click", () => canvas.toBlob(blob => {
    if (blob) downloadBlob(blob,"image/png",fileName("map"));
  },"image/png"));
  el("play").addEventListener("click", () => {
    if (timer) { stop(); return; }
    if (+el("time").value === run.frames.length - 1) { el("time").value = 0; draw(); }
    playbackIcon(true);
    let previous = performance.now(), seconds = run.frames[Number(el("time").value)][0];
    timer = setInterval(() => {
      const now = performance.now();
      seconds += (now-previous)/1000 * parseInt(el("speed").value,10);
      previous = now;
      const index = frameAt(seconds);
      if (index !== Number(el("time").value)) { el("time").value = index; draw(); }
      if (+el("time").value === run.frames.length - 1) stop();
    }, 100);
  });
  return {open, stop, updateJobs, setEngine};
})();
