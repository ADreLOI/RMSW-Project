"""Paired coastal contrasts, resampling entire evaluation dates."""

import argparse
import csv
import json
import gzip
import math
import tempfile
from hashlib import sha256
from pathlib import Path

import numpy as np

from .coastal_survey import DATA, Environment, Survey
from .coastal import forecast
from .coastal_radio import PROFILES, signal, draw, probability, telemetry_packet
from .coastal_verify import score_warnings


def fixed_route_scores(folder, site, date, duration):
    """Replay the same recorded pre-move S1 positions through both radio profiles."""
    survey = Survey(site)
    tide = Environment(site, date).tide
    trajectory = [(0, survey.starts)]
    with gzip.open(folder / "events.jsonl.gz", "rt", encoding="utf-8") as events:
        for line in events:
            event = json.loads(line)
            if event["event"] == "track" and event["t"] < duration:
                trajectory.append((event["t"], event["positions"]))
    if len(trajectory) != duration or any(t != i for i,(t,_) in enumerate(trajectory)):
        raise ValueError("Incomplete fixed reference trajectory")
    mission = int.from_bytes(sha256((site + date).encode()).digest()[:4], "big")
    size = len(telemetry_packet(mission, 0, 0, (0,0), (0,0))) + 64
    references = {}
    for band in PROFILES:
        missing, previous = 0, None
        outages, warnings = [], {"persistence": [], "motion": []}
        last = dict.fromkeys(warnings, -2)
        for t, pos in trajectory:
            level = float(tide[t])
            rssi = signal(band, survey, *pos, level)
            delivery = probability(rssi, size)
            if not all(draw(mission, t, ("beacon", i)) < delivery for i in (0,1)):
                missing += 1
                if missing == 5:
                    outages.append([t-4, None])
                continue
            if missing >= 5:
                outages[-1][1] = t
            missing = 0
            current = (t, pos, rssi, level)
            for name, policy in (("persistence","S4-P"), ("motion","S4-T")):
                if forecast(policy, band, survey, previous, current):
                    if last[name] != t-1:
                        warnings[name].append(t)
                    last[name] = t
            previous = current
        references[band] = {k:score_warnings(v, outages, []) for k,v in warnings.items()}
    return references


def campaign_records(root):
    manifest = json.loads((root / "campaign.json").read_text())
    records = {}
    for path in root.glob("case-*.json"):
        item = json.loads(path.read_text())
        result = json.loads((root / item["bundle"] / "summary.json").read_text())
        key = tuple(item["case"])
        if key in records or key != tuple(result[k] for k in ("site", "date", "profile", "policy")):
            raise ValueError("Duplicated or inconsistent case")
        checked = dict(item["verified"])
        checked.update(route_measures(root / item["bundle"], result))
        records[key] = (result, checked)
    if set(records) != set(map(tuple, manifest["cases"])):
        raise ValueError("Campaign is incomplete")
    return records


def route_measures(folder, summary):
    """Distances between one-second track positions, including each pass's final second."""
    survey_start = Survey(summary["site"]).starts
    previous = survey_start
    distances = [0.0, 0.0]
    recovery = 0.0
    no_pass_offline = 0
    finished_at = [-1,-1]
    down = np.zeros(summary["restricted_s"], dtype=bool)
    outages = summary["blackouts"]
    for onset,end in outages:
        down[onset:end] = True
    with gzip.open(folder / "events.jsonl.gz", "rt", encoding="utf-8") as events:
        for line in events:
            event = json.loads(line)
            if event["event"] == "finish":
                finished_at[event["boat"]] = event["t"]
            elif event["event"] == "track":
                for i,pos in enumerate(event["positions"]):
                    delta = math.dist(pos, previous[i])
                    distances[i] += delta
                    if not event["active"][i] and finished_at[i] != event["t"]:
                        if summary["policy"] == "S5":
                            recovery += delta
                        no_pass_offline += int(down[event["t"]-1])
                previous = event["positions"]
    return dict(travel_km=sum(distances)/1000, recovery_m=recovery, no_pass_offline_s=no_pass_offline)


