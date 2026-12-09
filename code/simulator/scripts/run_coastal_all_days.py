"""Verify the all-days design, run or resume its matched missions, and analyze them."""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
from run_prepared_campaign import verify_field
from usv_sim.coastal import campaign
from usv_sim.coastal_analysis import write_contrasts
from usv_sim.coastal_campaign import run_campaign, wave_path
from usv_sim.coastal_survey import DATA, LIMIT, SITES, Survey


def run(root, workers):
    with np.load(DATA / "environment.npz") as env:
        days = env["dates"].tolist()[1:]
        minimum = float(env["tide"][1:].min())
    with (DATA / "finestre-onde.csv").open() as stream:
        calendar = [row["start_utc"] for row in csv.DictReader(stream)]
    cases = list(campaign())
    if days != calendar or len({d[:10] for d in days}) != 75 or len(set(cases)) != 1650:
        raise ValueError("Unexpected evaluation calendar or campaign matrix")
    surveys = {site: Survey(site) for site in SITES}
    for site, survey in surveys.items():
        if survey.design_level != minimum:
            raise ValueError(f"{site}: grid was built at a different minimum tide")
        print(f"{site}: {len(survey.lines)} passes, {survey.water.sum()} target pixels", flush=True)
    fields = root / "fields"
    for day in days:
        verify_field(wave_path(fields, day), day, surveys)
    print(f"Verified wave coverage for {len(days)} dates on both maps.", flush=True)
    output = root / "campaign"
    run_campaign(output, fields, False, workers, LIMIT,
                 lambda n, total: print(f"{n}/{total} missions verified", flush=True))
    write_contrasts(output)
    report = json.loads((output / "report.json").read_bytes())
    if len(report["rows"]) != len(cases) or len(report["references"]) != 4 * len(days):
        raise ValueError("Incomplete mission or predictor results")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    run(args.root, args.workers)
