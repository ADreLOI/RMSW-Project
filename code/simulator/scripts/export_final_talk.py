"""Export the replay assets used by the final-presentation deck.

One The Narrows date, one radio profile, all six policies: positions of both
boats, radio contact, finished passes, forecast warnings and outages, all read
from the recorded event logs of the 75-date campaign. Nothing is simulated here.

Run from code/simulator:
  python scripts/export_final_talk.py results/lab/coastal-all75 --date 2026-07-06 --profile 2.4
Writes code/webapp/static/final-talk/narrows.json and narrows-map.png.
"""
import argparse
import gzip
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT.parent / "webapp" / "static" / "final-talk"
POLICIES = ("S1", "S2", "S3", "S4-P", "S4-T", "S5")
STEP_S = 10  # one replay sample every 10 recorded seconds


def cases(campaign, site, date, profile):
    found = {}
    for path in campaign.glob("case-*.json"):
        case = json.loads(path.read_text())
        s, d, prof, policy = case["case"]
        if s == site and d.startswith(date) and (prof == profile or policy == "S1"):
            found[policy] = campaign / case["bundle"]
    missing = set(POLICIES) - set(found)
    if missing:
        sys.exit(f"Missing bundles for {sorted(missing)}")
    return found


def mission(bundle):
    summary = json.loads((bundle / "summary.json").read_text())
    raw = (bundle / "events.jsonl.gz").read_bytes()
    if hashlib.sha256(gzip.decompress(raw)).hexdigest() != summary["events_sha256"] and \
       hashlib.sha256(raw).hexdigest() != summary["events_sha256"]:
        print(f"warning: checksum differs for {bundle.name}", file=sys.stderr)
    track, link, finish, warn = {}, {}, [], []
    for line in gzip.decompress(raw).splitlines():
        e = json.loads(line)
        kind, t = e["event"], e.get("t", 0)
        if kind == "track" and int(t) % STEP_S == 0:
            track[int(t)] = [round(v, 1) for p in e["positions"] for v in p]
        elif kind == "link":
            link[int(t)] = bool(e["a"] and e["b"])
        elif kind == "finish":
            finish.append([round(t), e["boat"], abs(e["task"])])
        elif kind == "reserved" and e.get("forecast_trigger"):
            warn.append(round(t))
    times = sorted(track)
    contact, last = [], True
    for t in times:
        # latest status exchange at or before t
        last = link.get(t, last)
        contact.append(1 if last else 0)
    end = summary["first_full_area_s"] if summary["complete"] else summary["restricted_s"]
    return {
        "complete": summary["complete"],
        "full_s": summary["first_full_area_s"],
        "end_s": end,
        "coverage": round(summary["covered_pixels"] / summary["target_pixels"], 4),
        "passes": [summary["passes_finished"], summary["passes_total"]],
        "outages": summary["blackouts"],
        "warnings": sorted(set(warn)),
        "t": times,
        "xy": [track[t] for t in times],
        "contact": contact,
        "finish": finish,
        "bundle": bundle.name,
    }


def site_map(data, site):
    with np.load(data / f"{site}-grid.npz") as g:
        water, terrain, step = g["water"], g["terrain"], float(g["step"])
        passes, transposed = g["passes"].tolist(), bool(g["transpose"])
    lines = {}
    for i, (row, a, b) in enumerate(passes, 1):
        if transposed:
            lines[i] = [[(a - .5) * step, row * step], [(b + .5) * step, row * step]]
        else:
            lines[i] = [[row * step, (a - .5) * step], [row * step, (b + .5) * step]]
    # Styled raster: land shaded by elevation, open water by depth, survey area in a deeper blue.
    level = float(np.load(data / f"{site}-grid.npz")["design_level"])
    land = (terrain >= level) & ~water
    depth = np.clip((level - terrain) / 14, 0, 1)[..., None]
    rgb = np.empty(water.shape + (3,))
    open_sea = np.array([226, 238, 244]) + (np.array([196, 221, 234]) - np.array([226, 238, 244])) * depth
    survey = np.array([176, 210, 230]) + (np.array([104, 156, 196]) - np.array([176, 210, 230])) * depth
    rgb[:] = open_sea
    rgb[water] = survey[water]
    hill = np.clip((terrain - level) / 22, 0, 1)[..., None]
    sand = np.array([238, 231, 216]) + (np.array([205, 194, 172]) - np.array([238, 231, 216])) * hill
    rgb[land] = sand[land]
    from PIL import Image  # matplotlib already depends on Pillow
    scale = 4
    img = Image.fromarray(rgb.astype(np.uint8)).resize((water.shape[1] * scale, water.shape[0] * scale), Image.LANCZOS)
    return img, {"rows": water.shape[0], "cols": water.shape[1], "step": step, "lines": lines,
                 "target_pixels": int(water.sum())}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("results", type=Path)
    ap.add_argument("--site", default="the-narrows")
    ap.add_argument("--date", default="2026-07-06")
    ap.add_argument("--profile", default="2.4")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    img, geo = site_map(a.results / "data", a.site)
    img.save(OUT / "narrows-map.png", optimize=True)
    found = cases(a.results / "campaign", a.site, a.date, a.profile)
    doc = {"site": a.site, "date": a.date, "profile": a.profile, "step_s": STEP_S,
           "frame": "metres south and east of the upper-left pixel centre", **geo,
           "missions": {p: mission(found[p]) for p in POLICIES}}
    (OUT / "narrows.json").write_text(json.dumps(doc, separators=(",", ":")))
    for p, m in doc["missions"].items():
        print(p, m["complete"], m["full_s"], m["coverage"], len(m["outages"]), len(m["warnings"]), m["bundle"])


if __name__ == "__main__":
    main()
