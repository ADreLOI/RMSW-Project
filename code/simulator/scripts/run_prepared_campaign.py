"""Verify prepared coastal dates and submit one resumable request to the local lab."""

import argparse
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

from usv_sim.coastal_analysis import write_contrasts
from usv_sim.coastal_campaign import lock, wave_path
from usv_sim.coastal_survey import SITES, Survey, dates


def verify_field(path, day, surveys):
    with np.load(path) as field:
        values = field["fields"]
        if str(field["date"]) != day or values.shape[:2] != (24, 3):
            raise ValueError(f"Unexpected wave field for {day}")
        wet = (np.isfinite(values).all(axis=1) & (values[:, 0] >= 0)
               & (values[:, 1] > 0) & (values[:, 2] >= 0))
        pairs = wet[:-1] & wet[1:]
        for site, survey in surveys.items():
            rows, cols = np.nonzero(survey.water)
            y = np.rint((survey.top - (rows + 0.5) * survey.step - field["south"]) / field["step"]).astype(int)
            x = np.rint((survey.left + (cols + 0.5) * survey.step - field["west"]) / field["step"]).astype(int)
            covered = np.logical_or.reduce([pairs[:, y + dy, x + dx]
                                            for dy in (-1, 0, 1) for dx in (-1, 0, 1)])
            if not covered.all():
                raise ValueError(f"Missing wave samples in {site} on {day}")


def request(base, path, body=None, token=""):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json", "Origin": base, "X-Lab-Token": token}
    with urllib.request.urlopen(urllib.request.Request(base + path, data=data, headers=headers), timeout=45) as response:
        return json.load(response)


def run(root, state_dir, base):
    state_file = state_dir / "status.json"
    state = json.loads(state_file.read_bytes()) if state_file.exists() else {}
    def save(**fields):
        state.update(fields)
        tmp = state_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
        os.replace(tmp, state_file)
        print(fields, flush=True)

    if state.get("phase") == "complete":
        return
    expected = dates()[1:]
    checked = set()
    surveys = {site: Survey(site) for site in SITES}
    while len(checked) < len(expected):
        for day in expected:
            path = wave_path(root / "coastal-fields", day)
            if day not in checked and path.is_file():
                verify_field(path, day, surveys)
                checked.add(day)
        if len(checked) != state.get("fields"):
            save(phase="preparing", fields=len(checked), required=len(expected))
        if len(checked) < len(expected):
            time.sleep(20)

    transient = (TimeoutError, ConnectionError, urllib.error.URLError)
    while True:
        try:
            if not state.get("job"):
                jobs = request(base, "/api/jobs")
                # If an accepted POST response was lost, recover the original job even if already complete.
                prior = set(state.get("previous_jobs", ()))
                matches = [j for j in jobs if j["action"] == "coastal-campaign" and
                           (j["status"] in ("running", "queued", "packaging") or
                            ("previous_jobs" in state and j["id"] not in prior))]
                if matches:
                    job = matches[0]
                else:
                    catalog = request(base, "/api/catalog")
                    expected_inputs = {"fields": 42, "dates": 42, "missions": 924}
                    if catalog.get("coastal_campaign") != expected_inputs:
                        raise ValueError("The engine sees a different campaign or wave directory")
                    save(phase="submitting", previous_jobs=[j["id"] for j in jobs if j["action"] == "coastal-campaign"])
                    job = request(base, "/api/jobs", {"action": "coastal-campaign", "request": {}}, catalog["token"])
                save(job=job["id"], phase="queued")
            job = request(base, "/api/job?id=" + state["job"])
            if job["status"] in ("failed", "interrupted"):
                save(phase=job["status"], reason=job["message"])
                raise RuntimeError(job["message"])
            if job["status"] == "passed":
                break
            if state.get("phase") != job["status"] or state.get("verified") != job["done"]:
                save(phase=job["status"], verified=job["done"], total=job["total"])
        except urllib.error.HTTPError as error:
            if error.code not in (408, 429, 502, 503, 504):
                raise
        except transient as error:
            print(f"Waiting for the local engine: {error}", flush=True)
        time.sleep(30)
    save(phase="analysis", verified=job["done"], total=job["total"])
    folder = root / state["job"] / "campaign"
    existing = folder / "report.json"
    if existing.is_file():
        report = json.loads(existing.read_bytes())
    else:
        report = {}
    if (len(report.get("references", ())) != 168 or
            not all("outages" in row for row in report.get("rows", ()))):
        write_contrasts(folder)
    report = json.loads((folder / "report.json").read_bytes())
    if len(report["rows"]) != 924 or len(report["references"]) != 168:
        raise ValueError("Incomplete coastal results")
    save(phase="complete", report=str(folder / "report.json"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lab", required=True, type=Path)
    parser.add_argument("--state", required=True, type=Path, help="Reuse this directory to resume the same request")
    parser.add_argument("--port", type=int, default=8768)
    args = parser.parse_args()
    args.state.mkdir(parents=True, exist_ok=True)
    with lock(args.state):
        run(args.lab.resolve(), args.state, f"http://127.0.0.1:{args.port}")
