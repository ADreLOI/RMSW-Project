"""Reconstruct queued survey passes from archived primary missions for one radio profile."""

import argparse
import csv
import gzip
import hashlib
import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from pathlib import Path
from statistics import mean


# The tick follows all allocation and start events of that simulated second.
EVENT = re.compile(rb'^\{"event":"(setup|order|local|start|finish|track|result)".*$', re.M)


def replay(marker, *, radio_profile="2.4"):
    metadata = json.loads(marker.read_bytes())
    site, date, profile, policy = metadata["case"]
    if profile != radio_profile:
        return None
    bundle = marker.parent / metadata["bundle"]
    summary = json.loads((bundle / "summary.json").read_bytes())
    compressed = (bundle / "events.jsonl.gz").read_bytes()
    if hashlib.sha256(compressed).hexdigest() != summary["events_sha256"]:
        raise ValueError(f"Checksum mismatch: {bundle}")
    queues = [set(), set()]
    assigned = set()
    started = set()
    finished = set()
    samples = total = peak = 0
    for match in EVENT.finditer(gzip.decompress(compressed)):
        kind = match[1]
        if kind == b"track":
            samples += 1
            total += sum(map(len, queues))
            continue
        e = json.loads(match[0])
        additions = []
        if kind == b"setup":
            additions = [(i, n) for i, tasks in enumerate(e["initial"]) for n in tasks]
        elif kind == b"local":
            additions = [(0, e["task"])]
        elif kind == b"order" and e["received"] and abs(e["task"]) not in assigned:
            additions = [(1, e["task"])]
        elif kind == b"start":
            queues[e["boat"]].remove(e["task"])
            started.add(abs(e["task"]))
        elif kind == b"finish":
            finished.add(abs(e["task"]))
        for boat, task in additions:
            if abs(task) in assigned:
                raise ValueError(f"Duplicate assignment: {bundle}, {task}")
            queues[boat].add(task)
            assigned.add(abs(task))
            peak = max(peak, len(queues[boat]))
    if (samples != summary["restricted_s"] or len(finished) != summary["passes_finished"]
            or not finished <= started or sum(map(len, queues)) != len(assigned - started)):
        raise ValueError(f"Archived totals disagree: {bundle}")
    return dict(site=site, date=date, policy=policy, mean_passes=total/(2*samples),
                peak_passes=peak, peak_id_bytes=4*peak)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("campaign", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--profile", choices=["2.4", "5"], default="2.4", help="Radio band in GHz")
    args = parser.parse_args()
    groups = defaultdict(list)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for row in pool.map(partial(replay, radio_profile=args.profile), sorted(args.campaign.glob("case-*.json"))):
            if row:
                groups[row["site"], row["policy"]].append(row)
    if len(groups) != 10 or any(len({r["date"] for r in rows}) != 42 or len(rows) != 42
                                for rows in groups.values()):
        raise ValueError("Expected 42 distinct dates for each site and communicating policy")
    with args.output.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["site","policy","days","mean_queued_per_boat","peak_queued_one_boat","peak_id_bytes_u32"])
        for (site, policy), rows in sorted(groups.items()):
            writer.writerow([site, policy, len(rows), mean(r["mean_passes"] for r in rows),
                             max(r["peak_passes"] for r in rows), max(r["peak_id_bytes"] for r in rows)])


if __name__ == "__main__":
    main()
