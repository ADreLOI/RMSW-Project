"""Loopback-only research dashboard with a serial, persistent experiment queue."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import os
from concurrent.futures import ThreadPoolExecutor
import csv
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import re
import secrets
import subprocess
import sys
import threading
import traceback
from urllib.parse import parse_qs, urlsplit
import webbrowser
import psutil

from .charts import figures
from .evidence import SIMULATION, inventory, load_design, provenance, sha256, trace, utc_now
from .experiment import dump
from .model import POLICIES
from .charts.plots import export_figures
from .charts.plotstyle import png_bytes
from .workflow import new_id, pipeline, run_bundle, validate_request

from webapp import REVIEW_ASSETS, STATIC_DIR as WEB
CORE = SIMULATION / "results" / "core"
EXTENSION = SIMULATION / "results" / "extension"
# Core policies plus the extension's S4 variants (E, K, G, L, M) and the S4-O oracle bound.
RUN_NAME = re.compile(r"\d{1,10}-[01]-(?:2|5|10)-(?:S1|S2|S3|S4-[TPEKGLMO])")
JOB_ID = re.compile(r"\d{8}T\d{6}-[a-f0-9]{8}")
STATIC = {"/": "index.html", "/index.html": "index.html", "/app.js": "app.js", "/i18n.js": "i18n.js",
          "/config.js": "config.js", "/connection.js": "connection.js",
          "/coastal.js": "coastal.js", "/coastal-pilot.json": "coastal-pilot.json",
          "/style.css": "style.css", "/tokens.css": "tokens.css", "/favicon.svg": "favicon.svg",
          "/II2202-Final-Seminar.pdf": "II2202-Final-Seminar.pdf"}
FONT = re.compile(r"/fonts/([A-Za-z0-9-]+\.(?:ttf|woff2|txt))")
TYPES = {".ttf": "font/ttf", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
         ".json": "application/json", ".png": "image/png",
         ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".pdf": "application/pdf"}
POSTHOC_FIGURES = {
    "report-outcomes": "fig-outcome-distribution.png",
    "report-window": "fig-critical-mechanism.png",
    "report-stall-model": "fig-stall-vs-theory.png",
    "report-blackout": "fig-blackout-map.png",
}
FIGURES = {"core-mission-time", "core-resource-tradeoff", "core-condition", "core-contrasts",
           "extension-mission-time", "extension-predictor-cost", "extension-map-rmse",
           "extension-condition", "extension-contrasts", *POSTHOC_FIGURES}
EXTENSION_EXPORTS = {"runs.json", "extension-design.json", "condition-summary.csv", "paired-contrasts.csv",
                     "predictor-warning-quality.csv", "hardware-projection.csv", "map-accuracy-summary.csv",
                     "evaluation-manifest.json", "analysis-manifest.json"}


def read_json(path, fallback=None):
    return json.loads(Path(path).read_text(encoding="utf-8")) if Path(path).exists() else fallback


def csv_rows(path):
    with Path(path).open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


@lru_cache(maxsize=12)
def cached_trace(path, modified_ns, size):
    return trace(path)


def stamp(root):
    """Cache key that changes when any retained summary in root changes."""
    return tuple((p.name, p.stat().st_mtime_ns) for p in sorted(Path(root).glob("*.*")) if p.is_file())


@lru_cache(maxsize=2)
def extension_study(root, _stamp):
    """Extension E1-E3 summaries for the browser, read from the retained files only."""
    root = Path(root)
    if not (root / "extension-design.json").exists():
        return None
    design, summary, contrasts, warning = figures.load_extension(root)
    maps = read_json(root / "map-accuracy-runs.json", [])
    curves = []
    for slowdown in (False, True):
        for length in figures.LENGTHS:
            for (study, policy), (t, y) in figures.map_curves(maps, slowdown, length).items():
                curves.append({"study": study, "policy": policy, "slowdown": slowdown, "fade_length": length,
                               "t": t, "rmse_m": y})
    keep = ("seed", "slowdown", "fade_length", "policy", "complete", "restricted_s", "coverage", "redundant",
            "attempted_bytes", "delivered_bytes", "recovery_trips", "reservations", "link_availability", "missing_mean")
    runs = [{k: r.get(k) for k in keep} for r in read_json(root / "runs.json", [])]
    available = {p.name.removesuffix(".jsonl.gz") for p in (root / "raw").glob("*.jsonl.gz")}
    return {"design": {k: design.get(k) for k in ("sha256", "study", "policies", "policy_predictors", "evaluation_seeds",
                                                  "pilot_seeds", "fade_lengths", "slowdown", "recovery", "recovery_rule",
                                                  "primary", "secondary", "bootstrap_resamples")},
            "summary": summary, "contrasts": contrasts, "warning": warning,
            "hardware": figures.read_rows(root / "hardware-projection.csv"),
            "maps": figures.read_rows(root / "map-accuracy-summary.csv"), "map_curves": curves,
            "runs": runs, "available_traces": sorted(available),
            "manifest": read_json(root / "analysis-manifest.json", {})}


@lru_cache(maxsize=2)
def coastal_case_replay(folder, site, date, wave_file=None):
    from .coastal_replay import replay, water_samples
    from .coastal_survey import Survey, Environment

    survey = Survey(site)
    env = Environment(site, date, wave_file)
    result = replay(folder, survey, env)
    result["water"] = water_samples(survey, env, result["restricted_s"])
    return result


class Lab:
    def __init__(self, root, core=CORE, extension=EXTENSION, on_sample=None):
        self.on_sample = on_sample
        self.root, self.core, self.extension = Path(root).resolve(), Path(core).resolve(), Path(extension).resolve()
        self.figure_lock = threading.Lock()  # pyplot state is not thread-safe
        self.root.mkdir(parents=True, exist_ok=True)
        self.design = load_design(self.core / "frozen-design.json")
        self.token = secrets.token_urlsafe(32)
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="experiment")
        self.lock = threading.RLock()
        self.jobs = {}
        for path in self.root.glob("*/job.json"):
            if not JOB_ID.fullmatch(path.parent.name):
                continue
            record = read_json(path)
            if record["status"] in ("running", "queued", "packaging") and not (record.get("source") == "cli" and psutil.pid_exists(record.get("owner_pid", -1))):
                record.update(status="interrupted", message="Server stopped before completion; partial evidence retained")
                dump(path, record)
            self.jobs[record["id"]] = record

    def close(self):
        self.executor.shutdown(wait=True)

    def coastal_campaign_inputs(self):
        from .coastal import campaign
        from .coastal_campaign import wave_path

        cases = list(campaign())
        dates = {case[1] for case in cases}
        present = sum(wave_path(self.root / "coastal-fields", date).is_file() for date in dates)
        return {"fields": present, "dates": len(dates), "missions": len(cases)}

    def survey75_inputs(self):
        import numpy as np
        from .coastal_campaign import wave_path

        study = self.root / "coastal-all75"
        if not (study / "data/environment.npz").is_file():
            return None
        with np.load(study / "data/environment.npz") as env:
            days = env["dates"].tolist()[1:]
        if len(set(days)) != 75:
            raise ValueError("Incomplete 75-day calendar")
        fields = sum(wave_path(study / "fields", day).is_file() for day in days)
        return {"calendar": days, "dates": len(days), "missions": len(days) * 22, "fields": fields,
                "archive": (study / "campaign/report.json").is_file()}

    def survey75_process(self, mode, destination, case):
        study = self.root / "coastal-all75"
        return dict(args=[sys.executable, "-m", "usv_sim.survey_job", mode,
                          str(study), str(destination), *case],
                    env={**os.environ, "USV_COASTAL_DATA": str(study / "data")},
                    cwd=SIMULATION, text=True)

    @lru_cache(maxsize=3)
    def survey75_replay(self, site, day, radio, policy):
        from .coastal import POLICIES, PROFILES, SITES
        inputs = self.survey75_inputs()
        if (not inputs or not inputs["archive"] or day not in inputs["calendar"] or
                site not in SITES or radio not in PROFILES or policy not in POLICIES):
            raise ValueError("Unknown 75-day recording")
        case = (site, day, "independent" if policy == "S1" else radio, policy)
        result = subprocess.run(**self.survey75_process("replay", self.root, case), capture_output=True)
        if result.returncode:
            raise ValueError("The archived replay could not be verified against the study inputs")
        return json.loads(result.stdout)

    def record(self, identity, **fields):
        with self.lock:
            self.jobs[identity].update(fields, updated_utc=utc_now())
            dump(self.root / identity / "job.json", self.jobs[identity])

    def submit(self, action, data):
        if action not in ("run", "coastal", "coastal-campaign", "tests", "smoke", "full"):
            raise ValueError("Unknown action")
        all_days = isinstance(data, dict) and data.get("study") == "coastal-all75"
        if all_days:
            from .coastal import POLICIES, PROFILES, SITES
            from .coastal_campaign import wave_path

            inputs = self.survey75_inputs()
            if not inputs:
                raise ValueError("75-day study inputs unavailable")
            if action == "coastal":
                if (set(data) != {"study", "site", "date", "radio", "policy"} or
                        data["site"] not in SITES or data["date"] not in inputs["calendar"] or
                        data["radio"] not in PROFILES or data["policy"] not in POLICIES):
                    raise ValueError("Invalid 75-day scenario")
                if not wave_path(self.root / "coastal-all75/fields", data["date"]).is_file():
                    raise ValueError("Missing SWAN field for requested day")
            elif action != "coastal-campaign" or set(data) != {"study"}:
                raise ValueError("Invalid 75-day campaign request")
        elif action == "run":
            data = validate_request(data)
        elif action == "coastal":
            from .coastal import POLICIES as strategies, PROFILES, SITES
            from .coastal_survey import dates
            from .coastal_campaign import wave_path
            if (not isinstance(data, dict) or set(data) not in ({"site", "radio", "policy"}, {"site", "radio", "policy", "date"})
                    or data["site"] not in SITES or data["radio"] not in tuple(PROFILES)
                    or data["policy"] not in strategies):
                raise ValueError("Invalid coastal scenario")
            day = data.get("date", dates()[0])
            if day not in dates():
                raise ValueError("Unknown survey date")
            if day != dates()[0] and not wave_path(self.root / "coastal-fields", day).is_file():
                raise ValueError("SWAN field is not ready for this date")
        elif data:
            raise ValueError("This action does not accept experiment fields")
        total = 1
        if action == "coastal-campaign":
            if not all_days:
                inputs = self.coastal_campaign_inputs()
            if inputs["fields"] != inputs["dates"]:
                raise ValueError(f"SWAN fields available: {inputs['fields']}/{inputs['dates']}")
            total = inputs["missions"]
        with self.lock:
            if action == "coastal-campaign" and any(
                j["action"] == action and j["status"] in ("queued", "running", "packaging")
                for j in self.jobs.values()
            ):
                raise ValueError("A coastal campaign is already queued or running")
            if sum(j["status"] in ("running", "queued") for j in self.jobs.values()) >= 4:
                raise ValueError("Four jobs are already queued; wait for one to finish")
            identity = new_id()
            destination = self.root / identity
            destination.mkdir(exist_ok=False)
            self.jobs[identity] = {"id": identity, "action": action, "request": data, "status": "queued",
                                   "created_utc": utc_now(), "message": "Queued", "done": 0, "total": total}
            self.record(identity)
        self.executor.submit(self.execute, identity)
        return self.snapshot(identity)

    def execute(self, identity):
        record = self.snapshot(identity)
        destination = self.root / identity
        self.record(identity, status="running", started_utc=utc_now())
        progress = lambda message, done, total: self.record(identity, message=message, done=done, total=total)
        try:
            action = record["action"]
            if record["request"].get("study") == "coastal-all75":
                scenario = record["request"]
                batch = action == "coastal-campaign"
                case = [] if batch else [scenario["site"], scenario["date"],
                    "independent" if scenario["policy"] == "S1" else scenario["radio"], scenario["policy"]]
                with (destination / "worker.log").open("w") as log, subprocess.Popen(
                    **self.survey75_process("campaign" if batch else "single", destination, case),
                    stdout=subprocess.PIPE, stderr=log,
                ) as worker:
                    for line in worker.stdout:
                        done, total = json.loads(line)
                        progress("Verified missions" if batch else "Simulated seconds", done, total)
                    if worker.wait():
                        raise RuntimeError("75-day survey worker failed. See worker.log in the job directory.")
                if batch:
                    self.record(identity, status="passed", message="Campaign verified and analyzed", finished_utc=utc_now())
                    return
            elif action == "run":
                publish = (lambda sample: self.on_sample({"job": identity, **sample})) if self.on_sample else None
                rows = run_bundle(destination, record["request"], self.core / "frozen-design.json", progress, publish)
                export_figures(destination / "figures", rows)
            elif action == "coastal":
                from .coastal import run_bundle as run_coastal
                from .coastal_replay import replay
                from .coastal_survey import DATA, LIMIT, Environment, Survey, dates

                scenario = record["request"]
                site, policy = scenario["site"], scenario["policy"]
                profile = "independent" if policy == "S1" else scenario["radio"]
                from .coastal_campaign import wave_path
                date = scenario.get("date", dates()[0])
                wave_field = wave_path(DATA if date == dates()[0] else self.root / "coastal-fields", date)
                progress("Simulating coastal survey", 0, 1)
                folder = run_coastal(destination, site, date, profile, policy, LIMIT, "model", wave_field)
                progress("Verifying coastal replay", 0, 1)
                dump(destination / "coastal-replay.json", coastal_case_replay(folder, site, date, wave_field))
            elif action == "coastal-campaign":
                from .coastal_analysis import write_contrasts
                from .coastal_campaign import run_campaign
                from .coastal_survey import LIMIT

                folder = destination / "campaign"
                run_campaign(folder, self.root / "coastal-fields", pilot=False, workers=2, limit=LIMIT,
                             progress=lambda n, total: progress("Verifying coastal missions", n, total))
                write_contrasts(folder)
                self.record(identity, status="passed", message="Coastal missions verified; paired analysis complete",
                            finished_utc=utc_now())
                return
            elif action in ("smoke", "full"):
                pipeline(destination, action, progress=progress)
            else:
                provenance(destination, self.design, {"action": "tests"})
                progress("Running scientific and dashboard tests", 0, 1)
                with (destination / "tests.log").open("w", encoding="utf-8") as stream:
                    completed = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"],
                                               cwd=SIMULATION, stdout=stream, stderr=subprocess.STDOUT, text=True)
                dump(destination / "test-result.json", {"exit_code": completed.returncode, "passed": completed.returncode == 0})
                if completed.returncode:
                    raise RuntimeError("Test suite failed; inspect tests.log")
            self.record(identity, status="packaging", message="Hashing and packaging artifacts")
            inventory(destination)
            self.record(identity, status="passed", message="Complete Â· evidence verified and packaged", done=1, total=1,
                        finished_utc=utc_now())
            # job.json is mutable progress metadata; the immutable bundle excludes it.
        except Exception as error:
            (destination / "error.log").write_text(traceback.format_exc(), encoding="utf-8")
            self.record(identity, status="failed", message=str(error), finished_utc=utc_now())
            if record["action"] != "coastal-campaign":
                inventory(destination)

    def snapshot(self, identity=None):
        with self.lock:
            for path in self.root.glob("*/job.json"):
                if JOB_ID.fullmatch(path.parent.name):
                    try:
                        external = read_json(path)
                    except json.JSONDecodeError:
                        continue  # A CLI process may be writing progress right now.
                    if external.get("source") == "cli":
                        self.jobs[external["id"]] = external
            data = self.jobs[identity] if identity else sorted(self.jobs.values(), key=lambda j: j["created_utc"], reverse=True)
            return json.loads(json.dumps(data))

    def run_path(self, dataset, name):
        if not RUN_NAME.fullmatch(name):
            raise ValueError("Invalid run identifier")
        if dataset == "core":
            path = self.core / "raw" / f"{name}.jsonl.gz"
            if not path.exists() and name == "1000-1-5-S4-T":
                path = SIMULATION / "examples" / "trend-seed1000-slowdown-L5.jsonl.gz"
        elif dataset == "extension":
            path = self.extension / "raw" / f"{name}.jsonl.gz"
        elif JOB_ID.fullmatch(dataset) and dataset in self.jobs:
            path = self.root / dataset / "raw" / f"{name}.jsonl.gz"
        else:
            raise ValueError("Invalid dataset identifier")
        if not path.is_file():
            raise FileNotFoundError("Raw trace is not retained here. Run this paired scenario to regenerate it in a new bundle.")
        return path

    def trace(self, dataset, name):
        path = self.run_path(dataset, name)
        stat = path.stat()
        data = cached_trace(str(path), stat.st_mtime_ns, stat.st_size)
        if dataset == "core":
            expected = read_json(self.core / "raw-log-sha256.json", {}).get(f"{name}.jsonl.gz")
            if expected and data["raw_sha256"] != expected:
                raise ValueError("Raw trace hash differs from the frozen evidence inventory")
        return {**data, "dataset": dataset, "name": name}

    def campaign_replay(self, identity, index):
        manifest_path = self.download(identity, "campaign/campaign.json")
        if self.snapshot(identity)["status"] != "passed":
            raise ValueError("Campaign is not complete")
        cases = read_json(manifest_path)["cases"]
        if not index.isascii() or not index.isdecimal() or len(index) > 5 or int(index) >= len(cases):
            raise ValueError("Unknown campaign mission")
        case = cases[int(index)]
        from .coastal_campaign import case_marker
        root = manifest_path.parent
        marker = read_json(case_marker(root, case))
        if not marker or marker["case"] != case:
            raise ValueError("Missing verified mission")
        folder = (root / marker["bundle"]).resolve()
        if folder.parent != root:
            raise ValueError("Invalid mission directory")
        from .coastal_campaign import wave_path
        wave = wave_path(self.root / "coastal-fields", case[1])
        return coastal_case_replay(folder, case[0], case[1], wave if wave.is_file() else None)

    def catalog(self):
        rows = read_json(self.core / "runs.json", [])
        available = {p.name.removesuffix(".jsonl.gz") for p in (self.core / "raw").glob("*.jsonl.gz")}
        if (SIMULATION / "examples" / "trend-seed1000-slowdown-L5.jsonl.gz").exists():
            available.add("1000-1-5-S4-T")
        tables = {name: csv_rows(self.core / f"{name}.csv") for name in
                  ("condition-summary", "paired-contrasts", "component-resources", "outage-diagnostics")
                  if (self.core / f"{name}.csv").exists()}
        return {"schema": 1, "coastal_jobs": True, "coastal_scenario_dates": True, "coastal_campaign": self.coastal_campaign_inputs(), "coastal_all75": self.survey75_inputs(),
                "token": self.token, "design": self.design, "runs": rows,
                "available_traces": sorted(available), "tables": tables,
                "warnings": read_json(self.core / "warning-summary.json", []),
                "benchmark": read_json(self.core / "host-benchmark.json", {}),
                "verification": read_json(self.core / "verification.json", {}),
                "evaluation": read_json(self.core / "evaluation-manifest.json", {}),
                "analysis": read_json(self.core / "analysis-manifest.json", {}),
                "environment": read_json(self.core / "environment.json", {}),
                "extension_available": (self.extension / "extension-design.json").exists(),
                "jobs": self.snapshot()}

    def extension_study(self):
        data = extension_study(str(self.extension), stamp(self.extension))
        if data is None:
            raise FileNotFoundError("Extension results are not present in results/extension.")
        return data

    def figure(self, name, slowdown="", length=""):
        """Publication-style PNG of retained summaries; names and conditions are whitelisted."""
        if name not in FIGURES:
            raise ValueError("Unknown figure")
        if name in POSTHOC_FIGURES:
            filename = POSTHOC_FIGURES[name]
            evidence = SIMULATION / "results" / "posthoc" / "critical-window-2026-11-24"
            return (evidence / filename).read_bytes(), filename
        per_condition = name.endswith(("condition", "contrasts"))
        slow = {"true": True, "false": False}.get(slowdown)
        if per_condition and (slow is None or length not in ("2", "5", "10")):
            raise ValueError("Invalid condition")
        with self.figure_lock:
            if name.startswith("core"):
                summary = figures.read_rows(self.core / "condition-summary.csv")
                policies, study = figures.CORE_POLICIES, "Frozen core"
                contrast_rows, contrast_title = (lambda: figures.read_rows(self.core / "paired-contrasts.csv")), "S4-T paired contrasts"
            else:
                design, summary, rows, warning = figures.load_extension(self.extension)
                policies, study = design["policies"], "Extension (recovery)"
                contrast_rows = lambda: [r for r in rows if r["role"] != "predictor"]
                contrast_title = "Extension: primary, secondary and context contrasts"
            if name == "core-mission-time":
                fig = figures.mission_time(summary, policies)
            elif name == "core-resource-tradeoff":
                fig = figures.resource_tradeoff(summary, policies)
            elif name == "extension-mission-time":
                fig = figures.mission_time(summary, policies, offset=0.08, ymax=None)
            elif name == "extension-predictor-cost":
                fig = figures.predictor_cost(warning, design["policy_predictors"])
            elif name == "extension-map-rmse":
                fig = figures.map_rmse(figures.map_curves(read_json(self.extension / "map-accuracy-runs.json", [])))
            elif name.endswith("condition"):
                fig = figures.condition_bars(summary, slow, int(length), policies, study)
            else:
                fig = figures.contrasts(contrast_rows(), slow, int(length), contrast_title)
            suffix = f"-slow{int(slow)}-L{length}" if per_condition else ""
            return png_bytes(fig), f"{name}{suffix}.png"

    def download(self, dataset, name):
        if dataset == "extension":
            if name not in EXTENSION_EXPORTS:
                raise ValueError("Unknown extension export")
            return self.extension / name
        if dataset == "core":
            allowed = {"runs.json", "frozen-design.json", "condition-summary.csv", "paired-contrasts.csv",
                       "component-resources.csv", "warning-summary.json", "verification.json", "host-benchmark.json",
                       "raw-log-sha256.json", "evaluation-manifest.json", "analysis-manifest.json", "environment.json"}
            if name not in allowed:
                raise ValueError("Unknown core export")
            return self.core / name
        if not JOB_ID.fullmatch(dataset) or dataset not in self.jobs:
            raise ValueError("Invalid dataset identifier")
        allowed = {"evidence.zip", "runs.json", "run-summary.csv", "provenance.json", "pipeline.json", "tests.log",
                   "error.log", "artifact-sha256.json", "test-result.json", "figures/paired-mission.png",
                   "figures/paired-mission.pdf", "figures/paired-mission.svg"}
        if self.jobs[dataset]["action"] == "coastal":
            allowed = {"coastal-replay.json", "evidence.zip", "artifact-sha256.json", "error.log"}
        elif self.jobs[dataset]["action"] == "coastal-campaign":
            allowed = {"campaign/campaign.json", "campaign/paired-contrasts.csv", "campaign/report.json", "error.log"}
        if name not in allowed:
            raise ValueError("Unknown job export")
        return self.root / dataset / name


@contextmanager
def own_data(root):
    """Do not recover another running engine's jobs."""
    root.mkdir(parents=True, exist_ok=True)
    with (root / ".engine.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise RuntimeError("Another engine owns this results directory") from error
        yield


def handler_for(lab):
    class Handler(BaseHTTPRequestHandler):
        server_version = "USVResearchLab/1.0"

        def log_message(self, format, *args):
            pass

        def send(self, code, data, content_type="application/json; charset=utf-8", filename=None):
            body = json.dumps(data, allow_nan=False, separators=(",", ":")).encode() if not isinstance(data, bytes) else data
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
            if filename:
                self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.end_headers()
            self.wfile.write(body)

        def valid_host(self):
            return self.headers.get("Host") in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}")

        def do_GET(self):
            if not self.valid_host():
                self.send(403, {"error": "Loopback host required"}); return
            url = urlsplit(self.path)
            query = parse_qs(url.query)
            arg = lambda key, default="": query.get(key, [default])[0]
            try:
                if url.path == "/health":
                    self.send(200, {"service": "usv-standalone", "engine_connected": True})
                elif url.path == "/api/catalog":
                    self.send(200, lab.catalog())
                elif url.path == "/api/jobs":
                    self.send(200, lab.snapshot())
                elif url.path == "/api/job":
                    record = lab.snapshot(arg("id"))
                    record["runs"] = read_json(lab.root / record["id"] / "runs.json", [])
                    log = lab.root / record["id"] / "tests.log"
                    record["test_log"] = log.read_text(encoding="utf-8")[-24000:] if log.exists() else None
                    record["provenance"] = read_json(lab.root / record["id"] / "provenance.json")
                    self.send(200, record)
                elif url.path == "/api/trace":
                    if arg("dataset") == "coastal-all75":
                        self.send(200, lab.survey75_replay(arg("site"), arg("date"), arg("radio"), arg("policy")))
                    elif "case" in query:
                        self.send(200, lab.campaign_replay(arg("dataset"), arg("case")))
                    else:
                        self.send(200, lab.trace(arg("dataset", "core"), arg("run")))
                elif url.path == "/api/raw":
                    path = lab.run_path(arg("dataset", "core"), arg("run"))
                    self.send(200, path.read_bytes(), "application/gzip", path.name)
                elif url.path == "/api/download":
                    path = lab.download(arg("dataset", "core"), arg("name"))
                    self.send(200, path.read_bytes(), mimetypes.guess_type(path.name)[0] or "application/octet-stream", path.name)
                elif url.path == "/api/extension":
                    self.send(200, lab.extension_study())
                elif url.path == "/api/figure":
                    data, filename = lab.figure(arg("name"), arg("slowdown"), arg("length"))
                    self.send(200, data, "image/png", filename)
                elif url.path in STATIC or FONT.fullmatch(url.path) or url.path[1:] in REVIEW_ASSETS:
                    path = WEB / STATIC.get(url.path, url.path[1:])
                    if not path.is_file():
                        raise FileNotFoundError("Not found")
                    self.send(200, path.read_bytes(), TYPES.get(path.suffix, "application/octet-stream"))
                else:
                    self.send(404, {"error": "Not found"})
            except (ValueError, KeyError) as error:
                self.send(400, {"error": str(error)})
            except FileNotFoundError as error:
                self.send(404, {"error": str(error)})
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass
            except Exception:
                traceback.print_exc()
                self.send(500, {"error": "Evidence could not be verified. See server diagnostics."})

        def do_POST(self):
            origin = self.headers.get("Origin")
            expected = {f"http://127.0.0.1:{self.server.server_port}", f"http://localhost:{self.server.server_port}"}
            if not self.valid_host() or (origin and origin not in expected) or self.headers.get("X-Lab-Token") != lab.token:
                self.send(403, {"error": "Open the local dashboard to submit jobs"}); return
            if self.path != "/api/jobs":
                self.send(404, {"error": "Not found"}); return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 8192:
                    raise ValueError("Invalid request size")
                body = json.loads(self.rfile.read(length))
                if not isinstance(body, dict) or set(body) - {"action", "request"}:
                    raise ValueError("Invalid job request")
                self.send(202, lab.submit(body.get("action"), body.get("request", {})))
            except (ValueError, TypeError) as error:
                self.send(400, {"error": str(error)})
    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8768)
    parser.add_argument("--data", type=Path, default=SIMULATION / "results" / "lab")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("port must be 1024..65535")
    with own_data(args.data):
        serve_dashboard(args)


def serve_dashboard(args):
    lab = Lab(args.data)
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), handler_for(lab))
    except OSError as error:
        lab.close()
        raise SystemExit(f"Cannot open port {args.port}: {error}. Try --port 8769.") from error
    print(f"USV Research Lab: http://127.0.0.1:{args.port}\nEvidence: {lab.root}\nCtrl+C stops the server after active work finishes.", flush=True)
    if not args.no_browser:
        webbrowser.open(f"http://127.0.0.1:{args.port}")
    try:
        server.serve_forever(poll_interval=.25)
    except KeyboardInterrupt:
        print("Finishing queued experiments before shutdownâ€¦", flush=True)
    finally:
        server.server_close()
        lab.close()


if __name__ == "__main__":
    main()
