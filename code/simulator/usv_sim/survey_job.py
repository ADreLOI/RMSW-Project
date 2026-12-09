"""Execute dashboard work against an isolated coastal study input directory."""

import json
from pathlib import Path
import sys

from .coastal import run_bundle
from .coastal_analysis import write_contrasts
from .coastal_campaign import case_marker, run_campaign, wave_path
from .coastal_replay import replay, water_samples
from .coastal_survey import Environment, LIMIT, Survey


def recorded(folder, site, day, wave):
    survey = Survey(site)
    env = Environment(site, day, wave)
    trace = replay(folder, survey, env)
    trace["water"] = water_samples(survey, env, trace["restricted_s"])
    return trace


def progress(done, total):
    print(json.dumps([done, total]), flush=True)


def main():
    mode, root, output, *case = sys.argv[1:]
    study, output = Path(root), Path(output)
    if mode == "campaign":
        run_campaign(output / "campaign", study / "fields", False, 2, LIMIT, progress)
        write_contrasts(output / "campaign")
        return
    site, day, profile, policy = case
    wave = wave_path(study / "fields", day)
    if mode == "replay":
        campaign = study / "campaign"
        marker = json.loads(case_marker(campaign, case).read_bytes())
        folder = (campaign / marker["bundle"]).resolve()
        if marker["case"] != case or folder.parent != campaign.resolve():
            raise ValueError("Invalid recorded case")
        print(json.dumps(recorded(folder, site, day, wave), separators=(",", ":")))
    elif mode == "single":
        folder = run_bundle(output, *case, LIMIT, "model", wave, progress=progress)
        trace = recorded(folder, site, day, wave)
        (output / "coastal-replay.json").write_text(json.dumps(trace, separators=(",", ":")))
    else:
        raise ValueError("Unknown survey operation")


if __name__ == "__main__":
    main()
