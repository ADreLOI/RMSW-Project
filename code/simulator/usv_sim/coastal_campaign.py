"""Run or resume matched coastal missions; each completed mission has its own verified evidence."""

import argparse
import json
import tempfile
from concurrent.futures import ProcessPoolExecutor
from contextlib import contextmanager
from datetime import datetime
from hashlib import sha256
from pathlib import Path

from .coastal import MODEL, campaign, check_output, dates, run_bundle
from .coastal_survey import DATA, LIMIT
from .coastal_verify import verify


def sha(path):
    return sha256(path.read_bytes()).hexdigest()


def wave_path(directory, date):
    tag = datetime.fromisoformat(date.rstrip("Z")).strftime("%Y%m%dT%H%M%SZ")
    return directory / (tag + "-swan.npz")


def case_marker(root, case):
    return root / ("case-" + sha256("|".join(case).encode()).hexdigest()[:20] + ".json")


def run_case(args):
    root, case, period, wave = args
    site, date, profile, policy = case
    marker = case_marker(root, case)
    if marker.is_file():
        bundle = root / json.loads(marker.read_text())["bundle"]
        verify(bundle)
        return
    folder = run_bundle(root, *case, period, "model", wave)
    verified = verify(folder)
    tmp = marker.with_suffix(".tmp")
    tmp.write_text(json.dumps({"case": case, "bundle": folder.name, "verified": verified}) + "\n")
    tmp.replace(marker)


@contextmanager
def lock(root):
    # The OS releases this lock on process exit, including after a crash.
    with (root / ".campaign.lock").open("a+b") as stream:
        if stream.tell() == 0:
            stream.write(b"0")
            stream.flush()
        stream.seek(0)
        import os

        if os.name == "nt":
            import msvcrt

            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--waves", type=Path, help="Directory containing the prepared SWAN fields")
    parser.add_argument(
        "--pilot", action="store_true", help="June only, both sites and radio profiles"
    )
    parser.add_argument("--workers", type=int, default=1)
    parser.add_argument(
        "--limit", type=int, default=LIMIT, help="Shorter horizons are available for pilots"
    )
    args = parser.parse_args()
    try:
        run_campaign(args.output, args.waves, args.pilot, args.workers, args.limit,
                     lambda n, total: print(f"{n}/{total} verified", flush=True))
    except ValueError as error:
        parser.error(str(error))


def run_campaign(output, waves, pilot, workers, limit, progress):
    if (
        workers < 1
        or not 1 <= limit <= LIMIT
        or (not pilot and (not waves or limit != LIMIT))
    ):
        raise ValueError(
            "Evaluation requires per-window SWAN fields and the frozen 27000-second horizon"
        )
    cases = list(campaign())
    if pilot:
        if not waves and wave_path(DATA, dates()[0]).exists():
            waves = DATA
        cases = [
            (s, dates()[0], p, k) for s, p, k in dict.fromkeys((s, p, k) for s, _, p, k in cases)
        ]
    inputs = {p.name: sha(p) for p in DATA.glob("*") if p.is_file()}
    code = {p.name: sha(p) for p in Path(__file__).parent.glob("coastal*.py")}
    fields = {}
    if waves:
        for date in sorted({c[1] for c in cases}):
            f = wave_path(waves, date)
            if not f.is_file():
                raise ValueError(f"Missing SWAN field {f}")
            fields[date] = sha(f)
    manifest = {
        "model": MODEL,
        "pilot": pilot,
        "limit_s": limit,
        "cases": cases,
        "inputs_sha256": inputs,
        "code_sha256": code,
        "swan_sha256": fields,
    }
    root = output.resolve()
    check_output(root)
    root.mkdir(exist_ok=True, parents=True)
    manifest_file = root / "campaign.json"
    with lock(root):
        text = json.dumps(manifest, indent=2) + "\n"
        if manifest_file.exists() and manifest_file.read_text() != text:
            raise ValueError("This output belongs to a different campaign or model version")
        if not manifest_file.exists():
            if any(p.name != ".campaign.lock" for p in root.iterdir()):
                raise ValueError("Choose an empty directory for a new campaign")
            with tempfile.NamedTemporaryFile(mode="w", dir=root, delete=False) as handle:
                handle.write(text)
            Path(handle.name).replace(manifest_file)
        work = [
            (root, case, limit, wave_path(waves, case[1]) if waves else None)
            for case in cases
        ]
        with ProcessPoolExecutor(max_workers=workers) as pool:
            for n, _ in enumerate(pool.map(run_case, work), 1):
                progress(n, len(work))


if __name__ == "__main__":
    main()
