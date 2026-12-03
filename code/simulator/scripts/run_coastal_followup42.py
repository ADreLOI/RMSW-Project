"""Paired 42-date coastal follow-up, including S4-P and revision at 50% coverage."""

import argparse
import csv
import gzip
import json
import os
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import asdict
from itertools import product
from pathlib import Path

import run_coastal_supplement as pilot
from usv_sim.coastal_campaign import lock, sha, wave_path
from usv_sim.coastal_intervention import Intervention
from usv_sim.coastal_survey import DATA, LIMIT, SITES, Environment, Survey, dates


POLICIES = ("S2", "S3", "S4-P", "S4-T")
LEVELS = (18, 15, 12)


def half_coverage(folder, site, day):
    """Reconstruct the first tick with at least half the target pixels surveyed."""
    survey = Survey(site)
    tide = Environment(site, day).tide
    target = int(survey.water.sum())
    covered = set()
    trigger = None
    revision = None
    outstanding = None
    finished = set()
    with gzip.open(folder / "events.jsonl.gz", "rt") as source:
        for line in source:
            event = json.loads(line)
            kind = event["event"]
            if kind == "revision":
                revision = event["t"]
                outstanding = len(set(event["retired"]) - finished)
                break
            if kind == "finish":
                finished.add(abs(event["task"]))
            if trigger is None and kind == "scan":
                covered.update(survey.footprint(event["task"], event["along"],
                                                tide[event["t"] - 1], event["offset"]))
                if 2 * len(covered) >= target:
                    trigger = event["t"]
    return trigger, revision, outstanding


def block(root, waves, site, day, policy, trials, reuse, nominal):
    rows = []
    for trial in trials:
        if trial.name in reuse:
            folder, original = reuse[trial.name]
            row = {**original, "bundle": Path(os.path.relpath(folder, root)).as_posix()}
            if sha(folder / "events.jsonl.gz") != row["events_sha256"]:
                raise ValueError(f"Checksum mismatch: {folder}")
        else:
            row = pilot.execute((root, waves, site, day, policy, trial))
        rows.append(row)
    ref = rows[0]
    if (ref["full_s"], ref["end_s"], ref["bytes_mac"]) != nominal:
        raise ValueError(f"Nominal arm differs from the primary campaign: {site} {day} {policy}")
    trigger, _, _ = half_coverage(Path(os.path.abspath(root / ref["bundle"])), site, day)
    for name in ("beacon", "instant"):
        trial = Intervention(name, revision_s=LIMIT if trigger is None else trigger,
                             immediate=name == "instant")
        row = pilot.execute((root, waves, site, day, policy, trial))
        actual, notice, outstanding = half_coverage(root / row["bundle"], site, day)
        expected = trigger if trigger is not None and trigger < ref["end_s"] else None
        if actual != trigger or notice != expected:
            raise ValueError(f"Coverage threshold and notification disagree: {row['bundle']}")
        rows.append({**row, "half_coverage_s": trigger, "unfinished_retired": outstanding})
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lab", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--reuse", type=Path, help="Verified original 126-case supplement")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--primary", type=Path, default=DATA.parents[1]/"results/coastal/20261202/report.json")
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("workers must be positive")
    root = args.output.resolve()
    root.mkdir(exist_ok=True, parents=True)
    waves = args.lab.resolve() / "coastal-fields"
    days = dates()[1:]
    source_files = [Path(__file__), Path(pilot.__file__), *sorted(DATA.parent.glob("coastal*.py"))]
    sources = {f.name: sha(f) for f in source_files}
    design = {}
    for site in SITES:
        signal, durations = pilot.calibration(args.lab / "coastal-june-final", site)
        design[site] = [Intervention(f"power-{db}", tx_dbm=db) for db in LEVELS]
        design[site] += [Intervention(name, prelude=signal, blackout_s=duration)
                         for name, duration in zip(("short", "long"), durations)]
    wave_hashes = {day: sha(wave_path(waves, day)) for day in days}
    manifest = dict(days=days, policies=POLICIES, conditions=7, limit_s=LIMIT,
                    intervention="first tick with 2 * covered pixels >= target pixels",
                    natural_and_blackout={s:list(map(asdict,ts)) for s,ts in design.items()},
                    primary_sha256=sha(args.primary), source=sources, waves=wave_hashes,
                    inputs={p.name:sha(p) for p in DATA.iterdir() if p.is_file()})
    manifest = json.loads(json.dumps(manifest))
    refs = {(r["site"],r["date"],r["policy"]):(r["full"],r["end"],round(1000*r["mac"]))
            for r in json.loads(args.primary.read_text())["rows"] if r["profile"] == "2.4"}
    reuse = {}
    if args.reuse:
        old = json.loads((args.reuse/"design.json").read_text())
        if any(sources.get(k) != v for k,v in old["source"].items()):
            raise ValueError("Original supplement used different source files")
        for row in json.loads((args.reuse/"supplement.json").read_text()):
            site, day, name = row["site"], row["date"], row["condition"]
            if name in ("instant","beacon"):
                continue
            folder = (args.reuse/row["bundle"]).resolve()
            stored = json.loads((folder/"summary.json").read_text())
            expected_trial = next(t for t in manifest["natural_and_blackout"][site] if t["name"]==name)
            if (old["waves"][day] != wave_hashes[day] or expected_trial not in old["inputs"][site]
                    or stored["inputs_sha256"] != manifest["inputs"]):
                raise ValueError("Original supplement used different inputs")
            reuse.setdefault((site,day,row["policy"]), {})[name] = (folder,row)
    keys = list(product(days, SITES, POLICIES))
    assert len(keys) == 336
    with lock(root):
        manifest_path = root/"design.json"
        if manifest_path.exists():
            saved = json.loads(manifest_path.read_text())
            # The first Windows launcher failed to open the same pilot archive
            # when its path contained "..". All case inputs and models are identical.
            previous = "b60ebd7e831b7cfd740bf9c00fb6f031c140c2cfc2ad047acf955e6b6be4578b"
            if saved["source"].get(Path(__file__).name) == previous:
                saved["source"][Path(__file__).name] = sources[Path(__file__).name]
            if saved != manifest:
                raise ValueError("Incompatible campaign in output directory")
        if not manifest_path.exists() and any(p.name != ".campaign.lock" for p in root.iterdir()):
            raise ValueError("A new campaign requires an empty directory")
        pilot.save(manifest_path, manifest)
        results = {}
        with ProcessPoolExecutor(max_workers=args.workers) as pool:
            pending = {pool.submit(block, root, waves, s, d, p, design[s], reuse.get((s,d,p),{}),
                                   refs[s,d,p]): (d,s,p) for d,s,p in keys}
            for future in as_completed(pending):
                results[pending[future]] = future.result()
                count = 7 * len(results)
                pilot.save(root/"progress.json", dict(verified_in_complete_blocks=count, total=2352))
                if len(results) % 12 == 0:
                    print(f"{count}/2352 verified in complete blocks", flush=True)
        rows = [r for key in keys for r in results[key]]
        pilot.save(root/"followup.json", rows)
        with (root/"missions.csv.tmp").open("w", newline="", encoding="utf-8") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(dict.fromkeys(k for r in rows for k in r)))
            writer.writeheader()
            writer.writerows(rows)
        (root/"missions.csv.tmp").replace(root/"missions.csv")
        print(f"Verified {len(rows)} missions ({sum(map(len,reuse.values()))} reused).", flush=True)


if __name__ == "__main__":
    main()
