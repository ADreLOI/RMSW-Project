"""Compact coastal replay reconstructed from a verified mission log."""

import gzip
import json
import math

import numpy as np

from .coastal_verify import verify


def water_samples(survey, env, limit):
    """Display samples of the model on navigable water with south/east coordinates."""
    stride = max(1, round(75 / survey.step))
    points = []
    for row in range(0, survey.water.shape[0], stride):
        for col in range(0, survey.water.shape[1], stride):
            water = np.argwhere(survey.water[row:row+stride, col:col+stride])
            if water.size:
                dr, dc = water[np.argmin(((water - (stride-1)/2)**2).sum(axis=1))]
                points.append([int(row+dr), int(col+dc)])
    times = list(range(0, limit, 600)) + [limit]
    samples = []
    for t in times:
        values = []
        for point in points:
            p = survey.xy(point)
            south, east = env.current(survey, p, t)
            height = env.wave(survey, p, t)[0] if env.fields is not None else None
            values.append([round(height, 3) if height is not None and math.isfinite(height) else None,
                           round(south, 3), round(east, 3)])
        samples.append(values)
    return {"points": points, "times": times, "samples": samples}


def replay(folder, survey, env):
    checked = verify(folder)
    summary = json.loads((folder / "summary.json").read_text())
    seen = set()
    surveyed = []
    cols = survey.water.shape[1]
    frames = []
    first_full = None

    def frame(t, pos):
        points = [round(x, 1) for boat in pos for x in boat]
        frames.append([t, *points, len(seen)])

    frame(0, survey.starts)
    with gzip.open(folder / "events.jsonl.gz", "rt", encoding="utf-8") as stream:
        for line in stream:
            event = json.loads(line)
            t = event["t"]
            if event["event"] == "scan":
                for row, col in survey.footprint(event["task"], event["along"], env.tide[t-1], event["offset"]):
                    pixel = row * cols + col
                    if pixel not in seen:
                        seen.add(pixel)
                        surveyed.append(pixel)
                if first_full is None and len(seen) == summary["target_pixels"]:
                    first_full = t
            elif event["event"] == "track" and (t % 15 == 0 or t == summary["restricted_s"]):
                frame(t, event["positions"])
    if (frames[-1][0] != summary["restricted_s"] or len(seen) != checked["covered_pixels"]
            or first_full != summary["first_full_area_s"]):
        raise ValueError(f"Replay differs from verified summary: {folder}")
    keys = ("site", "profile", "policy", "complete", "first_full_area_s", "restricted_s",
            "passes_finished", "passes_total", "covered_pixels", "target_pixels", "mac_bytes",
            "order_app_bytes", "repeat_observations", "nominal_repeat_observations", "events_sha256")
    return {**{k: summary[k] for k in keys}, "date": summary["date"], "frames": frames,
            "surveyed": surveyed, "blackouts": checked["blackouts"]}
