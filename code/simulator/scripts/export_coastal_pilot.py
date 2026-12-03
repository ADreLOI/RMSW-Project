"""Export the verified full June pilot for read-only replay on all dashboard hosts."""

import argparse
import json
from itertools import groupby
from pathlib import Path

import numpy as np

from usv_sim.coastal import campaign
from usv_sim.coastal_analysis import campaign_records, report_rows
from usv_sim.coastal_survey import LIMIT, SITES, Environment, Survey, dates
from usv_sim.coastal_replay import replay, water_samples
from usv_sim.coastal_campaign import wave_path
from usv_sim.coastal_survey import DATA
from usv_sim.coastal_verify import verify


def reference_results(root):
    results = []
    for path in sorted(root.parent.glob("probe-*/coastal-*/summary.json")):
        summary = json.loads(path.read_text())
        if summary["date"] != dates()[0] or summary["limit_s"] != LIMIT or summary["policy"] != "S1":
            continue
        scores = verify(path.parent)["reference_forecasts"]
        results.append(dict(site=summary["site"], profile=summary["profile"], scores=scores))
    cases = {(row["site"], row["profile"]) for row in results}
    if results and (len(results) != 4 or cases != {(s, p) for s in SITES for p in ("2.4", "5")}):
        raise ValueError("Incomplete or duplicated reference probes")
    return results


def strips(mask):
    """Horizontal runs [row, first column, length] of cells in a mask."""
    runs = []
    for row, cells in enumerate(mask):
        for on, group in groupby(enumerate(cells), key=lambda item: bool(item[1])):
            if on:
                cols = [i for i, _ in group]
                runs.append([row, cols[0], len(cols)])
    return runs


def export(root):
    manifest = json.loads((root / "campaign.json").read_text())
    pilot_date = dates()[0]
    cases = {(s, pilot_date, p, k) for s, _, p, k in campaign()}
    if not manifest["pilot"] or manifest["limit_s"] != LIMIT or set(map(tuple, manifest["cases"])) != cases:
        raise ValueError("Expected the complete, full-duration June pilot")
    surveys = {site: Survey(site) for site in SITES}
    env = {site: Environment(site, pilot_date, wave_path(DATA, pilot_date)) for site in SITES}
    maps = {site: dict(shape=s.water.shape, step=s.step, target=strips(s.water),
                       emerged=strips(np.isfinite(s.terrain) & (s.terrain >= s.design_level)))
            for site, s in surveys.items()}
    runs = []
    for marker in sorted(root.glob("case-*.json")):
        item = json.loads(marker.read_text())
        folder = root / item["bundle"]
        m = json.loads((folder / "summary.json").read_text())
        case = tuple(m[k] for k in ("site", "date", "profile", "policy"))
        if case != tuple(item["case"]) or case not in cases or m["wave_source"] != "SWAN":
            raise ValueError(f"Unexpected pilot record: {marker}")
        cases.remove(case)
        runs.append(replay(folder, surveys[m["site"]], env[m["site"]]))
    if cases:
        raise ValueError("Missing pilot records")
    return dict(date=pilot_date, calendar=dates(), limit=LIMIT, maps=maps, runs=runs,
                water={s: water_samples(surveys[s], env[s], LIMIT) for s in SITES},
                report=report_rows(campaign_records(root)), references=reference_results(root))


def update_weather(output, waves):
    """Attach the spatial forcing for each available evaluation date to the static map."""
    import base64
    import hashlib
    import tempfile

    payload = json.loads(output.read_bytes())
    days = payload.setdefault("weatherByDay", {})
    surveys = {site: Survey(site) for site in SITES}
    changed = False
    for date in dates()[1:]:
        field = wave_path(waves, date)
        if not field.is_file():
            continue
        checksum = hashlib.sha256(field.read_bytes()).hexdigest()
        if days.get(date, {}).get("sha256") == checksum:
            continue
        day = {"sha256": checksum}
        for site, survey in surveys.items():
            samples = water_samples(survey, Environment(site, date, field), LIMIT)
            template = payload["water"][site]
            if any(samples[key] != template[key] for key in ("points", "times")):
                raise ValueError(f"Inconsistent forcing grid for {site} on {date}")
            values = np.asarray(samples["samples"], dtype=float)
            if not np.isfinite(values).all() or np.max(np.abs(values)) >= 32.767:
                raise ValueError(f"Invalid forcing sample for {site} on {date}")
            packed = np.rint(values * 1000).astype("<i2")
            day[site] = base64.b64encode(packed.tobytes()).decode("ascii")
        days[date] = day
        changed = True
    if changed:
        with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as out:
            out.write(json.dumps(payload, separators=(",", ":"), allow_nan=False).encode())
        Path(out.name).replace(output)
    return len(days)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("campaign", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--evaluation-waves", type=Path, help="Include matching spatial forcing previews")
    args = p.parse_args()
    args.output.write_text(json.dumps(export(args.campaign), separators=(",", ":"), allow_nan=False),
                           encoding="utf-8")

    if args.evaluation_waves:
        update_weather(args.output, args.evaluation_waves)
