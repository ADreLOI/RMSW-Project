"""Fit nominal 2-m marine RSSI to one traverse and score the second traverse."""

import argparse
import json
from hashlib import sha256
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
from scipy.io import loadmat
from scipy.optimize import least_squares

SOURCE = "https://raw.githubusercontent.com/riplaboratory/wireless_benchmarking/2b9d2a574e1f5271e6deb8c5db5301027ae66aaa/MatlabDataProcessing/2019.08.15_Data/rfData.mat"
DIGEST = "2bb82447f41fbf92ca01c6c75aa3934fd1703642cb8e275ec56286fdeac4e0d0"


def samples(run, beamwidth):
    t = np.asarray(run["signal"]["sec"], float)
    gnss = run["station"]["gnssTime"]
    distance = np.interp(t, gnss, run["dist"], left=np.nan, right=np.nan)
    rx, tx = [np.asarray(run["signal"][k], float) for k in ("rxRssi", "txRssi")]
    keep = (distance >= 2 / np.tan(beamwidth)) & (distance <= 500)
    keep &= (rx < 0) & (tx < 0) & (rx > -120) & (tx > -120)
    return distance[keep], (rx[keep] + tx[keep]) / 2


def fit(source):
    if not source.exists():
        urlretrieve(SOURCE, source)
    if sha256(source.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Unexpected Yamamoto RF data version")
    data = loadmat(source, simplify_cells=True)["rfData"]
    profiles = {}
    for key, suffix in (("2.4", "2"), ("5", "5")):
        runs = data["freq" + suffix]["h2"]["sea"]
        lam = 299792458 / data["f" + suffix]
        power = data["p" + suffix] + 2 * data["g" + suffix]

        def predict(d, params):
            reflection, offset = params
            reflected = np.hypot(d, 4)
            phase = 2 * np.pi * 16 / (lam * (d + reflected))
            amplitude = np.abs(1 / d + reflection * np.exp(-1j * phase) / reflected)
            return power + offset + 20 * np.log10(lam * amplitude / (4 * np.pi))

        train_d, train_y = samples(runs["run1"], data["bw" + suffix])
        test_d, test_y = samples(runs["run2"], data["bw" + suffix])
        # A robust residual limits influence from isolated RSSI logger outliers.
        params = least_squares(
            lambda p: predict(train_d, p) - train_y,
            [-0.5, -10],
            bounds=([-1, -25], [0, 0]),
            loss="soft_l1",
        ).x
        residual = predict(test_d, params) - test_y
        profiles[key] = dict(
            reflection=params[0],
            offset_db=params[1],
            fit_samples=len(train_d),
            check_samples=len(test_d),
            check_range_m=[float(min(test_d)), float(max(test_d))],
            check_mae_db=float(np.mean(abs(residual))),
            check_bias_db=float(np.mean(residual)),
        )
    return dict(source=SOURCE, sha256=DIGEST, profiles=profiles)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    args.output.write_text(json.dumps(fit(args.source), indent=2) + "\n", encoding="utf-8")
