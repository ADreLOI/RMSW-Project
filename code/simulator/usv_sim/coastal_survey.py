"""Water-constrained survey geometry and observed Boston Harbor forcing."""

import heapq
import math
import os
from collections import defaultdict
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import numpy as np

DATA = Path(os.environ.get("USV_COASTAL_DATA", Path(__file__).with_name("coastal_data")))
SITES = ("rainsford", "the-narrows")
CRUISE = 4 * 1852 / 3600
LIMIT = 27000
Point = tuple[float, float]  # local metres, south and east of the upper left pixel centre


class Survey:
    def __init__(self, site):
        with np.load(DATA / (site + "-grid.npz")) as data:
            self.water = data["water"]
            self.terrain = data["terrain"]
            self.left, self.top, self.step = (float(data[k]) for k in ("left", "top", "step"))
            self.starts = [self.xy(p) for p in data["starts"]]
            self.design_level = float(data["design_level"])
            self.distances = data["distances"]
            self.nodes = [self.xy(p) for p in data["endpoints"]]
            self.transposed = bool(data["transpose"])
            passes = data["passes"]
        self.lines = {}
        self.rows = defaultdict(list)
        for id_, (row, start, end) in enumerate(passes.tolist(), 1):

            def point(col):
                return self.xy((col, row) if self.transposed else (row, col))

            self.lines[id_] = (point(start - 0.5), point(end + 0.5))
            self.rows[row].append(id_)

    def xy(self, cell):
        return tuple(float(x) * self.step for x in cell)

    def cell(self, xy):
        return tuple(math.floor(x / self.step + 0.5) for x in xy)

    def ends(self, task):
        a, b = self.lines[abs(task)]
        return (a, b) if task > 0 else (b, a)

    def apron(self, task):
        a, b = self.ends(task)
        length = math.dist(a, b)
        return tuple(x + (y - x) * 0.5 * self.step / length for x, y in zip(a, b))

    @lru_cache(maxsize=4096)
    def path(self, start, end):
        """A* on four-connected valid pixels. Keep only the bends of the shortest path."""
        if start == end:
            return (self.xy(end),)
        todo = [(0, 0, start)]
        parent = {start: None}
        distance = {start: 0}
        while todo:
            _, cost, p = heapq.heappop(todo)
            if p == end:
                break
            if cost != distance[p]:
                continue
            for dr, dc in ((-1, 0), (0, -1), (0, 1), (1, 0)):
                n = (p[0] + dr, p[1] + dc)
                if (
                    0 <= n[0] < self.water.shape[0]
                    and 0 <= n[1] < self.water.shape[1]
                    and self.water[n]
                    and cost + 1 < distance.get(n, math.inf)
                ):
                    distance[n] = cost + 1
                    parent[n] = p
                    heapq.heappush(
                        todo, (cost + 1 + abs(n[0] - end[0]) + abs(n[1] - end[1]), cost + 1, n)
                    )
        if end not in parent:
            raise ValueError(f"No water route between {start} and {end}")
        points = []
        cur = end
        direction = None
        while cur != start:
            prev = parent[cur]
            d = (cur[0] - prev[0], cur[1] - prev[1])
            if d != direction:
                if direction is not None:
                    points.append(self.xy(cur))
                direction = d
            cur = prev
        return tuple(reversed(points)) + (self.xy(end),)

    def connector(self, start, from_cell, dest):
        return [self.xy(from_cell), *self.path(from_cell, self.cell(dest)), dest]

    def partition(self):
        order = []
        for i, ids in enumerate(self.rows.values()):
            order.extend(ids if i % 2 == 0 else [-p for p in reversed(ids)])
        total = 0
        lengths = []
        for i, task in enumerate(order):
            a, b = self.ends(task)
            if i:
                src = self.apron(-order[i - 1])
                target = self.apron(task)
                pts = (src, *self.path(self.cell(src), self.cell(target)))
                total += self.step + sum(math.dist(x, y) for x, y in zip(pts, pts[1:]))
            total += math.dist(a, b)
            lengths.append(total)
        cut = min(len(order) - 1, 1 + int(np.searchsorted(lengths, total / 2)))
        return order[:cut], order[cut:]

    def footprint(self, task, along, tide, offset=(0.0, 0.0)):
        """Return visible cross-track pixels at one along-track centre."""
        a, b = self.ends(task)
        length = math.dist(a, b)
        p = tuple(x + (y - x) * along / length + z for x, y, z in zip(a, b, offset))
        row, col = self.cell(p)
        if not (
            0 <= row < self.water.shape[0]
            and 0 <= col < self.water.shape[1]
            and self.water[row, col]
        ):
            return
        yield row, col
        origin_depth = tide - 0.64 - self.terrain[row, col]
        dy, dx = (0, 1) if self.transposed else (1, 0)
        for sign in (-1, 1):
            for k in range(1, 1 + max(self.water.shape)):
                r, c = row + sign * k * dy, col + sign * k * dx
                if not (
                    0 <= r < self.water.shape[0]
                    and 0 <= c < self.water.shape[1]
                    and self.water[r, c]
                ):
                    break
                depth = min(origin_depth, tide - 0.64 - self.terrain[r, c])
                # Overlap reduces planned line spacing, not the physical sonar fan.
                if k * self.step > depth * math.sqrt(3):
                    break
                yield r, c


