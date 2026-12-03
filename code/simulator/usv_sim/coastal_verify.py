"""Reconstruct coastal coverage, completed work and disconnections from evidence."""

import argparse
import gzip
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

from .coastal_survey import DATA, Environment, Survey


def score_warnings(warnings, outages, confirmed_reserves):
    remaining = set(warnings)
    leads = []
    useful = 0
    for onset, _ in outages:
        candidates = sorted(t for t in remaining if 0 < onset - t <= 5)
        if candidates:
            warning = candidates[0]
            remaining.remove(warning)
            leads.append(onset - warning)
            useful += any(warning <= start <= end < onset for start, end in confirmed_reserves)
    return {
        "hits": len(leads),
        "misses": len(outages) - len(leads),
        "false_alarms": len(remaining),
        "lead_s": leads,
        "hits_with_confirmed_reserve": useful,
    }


def verify(folder):
    summary = json.loads((folder / "summary.json").read_text())
    path = folder / "events.jsonl.gz"
    if sha256(path.read_bytes()).hexdigest() != summary["events_sha256"]:
        raise ValueError("Event checksum mismatch")
    for name, digest in summary["inputs_sha256"].items():
        if sha256((DATA / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Input checksum mismatch: {name}")
    env = Environment(summary["site"], summary["date"])
    s = Survey(summary["site"])
    hits = np.zeros_like(s.water, dtype=np.int32)
    planned = np.zeros_like(hits)
    finished = set()
    active = [None, None]
    owned = {}
    missing = 0
    outages = []
    warnings = {"policy": [], "persistence": [], "motion": []}
    previous = {"persistence": -2, "motion": -2}
    reserve = {}
    receipt = {}
    distances = []
    final = None
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        for line in stream:
            e = json.loads(line)
            event = e["event"]
            if event == "warning":
                warnings["policy"].append(e["t"])
            elif event == "reference_forecast":
                for predictor in previous:
                    if e[predictor]:
                        if previous[predictor] != e["t"] - 1:
                            warnings[predictor].append(e["t"])
                        previous[predictor] = e["t"]
            elif event == "reserved" and e["forecast_trigger"]:
                reserve[e["seq"]] = e["t"]
            elif event == "reconciled" or event == "order" and e["confirmed"]:
                receipt.setdefault(e["seq"], e["t"])
            if final is not None:
                raise ValueError("Events after terminal result")
            if event == "setup":
                for boat, tasks in enumerate(e["initial"]):
                    for task in tasks:
                        if abs(task) in owned:
                            raise ValueError("Duplicate initial ownership")
                        owned[abs(task)] = boat
            elif event == "local" or event == "order" and e["received"]:
                task = abs(e["task"])
                owner = 0 if event == "local" else 1
                if owned.setdefault(task, owner) != owner:
                    raise ValueError("Conflicting owners")
            elif event == "start":
                boat, task = e["boat"], e["task"]
                if (
                    active[boat] is not None
                    or abs(task) in finished
                    or owned.get(abs(task)) != boat
                ):
                    raise ValueError("Invalid pass start")
                active[boat] = task
            elif event == "scan":
                if active[e["boat"]] != e["task"]:
                    raise ValueError("Scan outside active pass")
                for cell in s.footprint(e["task"], e["along"], env.tide[e["t"] - 1], e["offset"]):
                    hits[cell] += 1
                for cell in s.footprint(e["task"], e["along"], s.design_level):
                    planned[cell] += 1
            elif event == "finish":
                if active[e["boat"]] != e["task"]:
                    raise ValueError("Invalid pass finish")
                finished.add(abs(e["task"]))
                active[e["boat"]] = None
            elif event == "link":
                distances.append(math.dist(*e["positions"]))
                if e["a"] and e["b"]:
                    if missing >= 5:
                        outages[-1][1] = e["t"]
                    missing = 0
                else:
                    missing += 1
                    if missing == 5:
                        outages.append([e["t"] - 4, None])
            elif event == "result":
                final = e
    metrics = {
        "covered_pixels": int(np.count_nonzero(hits)),
        "passes_finished": len(finished),
        "nominal_repeat_observations": int(planned.sum() - np.count_nonzero(planned)),
        "repeat_observations": int(hits.sum() - np.count_nonzero(hits)),
        "blackouts": outages,
    }
    for key, value in metrics.items():
        if summary[key] != value or final is None or final[key] != value:
            raise ValueError(f"Could not reconstruct {key}")
    if distances:
        durations = [end - start for start, end in outages if end is not None]
        metrics["radio_diagnostics"] = {
            "range_m": [min(distances), max(distances)],
            "fraction_above_500m": sum(d > 500 for d in distances) / len(distances),
            "median_closed_blackout_s": float(np.median(durations)) if durations else None,
            "closed_blackouts": len(durations),
            "open_at_end": bool(outages and outages[-1][1] is None),
        }
    pairs = [(start, receipt[seq]) for seq, start in reserve.items() if seq in receipt]
    if summary["policy"] in ("S4-P", "S4-T"):
        metrics["forecast"] = score_warnings(warnings["policy"], outages, pairs)
    elif summary["policy"] == "S1" and summary["profile"] != "independent":
        metrics["reference_forecasts"] = {
            p: score_warnings(warnings[p], outages, []) for p in previous
        }
    return metrics


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    print(json.dumps(verify(parser.parse_args().folder)))
