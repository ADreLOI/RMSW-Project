"""Prepare coastal design inputs. Requires numpy, scipy, shapely, rasterio, pyproj.

Usage: python prepare_coastal_design.py SOURCE_DIR OUTPUT_DIR
SOURCE_DIR: coastal.tif (NOAA CUDEM), tide.json (NOAA Boston NAVD predictions),
SLL-3425.csv (NERACOOS waves). See docs/proposta-esperimento-costiero.md.
"""

import csv
import json
import math
import sys
from datetime import datetime, timedelta
from itertools import groupby
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import geometry_mask
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

MAPS = Path(__file__).resolve().parents[3] / "docs" / "mappe-costiere"
ORIGINS = {"rainsford": (-70.9495444, 42.2723444), "the-narrows": (-70.9302667, 42.3198333)}
STEP = 4
HALF_WIDTH = 0.8 * math.tan(math.radians(60))
TO_UTM = Transformer.from_crs(4326, 32619, always_xy=True).transform
TO_LONLAT = Transformer.from_crs(32619, 4326, always_xy=True).transform


def select_windows(source, all_eligible=False):
    with (source / "SLL-3425.csv").open() as stream:
        rows = csv.reader(stream)
        next(rows)
        next(rows)
        waves = {}
        for timestamp, height, period, direction in rows:
            values = tuple(map(float, (height, period, direction)))
            if (
                all(map(math.isfinite, values))
                and values[0] > 0
                and values[1] > 0
                and 0 <= values[2] <= 360
            ):
                waves[datetime.fromisoformat(timestamp.rstrip("Z"))] = values
    daily = []
    start = datetime(2026, 7, 1)
    for day in range(92):
        for offset in range(3):
            hour = 8 * ((day + offset) % 3)
            t = start + timedelta(days=day, hours=hour)
            times = [t + timedelta(minutes=20 * k) for k in range(24)]
            if all(x in waves for x in times):
                daily.append((float(np.mean([waves[x][0] for x in times])), t))
                break
    ordered = sorted(daily)
    selected = []
    for group, indices in enumerate(np.array_split(np.arange(len(ordered)), 3), 1):
        if all_eligible:
            selected.extend((ordered[i][1], group, ordered[i][0]) for i in indices)
            continue
        if len(indices) < 14:
            raise ValueError("At least 14 eligible dates are required in each wave-height stratum")
        # Preserve the original 12 dates, then sample the midpoints of the two
        # halves of the remaining height ranks, without looking at outcomes.
        original = {indices[math.floor((k + 0.5) * len(indices) / 12)] for k in range(12)}
        remaining = [index for index in indices if index not in original]
        additions = [remaining[len(remaining) // 4], remaining[3 * len(remaining) // 4]]
        for index in sorted(original.union(additions)):
            height, t = ordered[index]
            selected.append((t, group, height))
    return sorted(selected)


def survey_lines(water, depth):
    from scipy import ndimage
    # Cover connected pixels along each perpendicular, using the shallower of
    # the track depth and target depth. Stop at land or a shallow-water gap.
    seen = np.zeros_like(water)
    lines = []
    for row in range(len(water)):
        needed = water[row] & ~seen[row]
        for run in ndimage.find_objects(ndimage.label(water[row])[0]):
            missing = np.flatnonzero(needed[run[0]]) + run[0].start
            if not len(missing):
                continue
            cols = np.arange(missing[0], missing[-1] + 1)
            lines.append((row, cols[0], cols[-1]))
            seen[row, cols] = True
            for sign in (-1, 1):
                active = cols
                offset = 1
                while len(active) and 0 <= (other := row + sign * offset) < len(water):
                    available = np.minimum(depth[row, active], depth[other, active])
                    allowed = water[other, active] & (offset * STEP <= HALF_WIDTH * available)
                    active = active[allowed]
                    seen[other, active] = True
                    offset += 1
    if not np.all(seen[water]):
        raise ValueError("Incomplete planned coverage")
    return lines


def reference_distances(water, starts, legs, swap):
    """Construct two radio-independent traversals, with connectors inside the water mask."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import shortest_path
    ids = np.full(water.shape, -1, dtype=int)
    ids[water] = np.arange(water.sum())
    edges = []
    for a, b in ((ids[:-1], ids[1:]), (ids[:, :-1], ids[:, 1:])):
        valid = (a >= 0) & (b >= 0)
        edges.append(np.stack((a[valid], b[valid])))
    src, dst = np.concatenate(edges, axis=1)
    graph = coo_matrix((np.ones(src.size), (src, dst)), shape=(water.sum(),) * 2).tocsr()

    def dist(a, b):
        return STEP * shortest_path(graph, directed=False, unweighted=True, indices=ids[a])[ids[b]]

    ordered = []
    for i, (row, group) in enumerate(groupby(legs, key=lambda x: x[0])):
        for _, left, right in list(group)[:: (-1 if i % 2 else 1)]:
            a, b = (row, left), (row, right)
            if swap:
                a, b = a[::-1], b[::-1]
            if i % 2:
                a, b = b, a
            ordered.append((a, b, (right - left + 1) * STEP))
    joins = [dist(p[1], q[0]) + STEP for p, q in zip(ordered, ordered[1:])]
    cumulative = np.cumsum([p[2] + (joins[k - 1] if k else 0) for k, p in enumerate(ordered)])
    split = min(max(1, int(np.searchsorted(cumulative, cumulative[-1] / 2)) + 1), len(ordered) - 1)
    first = dist(starts[0], ordered[0][0]) + STEP / 2 + cumulative[split - 1]
    second = (
        dist(starts[1], ordered[split][0])
        + STEP / 2
        + cumulative[-1]
        - cumulative[split - 1]
        - joins[split - 1]
    )
    return [int(first), int(second)]


def prepare_map(dataset, site, sea_level, output, write_plan=True):
    import shapely
    from scipy import ndimage
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import shortest_path
    from shapely.geometry import Polygon, mapping, shape

    region = shapely.transform(
        shape(json.loads((MAPS / (site + ".geojson")).read_text())["geometry"]),
        TO_UTM,
        interleaved=False,
    )
    west, south, east, north = region.bounds
    left = STEP * math.floor(west / STEP) - STEP
    top = STEP * math.ceil(north / STEP) + STEP
    affine = from_origin(left, top, STEP, STEP)
    size = (math.ceil((top - south) / STEP) + 1, math.ceil((east - left) / STEP) + 1)
    terrain = np.full(size, np.nan, dtype="float32")
    reproject(
        rasterio.band(dataset, 1),
        terrain,
        dst_transform=affine,
        dst_crs="EPSG:32619",
        dst_nodata=np.nan,
        resampling=Resampling.bilinear,
    )
    polygon = geometry_mask([mapping(region)], size, affine, invert=True)
    # At minimum forecast water level, allow one vessel draft of extra
    # clearance; also require the usable swath to span one grid interval.
    below_head = sea_level - terrain - 0.64
    safe = polygon & (below_head >= max(0.64, STEP / (2 * HALF_WIDTH)))
    # A full pixel around each centre gives lateral room for the 2.4 m beam.
    safe = ndimage.binary_erosion(safe, structure=np.ones((3, 3)))
    areas, _ = ndimage.label(safe)
    water = areas == (1 + np.argmax(np.bincount(areas.ravel())[1:]))

    def coords(r, c):
        return TO_LONLAT(left + (c + 0.5) * STEP, top - (r + 0.5) * STEP)

    clearance = ndimage.distance_transform_edt(water) * STEP
    ox, oy = TO_UTM(*ORIGINS[site])
    rr, cc = np.nonzero(clearance >= 8)
    order = np.argsort((left + (cc + 0.5) * STEP - ox) ** 2 + (top - (rr + 0.5) * STEP - oy) ** 2)
    starts = []
    for i in order:
        r, c = rr[i], cc[i]
        for dr, dc in ((-1, 0), (0, 1), (1, 0), (0, -1)):
            path = [(r + j * dr, c + j * dc) for j in range(4)]
            if all(0 <= y < size[0] and 0 <= x < size[1] and clearance[y, x] >= 8 for y, x in path):
                starts = [coords(*path[0]), coords(*path[-1])]
                break
        if starts:
            break
    if not starts:
        raise ValueError("No entry pair")
    layouts = []
    for transpose in (False, True):
        runs = survey_lines(
            water.T if transpose else water, below_head.T if transpose else below_head
        )
        lengths = sum((b - a + 1) * STEP for _, a, b in runs)
        layouts.append((len(runs), lengths, transpose, runs))
    count, distance, transpose, runs = min(layouts, key=lambda x: x[:2])
    features = []
    for number, (row, first, last) in enumerate(runs, 1):
        points = [(row, first - 0.5), (row, last + 0.5)]
        ends = [coords(c, r) if transpose else coords(r, c) for r, c in points]
        features.append(
            {
                "type": "Feature",
                "properties": {"id": number},
                "geometry": {"type": "LineString", "coordinates": ends},
            }
        )
    lengths = reference_distances(water, (path[0], path[-1]), runs, transpose)
    # Keep the original metric coordinates and bathymetry. Mission connectors
    # and sonar footprints must use exactly the same navigable component.
    endpoints = list((path[0], path[-1]))
    for row, first, last in runs:
        endpoints.extend(((first, row), (last, row)) if transpose else ((row, first), (row, last)))
    # Distances in water between all pass ends support repeated allocation.
    pixels = np.full(water.shape, -1, dtype=int)
    pixels[water] = np.arange(water.sum())
    edges = []
    for a, b in ((pixels[:-1], pixels[1:]), (pixels[:, :-1], pixels[:, 1:])):
        valid = (a >= 0) & (b >= 0)
        edges.append(np.stack((a[valid], b[valid])))
    src, dst = np.concatenate(edges, axis=1)
    graph = coo_matrix((np.ones(src.size), (src, dst)), shape=(water.sum(),) * 2).tocsr()
    nodes = pixels[tuple(np.array(endpoints).T)]
    matrix = np.array(
        [
            shortest_path(graph, directed=False, unweighted=True, indices=node)[nodes]
            for node in nodes
        ],
        dtype=np.uint16,
    )
    np.savez_compressed(
        output / (site + "-grid.npz"),
        water=water,
        terrain=terrain,
        distances=matrix,
        endpoints=endpoints,
        left=left,
        top=top,
        step=STEP,
        starts=np.array([path[0], path[-1]]),
        passes=np.array(runs),
        transpose=transpose,
        design_level=sea_level,
    )
    closed = ndimage.binary_fill_holes(water)
    island_enclosed = []
    for ring in region.interiors:
        p = Polygon(ring).representative_point()
        r, c = rasterio.transform.rowcol(affine, p.x, p.y)
        island_enclosed.append(bool(closed[r, c]))
    plan = {
        "type": "FeatureCollection",
        "start_lonlat": starts,
        "reference_lengths_m": lengths,
        "features": features,
    }
    if write_plan:
        (output / (site + "-passate.geojson")).write_text(
            json.dumps(plan, separators=(",", ":")) + "\n"
        )
    print(
        site,
        "grid/valid/target pixels",
        int(polygon.sum()),
        int((polygon & np.isfinite(terrain)).sum()),
        int(water.sum()),
        "passes",
        count,
        "metres",
        distance,
        "start",
        starts,
        "reference metres",
        lengths,
        "island holes surrounded by target",
        island_enclosed,
    )
    return plan


def main(source, output):
    output.mkdir(parents=True, exist_ok=True)
    windows = select_windows(source)
    with (output / "finestre-onde.csv").open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["start_utc", "hs_tercile", "mean_boundary_hs_m"])
        writer.writerows(
            (t.isoformat() + "Z", group, round(height, 4)) for t, group, height in windows
        )
    levels = {
        datetime.fromisoformat(e["t"]): float(e["v"])
        for e in json.loads((source / "tide.json").read_text())["predictions"]
    }
    minimum = min(levels[t + timedelta(minutes=6 * k)] for t, _, _ in windows for k in range(76))
    print(
        "minimum NAVD water level",
        minimum,
        "boundary Hs range",
        min(h for _, _, h in windows),
        max(h for _, _, h in windows),
    )
    with rasterio.open(source / "coastal.tif") as dataset:
        if "NAVD88" not in dataset.tags().get("TIFFTAG_IMAGEDESCRIPTION", ""):
            raise ValueError("Expected NAVD88 elevations")
        for site in ORIGINS:
            prepare_map(dataset, site, minimum, output)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
