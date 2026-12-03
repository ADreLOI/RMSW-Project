"""Reproduce the prespecified supplemental sensitivity study with durable case records."""

import argparse
import gzip
import json
import math
import os
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from hashlib import sha256
from pathlib import Path

import numpy as np

from usv_sim.coastal import run_bundle
from usv_sim.coastal_campaign import wave_path
from usv_sim.coastal_intervention import Intervention
from usv_sim.coastal_survey import DATA, LIMIT, SITES, Survey
from usv_sim.coastal_verify import verify


def save(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def evaluation_days():
    with np.load(DATA / "environment.npz") as env:
        days = env["dates"][1:]
        rank = np.argsort(env["waves"][1:, :, 0].mean(axis=1), kind="stable")
        return [min(days[group].tolist()) for group in np.array_split(rank, 3)]


def calibration(root, site):
    folder, = (p.parent for p in (root / ("probe-" + site + "-2.4")).glob("*/summary.json"))
    record = json.loads((folder / "summary.json").read_text())
    if (record["date"][:10], record["policy"], record["site"], record["profile"]) != (
        "2026-06-02", "S1", site, "2.4"
    ):
        raise ValueError("Invalid held-out June reference")
    closed = [(a, b) for a, b in record["blackouts"] if b is not None]
    onset = closed[0][0]
    quartiles = np.quantile([b-a for a,b in closed], [.25,.75], method="nearest")
    prelude = []
    with gzip.open(folder / "events.jsonl.gz", "rt") as stream:
        for line in stream:
            e = json.loads(line)
            if e["event"] == "link":
                if e["t"] == onset:
                    break
                prelude.append(e["rssi"])
    if len(prelude) != onset or quartiles[0] >= quartiles[1]:
        raise ValueError("Invalid blackout calibration")
    return tuple(prelude), tuple(map(int, quartiles))


def rebuild(folder, trial):
    verify(folder)
    summary = json.loads((folder / "summary.json").read_text())
    survey = Survey(summary["site"])
    finished = {}
    seen = {}
    removed = [0, 0]
    stale = 0
    retired = set()
    revision_time = None
    airtime = 0.0
    with gzip.open(folder / "events.jsonl.gz", "rt") as stream:
        for line in stream:
            e = json.loads(line)
            kind = e["event"]
            if kind == "revision":
                retired = set(e["retired"])
                revision_time = e["t"]
            elif kind == "revision_received":
                seen[e["boat"]] = e["t"]
                removed[e["boat"]] += len(e["removed"])
            elif kind == "start" and abs(e["task"]) in retired:
                if e["boat"] in seen:
                    raise ValueError("Started obsolete work after notification")
                stale += 1
            elif kind == "finish":
                finished[abs(e["task"])] = e["t"]
            elif kind == "airtime":
                airtime += e["seconds"]
            elif kind == "link" and trial.blackout_s:
                if len(trial.prelude) <= e["t"] < len(trial.prelude) + trial.blackout_s:
                    if e["a"] or e["b"]:
                        raise ValueError("Delivery during imposed loss")
    if not math.isclose(airtime, summary["tx_airtime_s"]):
        raise ValueError("Inconsistent TX airtime")
    required = survey.lines.keys() - retired
    last = max(finished[i] for i in required) if required <= finished.keys() else None
    if revision_time is not None and last is not None:
        last = max(revision_time, last)
    return dict(site=summary["site"], date=summary["date"], policy=summary["policy"],
                condition=trial.name, limit_s=summary["limit_s"], full_s=summary["first_full_area_s"],
                end_s=summary["restricted_s"], required_passes=len(required), required_end_s=last,
                revision_s=revision_time, peer_s=seen.get(1), removed=removed, stale_starts=stale,
                tx_airtime_s=airtime, rf_output_j=summary["rf_output_j"],
                tx_dbm=trial.tx_dbm, bytes_mac=summary["mac_bytes"], bundle=folder.name,
                events_sha256=summary["events_sha256"])


def execute(args):
    root, waves, site, day, policy, trial = args
    marker = root / f"{site}-{day[:10]}-{policy}-{trial.name}.json"
    if marker.is_file():
        old = json.loads(marker.read_text())
        raw = root / old["bundle"] / "events.jsonl.gz"
        if sha256(raw.read_bytes()).hexdigest() != old["events_sha256"]:
            raise ValueError(f"Corrupt saved case: {marker}")
        return old
    folder = run_bundle(root, site, day, "2.4", policy, LIMIT, "model",
                        wave_path(waves, day), intervention=trial)
    row = rebuild(folder, trial)
    save(marker, row)
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lab", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    root = args.output
    root.mkdir(exist_ok=True, parents=True)
    lock = root / ".active"
    # Exclusive creation protects concurrent runs and report replacement.
    with lock.open("x") as stream:
        stream.write(str(os.getpid()))
    try:
        days = evaluation_days()
        cases = []
        inputs = {}
        for site in SITES:
            history, durations = calibration(args.lab / "coastal-june-final", site)
            trials = [Intervention(f"power-{db}", tx_dbm=db) for db in (18, 15, 12)]
            trials += [Intervention(name, prelude=history, blackout_s=duration)
                       for name, duration in zip(("short", "long"), durations)]
            trials += [Intervention(name, revision_s=LIMIT//2, immediate=instant)
                       for name, instant in (("beacon", False), ("instant", True))]
            inputs[site] = [asdict(trial) for trial in trials]
            for day in days:
                for policy in ("S2", "S3", "S4-T"):
                    for trial in trials:
                        cases.append((root, args.lab/"coastal-fields", site, day, policy, trial))
        scripts = [Path(__file__), *sorted((DATA.parent).glob("coastal*.py"))]
        manifest = dict(days=days, inputs=inputs, cases=len(cases), limit=LIMIT,
                        source={p.name:sha256(p.read_bytes()).hexdigest() for p in scripts},
                        waves={day:sha256(wave_path(args.lab/"coastal-fields",day).read_bytes()).hexdigest()
                               for day in days})
        # Normalize tuple/list representations before comparing a resumed run.
        manifest = json.loads(json.dumps(manifest))
        if (root/"design.json").exists() and json.loads((root/"design.json").read_text()) != manifest:
            raise ValueError("Design changed. Use a new output directory.")
        save(root/"design.json",manifest)
        with ProcessPoolExecutor(max_workers=args.workers) as pool:
            rows = list(pool.map(execute, cases))
        save(root/"supplement.json",rows)
        print(f"Verified {len(rows)} supplemental missions.")
    finally:
        lock.unlink()


if __name__ == "__main__":
    main()
