"""Build the 75-date Results dataset from verified coastal mission bundles.

Run from code/simulator:
  python scripts/export_coastal_all75.py results/lab/coastal-all75 --access access75.json
Generate access75.json with coastal_native_access.py using this campaign's data
directory and source NOAA DEM. External access distances must match its design tide.
"""
import argparse
import csv
import gzip
import hashlib
import json
import math
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from usv_sim.coastal_survey import CRUISE, Survey

TASK_EVENTS = re.compile(rb'^\{"event":"(?:setup|local|order|start|finish)".*$', re.M)
SCANS = re.compile(rb'^\{"event":"scan".*$', re.M)


@lru_cache(maxsize=2)
def geometry(site):
    return Survey(site)


@lru_cache(maxsize=1)
def tides():
    with np.load(Path(os.environ["USV_COASTAL_DATA"]) / "environment.npz") as data:
        return dict(zip(data["dates"].tolist(), data["tide"]))


def anchor(s, pos):
    # A pass endpoint can lie exactly between a wet and a dry pixel.
    candidates = []
    for row in {math.ceil(pos[0]/s.step-.50000001), math.floor(pos[0]/s.step+.50000001)}:
        for col in {math.ceil(pos[1]/s.step-.50000001), math.floor(pos[1]/s.step+.50000001)}:
            if 0 <= row < s.water.shape[0] and 0 <= col < s.water.shape[1] and s.water[row,col]:
                candidates.append((math.dist(pos, s.xy((row,col))), (row,col)))
    return min(candidates) if candidates else (None, None)


def distance(s, start, end):
    points = (s.xy(start), *s.path(start, end))
    return sum(math.dist(a,b) for a,b in zip(points, points[1:]))


def residual_plan(s, log, summary, positions):
    """Cover every residual cell at nadir on a calm, four-connected raster route."""
    mask = np.zeros_like(s.water)
    tide = np.interp(np.arange(summary["restricted_s"]+1), np.arange(76)*360, tides()[summary["date"]])
    for match in SCANS.finditer(log):
        e = json.loads(match[0])
        for cell in s.footprint(e["task"], e["along"], tide[e["t"]-1], e["offset"]):
            mask[cell] = True
    if mask.sum() != summary["covered_pixels"]:
        raise ValueError("Residual mask disagrees with verified sonar coverage")
    missing = s.water & ~mask
    ordered = []
    for row in np.flatnonzero(missing.any(axis=1)):
        cols = np.flatnonzero(missing[row]).tolist()
        ordered.extend((int(row), col) for col in (cols[::-1] if row % 2 else cols))
    split = (len(ordered)+1)//2
    halves = (ordered[:split], ordered[split:])
    costs = []
    for pos in positions:
        offset, origin = anchor(s, pos)
        if origin is None:
            return None
        options = []
        for cells in halves:
            if not cells:
                options.append(0)
                continue
            sweep = sum(distance(s,a,b) for a,b in zip(cells,cells[1:]))
            options.append(offset + min(distance(s,origin,cells[0]),distance(s,origin,cells[-1])) + sweep)
        costs.append(options)
    for cells in halves:
        for cell in cells:
            mask[cell] = True
    if not mask[s.water].all():
        raise ValueError("Recovery plan misses target pixels")
    return min(max(costs[0][i],costs[1][1-i]) for i in (0,1))/CRUISE


