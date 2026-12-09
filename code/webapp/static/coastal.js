"use strict";

const CoastalView = (() => {
  const el = (name) => document.getElementById("coastal-" + name);
  const tr = (key, vars) => I18N.t("coastal." + key, vars);
  const policies = ["S1", "S2", "S3", "S4-P", "S4-T", "S5"];
  let payload, run, timer, sampledDistance, replayDay;
  let engineReady = false, engineOnline = false, submitting = false, jobs = [], campaignInputs;
  let selectionVersion = 0, selectedKey = "", activeReplay = "", replayError = "";
  let fault = "", campaignFault = "";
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
  let reviewLoading, reviewLanguage, bundledReports;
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
  const studySources = {"coastal-75":"coastal-all75", "coastal-42":archivedCampaign};
  const isReport = page => Object.hasOwn(studySources,page) || page === "campaign-report";
  const scenes = new Map();
  let activeSource = null;
  function openReport(page) {
    const mount = document.getElementById(page+"-mount");
    const workspace = document.getElementById("campaign-workspace");
    if (workspace.parentNode !== mount) {
      mount.append(workspace);
      document.getElementById("campaign-deep").open = false;
      el("more-charts").open = page === "campaign-report";
    }
    if (page === "coastal-42") { drawReview(); drawExhibits(); }
    const source = studySources[page] ?? el("report-source").value;
    if (source !== activeSource || reportError) loadReport(source);
    else drawReport();
  }
  function drawReport() {
    const page = document.body.dataset.view;
    if (!isReport(page)) return;
    const source = activeSource;
    const records = campaignReport?.rows;
    el("report-body").hidden = !records;
    if (!records) {
      el("report-status").textContent = reportError || tr(source ? "loading" : "awaitCampaign");
      return;
    }
    const selected = scenes.get(page) || "the-narrows|2.4";
    const [site,radio] = selected.split("|");
    const buttons = [];
    for (const [area,label] of [["the-narrows","The Narrows"],["rainsford","Rainsford"]]) {
      for (const band of ["2.4","5"]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "scenario-button";
        const value = area+"|"+band;
        button.textContent = label+" · "+band+" GHz";
        button.setAttribute("aria-pressed",String(selected === value));
        button.onclick = () => {
          scenes.set(page,value);
          drawReport();
          document.querySelector('#campaign-scenarios [aria-pressed="true"]').focus();
        };
        buttons.push(button);
      }
    }
    document.getElementById("campaign-scenarios").replaceChildren(...buttons);
    const groups = policies.map(policy => records.filter(r => r.site === site && r.policy === policy &&
      r.profile === (policy === "S1" ? "independent" : radio)));
    if (groups.some(group => !group.length)) {
      el("report-body").hidden = true; el("report-status").textContent = tr("noReport"); return;
    }
    const trend = new Map(groups[policies.indexOf("S4-T")].map(r => [r.date,(r.full ?? r.limit)/60]));
    const label = source;
    el("report-status").textContent = tr("reportScope",{source:label,days:trend.size});
    const featured = source === "coastal-all75";
    el("all75").hidden = !featured;
    document.getElementById("campaign-deep").hidden = !featured;
    const campaignPage = Object.hasOwn(studySources,page);
    document.getElementById("campaign-findings").hidden = !campaignPage;
    if (campaignPage) {
      el("report-status").textContent = "";
      StudyFindings.coastal(campaignReport,groups,site,radio,source);
    }
    if (featured) CoastalAllDays.render(campaignReport, groups, site, radio, reportPlot);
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
  async function loadReport(source) {
    const version = ++reportVersion;
    activeSource = source;
    campaignReport = null; reportError = ""; drawReport();
    if (!source) return;
    try {
      let rows;
      if (source === "coastal-all75" || source === archivedCampaign) {
        bundledReports ??= reviewFile("primary.json").catch(error => {
          bundledReports = null;
          throw error;
        });
        const catalog = await bundledReports;
        rows = source === archivedCampaign ? catalog : catalog.campaigns?.[source];
        if (!rows) throw Error(source);
      } else {
        rows = await api("/api/download?dataset="+encodeURIComponent(source)+"&name=campaign%2Freport.json");
      }
      if (version === reportVersion) campaignReport = rows;
    } catch {
      if (version === reportVersion) reportError = tr("noReport");
    }
    drawReport();
  }
  el("report-source").addEventListener("change", () => loadReport(el("report-source").value));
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
    const [rows, cols] = payload.maps[el("site").value].shape;
    return Math.min((canvas.width - 32) / cols, (canvas.height - 32) / rows);
  }
  function applyCamera(zoom, x, y) {
    const [rows, cols] = payload.maps[el("site").value].shape;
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
    const frame = run?.frames[idx];
    const map = payload.maps[el("site").value];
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
    if (!run) {
      el("water-legend").textContent = "";
      canvas.setAttribute("aria-label",el("source").textContent);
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
    drawWater(ctx,frame[0],scale,run.water);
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
    el("chart-readout").textContent = clock(frame[0]) + " · " + el("covered").textContent;
    el("radio-readout").textContent = clock(frame[0]) + " · " + el("distance").textContent;
    for (const [boat, offset] of [["a",1],["b",3]]) {
      const fields = el("boat-" + boat).querySelectorAll("dd");
      const previous = run.frames[idx-1];
      const travelled = sampledDistance[offset];
      fields[0].textContent = Math.round(frame[offset+1]) + ", " + Math.round(frame[offset]) + " m";
      fields[1].textContent = Math.round(travelled[idx]).toLocaleString(I18N.lang) + " m";
      fields[2].textContent = previous ? ((travelled[idx]-travelled[idx-1]) / (frame[0]-previous[0])).toLocaleString(I18N.lang,{maximumFractionDigits:2}) + " m/s" : "—";
    }
    for (const cursor of [el("cursor"),el("radio-cursor")]) {
      const x = chartX(frame[0]);
      cursor.setAttribute("x1", x); cursor.setAttribute("x2", x);
    }
    el("time").setAttribute("aria-valuetext", progress);
    canvas.setAttribute("aria-label", tr("mapAlt", {site: el("site").selectedOptions[0].text, policy: run.policy, progress}));
  }
  function drawHistory() {
    drawHistoryChart(graph,false);
    drawHistoryChart(el("radio-history"),true);
  }
  function drawHistoryChart(graph,radio) {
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

    const note = [tr(radio ? "radioCurve" : "coverCurve"), run.blackouts.length ? tr("radioBands") : "", tr("chartSeek")].filter(Boolean).join(" ");
    el(radio ? "radio-graph-title" : "graph-title").textContent = tr(radio ? "radioDistance" : "curve");
    graph.dataset.filename = fileName(radio ? "radio" : "sonar");
    el(radio ? "radio-history-note" : "history-note").textContent = note;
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
    put("line", {id:radio ? "coastal-radio-cursor" : "coastal-cursor", class:"time-cursor", x1:cx, x2:cx, y1:top,y2:bottom,stroke:"#233648","stroke-width":1,"stroke-dasharray":"3 3"});
  }
  new ResizeObserver(() => {
    const width = Math.round(graph.getBoundingClientRect().width);
    if (run && width > 0 && Math.max(250,width) !== chartWidth) drawHistory();
  }).observe(graph);
  function choice() {
    return {study:"coastal-all75", site:el("site").value, date:el("date").value,
      radio:el("radio").value, policy:el("policy").value};
  }
  function sameScenario(trace,c) {
    return trace && trace.site === c.site && trace.date === c.date && trace.policy === c.policy &&
      trace.profile === (c.policy === "S1" ? "independent" : c.radio);
  }
  function show() {
    const c = choice();
    el("content").classList.toggle("awaiting-coastal-replay",!run);
    el("map-name").textContent = el("site").selectedOptions[0].text;
    el("geography").textContent = tr(c.site === "rainsford" ? "islandNote" : "channelNote");
    el("radio").disabled = c.policy === "S1";
    el("save-map").disabled = !run;
    el("source").textContent = run ? c.date.slice(0,10)+" · "+c.policy+
      (c.policy === "S1" ? "" : " · "+c.radio+" GHz") : replayError || tr("readingReplay");
    updateActions();
    if (!run) { draw(); return; }
    replayDay = run.date;
    for (const boat of ["a","b"]) {
      const list = el("boat-"+boat).querySelector("dl");
      list.replaceChildren(...["gridPosition","travelled","sampleSpeed"].map(key => {
        const metric=document.createElement("div"), label=document.createElement("dt");
        label.textContent=tr(key);metric.append(label, document.createElement("dd"));return metric;
      }));
    }
    renderOutages();
    el("full-time").textContent = run.first_full_area_s == null ? tr("partial") : clock(run.first_full_area_s);
    el("time").max = run.frames.length-1;
    drawHistory(); playbackIcon(Boolean(timer)); draw();
  }
  async function selectReplay(force=false) {
    if (!payload) return;
    const c=choice();
    const completed=jobs.find(j=>j.action==="coastal" && j.status==="passed" &&
      j.request.study===c.study && j.request.site===c.site && j.request.date===c.date &&
      j.request.policy===c.policy && (c.policy==="S1" || j.request.radio===c.radio));
    const key=[c.site,c.date,c.policy==="S1"?"independent":c.radio,c.policy,completed?.id,
      Boolean(engineReady && campaignInputs?.archive)].join("|");
    if (key===selectedKey && !force) { show(); return; }
    selectedKey=key;
    const version=++selectionVersion;
    stop(); run=null; replayError=""; el("time").value=0;
    Object.assign(camera,{zoom:1,x:0,y:0}); pointers.clear(); show();
    try {
      let next;
      if (completed) next=await api("/api/download?dataset="+encodeURIComponent(completed.id)+"&name=coastal-replay.json");
      else if (sameScenario(payload.example,c)) next=payload.example;
      else if (engineReady && campaignInputs?.archive) {
        const params=new URLSearchParams({dataset:c.study,site:c.site,date:c.date,radio:c.radio,policy:c.policy});
        next=await api("/api/trace?"+params);
      } else throw Error(tr(engineOnline && !campaignInputs ? "update75" : "archiveNeeded"));
      if(version!==selectionVersion) return;
      if(!sameScenario(next,c)) throw Error(tr("noDateCase"));
      sampledDistance={};
      for (const offset of [1,3]) {
        let total=0;
        sampledDistance[offset]=next.frames.map((f,i,frames)=>{
          if(i) total+=Math.hypot(f[offset]-frames[i-1][offset],f[offset+1]-frames[i-1][offset+1]);
          return total;
        });
      }
      run=next; activeReplay=completed?.id || "";
    } catch (error) {
      if(version!==selectionVersion) return;
      replayError=error.message; activeReplay="";
    }
    show();
  }
  async function open() {
    if (!payload) {
      el("status").textContent=tr("loading");
      try {
        bundledReports ??= reviewFile("primary.json").catch(error=>{bundledReports=null; throw error;});
        const data=(await bundledReports).campaigns["coastal-all75"].preview;
        if(!payload) {
          payload=data;
          el("date").replaceChildren(...data.calendar.map(d=>new Option(d.slice(0,10),d)));
        }
      } catch { el("status").textContent=tr("fail"); return; }
    }
    el("status").textContent=""; el("content").hidden=false;
    for(const opt of el("policy").options) opt.textContent=opt.value+" · "+tr("short"+opt.value);
    await selectReplay();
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
    if (!run) return;
    stop(); el("time").value=frameAt(seconds); draw();
  }
  function chartSeconds(event) {
    const box=event.currentTarget.getBoundingClientRect();
    const x=(event.clientX-box.left)*chartWidth/box.width;
    return clamp((x-51)/(chartWidth-68)*chartEnd,0,run.restricted_s);
  }
  for(const plot of [graph,el("radio-history")]) {
    plot.addEventListener("click",event=>{ if(run) seekMap(chartSeconds(event)); });
    plot.addEventListener("keydown",event=>{
      if(!run || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
      event.preventDefault(); stop();
      el("time").value=clamp(Number(el("time").value)+(event.key==="ArrowLeft"?-1:1),0,run.frames.length-1);
      draw();
    });
  }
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
  function progressBar(id, job, batch) {
    const bar=el(id), output=el(batch ? "campaign-status" : "job-status");
    bar.hidden=!job;
    if(!job) return;
    const done=job.done || 0, total=job.total || 1;
    bar.max=total; bar.value=job.status==="passed" ? total : done;
    const status=I18N.t("job.status."+job.status);
    output.textContent=status+(batch ? " · "+tr("campaignProgress",{done,total}) :
      (job.status==="running" && total>1 ? " · "+tr("simulationClock",{done:clock(done),total:clock(total)}) : ""));
    if(job.status==="failed") output.textContent+=" · "+job.message;
  }
  function updateActions() {
    const c=choice(), busy=j=>j && ["queued","running","packaging"].includes(j.status);
    const single=jobs.find(j=>j.action==="coastal" && j.request.study===c.study && j.request.site===c.site &&
      j.request.date===c.date && j.request.policy===c.policy && (c.policy==="S1" || j.request.radio===c.radio));
    const batch=jobs.find(j=>j.action==="coastal-campaign" && j.request.study===c.study);
    const supported=engineReady && campaignInputs?.dates===75 && campaignInputs.missions===1650;
    el("run").disabled=!supported || !campaignInputs.calendar.includes(c.date) || submitting || Boolean(busy(single));
    el("campaign").disabled=!supported || campaignInputs.fields!==75 || submitting || Boolean(busy(batch));
    el("job-status").textContent=supported ? "" : tr(engineOnline ? (campaignInputs === undefined ? "loading" : "update75") : "needsEngine");
    el("campaign-status").textContent=supported && campaignInputs.fields!==75 ? tr("campaignFields",campaignInputs) : "";
    progressBar("single-progress",single,false); progressBar("batch-progress",batch,true);
    if(fault) el("job-status").textContent=fault;
    if(campaignFault) el("campaign-status").textContent=campaignFault;
    const complete=jobs.filter(j=>j.action==="coastal-campaign" && j.status==="passed");
    const reports = el("report-source");
    const availableReports = complete.map(j=>j.id);
    document.getElementById("job-report-link").hidden = !availableReports.length;
    if (Array.from(reports.options,o=>o.value).join(",") !== availableReports.join(",")) {
      const previous = reports.value;
      reports.replaceChildren(...availableReports.map(id=>new Option(id,id)));
      reports.value = availableReports.includes(previous) ? previous : availableReports[0];
      if (reports.value !== previous && document.body.dataset.view === "campaign-report") loadReport(reports.value);
    }
  }
  function setEngine(online,supported,inputs) {
    const changed=engineReady!==(online && supported) || Boolean(campaignInputs?.archive)!==Boolean(inputs?.archive);
    engineReady=online && supported; engineOnline=online; campaignInputs=inputs;
    if(!engineReady) jobs=[];
    updateActions();
    if(changed && payload && document.body.dataset.view==="coastal") selectReplay();
  }
  function updateJobs(records) {
    jobs=records; updateActions();
    if(payload && document.body.dataset.view==="coastal") {
      const c=choice();
      const completed=records.find(j=>j.action==="coastal" && j.status==="passed" && j.request.study===c.study &&
        j.request.date===c.date && j.request.site===c.site && j.request.policy===c.policy && (c.policy==="S1" || j.request.radio===c.radio));
      if(completed && completed.id!==activeReplay && !selectedKey.includes(completed.id)) selectReplay();
    }
  }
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
  el("campaign").addEventListener("click", () => launch("campaign", "coastal-campaign", {study:"coastal-all75"}));
  for (const id of ["site","policy","radio","date"]) el(id).addEventListener("change",()=>{
    fault=""; selectReplay(true);
  });
  el("time").addEventListener("input", () => { stop(); draw(); });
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
  return {open, openReport, isReport, stop, updateJobs, setEngine};
})();

const CoastalAllDays = (() => {
  const panel = () => document.getElementById("coastal-all75");
  const tx = (en,it) => I18N.lang === "it" ? it : en;
  const avg = a => a.length ? a.reduce((sum,v)=>sum+v,0)/a.length : null;
  const num = (x, digits=1) => Number.isFinite(x)
    ? x.toLocaleString(I18N.lang,{maximumFractionDigits:digits}) : "—";
  const ratio = (a,b) => b ? a+"/"+b+" ("+num(100*a/b)+"%)" : "—";
  const range = ([a,b],digits=0) => num(a,digits) === num(b,digits) ? num(a,digits) : num(a,digits)+" – "+num(b,digits);
  const KNOT = 1852/3600;
  const cruise = 4*KNOT;
  const mechanical = (100*cruise+150*cruise**2)*cruise;
  const loads = {low:[.80,0,5], central:[.65,250,4], high:[.50,500,3]};
  let topic="overview", motor="central", board="3", day="", lastReport, lastKey;
  function energy(row, access, motorProfile=motor, computer=board) {
    const [eff,idleW,knots]=loads[motorProfile];
    const watts=mechanical/eff, stop=row.full ?? row.end;
    const elec=7+54+Number(computer);
    const surveyWh=(boats,wait)=>(boats*stop*(watts+elec)-(watts-idleW)*wait)/3600;
    const [least,most]=row.idleRange;
    const wh=[surveyWh(2,most),surveyWh(2,least)];
    const boatWh=row.free.map((free,i)=>[surveyWh(1,Math.min(free,most)),surveyWh(1,Math.max(0,least-row.free[1-i]))]);
    const metres=row.insideM.map((d,i)=>d===null ? null : d+access.approach_to_start_m[i]);
    const returnWh=metres.map(d=>d===null ? null : d/(knots*KNOT)*(watts+7+Number(computer))/3600);
    return {wh,boatWh,metres,returnWh};
  }
  function interval(values) {
    if (values.length<2) return [null,null];
    // Percentile bootstrap, 2,000 resamples of paired dates, fixed seed.
    let seed=751650;
    const means=[];
    for (let b=0;b<2000;b++) {
      let sum=0;
      for (let j=0;j<values.length;j++) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        sum+=values[Math.floor(seed/4294967296*values.length)];
      }
      means.push(sum/values.length);
    }
    means.sort((a,b)=>a-b);
    const quantile=q=>{
      const i=q*(means.length-1),k=Math.floor(i);
      return means[k]+(i-k)*(means[k+1]-means[k]);
    };
    return [quantile(.025),quantile(.975)];
  }
  const once = (parent,tag,content,cls) => {
    const e=document.createElement(tag);
    if (content!==undefined) e.textContent=content;
    if (cls) e.className=cls;
    parent.append(e);
    return e;
  };
  function render(report,groups,site,radio,plot) {
    const dates=groups[0].map(r=>r.date).sort();
    if (!dates.includes(day)) day=dates[0];
    const key=[site,radio,I18N.lang,topic,day,motor,board].join("/");
    if (lastReport===report && lastKey===key) return;
    const root=panel();
    root.replaceChildren();
    const update=()=>render(report,groups,site,radio,plot);
    const nav=once(root,"div",undefined,"campaign-nav");
    const topics={overview:tx("Overview","Panoramica"),rq1:"RQ1 · "+tx("Short queue","Coda corta"),
      rq2:"RQ2 · "+tx("Long queue","Coda lunga"),rq3:"RQ3 · "+tx("Warnings","Avvisi"),
      energy:tx("Energy and return","Energia e rientro"),missions:tx("Daily missions","Missioni per data")};
    for (const [id,label] of Object.entries(topics)) {
      const button=once(nav,"button",label,"button secondary small");
      button.type="button";
      button.setAttribute("aria-pressed",String(topic===id));
      button.onclick=()=>{topic=id;update();root.querySelector('[aria-pressed="true"]').focus();};
    }
    const card=once(root,"article",undefined,"card campaign-card");
    const place=site==="rainsford" ? "Rainsford Island" : "The Narrows";
    const context=place+" · "+radio+" GHz";
    const titles={
      overview:tx("When did the two boats finish the survey?","Quando hanno finito il rilievo le due barche?"),
      rq1:tx("Advance orders versus a short queue","Ordini anticipati e coda corta"),
      rq2:tx("Advance orders versus a long queue","Ordini anticipati e coda lunga"),
      rq3:tx("Which outages did each predictor anticipate?","Quali disconnessioni ha anticipato ciascun predittore?"),
      energy:tx("Survey energy and extra energy to return","Energia del rilievo ed energia aggiuntiva per il rientro"),
      missions:tx("What happened on each date?","Che cosa è successo in ciascuna giornata?")};
    once(card,"p",context+" · "+dates.length+" "+tx("dates","giornate"),"card-kicker");
    once(card,"h2",titles[topic]);
    const note=(en,it)=>once(card,"p",tx(en,it),"campaign-note");
    const controls=once(card,"div",undefined,"campaign-controls");
    function select(label, options, value, change) {
      const wrap=once(controls,"label",undefined,"field");
      once(wrap,"span",label);
      const input=once(wrap,"select");
      for (const [val,text] of options) input.add(new Option(text,val));
      input.value=value;
      input.onchange=()=>{change(input.value);update();Array.from(root.querySelectorAll(".campaign-controls select"))[Array.from(controls.querySelectorAll("select")).indexOf(input)]?.focus();};
    }
    if (topic==="missions") select(tx("Survey date (UTC)","Data del rilievo (UTC)"),dates.map(d=>[d,d.slice(0,16).replace("T"," ")]),day,v=>{day=v;});
    if (["rq1","rq2","missions","energy"].includes(topic)) {
      select(tx("Motor load","Carico motori"),[["low",tx("Low","Basso")],["central",tx("Central","Centrale")],["high",tx("High","Alto")]],motor,v=>{motor=v;});
      select(tx("Computer per boat","Computer per barca"),[["3","Raspberry Pi 4 · 3 W"],["5","Jetson Nano · 5 W"],["10","Jetson Nano · 10 W"]],board,v=>{board=v;});
    }
    const filename=(name)=>["all75",site,radio,topic,name,motor,board,I18N.lang].join("-");
    function table(title,heads,rows,slug) {
      const head=once(card,"div",undefined,"campaign-table-head");
      once(head,"h3",title);
      const save=once(head,"button","CSV","button secondary small");
      save.type="button"; save.setAttribute("aria-label",title+" (CSV)");
      save.onclick=()=>downloadBlob("\uFEFF"+[heads,...rows].map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(",")).join("\r\n")+"\r\n","text/csv;charset=utf-8",filename(slug)+".csv");
      const wrap=once(card,"div",undefined,"coastal-table");
      const grid=once(wrap,"table");
      grid.setAttribute("aria-label",title+" · "+context);
      const header=grid.createTHead().insertRow();
      for (const h of heads) once(header,"th",h).scope="col";
      const body=grid.createTBody();
      for (const row of rows) {
        const tr=body.insertRow();
        row.forEach((v,i)=>{const c=once(tr,i?"td":"th",v);if(!i)c.scope="row";});
      }
    }
    function chart(title,slug,draw) {
      const fig=once(card,"figure",undefined,"campaign-figure");
      const head=once(fig,"div",undefined,"campaign-table-head");
      once(head,"figcaption",title+" · "+context);
      const button=once(head,"button","PNG","button secondary small chart-export");
      const box=once(fig,"div",undefined,"chart");
      box.id="all75-figure-"+slug;
      button.dataset.chart=box.id;button.type="button";button.setAttribute("aria-label",title+" (PNG)");
      draw(box.id);
      box.querySelector("svg").dataset.filename=filename(slug)+".png";
    }
    const strategy=tx("Strategy","Strategia"), cover=tx("Coverage (%)","Copertura (%)");
    const e=r=>energy(r,report.access[site]);
    const meanRange=rs=>[avg(rs.map(x=>x[0])),avg(rs.map(x=>x[1]))];
    if (topic==="overview") {
      note("A date counts as completed when the two sonars together have observed every target pixel. All 75 dates stay in the denominator through minute 450.",
        "Una giornata conta come completata quando i due sonar hanno osservato insieme tutti i pixel bersaglio. Tutte le 75 date restano nel denominatore fino al minuto 450.");
      chart(tx("Surveys completed over time","Rilievi completati nel tempo"),"timeline",id=>{
        const lines=groups.map(g=>{
          const events=g.filter(r=>r.full!==null).map(r=>r.full/60).sort((a,b)=>a-b);
          return {name:g[0].policy,points:[[0,0],...events.map((t,i)=>[t,100*(i+1)/g.length]),[450,100*events.length/g.length]]};
        });
        plot(id,titles.overview+" · "+context,450,100,tx("Elapsed minutes","Minuti trascorsi"),tx("Completed dates (%)","Giornate completate (%)"),lines,"step");
      });
      const marks=[300,360,420,450];
      table(tx("Completed by each time","Completamenti entro ciascuna soglia"),[strategy,...marks.map(t=>t+" min")],groups.map(g=>[g[0].policy,...marks.map(t=>ratio(g.filter(r=>r.full!==null && r.full<=t*60).length,g.length))]),"checkpoints");
      table(tx("Observed outcomes","Esiti osservati"),[strategy,tx("Complete / dates","Complete / date"),tx("Mean time if complete (min)","Tempo medio se completa (min)"),tx("Incomplete","Incomplete"),tx("Mean coverage if incomplete (%)","Copertura media se incompleta (%)"),tx("Repeats / target pixel¹","Ripetizioni / pixel bersaglio¹")],groups.map(g=>{
        const ok=g.filter(r=>r.full!==null),partial=g.filter(r=>r.full===null);
        return [g[0].policy,ratio(ok.length,g.length),num(avg(ok.map(r=>r.full/60))),partial.length,num(avg(partial.map(r=>r.coverage)),2),num(avg(g.map(r=>r.repeats)),3)];
      }),"outcomes");
      note("¹ Repeated sonar observations through the end of the recorded mission, averaged over all dates.","¹ Osservazioni sonar ripetute fino al termine della missione registrata, mediate su tutte le date.");
    }
    if (topic==="rq1" || topic==="rq2") {
      const ref=topic==="rq1"?"S2":"S3";
      const baseline=new Map(groups.find(g=>g[0].policy===ref).map(r=>[r.date,r]));
      const paired=["S4-T","S4-P"].map(p=>{
        const pairs=groups.find(g=>g[0].policy===p).map(a=>[a,baseline.get(a.date)]);
        const both=pairs.filter(([a,b])=>a.full!==null && b.full!==null);
        const delta=both.map(([a,b])=>(a.full-b.full)/60);
        return {p,pairs,both,delta,ci:interval(delta)};
      });
      note("Each row compares the predictor with "+ref+" on the same dates. Positive differences mean more time, energy or repeated observations for the predictor.",
        "Ogni riga confronta il predittore con "+ref+" sulle stesse date. Differenze positive indicano più minuti, Wh o osservazioni ripetute per il predittore.");
      table(tx("Who completed on the same date?","Chi ha completato il rilievo nella stessa data?"),[tx("Pair","Coppia"),tx("Both","Entrambe"),tx("Predictor only","Solo predittore"),tx("Only ","Solo ")+ref,tx("Neither","Nessuna"),tx("Dates","Date")],paired.map(({p,pairs,both})=>[p+" / "+ref,both.length,pairs.filter(([a,b])=>a.full!==null&&b.full===null).length,pairs.filter(([a,b])=>a.full===null&&b.full!==null).length,pairs.filter(([a,b])=>a.full===null&&b.full===null).length,pairs.length]),"paired-outcomes");
      table(tx("Time and energy for the same completed area","Tempo ed energia per la stessa area completata"),[tx("Difference","Differenza"),tx("Common dates","Date comuni"),"Δ min",tx("95% CI (min)","IC 95% (min)"),"Δ Wh",tx("Δ repeats / pixel¹","Δ ripetizioni / pixel¹")],paired.map(({p,pairs,both,delta,ci})=>[p+" − "+ref,both.length,num(avg(delta),2),ci[0]===null?"—":ci.map(x=>num(x,2)).join(" … "),num(avg(both.map(([a,b])=>e(a).wh[0]-e(b).wh[0]))),num(avg(pairs.map(([a,b])=>a.repeats-b.repeats)),3)]),"paired-differences");
      note("Time and fleet energy use dates where both completed. The 95% interval resamples these paired dates 2,000 times. ¹ Repeat differences use all 75 dates through the recorded end.",
        "Tempo ed energia della flotta usano le date completate da entrambe. L’intervallo al 95% ricampiona 2.000 volte queste date appaiate. ¹ Le ripetizioni usano tutte le 75 date fino al termine registrato.");
      const intervals=paired.filter(r=>r.ci[0]!==null);
      if(intervals.length) chart(tx("Mean paired time difference and 95% interval","Differenza media di tempo appaiata e intervallo al 95%"),"time-ci",id=>contrastChart(id,intervals.map(r=>({comparison:r.p+" minus "+ref,mean_difference_s:avg(r.delta),ci_low_s:r.ci[0],ci_high_s:r.ci[1]})),titles[topic]+" · "+context,undefined,{label:"Δ min",unit:"min",left:tx("Predictor faster","Predittore più rapido"),right:tx("Predictor slower","Predittore più lento")}));
      if(topic==="rq2") {
        table(tx("Communication, storage and computation","Comunicazione, memoria e calcolo"),[strategy,tx("Order payload (kB)","Dati ordini (kB)"),"MAC (kB)",tx("Peak queue IDs (B / boat)","Picco ID in coda (B / barca)"),tx("Host CPU (s / mission)","CPU host (s / missione)"),tx("Predictor (µs / call)","Predittore (µs / chiamata)")],groups.filter(g=>["S3","S4-T","S4-P"].includes(g[0].policy)).map(g=>[g[0].policy,num(avg(g.map(r=>r.orders)),2),num(avg(g.map(r=>r.mac))),Math.max(...g.map(r=>r.peakBytes)),num(avg(g.map(r=>r.cpu)),2),num(report.benchmarks[site][g[0].policy],2)]),"resources");
        note("Traffic and mission CPU are means over 75 full recordings. Queue storage is the largest waiting queue on one boat, at 4 B per ID. Per-call CPU comes from the separate host benchmark.",
          "Traffico e CPU di missione sono medie su 75 registrazioni integrali. La memoria è il picco della coda in attesa su una barca, con 4 B per ID. I µs per chiamata provengono dal benchmark separato sull’host.");
      }
      const extremes=paired.flatMap(({p,both})=>{
        if(!both.length)return [];
        const sorted=[...both].sort(([a,b],[c,d])=>(a.full-b.full)-(c.full-d.full));
        return [...new Set([sorted[0],sorted.at(-1)])].map(([a,b])=>[p+" − "+ref,a.date.slice(0,10),num((a.full-b.full)/60,2),num(a.travel-b.travel,2),num((a.no_pass_offline-b.no_pass_offline)/60,2)]);
      });
      table(tx("Smallest and largest paired time differences","Differenze di tempo minime e massime"),[tx("Difference","Differenza"),"UTC","Δ min","Δ km",tx("Δ offline without pass (boat-min)","Δ offline senza passata (barca-min)")],extremes,"extremes");
    }
    if (topic==="rq3") {
      const probes=report.references.filter(r=>r.site===site && r.profile===radio);
      const totals=["motion","persistence"].map(k=>{
        const scores=probes.map(r=>r.scores[k]),sum=key=>scores.reduce((a,v)=>a+v[key],0);
        const hits=sum("hits"),miss=sum("misses"),falseAlerts=sum("false_alarms");
        return {name:k==="motion"?"S4-T":"S4-P",hits,events:hits+miss,falseAlerts,alerts:hits+falseAlerts,lead:avg(scores.flatMap(v=>v.lead_s))};
      });
      note("Both predictors saw the same fixed routes and radio observations on 75 dates. Lead time averages detected outages only. A dash indicates a zero denominator.",
        "Entrambi i predittori hanno visto le stesse rotte fisse e osservazioni radio su 75 date. Il preavviso medio usa solo le disconnessioni anticipate. Il trattino indica un denominatore nullo.");
      table(tx("Warnings on common routes","Avvisi sulle rotte comuni"),[strategy,tx("Detected / outages","Anticipate / disconnessioni"),tx("False / warnings issued","Falsi / avvisi emessi"),tx("Mean lead (s)","Preavviso medio (s)")],totals.map(v=>[v.name,ratio(v.hits,v.events),v.alerts?ratio(v.falseAlerts,v.alerts):"0/0 (—)",num(v.lead,2)]),"reference");
      const observed=totals.filter(v=>v.events);
      if(observed.length) chart(tx("Outages anticipated","Disconnessioni anticipate"),"recall",id=>barChart(id,observed.map(v=>({name:v.name,value:100*v.hits/v.events,label:ratio(v.hits,v.events)})),{title:titles.rq3+" · "+context,unit:"%",max:100,ticks:[0,25,50,75,100]}));
    }
    if (topic==="energy") {
      const load=loads[motor],watts=mechanical/load[0];
      note("Per boat: "+num(watts,0)+" W moving, "+load[1]+" W waiting, sonar 54 W during survey, radio ≤7 W and computer "+board+" W throughout. The survey stops at first full coverage or the recorded end.",
        "Per barca: "+num(watts,0)+" W in movimento, "+load[1]+" W in attesa, sonar 54 W durante il rilievo, radio ≤7 W e computer "+board+" W sempre accesi. Il rilievo termina alla prima copertura integrale o alla fine della registrazione.");
      table(tx("Survey energy · mean per mission","Energia del rilievo · media per missione"),[strategy,cover,tx("Distinct ha","ha distinti"),"Wh / "+tx("fleet","flotta"),"Wh / ha","Wh A","Wh B"],groups.map(g=>{
        const vals=g.map(e);
        return [g[0].policy,num(avg(g.map(r=>r.coverage)),2),num(avg(g.map(r=>r.areaHa)),2),range(meanRange(vals.map(v=>v.wh))),range(meanRange(g.filter(r=>r.areaHa>0).map(r=>e(r).wh.map(x=>x/r.areaHa))),1),range(meanRange(vals.map(v=>v.boatWh[0]))),range(meanRange(vals.map(v=>v.boatWh[1])))];
      }),"survey-energy");
      note("Each row averages 75 missions. Wh/ha is computed per mission using distinct mapped area. Ranges bound how S5 split its waiting time between boats and phases.",
        "Ogni riga riassume 75 missioni. I Wh/ha si calcolano per missione sugli ettari distinti rilevati. Gli intervalli delimitano come S5 può aver distribuito l’attesa fra barche e fasi.");
      table(tx("Estimated survey energy by component · fleet Wh","Energia stimata per componente · Wh della flotta"),[strategy,tx("Propulsion","Propulsione"),"Sonar",tx("Radio ceiling","Tetto radio"),"Computer"],groups.map(g=>{
        const hours=2*avg(g.map(r=>r.full??r.end))/3600, total=meanRange(g.map(r=>e(r).wh));
        return [g[0].policy,range(total.map(w=>w-hours*(54+7+Number(board)))),num(hours*54),num(hours*7),num(hours*Number(board))];
      }),"components");
      const intensities=groups.map(g=>{
        const values=g.filter(r=>r.areaHa>0).map(r=>e(r).wh.map(n=>n/r.areaHa));
        const [lo,hi]=meanRange(values);
        return {name:g[0].policy,value:lo,lo,hi,label:range([lo,hi],1)};
      });
      chart(tx("Energy per distinct hectare surveyed","Energia per ettaro distinto rilevato"),"wh-ha",id=>barChart(id,intensities,{title:titles.energy+" · "+context,unit:"Wh/ha",digits:1}));
      const partial=groups.map(g=>g.filter(r=>r.full===null)).filter(g=>g.length);
      if(partial.length) table(tx("Incomplete missions only · mean at recorded end","Sole missioni incomplete · media al termine registrato"),[strategy,tx("Dates","Date"),cover,tx("Distinct ha","ha distinti"),"Wh / "+tx("fleet","flotta"),"Wh / ha"],partial.map(g=>[g[0].policy,g.length,num(avg(g.map(r=>r.coverage)),2),num(avg(g.map(r=>r.areaHa)),2),range(meanRange(g.map(r=>e(r).wh))),range(meanRange(g.filter(r=>r.areaHa>0).map(r=>e(r).wh.map(n=>n/r.areaHa))),1)]),"incomplete-energy");
      const port=site==="rainsford"?"Houghs Neck":"Georges Island";
      table(tx("Additional return to ","Rientro aggiuntivo a ")+port,[strategy,"km A","Wh A","km B","Wh B","Wh / "+tx("fleet","flotta")],groups.map(g=>{
        const vals=g.map(e);
        return [g[0].policy,...[0,1].flatMap(i=>[num(avg(vals.map(v=>v.metres[i]/1000)),2),num(avg(vals.map(v=>v.returnWh[i])))]),num(avg(vals.map(v=>v.returnWh[0]+v.returnWh[1])))];
      }),"return");
      note("Modelled water route from each survey endpoint via its entrance to the harbour access. Return speed "+load[2]+" kn, sonar off. These Wh are extra; outward travel and ideal completion are excluded.",
        "Percorso navigabile modellato da ogni posizione finale, attraverso l’ingresso del rilievo, fino all’accesso al porto. Rientro a "+load[2]+" nodi con sonar spento. Questi Wh sono aggiuntivi. Avvicinamento e recupero ideale sono esclusi.");
      const links=once(card,"p",undefined,"campaign-sources");
      for(const [label,url] of [["WAM-V 16","https://oceanpowertechnologies.com/products/unmanned-surface-vehicles/wam-v-16/"],["R2Sonic · Tbl. 12","https://www.ilinks.us/documents/R2Sonic%202024%20Operation%20Manual%20v4.1%20r001-20120329.pdf#page=121"],["BulletAC-IP67","https://techspecs.ui.com/uisp/wireless/bulletac-ip67"],["Raspberry Pi","https://www.raspberrypi.com/documentation/computers/raspberry-pi.html"],["Jetson Nano","https://forums.developer.nvidia.com/t/how-to-set-jetson-nano-cpu-frequency/164062"]]){
        const a=once(links,"a",label);a.href=url;
      }
    }
    if(topic==="missions"){
      const rows=groups.map(g=>g.find(r=>r.date===day));
      table(tx("Observed and projected survey times","Tempi osservati e proiezioni di completamento"),[strategy,tx("Outcome","Esito"),cover,tx("Observed (min)","Osservati (min)"),tx("Extra ideal (min)","Altri min ideali"),tx("Total to 100% (min)","Totale al 100% (min)")],rows.map(r=>{
        const full=r.full!==null;
        const outcome=full?tx("Complete","Completa"):r.passesDone?tx("Passes ended with gaps","Passate finite con lacune"):tx("Time limit","Limite di tempo");
        return [r.policy,outcome,num(r.coverage,3),num((r.full??r.end)/60,2),full?"—":num(r.extraS===null?null:r.extraS/60,2),full?num(r.full/60,2)+" · "+tx("observed","osservato"):r.extraS===null?"—":num((r.end+r.extraS)/60,2)+" · "+tx("estimated","stimato")];
      }),day.slice(0,10)+"-time");
      note("Ideal recovery visits the centres of all remaining pixels on two parallel water routes at 4 kn, with calm water, radio contact and instantaneous turns. Elapsed time uses the longer route. These estimates are excluded from the observed curves and paired times.",
        "Il recupero ideale visita i centri di tutti i pixel residui su due percorsi navigabili paralleli a 4 nodi, con mare calmo, contatto radio e svolte istantanee. Vale la durata del percorso più lungo. Le stime sono escluse dalle curve osservate e dai tempi appaiati.");
      table(tx("Work and energy on this date","Lavoro ed energia nella giornata"),[strategy,"km¹",tx("Offline without a pass¹ (boat-min)","Offline senza passata¹ (barca-min)"),tx("Distinct ha","ha distinti"),tx("Survey Wh","Wh rilievo"),"Wh / ha",tx("Return A (km / Wh)","Rientro A (km / Wh)"),tx("Return B (km / Wh)","Rientro B (km / Wh)")],rows.map(r=>{
        const v=e(r);
        return [r.policy,num(r.travel,2),num(r.no_pass_offline/60),num(r.areaHa,2),range(v.wh),r.areaHa?range(v.wh.map(n=>n/r.areaHa),1):"—",...[0,1].map(i=>num(v.metres[i]/1000,2)+" / "+num(v.returnWh[i],0))];
      }),day.slice(0,10)+"-energy");
      note("¹ Distance and offline time without an active pass use both boats over the full recording.","¹ Distanza e tempo offline senza passata attiva comprendono entrambe le barche fino al termine della registrazione.");
    }
    lastKey=key;lastReport=report;
  }
  return {render,energy};
})();

