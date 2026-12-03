"""Post-hoc memory and communication-energy projection (requested 27 November 2026).

At the tutor meeting of 27 November 2026 the tutor asked (a) how much memory the
reservation queue actually uses and how it changes, since a 12-cell queue "is
sufficiently small memory", and (b) how much energy is spent on communication,
because the policies change the communication pattern, assuming a fixed rate and
fixed transmit/receive power.

This module re-executes the 900 frozen evaluation missions deterministically,
checks every scientific field against `results/core/runs.json`, and records two
things the frozen summaries do not retain: the per-second reservation-queue
occupancy and the size of every transmitted batch. It never writes to
`results/core/` and changes no simulator behaviour.

Energy is a declared, assumption-based PROJECTION, not a measurement, and the
research plan excludes joule figures from the core analysis. It maps attempted
payload bytes onto one public radio datasheet: Digi XBee-PRO 900HP modem
(XM-M92 family): 200 kbps RF data rate, transmit current 140 mA and receive
current 60 mA at 9 V, up to 24 dBm output. Two bounds are reported:

* airtime-only (lower bound): each radio is powered only while a payload is on
  the air; the sender pays TX power and the other boat RX power for that time.
  Headers, preambles, retries and wake-up are excluded, so this underestimates.
* always-listening (upper regime): both receivers stay on until the mission
  stops, and transmitting replaces receiving while on the air.

A wake-up guard of g ms per boat per exchange opportunity adds 2 * P_rx * g per
opportunity; it is reported per millisecond instead of choosing a value. S1 does
not communicate and needs no radio, so its communication energy is zero.
The synthetic link model is not calibrated to this radio (its -90 dBm cutoff and
-40 dBm at 1 m are synthetic); only the power and rate figures are borrowed.

    python -m usv_sim.resources --output results/posthoc/memory-energy-2026-12-01
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from . import model
from .model import Config, make_scenario, run

POLICIES = ("S1", "S2", "S3", "S4-T", "S4-P")
ONLINE = POLICIES[1:]

# Digi XBee-PRO 900HP RF modem datasheet (XM-M92), spec table.
RADIO = {
    "name": "Digi XBee-PRO 900HP RF modem (XM-M92), public datasheet",
    "source": "https://hub.digi.com/dp/path=/marketing/asset/ds_xbeepro_900hp_rfmodem",
    "rate_bps": 200_000,
    "supply_v": 9.0,
    "tx_a": 0.140,
    "rx_a": 0.060,
    "tx_dbm_max": 24,
}
# Same Cortex-M4F reference as the extension's hardware projection (report Appendix E).
REFERENCE_SRAM_B = 192 * 1024

# Fields that must reproduce the frozen record exactly (host timing excluded).
CHECKED = ("complete", "stop_s", "completion_s", "restricted_s", "coverage", "observations", "redundant",
           "distance_m", "idle_s", "attempted_messages", "delivered_messages", "attempted_bytes",
           "delivered_bytes", "budget_failures", "reservations", "link_availability", "distance_failures")


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def power_w(radio=RADIO):
    return radio["tx_a"] * radio["supply_v"], radio["rx_a"] * radio["supply_v"]


class _Recorder:
    """Stands in for model.Log inside a worker: keeps queue lengths and batch sizes only."""
    current = None

    def __init__(self, path=None):
        _Recorder.current = self
        self.queue_samples = []   # per tick: (len queue boat 0, len queue boat 1)
        self.batches = []         # per transmitted exchange: (bytes attempted, largest datagram bytes)
        self.initial = (0, 0)

    def write(self, event):
        kind = event.get("event")
        if kind == "tick":
            self.queue_samples.append(tuple(len(b["queue"]) for b in event["boats"]))
        elif kind == "initial_allocation":
            self.initial = tuple(len(q) for q in event["queues"])
        elif kind == "session" and event.get("bytes_attempted"):
            sizes = [len(p.encode("utf-8")) for p in event["payloads"][:event["attempted"]]]
            self.batches.append((event["bytes_attempted"], max(sizes)))

    def close(self):
        pass


def _execute(args):
    config, margins, seed, fade_length, slowdown, policy = args
    c = Config(**config)
    original, model.Log = model.Log, _Recorder
    try:
        result, _ = run(c, make_scenario(c, seed, fade_length, slowdown), policy, margins=margins)
    finally:
        model.Log = original
    rec = _Recorder.current
    samples = rec.queue_samples
    per_boat = [[s[i] for s in samples] for i in range(2)]
    return {
        "seed": seed, "fade_length": fade_length, "slowdown": slowdown, "policy": policy,
        "result": {k: result[k] for k in CHECKED},
        "queue_mean_cells": sum(sum(b) for b in per_boat) / (2 * len(samples)) if samples else 0.0,
        "queue_max_cells": max([max(rec.initial)] + [max(s) for s in samples]),
        "queue_full_long_share": (sum(1 for s in samples for q in s if q > c.short_queue) / (2 * len(samples))
                                  if samples else 0.0),
        "peak_batch_bytes": max((b for b, _ in rec.batches), default=0),
        "peak_datagram_bytes": max((d for _, d in rec.batches), default=0),
        "transmitting_exchanges": len(rec.batches),
    }


def energy(row, c: Config, radio=RADIO):
    """Communication energy bounds [J] for one mission (both boats together)."""
    p_tx, p_rx = power_w(radio)
    airtime = 8 * row["attempted_bytes"] / radio["rate_bps"]
    if row["policy"] == "S1":
        return {"airtime_s": 0.0, "energy_airtime_j": 0.0, "energy_listening_j": 0.0, "guard_j_per_ms": 0.0}
    opportunities = row["stop_s"] // c.exchange_s
    return {
        "airtime_s": airtime,
        "energy_airtime_j": (p_tx + p_rx) * airtime,
        "energy_listening_j": 2 * p_rx * row["stop_s"] + (p_tx - p_rx) * airtime,
        "guard_j_per_ms": 2 * p_rx * 1e-3 * opportunities,
    }


def per_run(core, workers=4):
    core = Path(core)
    runs = json.loads((core / "runs.json").read_text(encoding="utf-8"))
    freeze = json.loads((core / "frozen-design.json").read_text(encoding="utf-8"))
    c = Config(**freeze["config"])
    jobs = [(freeze["config"], freeze["margins"], r["seed"], r["fade_length"], r["slowdown"], r["policy"]) for r in runs]
    if workers > 1:
        with ProcessPoolExecutor(workers) as pool:
            derived = list(pool.map(_execute, jobs, chunksize=4))
    else:
        derived = [_execute(j) for j in jobs]
    rows = []
    for frozen, d in zip(runs, derived):
        for key in CHECKED:
            if d["result"][key] != frozen[key]:
                raise AssertionError(f"Re-execution differs from core in {key}: "
                                     f"{frozen['policy']} seed {frozen['seed']} L={frozen['fade_length']}")
        row = {k: v for k, v in d.items() if k != "result"}
        row.update(complete=frozen["complete"], stop_s=frozen["stop_s"], restricted_s=frozen["restricted_s"],
                   attempted_bytes=frozen["attempted_bytes"], delivered_bytes=frozen["delivered_bytes"])
        row["queue_bytes_compact"] = row["queue_max_cells"] * math.ceil(math.log2(c.cells) / 8)
        row.update(energy(row, c))
        rows.append(row)
    return rows, c


def _mean(values):
    values = [v for v in values if v is not None]
    return sum(values) / len(values) if values else None


def summarise(rows, by_condition):
    groups = defaultdict(list)
    for r in rows:
        key = (r["slowdown"], r["fade_length"], r["policy"]) if by_condition else (r["policy"],)
        groups[key].append(r)
    out = []
    for key, g in groups.items():
        done = [r for r in g if r["complete"]]
        item = dict(zip(("slowdown", "fade_length", "policy") if by_condition else ("policy",), key))
        item.update(
            runs=len(g), completed=len(done), stall_share=1 - len(done) / len(g),
            completed_mean_time_s=_mean([r["restricted_s"] for r in done]),
            queue_mean_cells=_mean([r["queue_mean_cells"] for r in g]),
            queue_mean_cells_completed=_mean([r["queue_mean_cells"] for r in done]),
            queue_max_cells=max(r["queue_max_cells"] for r in g),
            queue_long_share=_mean([r["queue_full_long_share"] for r in g]),
            queue_bytes_compact_max=max(r["queue_bytes_compact"] for r in g),
            peak_batch_bytes=max(r["peak_batch_bytes"] for r in g),
            peak_datagram_bytes=max(r["peak_datagram_bytes"] for r in g),
            attempted_kb_completed=_mean([r["attempted_bytes"] / 1000 for r in done]),
            airtime_s_completed=_mean([r["airtime_s"] for r in done]),
            energy_airtime_j_completed=_mean([r["energy_airtime_j"] for r in done]),
            energy_listening_j_completed=_mean([r["energy_listening_j"] for r in done]),
            guard_j_per_ms_completed=_mean([r["guard_j_per_ms"] for r in done]),
            energy_airtime_j_all=_mean([r["energy_airtime_j"] for r in g]),
            energy_listening_j_all=_mean([r["energy_listening_j"] for r in g]),
            energy_listening_j_stalled=_mean([r["energy_listening_j"] for r in g if not r["complete"]]),
        )
        out.append(item)
    order = {p: i for i, p in enumerate(POLICIES)}
    out.sort(key=lambda r: (str(r.get("slowdown")), r.get("fade_length", 0), order[r["policy"]]))
    return out


def paired_vs_s3(rows):
    """Mean S4 minus S3 over seed-condition pairs in which both missions completed."""
    index = {(r["seed"], r["slowdown"], r["fade_length"], r["policy"]): r for r in rows}
    out = []
    for policy in ("S4-T", "S4-P"):
        pairs = [(index[(s, sl, L, policy)], r) for (s, sl, L, p), r in index.items()
                 if p == "S3" and r["complete"] and index[(s, sl, L, policy)]["complete"]]
        item = {"policy": policy, "reference": "S3", "pairs": len(pairs)}
        for key in ("restricted_s", "attempted_bytes", "queue_mean_cells", "energy_airtime_j", "energy_listening_j"):
            diffs = [a[key] - b[key] for a, b in pairs]
            base = sum(b[key] for _, b in pairs)
            item[f"diff_{key}"] = sum(diffs) / len(diffs)
            item[f"pct_{key}"] = 100 * sum(diffs) / base if base else None
            item[f"share_lower_{key}"] = sum(d < 0 for d in diffs) / len(diffs)
        out.append(item)
    return out


def write_csv(path, rows):
    with Path(path).open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def latex_table(summary):
    """Rows for the report appendix; completed missions except the S2 row, which has none."""
    lines = [r"\begin{tabular}{lrrrrrrr}\toprule",
             r"Policy & Done & Cells mean & Cells peak & Batch peak [B] & kB & $E_{\mathrm{air}}$ [J] & $E_{\mathrm{listen}}$ [J]\\\midrule"]
    for r in summary:
        if r["policy"] == "S1":
            continue
        done = r["completed"] > 0
        cells = r["queue_mean_cells_completed"] if done else r["queue_mean_cells"]
        kb = r["attempted_kb_completed"] if done else None
        air = r["energy_airtime_j_completed"] if done else r["energy_airtime_j_all"]
        listen = r["energy_listening_j_completed"] if done else r["energy_listening_j_all"]
        mark = "" if done else r"$^\ast$"
        lines.append(f"{r['policy']}{mark} & {r['completed']} & {cells:.1f} & {r['queue_max_cells']} & "
                     f"{r['peak_batch_bytes']} & {'--' if kb is None else f'{kb:.1f}'} & {air:.1f} & {listen:.0f}\\\\")
    lines.append(r"\bottomrule\end{tabular}")
    return "\n".join(lines) + "\n"


def analyse(core, workers=4):
    rows, c = per_run(core, workers)
    return {"per-run": rows, "policy-summary": summarise(rows, False),
            "condition-summary": summarise(rows, True), "paired-vs-s3": paired_vs_s3(rows)}, c


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    simulation = Path(__file__).resolve().parents[1]
    parser.add_argument("--core", type=Path, default=simulation / "results" / "core")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--no-figures", action="store_true")
    args = parser.parse_args(argv)
    if args.output.resolve() == args.core.resolve() or args.core.resolve() in args.output.resolve().parents:
        parser.error("Refusing to write inside the frozen core bundle")
    args.output.mkdir(parents=True, exist_ok=True)
    tables, c = analyse(args.core, args.workers)
    for name, rows in tables.items():
        write_csv(args.output / f"{name}.csv", rows)
    (args.output / "report-table.tex").write_text(latex_table(tables["policy-summary"]), encoding="utf-8")
    if not args.no_figures:
        from .charts import resources_figures
        resources_figures.write_all(tables, args.output)
    p_tx, p_rx = power_w()
    manifest = {
        "kind": "post-hoc analysis and assumption-based energy projection; not part of the pre-specified core evaluation",
        "requested": "tutor meeting, 27 November 2026",
        "inputs_sha256": {n: sha256(args.core / n) for n in ("runs.json", "frozen-design.json")},
        "reexecution": f"900 frozen missions re-executed; fields {list(CHECKED)} matched runs.json exactly",
        "radio": {**RADIO, "tx_w": p_tx, "rx_w": p_rx},
        "excluded": ["lower-layer headers and preambles", "retransmissions", "radio wake-up (reported per ms of guard)",
                     "propulsion, sensing and computation energy", "transmit-power control"],
        "reference_sram_bytes": REFERENCE_SRAM_B,
        "outputs": sorted(p.name for p in args.output.iterdir() if p.name != "manifest.json"),
    }
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Post-hoc memory/energy analysis written to {args.output}")


if __name__ == "__main__":
    main()
