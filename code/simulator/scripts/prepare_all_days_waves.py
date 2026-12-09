"""Extend the archived SWAN fields to every complete coastal evaluation date."""

import argparse
import errno
import json
import shutil
import time
from concurrent.futures import ProcessPoolExecutor
from contextlib import ExitStack
from hashlib import sha256
from pathlib import Path

import numpy as np

import prepare_coastal_waves as swan
from usv_sim.coastal_campaign import lock, wave_path


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def compute(args):
    data, executable, terrain, day, output = args
    swan.DATA = data
    return swan.prepare(executable, terrain, day, output)


def prepare(lab, output, workers):
    source = lab / "coastal-inputs-20261201"
    exe = source / "swan-extract/{app}/swan.exe"
    terrain = source / "coastal.tif"
    old_manifest = lab / "20261202T213759-2bb38233/campaign/campaign.json"
    archived = json.loads(old_manifest.read_text())["swan_sha256"] if old_manifest.exists() else {}
    data = output / "data"
    fields = output / "fields"
    fields.mkdir(parents=True, exist_ok=True)
    original = swan.DATA / "environment.npz"
    provenance = [digest(p) for p in (exe, terrain, original, Path(swan.__file__))]
    with ExitStack() as stack:
        waiting = False
        while True:
            try:
                stack.enter_context(lock(fields))
                break
            except OSError as error:
                if error.errno not in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
                    raise
                if not waiting:
                    print("Another SWAN process is working. Waiting to verify its output.", flush=True)
                    waiting = True
                time.sleep(20)
        before = stack.enter_context(np.load(original))
        after = stack.enter_context(np.load(data / "environment.npz"))
        days = after["dates"].tolist()[1:]
        old_days = before["dates"].tolist()
        pending = []
        reused = {}
        for i, day in enumerate(days, 1):
            old = wave_path(lab / "coastal-fields", day)
            target = fields / old.name
            if day not in archived or not old.exists():
                pending.append((data, exe, terrain, day, fields))
                continue
            j = old_days.index(day)
            for variable in ("tide", "waves"):
                np.testing.assert_array_equal(before[variable][j], after[variable][i])
            with np.load(old) as archive:
                if archive["provenance"].tolist() != provenance or str(archive["date"]) != day:
                    raise ValueError(f"Different SWAN provenance for {day}")
            if digest(old) != archived[day]:
                raise ValueError(f"Archived wave checksum mismatch for {day}")
            if not target.exists():
                tmp = target.with_suffix(".tmp")
                shutil.copyfile(old, tmp)
                tmp.replace(target)
            if digest(target) != archived[day]:
                raise ValueError(f"Copied wave checksum mismatch for {day}")
            reused[day] = archived[day]
        (output / "reused-fields.json").write_text(json.dumps(reused, indent=2))
        print(f"{len(reused)} archived fields verified. Computing or checking {len(pending)} fields.", flush=True)
        with ProcessPoolExecutor(max_workers=workers) as pool:
            for field in pool.map(compute, pending):
                print(field.name, flush=True)
        if any(not wave_path(fields, day).is_file() for day in days):
            raise RuntimeError("Missing daily wave field")
        print(f"{len(days)} evaluation fields ready.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lab", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    prepare(args.lab.resolve(), args.output.resolve(), args.workers)