/* Primary research findings shared by the grid and the two coastal study pages. */
const StudyFindings = (() => {
  const tx = (en,it) => I18N.lang === "it" ? it : en;
  const avg = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
  const number = (v, digits=1) => Number.isFinite(v) ? v.toLocaleString(I18N.lang,{maximumFractionDigits:digits}) : "—";
  const delta = (v,digits) => v>0 ? "+"+number(v,digits) : number(v,digits);
  const fraction = (n,total) => total ? number(100*n/total)+"% ("+n+"/"+total+")" : "— (0/0)";

  function table(headers, rows, title, filename) {
    const cells = row => row.map((v,i)=> i ? "<td>"+esc(v)+"</td>" : '<th scope="row">'+esc(v)+"</th>").join("");
    const div = document.createElement("div");
    div.className = "study-table";
    div.innerHTML = '<div class="table-scroll"><table aria-label="'+esc(title)+'"><thead><tr>'+
      headers.map(v=>'<th scope="col">'+esc(v)+'</th>').join("")+'</tr></thead><tbody>'+
      rows.map(row=>"<tr>"+cells(row)+"</tr>").join("")+'</tbody></table></div>';
    const link=document.createElement("button");
    link.type="button";link.className="text-button study-download";link.textContent=tx("Download CSV","Scarica CSV");
    link.setAttribute("aria-label",title+" (CSV)");
    link.onclick=()=>downloadBlob("\uFEFF"+[headers,...rows].map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(",")).join("\r\n")+"\r\n","text/csv;charset=utf-8",filename+".csv");
    div.append(link);
    return div;
  }

  function cards(root,context) {
    root.replaceChildren();
    root.className="study-cards";
    const tag=tx("Strategy","Strategia");
    function card(kicker,title,note) {
      const item=document.createElement("article");
      item.className="card study-card";
      item.innerHTML='<header><span class="card-kicker">'+esc(kicker)+'</span><h2>'+esc(title)+'</h2></header>';
      if(note) {
        const p=document.createElement("p");p.className="study-note";p.textContent=note;item.append(p);
      }
      root.append(item);
      return item;
    }
    function completion(rows,limit) {
      const title=tx("Which strategies finished the survey?","Quali strategie hanno finito il rilievo?");
      const item=card(tx("Mission outcomes","Esiti delle missioni"),title,tx("Full coverage within ","Copertura integrale entro ")+limit+" min.");
      const box=document.createElement("div");box.className="chart";box.id=root.id+"-success";
      const labels={
        "S1":tx("Fixed split","Divisione fissa"), "S2":tx("Short queue","Coda corta"),
        "S3":tx("Long queue","Coda lunga"), "S4-P":tx("Persistence","Persistenza"),
        "S4-T":tx("Trend","Trend"), "S5":tx("Rendezvous","Incontro")
      };
      const top=25,step=31,left=142,span=206;
      let body=text(left,13,tx("Completed / attempted","Completate / previste"),"axis");
      rows.forEach(({name,n,total},i)=>{
        const y=top+i*step;
        body+=text(4,y+12,name+"  "+labels[name],"lbl")+ '<rect x="'+left+'" y="'+y+'" width="'+span+'" height="14" rx="3" fill="#eef1f4"/>'+
          '<rect x="'+left+'" y="'+y+'" width="'+(total?span*n/total:0)+'" height="14" rx="3" fill="'+(COLORS[name]||"#14759a")+'"/>'+
          text(left+span+12,y+12,n+" / "+total,"lbl");
      });
      box.innerHTML=chartShell(title,body,top+step*rows.length,425);
      box.querySelector("svg").dataset.filename=context+"-completions.png";
      const save=document.createElement("button");save.type="button";save.className="text-button study-download chart-export";
      save.dataset.chart=box.id;save.textContent=tx("Download PNG","Scarica PNG");save.setAttribute("aria-label",title+" (PNG)");
      item.append(box,save);
    }
    function data(kicker,title,note,headers,rows,slug) {
      card(kicker,title,note).append(table(headers,rows,title,context+"-"+slug));
    }
    return {completion,data,tag};
  }

  function coastal(report,groups,site,radio,source) {
    const prefix=[source,site,radio,I18N.lang].join("-");
    const {completion,data,tag}=cards(document.getElementById("campaign-findings"),prefix);
    const byPolicy=new Map(groups.map(g=>[g[0].policy,g]));
    const outcomes=groups.map(g=>({name:g[0].policy,n:g.filter(r=>r.full!=null).length,total:g.length}));
    completion(outcomes,groups[0][0].limit/60);
    const contrasts=[];
    for(const baseline of ["S2","S3"]) {
      const control=new Map(byPolicy.get(baseline).map(r=>[r.date,r]));
      for(const name of ["S4-T","S4-P"]) {
        const matched=byPolicy.get(name).map(r=>[r,control.get(r.date)]);
        const both=matched.filter(([a,b])=>a.full!=null && b.full!=null);
        contrasts.push([name+" − "+baseline,both.length,delta(avg(both.map(([a,b])=>(a.full-b.full)/60)),2),
          delta(avg(matched.map(([a,b])=>a.repeats-b.repeats)),3)]);
      }
    }
    data("RQ1 · RQ2",tx("How do advance orders change survey time?","Come cambiano i tempi con gli ordini anticipati?"),
      tx("A negative value means less time or less repeated coverage with the predictor. Mean time differences use dates when both strategies finished. Mean repeats per target pixel use all dates.",
        "Un valore negativo indica meno tempo o meno ripetizioni con il predittore. La differenza media in minuti usa le date in cui entrambe finiscono. Le ripetizioni per pixel bersaglio usano tutte le date."),
      [tx("Comparison","Confronto"),tx("Both finished","Date comuni"),"Δ min",tx("Δ repeats/pixel","Δ ripet./pixel")],contrasts,"matched-time");
    const hasEnergy=!!report.access;
    const cost=["S3","S4-T","S4-P"].map(name=>{
      const g=byPolicy.get(name), row=[name,number(avg(g.map(r=>r.orders)),2),number(avg(g.map(r=>r.mac)),1)];
      if(hasEnergy) row.push(number(avg(g.filter(r=>r.areaHa>0).map(r=>CoastalAllDays.energy(r,report.access[site],"central","3").wh[0]/r.areaHa)),1));
      return row;
    });
    data("RQ2",tx("What does coordination cost?","Quanto costa il coordinamento?"),
      tx("Mean radio traffic per mission. Orders are application payload. MAC includes protocol traffic.","Traffico medio per missione. Gli ordini contano i dati applicativi. Il traffico MAC include il protocollo.")+
      (hasEnergy?tx(" Survey energy uses central motor load and Raspberry Pi."," L’energia del rilievo assume carico motori centrale e Raspberry Pi."):""),
      [tag,tx("Orders (kB)","Ordini (kB)"),"MAC (kB)",...(hasEnergy?["Wh/ha"]:[])],cost,"resources");
    const refs=report.references.filter(r=>r.site===site && r.profile===radio);
    const forecasts=["motion","persistence"].map(k=>{
      const scores=refs.map(r=>r.scores[k]),sum=f=>scores.reduce((a,b)=>a+b[f],0);
      const hits=sum("hits"),falseAlarms=sum("false_alarms");
      return [k==="motion"?"S4-T":"S4-P",fraction(hits,hits+sum("misses")),fraction(falseAlarms,hits+falseAlarms),number(avg(scores.flatMap(s=>s.lead_s)),2)];
    });
    data("RQ3",tx("Which predictor warned in time?","Quale predittore ha avvisato in tempo?"),
      tx("Same radio observations on ","Stesse osservazioni radio su ")+refs.length+tx(" reference routes. Lead time uses detected outages."," rotte di riferimento. Il preavviso usa le disconnessioni anticipate."),
      [tag,tx("Detected / outages","Anticipate / interruzioni"),tx("False / alerts","Falsi / avvisi"),tx("Lead (s)","Anticipo (s)")],forecasts,"reference");
  }

  function grid(catalog) {
    const {completion,data,tag}=cards(document.getElementById("grid-findings"),"grid-"+I18N.lang);
    const groups=CORE.map(name=>catalog.runs.filter(r=>r.policy===name));
    completion(groups.map(g=>({name:g[0].policy,n:g.filter(r=>r.complete).length,total:g.length})),120);
    data("RQ1 · RQ2",tx("Time and repeat observations","Tempi e osservazioni ripetute"),
      tx("Means across six conditions. Each unfinished run contributes 120 minutes to restricted time.","Medie sulle sei condizioni. Nel tempo ristretto ogni missione incompleta contribuisce con 120 minuti."),
      [tag,tx("Restricted mean (min)","Tempo ristretto (min)"),tx("Repeat entries / mission","Ingressi ripetuti / missione")],
      groups.map(g=>[g[0].policy,number(avg(g.map(r=>r.restricted_s/60)),2),number(avg(g.map(r=>r.redundant)),1)]),"outcomes");
    data("RQ2",tx("How much data did each queue send?","Quanti dati ha trasmesso ciascuna coda?"),
      tx("Mean serialized payload per mission, including failed attempts in the attempted column.","Dati applicativi medi per missione. I tentativi comprendono anche gli invii falliti."),
      [tag,tx("Attempted (kB)","Tentati (kB)"),tx("Delivered (kB)","Consegnati (kB)")],
      groups.filter(g=>["S3","S4-T","S4-P"].includes(g[0].policy)).map(g=>[g[0].policy,number(avg(g.map(r=>r.attempted_bytes/1000)),2),number(avg(g.map(r=>r.delivered_bytes/1000)),2)]),"traffic");
    data("RQ3",tx("How reliable were the warnings?","Quanto erano affidabili gli avvisi?"),
      tx("Both predictors were scored on 180 fixed-route scenarios.","I due predittori sono valutati sugli stessi 180 scenari a rotta fissa."),
      [tag,tx("Detected / outages","Anticipate / interruzioni"),tx("False / alerts","Falsi / avvisi")],
      (catalog.warnings||[]).map(r=>[r.method==="trend"?"S4-T":"S4-P",fraction(r.true_positives,r.eligible_outages),fraction(r.false_positives,r.alerts)]),"warnings");
  }
  return {coastal,grid};
})();
