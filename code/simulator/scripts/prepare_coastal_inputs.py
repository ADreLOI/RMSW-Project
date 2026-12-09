"""Download original inputs, verify frozen files and package offline coastal fixtures."""

import argparse
import csv
import json
from datetime import datetime, timedelta
from hashlib import sha256
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
import rasterio
from prepare_coastal_design import MAPS, prepare_map, select_windows
from pyproj import Transformer

DATA = Path(__file__).resolve().parents[1] / "usv_sim" / "coastal_data"
NOAA = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?"
WAVES = (
    "https://data.neracoos.org/erddap/tabledap/SLL-3425.csv?"
    "time,significant_wave_height,dominant_wave_period,dominant_wave_direction"
    "&time%3E=2026-06-01T00:00:00Z&time%3C2026-10-01T00:00:00Z"
)
STATIONS = {
    "ACT1376": (-70.94917, 42.315),
    "ACT1381": (-70.94367, 42.30833),
    "ACT1286": (-70.93217, 42.323),
    "ACT1291": (-70.93167, 42.32417),
}
URLS = {
    "coastal.tif": "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/dem/NCEI_ninth_Topobathy_2014_8483/MA_NH_ME/ncei19_n42x50_w071x00_2021v1.tif",
    "tide.json": NOAA
    + "product=predictions&begin_date=20260601&end_date=20261001&datum=NAVD&station=8443970&time_zone=gmt&units=metric&interval=6&format=json&application=RMSW",
    "SLL-3425.csv": WAVES,
}
for station in STATIONS:
    URLS[station + ".json"] = NOAA + (
        "product=currents_predictions&begin_date=20260601&end_date=20260930&station="
        + station
        + "&time_zone=gmt&units=metric&interval=max_slack&format=json&application=RMSW"
    )
EXPECTED = {
    "ACT1376.json": "93964909fc1c01cd6fb8ade7ceee841540e68fbf2312b76fa40e778e0899f06f",
    "ACT1381.json": "092001b89db6c6e12b17a8df3e2d0c9f4bc0cb2055a65e534cf97536ccb76ad2",
    "ACT1286.json": "d47c2078d1f01c10abe6f8b31d75e3e6511974f89abfd480ef0eb8d556a89765",
    "ACT1291.json": "29e744691fd040f8537903945ec07fd62ac74a20706d1e68a75321df09a25951",
    "coastal.tif": "8b5aa18ddea734ed1795245ea9261e26e0159032262be3a200d2c2f9aa77f6b5",
    "SLL-3425.csv": "fcde309787109127063b011769b8eaece1c584fa3b1444582eb0b721a0a8877e",
    "tide.json": "a92ca97dccf07da28aff362797057f579ef93fa4776a0739e4b583bb050ad7a1",
}


def seconds(stamp):
    return int((datetime.fromisoformat(stamp.rstrip("Z")) - datetime(2026, 6, 1)).total_seconds())


