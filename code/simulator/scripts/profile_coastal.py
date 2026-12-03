"""Coastal kernel CPU batches, incremental allocations and isolated mission peak RSS."""

import argparse
import gzip
import json
import platform
import statistics
import subprocess
import sys
import time
import tracemalloc
from pathlib import Path

import numpy as np

from usv_sim.coastal import forecast, receive, simulate
from usv_sim.coastal_boat import Boat, best_assignment
from usv_sim.coastal_radio import Orders
from usv_sim.coastal_survey import DATA, SITES, Environment, Survey, dates


def peak_rss_bytes():
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD),
                        ("peak", ctypes.c_size_t), ("working", ctypes.c_size_t),
                        ("other", ctypes.c_size_t * 6)]

        counters = Counters()
        counters.cb = ctypes.sizeof(counters)
        if not ctypes.windll.psapi.GetProcessMemoryInfo(
            wintypes.HANDLE(-1), ctypes.byref(counters), counters.cb
        ):
            raise ctypes.WinError()
        return counters.peak
    import resource
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return rss if sys.platform == "darwin" else rss * 1024


def sample(fn):
    n = 1
    while True:
        start = time.process_time_ns()
        for _ in range(n):
            fn()
        if time.process_time_ns() - start >= 100_000_000:
            break
        n *= 2
    batches = []
    for _ in range(7):
        start = time.process_time_ns()
        for _ in range(n):
            fn()
        batches.append((time.process_time_ns() - start) / n)
    peaks = []
    for _ in range(7):
        tracemalloc.start()
        base = tracemalloc.get_traced_memory()[0]
        fn()
        peaks.append(tracemalloc.get_traced_memory()[1] - base)
        tracemalloc.stop()
    return dict(cpu_ns=statistics.median(batches), cpu_ns_batches=batches, calls_per_batch=n,
                python_peak_bytes=statistics.median(peaks), python_peaks=peaks)


def inputs(site, pilot):
    survey = Survey(site)
    boats = [Boat(i, survey) for i in range(2)]
    free = set(survey.lines)
    observations = []
    env = Environment(site, dates()[0])
    raw, = (pilot / ("probe-" + site + "-2.4")).glob("*/events.jsonl.gz")
    with gzip.open(raw, "rt") as stream:
        for line in stream:
            e = json.loads(line)
            if e["event"] == "link" and e["a"] and e["b"]:
                observations.append((e["t"], e["positions"], e["rssi"], env.tide[e["t"]]))
                if len(observations) == 2:
                    break
    if len(observations) != 2:
        raise ValueError("Missing pilot observations")
    def insertion():
        receive(boats[1], 1)
        boats[1].queue.pop()

    orders = Orders(0, 0)
    orders.reserve(1, 0)
    pending = orders.pending
    def reconcile():
        orders.pending = pending
        orders.reconcile(1, pending.seq)

    return {"allocation": lambda: best_assignment(survey, boats, (0,1), free),
            "insertion": insertion, "reconciliation": reconcile,
            "S4-P": lambda: forecast("S4-P", "2.4", survey, *observations),
            "S4-T": lambda: forecast("S4-T", "2.4", survey, *observations)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pilot", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--child", nargs=2)
    args = parser.parse_args()
    if args.child:
        site, policy = args.child
        result = simulate(site, dates()[0], "2.4", policy,
                          wave_file=DATA/"20260602T000000Z-swan.npz")
        print(json.dumps(dict(site=site, policy=policy, peak_rss_bytes=peak_rss_bytes(),
                              end_s=result["restricted_s"])))
        return
    rows = []
    rss = []
    for site in SITES:
        for name, fn in inputs(site,args.pilot).items():
            rows.append(dict(site=site, component=name, **sample(fn)))
        for policy in ("S2","S3","S4-T"):
            child = subprocess.check_output([sys.executable,__file__,"--child",site,policy])
            rss.append(json.loads(child))
    data = dict(os=platform.platform(), cpu=platform.processor(), python=sys.version,
                numpy=np.__version__, kernels=rows, missions=rss, date=dates()[0])
    args.output.write_text(json.dumps(data,indent=2),encoding="utf-8")


if __name__ == "__main__":
    main()
