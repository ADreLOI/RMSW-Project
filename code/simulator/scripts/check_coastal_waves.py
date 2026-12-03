"""Compare a prepared SWAN field with independent timestamped Rainsford observations."""

import argparse
import csv
import json
import math
from datetime import datetime
from pathlib import Path

import numpy as np
from pyproj import Transformer


def compare(field, observations):
    with np.load(field) as data:
        start = datetime.fromisoformat(str(data["date"]).replace("Z", "+00:00"))
        grid = data["fields"]
        west, south, spacing = (float(data[k]) for k in ("west", "south", "step"))
    project = Transformer.from_crs(4326, 32619, always_xy=True).transform
    matches = []
    with observations.open() as stream:
        rows = csv.reader(stream)
        next(rows)
        next(rows)
        for t, lat, lon, height, period, _ in rows:
            seconds = (datetime.fromisoformat(t.replace("Z", "+00:00")) - start).total_seconds()
            if not (0 <= seconds <= 27000 and seconds % 1200 == 0):
                continue
            h, p = float(height), float(period)
            if not (math.isfinite(h) and math.isfinite(p) and h > 0 and p > 0):
                continue
            x, y = project(float(lon), float(lat))
            r, c = round((y - south) / spacing), round((x - west) / spacing)
            predicted = grid[int(seconds // 1200), :, r, c]
            if predicted[0] < 0 or predicted[1] <= 0 or not np.isfinite(predicted[:2]).all():
                continue
            matches.append(
                dict(
                    time=t,
                    observed_hs=h,
                    model_hs=float(predicted[0]),
                    observed_period=p,
                    model_period=float(predicted[1]),
                )
            )
    summary = {"pairs": len(matches), "observations": matches}
    for key in ("hs", "period"):
        if matches:
            errors = [m["model_" + key] - m["observed_" + key] for m in matches]
            summary[key + "_bias"] = float(np.mean(errors))
            summary[key + "_mae"] = float(np.mean(np.abs(errors)))
    return summary


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("field", type=Path)
    p.add_argument("observations", type=Path)
    a = p.parse_args()
    print(json.dumps(compare(a.field, a.observations), indent=2))
