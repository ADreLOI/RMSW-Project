"""Publish verified review tables and report-ready PNGs from the two coastal studies."""

import argparse
import csv
import json
import math
import shutil
from pathlib import Path
from statistics import mean

from PIL import Image, ImageDraw, ImageFont


SITES = {"rainsford":"Rainsford", "the-narrows":"The Narrows"}
POLICIES = ("S2","S3","S4-T")
SIM = Path(__file__).resolve().parents[1]


def font(size):
    for name in ("DejaVuSans.ttf", "arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def dotplot(path, labels, points, axis, title):
    # One value and optional interval per labelled row, on a shared linear scale.
    width, left, right, top, dy = 1360, 360, 1250, 105, 50
    height = top + dy * len(labels) + 108
    image = Image.new("RGB",(width,height),"white")
    d = ImageDraw.Draw(image)
    dark, blue = "#192b40", "#2268ab"
    values = [v for point in points for v in point]
    lo, hi = min(0,min(values)), max(0,max(values))
    if hi <= lo:
        hi = lo + 1
    x = lambda v: left + (v-lo) * (right-left) / (hi-lo)
    d.text((24,20), title, font=font(30),fill=dark)
    for i in range(6):
        v = lo + i*(hi-lo)/5
        px = x(v)
        d.line((px,top-18,px,height-90),fill="#dbe2ea",width=2)
        d.text((px,height-78),f"{v:.2f}",font=font(20),fill=dark,anchor="mt")
    d.line((x(0),top-18,x(0),height-90),fill="#697a8b",width=2)
    for i,(label,point) in enumerate(zip(labels,points)):
        y = top + dy*i
        d.text((left-20,y),label,font=font(21),fill=dark,anchor="rm")
        center = x(point[0])
        if len(point)==3:
            for v in point[1:]:
                d.line((x(v),y-6,x(v),y+6),fill=blue,width=3)
            d.line((x(point[1]),y,x(point[2]),y),fill=blue,width=4)
        d.ellipse((center-7,y-7,center+7,y+7),fill=blue)
    d.text(((right+left)/2,height-28),axis,font=font(22),fill=dark,anchor="mm")
    image.save(path,dpi=(180,180))


def by_time(path, records, lang):
    image = Image.new("RGB",(1480,870),"white")
    d = ImageDraw.Draw(image)
    title = ("Quota di rilievi completati nel tempo" if lang=="it" else "Surveys completed over time")
    d.text((45,22),title,font=font(32),fill="#192b40")
    colors = {"S2":"#be5708","S3":"#007c76","S4-T":"#3057c8"}
    for i,(site,band) in enumerate((s,b) for s in SITES for b in ("2.4","5")):
        left, top = 80+(i%2)*715, 145+(i//2)*340
        width, height = 608,218
        d.text((left,top-52),f"{SITES[site]} · {band} GHz",font=font(24),fill="#192b40")
        for pct in (0,50,100):
            y=top+height*(1-pct/100)
            d.line((left,y,left+width,y),fill="#dbe2ea",width=2)
            d.text((left-6,y),f"{pct}%",font=font(17),fill="#36485a",anchor="rm")
        for minute in (0,150,300,450):
            d.text((left+width*minute/450,top+height+6),str(minute),font=font(18),fill="#36485a",anchor="mt")
        for policy in POLICIES:
            group = [r for r in records if (r["site"],r["profile"],r["policy"])==(site,band,policy)]
            times = sorted(r["full"] for r in group if r["full"] is not None)
            x,y = left,top+height
            for j,t in enumerate(times,1):
                xx,yy=left+width*t/27000,top+height*(1-j/len(group))
                d.line((x,y,xx,y,xx,yy),fill=colors[policy],width=3)
                x,y=xx,yy
            d.line((x,y,left+width,y),fill=colors[policy],width=3)
        d.text((left+width/2,top+height+38),"min",font=font(20),fill="#36485a",anchor="mt")
    for i,(name,color) in enumerate(colors.items()):
        x=500+i*155
        d.line((x,816,x+38,816),fill=color,width=5)
        d.text((x+44,816),name,font=font(23),fill="#192b40",anchor="lm")
    image.save(path,dpi=(180,180))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--supplement",type=Path,required=True)
    p.add_argument("--primary",type=Path,default=SIM/"results/coastal/20261202")
    p.add_argument("--out",type=Path,default=SIM/"results/coastal/20261203")
    p.add_argument("--web",type=Path,default=SIM.parent/"webapp/static/coastal-review")
    p.add_argument("--report-project",type=Path,help="Copy the English figures and compact LaTeX table to the separate report")
    args=p.parse_args()
    out,web=args.out,args.web
    out.mkdir(parents=True,exist_ok=True)
    web.mkdir(parents=True,exist_ok=True)
    load=lambda path:json.loads(path.read_text(encoding="utf-8"))
    report=load(args.primary/"report.json")
    records=report["rows"]
    trials=load(args.supplement/"supplement.json")
    design=load(args.supplement/"design.json")
    profile=load(args.supplement/"profile.json")
    conditions=("power-18","power-15","power-12","short","long","instant","beacon")
    lookup={(r["site"],r["date"],r["policy"],r["condition"]):r for r in trials}
    expected={(s,day,p,c) for s in SITES for day in design["days"] for p in POLICIES for c in conditions}
    if len(records)!=924 or len(trials)!=126 or set(lookup)!=expected:
        raise ValueError("Incomplete campaign")
    primary={(r["site"],r["date"],r["profile"],r["policy"]):r for r in records}
    for r in trials:
        if r["condition"]=="power-18":
            ref=primary[r["site"],r["date"],"2.4",r["policy"]]
            if (r["full_s"],r["end_s"],r["bytes_mac"])!=(ref["full"],ref["end"],round(1000*ref["mac"])):
                raise ValueError("Nominal supplemental arm differs from frozen main campaign")
    for name in ("design","profile","supplement"):
        shutil.copyfile(args.supplement/(name+".json"),out/(name+".json"))
    sections=[]
    def section(key,en,it,note_en,note_it,headers,rows):
        item=dict(key=key,title=[en,it],note=[note_en,note_it],headers=headers,rows=rows,figures=[])
        sections.append(item)
        with (out/(key+".csv")).open("w",newline="",encoding="utf-8") as f:
            writer=csv.writer(f); writer.writerow([h.split("|")[0] for h in headers]);writer.writerows(rows)
        return item
    def figure(item,key,titles,axes,labels,points):
        for i,lang in enumerate(("en","it")):
            dotplot(web/f"{key}-{lang}.png",labels,points,axes[i],titles[i])
        item["figures"].append(dict(key=key,title=titles))
    def group(site,policy,name):
        return [lookup[site,day,policy,name] for day in design["days"]]
    def mins(r):
        return (r["full_s"] if r["full_s"] is not None else r["limit_s"])/60
    def avg(nums):
        return round(mean(nums),3)

    rows=[]; labels=[]; points=[]
    for site in SITES:
        for band in ("2.4","5"):
            for policy in ("S1","S2","S3","S4-P","S4-T","S5"):
                g=[r for r in records if (r["site"],r["profile"],r["policy"])==
                   (site,"independent" if policy=="S1" else band,policy)]
                successes=[r["full"]/60 for r in g if r["full"] is not None]
                rows.append([SITES[site],band,policy,f"{len(successes)}/{len(g)}",
                             avg(successes) if successes else None,
                             avg((r["full"] if r["full"] is not None else r["limit"])/60 for r in g),
                             avg(r["repeats"] for r in g),avg(r["orders"] for r in g),
                             avg(r["travel"] for r in g)])
            stat,=[v for v in report["contrasts"] if (v["site"],v["radio"],v["metric"],v["contrast"])==
                   (site,band,"restricted_sonar_s","S4-T minus S3")]
            labels.append(f"{SITES[site]} · {band} GHz")
            points.append([stat[k]/60 for k in ("mean_difference","mean_lower_95","mean_upper_95")])
    item=section("survey","Survey outcomes","Esito del rilievo",
        "42 matched days per row. Unfinished coverage counts as 450 min in the restricted mean. S1 is shared between bands.",
        "42 giornate appaiate per riga. I rilievi incompleti contano 450 min nella media ristretta. S1 è condivisa tra le due radio.",
        ["Site|Area","GHz","Policy|Strategia","Full|Complete","Success only (min)|Soli successi (min)",
         "Restricted (min)|Ristretto (min)","Repeats/pixel|Ripetizioni/pixel","Orders (kB)|Ordini (kB)","km"],rows)
    figure(item,"primary",["S4-T minus S3 · matched means and 95% intervals","S4-T meno S3 · medie appaiate e intervalli al 95%"],
           ["Minutes to full coverage, restricted at 450","Minuti alla copertura integrale, limite 450"],labels,points)
    for lang in ("it","en"): by_time(web/f"deadline-{lang}.png",records,lang)
    item["figures"].append(dict(key="deadline",title=["Completion by deadline","Copertura al variare della scadenza"]))

    rows=[]; labels=[]; points=[]
    for site in SITES:
        for band in ("2.4","5"):
            a=[r for r in records if (r["site"],r["profile"],r["policy"])==(site,band,"S5")]
            diff=[r["travel"]-primary[site,r["date"],band,"S2"]["travel"] for r in a]
            rows.append([SITES[site],band,len(a),avg(r["recovery"]/1000 for r in a),avg(diff)])
    section("rendezvous","Rendezvous distance","Distanza per gli appuntamenti",
            "Transfer distance recorded for S5 and total travel difference on matching dates. Interpret with achieved coverage.",
            "Trasferimenti registrati per S5 e differenza di percorso totale sulle stesse date. Leggere insieme alla copertura raggiunta.",
            ["Site|Area","GHz","Days|Giornate","S5 transfer (km)|Trasferimenti S5 (km)","S5 − S2 (km)"],rows)

    rows=[]
    for site in SITES:
        pars={x["name"]:x for x in design["inputs"][site]}
        for policy in POLICIES:
            a,b=group(site,policy,"short"),group(site,policy,"long")
            diff=avg(mins(y)-mins(x) for x,y in zip(a,b))
            rx,ry=group(site,"S2","short"),group(site,"S2","long")
            interaction=avg((mins(y)-mins(x))-(mins(v)-mins(u)) for x,y,u,v in zip(a,b,rx,ry))
            rows.append([SITES[site],policy,len(pars["short"]["prelude"]),pars["short"]["blackout_s"],
                         pars["long"]["blackout_s"],diff,interaction])
            labels.append(f"{SITES[site]} · {policy}");points.append([diff])
    item=section("blackout","Controlled blackout","Durata del blackout",
            "Three paired days per site. The last column subtracts the corresponding S2 long–short difference.",
            "Tre giornate appaiate per area. L’ultima colonna sottrae la differenza lungo–breve osservata in S2.",
            ["Site|Area","Policy|Strategia","Onset (s)|Inizio (s)","Short (s)|Breve (s)","Long (s)|Lungo (s)",
             "Long − short (min)|Lungo − breve (min)","Relative to S2 (min)|Rispetto a S2 (min)"],rows)
    figure(item,"duration",["Effect of extending a blackout","Effetto di un blackout più lungo"],
           ["Mean paired change (min)","Variazione media appaiata (min)"],labels,points)
    rows=[];labels=[];points=[]
    for site in SITES:
        for policy in POLICIES:
            for db in (12,15,18):
                g=group(site,policy,f"power-{db}")
                rows.append([SITES[site],policy,db,sum(r["full_s"] is not None for r in g),
                             avg(map(mins,g)),avg(r["bytes_mac"]/1000 for r in g),
                             avg(r["tx_airtime_s"] for r in g),avg(r["rf_output_j"] for r in g)])
            base,low=group(site,policy,"power-18"),group(site,policy,"power-12")
            labels.append(f"{SITES[site]} · {policy}")
            points.append([avg(mins(x)-mins(y) for x,y in zip(low,base))])
    item=section("power","Transmit power","Potenza di trasmissione",
        "Three days per row at 2.412 GHz and 6.5 Mbit/s. RF joules cover emitted frames from both radios. Electrical draw and propulsion require separate measurements.",
        "Tre giornate per riga a 2,412 GHz e 6,5 Mbit/s. I joule RF riguardano le trame emesse dalle due radio. Consumo elettrico e propulsione richiedono misure dedicate.",
        ["Site|Area","Policy|Strategia","dBm","Full / 3|Complete / 3","Restricted (min)|Ristretto (min)","MAC (kB)","TX (s)","RF (J)"],rows)
    figure(item,"power",["12 versus 18 dBm at fixed rate","12 rispetto a 18 dBm a velocità fissa"],
           ["Mean paired change (min)","Variazione media appaiata (min)"],labels,points)
    rows=[];labels=[];points=[]
    for site in SITES:
        for policy in POLICIES:
            a,b=group(site,policy,"beacon"),group(site,policy,"instant")
            exposed=[r for r in a if r["revision_s"] is not None]
            delays=[r["peer_s"]-r["revision_s"] for r in exposed if r["peer_s"] is not None]
            def finish(r):
                return (r["required_end_s"] if r["required_end_s"] is not None else r["limit_s"])/60
            diff=avg(finish(x)-finish(y) for x,y in zip(a,b))
            rows.append([SITES[site],policy,len(exposed),len(delays),avg(delays) if delays else None,
                         sum(r["stale_starts"] for r in a),sum(sum(r["removed"]) for r in a),diff])
            labels.append(f"{SITES[site]} · {policy}");points.append([diff])
    item=section("revision","Withdrawn orders","Ordini ritirati",
        "A revision at minute 225 withdraws eastern passes. The outcome is time to finish the retained passes. All three paired days enter the time contrast, including missions ending before the change.",
        "Al minuto 225 si ritirano le passate orientali. L’esito è il tempo per terminare le passate ancora richieste. Il confronto include tutte e tre le date, anche quando il rilievo termina prima della revisione.",
        ["Site|Area","Policy|Strategia","Exposed / 3|Esposte / 3","Peer informed|Avvisi ricevuti","Mean delay (s)|Ritardo medio (s)",
         "Stale starts|Avvii superati","Removed orders|Ordini rimossi","Beacon − instant (min)|Beacon − immediato (min)"],rows)
    figure(item,"orders",["Effect of notifying the peer by beacon","Effetto della notifica via beacon"],
           ["Mean paired change (min)","Variazione media appaiata (min)"],labels,points)
    rows=[[SITES[r["site"]],r["component"],round(r["cpu_ns"]/1000,3),r["python_peak_bytes"]]
          for r in profile["kernels"]]
    item=section("kernels","Coordination benchmarks","Misure sul coordinamento",
        "Median of seven CPU batches per kernel on fixed inputs. Python allocation peaks measured separately. Insertion and reconciliation include input reset.",
        "Mediana di sette serie CPU per componente su input fissi. Picco allocazioni Python misurato a parte. Inserimento e riconciliazione includono il ripristino dell’input.",
        ["Site|Area","Kernel|Componente","CPU (µs/call)|CPU (µs/chiamata)","Python (B)"],rows)
    figure(item,"kernels",["CPU time per coordination call","Tempo CPU per chiamata di coordinamento"],
           ["Median CPU (µs)","CPU mediana (µs)"],[f"{r[0]} · {r[1]}" for r in rows],[[r[2]] for r in rows])
    section("rss","Mission memory","Memoria della missione",
        "Peak resident memory of a fresh process for each complete June pilot simulation, including interpreter and simulation arrays.",
        "Massima memoria residente di un nuovo processo per ciascuna simulazione del pilota di giugno, inclusi interprete e dati del simulatore.",
        ["Site|Area","Policy|Strategia","Peak RSS (MiB)|Picco RSS (MiB)"],
        [[SITES[r["site"]],r["policy"],round(r["peak_rss_bytes"]/2**20,2)] for r in profile["missions"]])
    (web/"review.json").write_text(json.dumps(sections,ensure_ascii=False),encoding="utf-8")
    target = web/"primary.json"
    archived = json.loads((args.primary/"report.json").read_bytes())
    if target.exists():
        campaigns = json.loads(target.read_bytes()).get("campaigns")
        if campaigns:
            archived["campaigns"] = campaigns
    target.write_text(json.dumps(archived,separators=(",",":"),ensure_ascii=False),encoding="utf-8")
    if args.report_project:
        target=args.report_project/"generated"/"coastal-review"
        target.mkdir(parents=True,exist_ok=True)
        for item in sections:
            for fig in item["figures"]:
                name=fig["key"]+"-en.png"
                shutil.copyfile(web/name,target/name)
        lines=[]
        for site,band,policy,success,conditional,restricted,*_ in sections[0]["rows"]:
            if policy in POLICIES:
                cell="--" if conditional is None else f"{conditional:.1f}"
                lines.append(f"{site} & {band} & {policy} & {success} & {cell} & {restricted:.1f} "+r"\\")
        (target/"mission-times.tex").write_text("\n".join(lines)+"\n",encoding="utf-8")
    print(f"Exported {len(sections)} tables and bilingual figures.")


if __name__=="__main__":
    main()