class Environment:
    def __init__(self, site, date, wave_file=None):
        self.fields = None
        if wave_file:
            with np.load(wave_file) as field:
                if str(field["date"]) != date:
                    raise ValueError("SWAN field date does not match mission")
                self.fields = field["fields"]
                self.west, self.south, self.spacing = (
                    float(field[k]) for k in ("west", "south", "step")
                )
                if self.fields.shape[:2] != (24, 3):
                    raise ValueError("Expected 24 SWAN snapshots with Hs, Tp and direction")
                wet = np.isfinite(self.fields).all(axis=1)
                wet &= (self.fields[:, 0] >= 0) & (self.fields[:, 1] > 0) & (self.fields[:, 2] >= 0)
                self.wet_pairs = wet[:-1] & wet[1:]
        with np.load(DATA / "environment.npz") as data:
            dates = data["dates"].tolist()
            idx = dates.index(date)
            waves = data["waves"][idx]
            self.tide = np.interp(np.arange(LIMIT + 1), np.arange(76) * 360, data["tide"][idx])
            self.height = np.interp(np.arange(LIMIT + 1), np.arange(24) * 1200, waves[:, 0])
            self.period = np.interp(np.arange(LIMIT + 1), np.arange(24) * 1200, waves[:, 1])
            self.direction = np.interp(
                np.arange(LIMIT + 1), np.arange(24) * 1200, np.unwrap(np.radians(waves[:, 2]))
            )
            names = ("ACT1376", "ACT1381") if site == SITES[0] else ("ACT1286", "ACT1291")
            start = (
                datetime.fromisoformat(date.rstrip("Z")) - datetime(2026, 6, 1)
            ).total_seconds()
            clock = start + np.arange(LIMIT + 1)
            self.flow = []
            for name in names:
                events = data[name]
                if clock[0] < events[0, 0] or clock[-1] > events[-1, 0]:
                    raise ValueError("Current events do not bracket window")
                self.flow.append([np.interp(clock, events[:, 0], events[:, j]) for j in (1, 2)])
            self.stations = data["stations"][:2] if site == SITES[0] else data["stations"][2:]

    def wave(self, survey, p, t):
        if self.fields is None:
            return self.height[t], self.period[t], self.direction[t]
        x = (survey.left + survey.step / 2 + p[1] - self.west) / self.spacing
        y = (survey.top - survey.step / 2 - p[0] - self.south) / self.spacing
        row, col = round(y), round(x)
        if not (0 <= row < self.fields.shape[2] and 0 <= col < self.fields.shape[3]):
            raise ValueError("Outside SWAN grid")
        # A coarse grid can mark the nearest coastal pixel dry; use the nearest
        # wet grid point in the surrounding 3x3 neighbourhood in both snapshots.
        k = int(t // 1200)
        w = (t % 1200) / 1200
        if not self.wet_pairs[k, row, col]:
            nearest = min(
                (
                    (abs(y - r) ** 2 + abs(x - c) ** 2, r, c)
                    for r in range(max(0, row - 1), min(row + 2, self.fields.shape[2]))
                    for c in range(max(0, col - 1), min(col + 2, self.fields.shape[3]))
                    if self.wet_pairs[k, r, c]
                ),
                default=None,
            )
            if nearest is None:
                raise ValueError("Missing local SWAN field on a navigable pass")
            _, row, col = nearest
        h, period, direction = map(float, self.fields[k, :, row, col])
        h2, period2, direction2 = map(float, self.fields[k + 1, :, row, col])
        bearing = math.radians(direction + w * math.remainder(direction2 - direction, 360))
        return h + w * (h2 - h), period + w * (period2 - period), bearing

    def current(self, survey, p, t):
        x = survey.left + survey.step / 2 + p[1]
        y = survey.top - survey.step / 2 - p[0]
        a, b = self.stations
        dx, dy = b - a
        weight = min(1.0, max(0.0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
        east, north = [
            (1 - weight) * self.flow[0][i][t] + weight * self.flow[1][i][t] for i in (0, 1)
        ]
        return -north, east


def dates():
    with np.load(DATA / "environment.npz") as data:
        return data["dates"].tolist()