def prepare(source, output, all_eligible=False, environment_only=False):
    if all_eligible and output.resolve() == DATA.resolve():
        raise ValueError("Choose a separate output directory for the all-days design")
    source.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for name, url in URLS.items():
        path = source / name
        if not path.exists():
            part = path.with_suffix(".download")
            urlretrieve(url, part)
            part.replace(path)
        hashes[name] = sha256(path.read_bytes()).hexdigest()
        if name in EXPECTED and hashes[name] != EXPECTED[name]:
            raise ValueError(f"{name}: source checksum differs")
    calendar = MAPS / "finestre-onde.csv"
    if all_eligible:
        calendar = output / calendar.name
        selected = select_windows(source, all_eligible=True)
        with calendar.open("w", newline="") as stream:
            writer = csv.writer(stream, lineterminator="\n")
            writer.writerow(["start_utc", "hs_tercile", "mean_boundary_hs_m"])
            writer.writerows((t.isoformat() + "Z", group, round(h, 4)) for t, group, h in selected)
        (output / "radio.json").write_bytes((DATA / "radio.json").read_bytes())
    windows = list(csv.DictReader(calendar.read_text().splitlines()))
    with (source / "SLL-3425.csv").open() as stream:
        rows = csv.reader(stream)
        next(rows)
        next(rows)
        wave = {seconds(t): (float(h), float(p), float(d)) for t, h, p, d in rows}
    june = (datetime(2026, 6, 1) + timedelta(hours=8 * k) for k in range(3, 90))
    pilot = next(
        t
        for t in june
        if all(
            np.all(np.isfinite(wave.get(seconds(t.isoformat()) + 1200 * k, [np.nan])))
            and min(wave[seconds(t.isoformat()) + 1200 * k][:2]) > 0
            for k in range(24)
        )
    )
    dates = [pilot.isoformat() + "Z"] + [w["start_utc"] for w in windows]
    levels = {
        seconds(x["t"]): float(x["v"])
        for x in json.loads((source / "tide.json").read_text())["predictions"]
    }
    tide = np.array([[levels[seconds(t) + k * 360] for k in range(76)] for t in dates])
    waves = np.array([[wave[seconds(t) + k * 1200] for k in range(24)] for t in dates])
    current = {}
    for station in STATIONS:
        entries = json.loads((source / (station + ".json")).read_text())["current_predictions"][
            "cp"
        ]
        current[station] = []
        for e in entries:
            if e["Bin"] != "1" or float(e["Depth"]) != 3:
                raise ValueError("Unexpected NOAA depth/bin")
            bearing = np.radians(e["meanFloodDir"] if e["Type"] == "flood" else e["meanEbbDir"])
            speed = abs(e["Velocity_Major"]) / 100 if e["Type"] != "slack" else 0
            current[station].append(
                [seconds(e["Time"]), speed * np.sin(bearing), speed * np.cos(bearing)]
            )
    # Keep bracketing events even where the first calibration hour precedes the
    # first current event. Choose the next June window if inputs do not bracket it.
    if min(map(seconds, dates)) < max(v[0][0] for v in current.values()):
        raise ValueError("Current events do not bracket pilot start")
    if max(map(seconds, dates)) + 27000 > min(v[-1][0] for v in current.values()):
        raise ValueError("Current events do not bracket the last mission")
    transform = Transformer.from_crs(4326, 32619, always_xy=True).transform
    np.savez_compressed(
        output / "environment.npz",
        dates=dates,
        waves=waves,
        tide=tide,
        stations=[transform(*p) for p in STATIONS.values()],
        **current,
    )
    (output / "provenance.json").write_text(
        json.dumps({"sha256": hashes, "urls": URLS, "pilot": dates[0]}, indent=2) + "\n"
    )
    if not environment_only:
        prepare_maps(source, output, all_eligible)


def prepare_maps(source, output, all_eligible):
    with np.load(output / "environment.npz") as environment:
        minimum = float(environment["tide"][1:].min())
    with rasterio.open(source / "coastal.tif") as ds:
        if "NAVD88" not in ds.tags().get("TIFFTAG_IMAGEDESCRIPTION", ""):
            raise ValueError("Unexpected terrain datum")
        for site in ("rainsford", "the-narrows"):
            a = prepare_map(ds, site, minimum, output, write_plan=all_eligible)
            if all_eligible:
                continue
            b = json.loads((MAPS / (site + "-passate.geojson")).read_text())
            for key in ("start_lonlat", "reference_lengths_m"):
                np.testing.assert_allclose(a[key], b[key], atol=1e-8, rtol=0)
            if [f["properties"] for f in a["features"]] != [f["properties"] for f in b["features"]]:
                raise ValueError(f"{site}: pass identifiers differ from the frozen design")
            np.testing.assert_allclose(
                [f["geometry"]["coordinates"] for f in a["features"]],
                [f["geometry"]["coordinates"] for f in b["features"]],
                atol=1e-8,
                rtol=0,
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--output", type=Path, default=DATA)
    parser.add_argument("--all-eligible", action="store_true", help="One complete window per eligible date")
    parser.add_argument("--stage", choices=("all", "environment", "maps"), default="all")
    args = parser.parse_args()
    if args.all_eligible and args.output.resolve() == DATA.resolve():
        parser.error("--all-eligible requires a separate --output")
    if args.stage == "maps":
        prepare_maps(args.source, args.output, args.all_eligible)
    else:
        prepare(args.source, args.output, args.all_eligible, args.stage == "environment")