def extract(marker):
    case = json.loads(marker.read_bytes())
    folder = marker.parent / case["bundle"]
    summary = json.loads((folder/"summary.json").read_bytes())
    key = tuple(summary[k] for k in ("site","date","profile","policy"))
    if list(key) != case["case"]:
        raise ValueError(f"Case mismatch: {folder}")
    packed = (folder/"events.jsonl.gz").read_bytes()
    if hashlib.sha256(packed).hexdigest() != summary["events_sha256"]:
        raise ValueError(f"Recording checksum mismatch: {folder}")
    log = gzip.decompress(packed)
    end = summary["restricted_s"]
    stop = summary["first_full_area_s"] or end
    s = geometry(key[0])
    token = b'{"event":"track","t":' + str(stop).encode() + b','
    index = log.index(token)
    positions = json.loads(log[index:log.index(b'\n',index)])["positions"]
    active = [None,None]
    work = [0,0]
    before = [0,0]
    queues = [set(),set()]
    assigned = set()
    peak = 0
    for m in TASK_EVENTS.finditer(log):
        e = json.loads(m[0])
        kind, t = e["event"], e["t"]
        if kind == "finish":
            i = e["boat"]
            work[i] += t-active[i]
            before[i] += max(0,min(t,stop)-active[i])
            active[i] = None
        elif kind == "start":
            i = e["boat"]
            active[i] = t
            queues[i].remove(e["task"])
        elif kind == "setup":
            for i,tasks in enumerate(e["initial"]):
                queues[i].update(tasks)
                assigned.update(map(abs,tasks))
        elif kind == "local":
            queues[0].add(e["task"])
            assigned.add(abs(e["task"]))
        elif e["received"] and abs(e["task"]) not in assigned:
            queues[1].add(e["task"])
            assigned.add(abs(e["task"]))
        peak = max(peak,len(queues[0]),len(queues[1]))
    for i,t in enumerate(active):
        if t is not None:
            work[i] += end-t
            before[i] += max(0,stop-t)
    free = [stop-n for n in before]
    free_after = 2*(end-stop) - (sum(work)-sum(before))
    idle = summary["idle_boat_seconds"]
    # S5 can spend unassigned seconds travelling to a rendezvous. Bound the
    # unknown split using the observed total and all available free seconds.
    lo, hi = max(0,idle-free_after), min(idle,sum(free))
    if lo > hi or (key[3] != "S5" and lo != hi):
        raise ValueError(f"Idle and task counters disagree: {folder}")
    inside = []
    for pos,home in zip(positions,s.starts):
        offset,cell = anchor(s,pos)
        inside.append(None if cell is None else round(offset+distance(s,cell,s.cell(home)),3))
    recovery = None if summary["first_full_area_s"] is not None else residual_plan(s,log,summary,positions)
    return key, dict(idleRange=[lo,hi],free=free, insideM=inside,
                     areaHa=summary["covered_pixels"]*s.step**2/10000, peakBytes=4*peak,
                     passesDone=summary["complete"], extraS=None if recovery is None else round(recovery,3))


def map_preview(root):
    from export_coastal_pilot import strips
    from usv_sim.coastal_campaign import case_marker, wave_path
    from usv_sim.survey_job import recorded

    cases = json.loads((root / "campaign/campaign.json").read_bytes())["cases"]
    days = sorted({case[1] for case in cases})
    maps = {}
    for site in ("rainsford", "the-narrows"):
        survey = geometry(site)
        maps[site] = dict(shape=survey.water.shape, step=survey.step, target=strips(survey.water),
                          emerged=strips(np.isfinite(survey.terrain) & (survey.terrain >= survey.design_level)))
    case = ["rainsford", days[0], "2.4", "S4-T"]
    folder = root / "campaign"
    marker = json.loads(case_marker(folder, case).read_bytes())
    trace = recorded(folder / marker["bundle"], case[0], case[1], wave_path(root / "fields", case[1]))
    return {"calendar": days, "maps": maps, "example": trace}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root",type=Path)
    parser.add_argument("--access",type=Path,required=True)
    parser.add_argument("--workers",type=int,default=4)
    parser.add_argument("--output",type=Path,default=ROOT.parent/"webapp/static/coastal-review/primary.json")
    args = parser.parse_args()
    os.environ["USV_COASTAL_DATA"] = str((args.root/"data").resolve())
    # Survey's DATA constant was bound on import in the parent process.
    import usv_sim.coastal_survey as survey_module
    survey_module.DATA = args.root/"data"
    campaign = args.root/"campaign"
    report = json.loads((campaign/"report.json").read_bytes())
    markers = sorted(campaign.glob("case-*.json"))
    if len(markers)!=1650 or len(report["rows"])!=1650 or len(report["references"])!=300:
        raise ValueError("Incomplete campaign")
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        metrics = {}
        for i,(key,values) in enumerate(pool.map(extract,markers,chunksize=4),1):
            metrics[key] = values
            if i%100==0:
                print(f"{i}/{len(markers)}",flush=True)
    for row in report["rows"]:
        row.update(metrics.pop(tuple(row[k] for k in ("site","date","profile","policy"))))
    with (ROOT/"results/coastal/20261203/kernels.csv").open(encoding="utf-8-sig") as file:
        benchmarks = {}
        for site,kernel,micros,_ in list(csv.reader(file))[1:]:
            if kernel.startswith("S4-"):
                benchmarks.setdefault("rainsford" if site=="Rainsford" else "the-narrows",{})[kernel]=float(micros)
    access = json.loads(args.access.read_text(encoding="utf-8-sig"))
    for site,entry in access.items():
        if not math.isclose(geometry(site).design_level,entry["design_water_level_m"]):
            raise ValueError(f"Access route refers to another geometry at {site}")
    report.update(access=access,benchmarks=benchmarks,preview=map_preview(args.root))
    catalog = json.loads(args.output.read_bytes())
    catalog.setdefault("campaigns", {})["coastal-all75"] = report
    temp = args.output.with_suffix(".tmp")
    temp.write_text(json.dumps(catalog,separators=(",",":"),allow_nan=False,ensure_ascii=False),encoding="utf-8")
    temp.replace(args.output)


if __name__=="__main__":
    main()