def report_rows(records):
    rows = []
    for (site, date, profile, policy), (result, verified) in sorted(records.items()):
        rows.append(dict(site=site, date=date, profile=profile, policy=policy,
                         full=result["first_full_area_s"], limit=result["limit_s"],
                         coverage=100 * result["covered_pixels"] / result["target_pixels"],
                         repeats=result["repeat_observations"] / result["target_pixels"],
                         orders=result["order_app_bytes"] / 1000, mac=result["mac_bytes"] / 1000,
                         idle=result["idle_boat_seconds"] / 60,
                         cpu=result["host"]["process_cpu_s"], forecast=verified.get("forecast"),
                         nominal=result["nominal_repeat_observations"]/result["target_pixels"],
                         travel=verified["travel_km"], recovery=verified["recovery_m"],
                         no_pass_offline=verified["no_pass_offline_s"],
                         outages=result["blackouts"], end=result["restricted_s"]))
    return rows


def analyze(root, records=None):
    records = {key: pair[0] for key, pair in (records or campaign_records(root)).items()}
    days = sorted({key[1] for key in records})
    rng = np.random.default_rng(20261201)
    samples = rng.integers(len(days), size=(2000, len(days)))
    mean_samples = samples
    with np.load(DATA / "environment.npz") as environment:
        calendar = environment["dates"].tolist()
        if len(days) == 42 and set(days) == set(calendar[1:]):
            # The frozen design selected 14 dates per ordered wave-height tercile.
            heights = [environment["waves"][calendar.index(day), :, 0].mean() for day in days]
            strata = np.array_split(np.argsort(heights, kind="stable"), 3)
            mean_samples = np.concatenate(
                [rng.choice(group, size=(2000, len(group))) for group in strata], axis=1
            )

    def measures(result):
        pixels = result["target_pixels"]
        return {
            "finished": int(result["complete"]),
            "full_sonar": int(result["first_full_area_s"] is not None),
            "restricted_sonar_s": (result["limit_s"] if result["first_full_area_s"] is None
                                   else result["first_full_area_s"]),
            "restricted_s": result["restricted_s"],
            "coverage_fraction": result["covered_pixels"] / pixels,
            "repeat_observations_per_pixel": result["repeat_observations"] / pixels,
            "order_app_bytes": result["order_app_bytes"],
            "idle_boat_seconds": result["idle_boat_seconds"],
        }

    rows = []
    for site in sorted({key[0] for key in records}):
        for radio in ("2.4", "5"):
            for alternative in ("S2", "S3", "S4-P", "S1", "S5"):
                paired = []
                for day in days:
                    predictor = measures(records[site, day, radio, "S4-T"])
                    comparison = measures(
                        records[
                            site, day, "independent" if alternative == "S1" else radio, alternative
                        ]
                    )
                    paired.append({k: predictor[k] - comparison[k] for k in predictor})
                for k in paired[0]:
                    diff = np.array([p[k] for p in paired])
                    mean_ci = (None, None) if len(days) < 2 else np.quantile(
                        diff[mean_samples].mean(axis=1), [0.025, 0.975]
                    )
                    lo, hi = (
                        (None, None)
                        if len(days) < 2
                        else np.quantile(np.median(diff[samples], axis=1), [0.025, 0.975])
                    )
                    rows.append(
                        dict(
                            site=site,
                            radio=radio,
                            contrast="S4-T minus " + alternative,
                            metric=k,
                            dates=len(days),
                            mean_difference=float(diff.mean()),
                            mean_lower_95=mean_ci[0],
                            mean_upper_95=mean_ci[1],
                            median_difference=float(np.median(diff)),
                            lower_95=lo,
                            upper_95=hi,
                        )
                    )
    return rows


def write_contrasts(folder):
    records = campaign_records(folder)
    rows = analyze(folder, records)
    references = []
    for marker in sorted(folder.glob("case-*.json")):
        item = json.loads(marker.read_text())
        site, date, profile, policy = item["case"]
        if policy == "S1" and profile == "independent":
            duration = records[tuple(item["case"])][0]["restricted_s"]
            scores = fixed_route_scores(folder / item["bundle"], site, date, duration)
            references.extend(dict(site=site, date=date, profile=band, scores=value)
                              for band, value in scores.items())
    report = {"rows": report_rows(records), "contrasts": rows, "references": references}
    with tempfile.NamedTemporaryFile(mode="w", dir=folder, delete=False, encoding="utf-8") as handle:
        json.dump(report, handle, allow_nan=False, separators=(",", ":"))
        staged = Path(handle.name)
    staged.replace(folder / "report.json")
    with (folder / "paired-contrasts.csv").open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("campaign", type=Path)
    write_contrasts(p.parse_args().campaign)
