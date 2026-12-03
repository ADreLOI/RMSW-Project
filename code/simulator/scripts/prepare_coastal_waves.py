"""Compute a SWAN stationary harbor-wave field every 20 minutes for one window."""

import argparse
import os
import subprocess
import tempfile
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

DATA = Path(__file__).resolve().parents[1] / "usv_sim" / "coastal_data"


def prepare(exe, terrain, date, output):
    output.mkdir(parents=True, exist_ok=True)
    tag = datetime.fromisoformat(date.rstrip("Z")).strftime("%Y%m%dT%H%M%SZ")
    target = output / (tag + "-swan.npz")
    provenance = [
        sha256(f.read_bytes()).hexdigest()
        for f in (exe, terrain, DATA / "environment.npz", Path(__file__))
    ]
    if target.exists():
        with np.load(target) as saved:
            if (
                "provenance" in saved
                and saved["provenance"].tolist() == provenance
                and str(saved["date"]) == date
            ):
                return target
        raise ValueError(f"Existing field has different inputs: {target}")
    with np.load(DATA / "environment.npz") as data:
        index = data["dates"].tolist().index(date)
        waves = data["waves"][index]
        levels = data["tide"][index]
    utm = Transformer.from_crs(4326, 32619, always_xy=True).transform
    west, south = utm(-70.974, 42.29)
    east, north = utm(-70.904, 42.352)
    step = 50
    west, south = (int(v // step) * step for v in (west, south))
    nx, ny = int(np.ceil((east - west) / step)), int(np.ceil((north - south) / step))
    dem = np.empty((ny + 1, nx + 1), np.float32)
    with rasterio.open(terrain) as ds:
        reproject(
            rasterio.band(ds, 1),
            dem,
            dst_crs="EPSG:32619",
            dst_nodata=np.nan,
            dst_transform=from_origin(west - step / 2, south + ny * step + step / 2, step, step),
            resampling=Resampling.bilinear,
        )
    if not np.isfinite(dem).all():
        raise ValueError("Incomplete harbor terrain")
    all_fields = []
    with tempfile.TemporaryDirectory(dir=output) as temp:
        wd = Path(temp)
        for k, (height, period, bearing) in enumerate(waves):
            tide = float(np.interp(k * 1200, np.arange(76) * 360, levels))
            np.savetxt(wd / "bottom.dat", tide - dem, fmt="%.3f")
            commands = [
                "PROJECT 'HARBOR' '01'",
                "MODE STATIONARY TWODIMENSIONAL",
                "OFF QUAD",
                "SET NAUTICAL",
                f"CGRID REGULAR 0 0 0 {nx * step} {ny * step} {nx} {ny} CIRCLE 36 0.045 1.0",
                f"INPGRID BOTTOM REGULAR 0 0 0 {nx} {ny} {step} {step}",
                "READINP BOTTOM 1 'bottom.dat' 1 0 FREE",
                "BOUND SHAPESPEC JONSWAP PEAK DSPR DEGREES",
                f"BOUNDSPEC SIDE EAST CONSTANT PAR {height:.5f} {period:.5f} {bearing:.3f} 30",
                f"BOUNDSPEC SIDE NORTH CONSTANT PAR {height:.5f} {period:.5f} {bearing:.3f} 30",
                "BREAKING CONSTANT 1.0 0.73",
                "FRICTION JONSWAP 0.038",
                "TABLE 'COMPGRID' NOHEAD 'field.dat' XP YP HSIGN RTP DIR DEPTH",
                "COMPUTE",
                "STOP",
            ]
            (wd / "INPUT").write_text("\n".join(commands) + "\n", encoding="ascii")
            field = wd / "field.dat"
            field.unlink(missing_ok=True)
            result = subprocess.run(
                [str(exe.resolve())],
                cwd=wd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                env={**os.environ, "OMP_NUM_THREADS": "1"},
                timeout=300,
            )
            if result.returncode or not field.is_file():
                report = (
                    (wd / "PRINT").read_text(errors="replace") if (wd / "PRINT").exists() else ""
                )
                raise RuntimeError(f"SWAN snapshot {k}: {result.stdout[-1000:]!r} {report[-2000:]}")
            values = np.loadtxt(field)
            if values.shape != ((nx + 1) * (ny + 1), 6):
                raise ValueError("Incomplete SWAN output grid")
            grid = np.full((3, ny + 1, nx + 1), np.nan, dtype=np.float32)
            ix = np.rint(values[:, 0] / step).astype(int)
            iy = np.rint(values[:, 1] / step).astype(int)
            expected_depth = tide - dem[ny - iy, ix]
            wet = expected_depth > 1
            if not np.allclose(values[wet, 5], expected_depth[wet], atol=0.02, rtol=0.001):
                raise ValueError("SWAN bathymetry disagrees with georeferenced input")
            grid[:, iy, ix] = values[:, 2:5].T
            all_fields.append(grid)
    with tempfile.NamedTemporaryFile(dir=output, suffix=".npz", delete=False) as handle:
        np.savez_compressed(
            handle,
            fields=all_fields,
            date=date,
            west=west,
            south=south,
            step=step,
            provenance=provenance,
        )
        saved = Path(handle.name)
    saved.replace(target)
    return target


def prepare_one(args):
    return prepare(*args)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--executable", type=Path, required=True)
    p.add_argument("--terrain", type=Path, required=True)
    which = p.add_mutually_exclusive_group(required=True)
    which.add_argument("--date")
    which.add_argument("--evaluation", action="store_true", help="All 42 evaluation windows")
    p.add_argument("--workers", type=int, default=1)
    p.add_argument("--output", type=Path, required=True)
    a = p.parse_args()
    with np.load(DATA / "environment.npz") as data:
        selected = data["dates"].tolist()[1:] if a.evaluation else [a.date]
    with ProcessPoolExecutor(max_workers=a.workers) as pool:
        work = [(a.executable, a.terrain, day, a.output) for day in selected]
        for field in pool.map(prepare_one, work):
            print(field, flush=True)
