"""Path following and causal route insertion for the coastal pilot."""

import math
from collections import deque

import numpy as np

from .coastal_survey import CRUISE


def entrance(task):
    return 2 * abs(task) + (task < 0)


def exit_node(task):
    return entrance(-task)


class Boat:
    def __init__(self, id_, survey):
        self.id = id_
        self.survey = survey
        self.pos = survey.starts[id_]
        self.node = id_
        self.queue = []
        self.active = 0
        self.waypoints = deque()
        self.meeting = None
        self.progress = 0.0
        self.next_sample = 0.0
        self.heading = None
        self.speed = 0.0
        self.yaw_speed = 0.0
        self.offset = (0.0, 0.0)
        self.crab = 0.0
        self.wait = 0.0

    @property
    def actual_pos(self):
        return tuple(a + b for a, b in zip(self.pos, self.offset))

    def tail_node(self):
        if self.active:
            return exit_node(self.active)
        return self.meeting if self.meeting is not None else self.node

    def begin(self, t, log):
        if self.waypoints or not self.queue:
            return
        self.active = self.queue.pop(0)
        s = self.survey
        a, b = s.ends(self.active)
        apron = s.apron(self.active)
        pts = s.connector(self.pos, s.cell(s.nodes[self.node]), apron)
        self.waypoints = deque((p, False) for p in [*pts, a])
        self.waypoints.append((b, True))
        self.progress = 0.0
        self.next_sample = s.step / 2
        log("start", t, boat=self.id, task=self.active)

    def visit(self, node):
        if self.active or self.waypoints or node == self.node:
            return
        pts = self.survey.connector(
            self.pos, self.survey.cell(self.survey.nodes[self.node]), self.survey.nodes[node]
        )
        self.waypoints = deque((p, False) for p in pts)
        self.meeting = node

    def advance(self, t, env, coverage, log):
        self.begin(t, log)
        if not self.waypoints:
            self.wait += 1
            self.speed = 0.0
            return
        available = 1.0
        while self.waypoints and available > 1e-8:
            target, scan = self.waypoints[0]
            dr, dc = target[0] - self.pos[0], target[1] - self.pos[1]
            dist = math.hypot(dr, dc)
            if dist < 1e-8:
                self.waypoints.popleft()
                continue
            angle = math.atan2(dc, dr)
            if self.heading is None:
                self.heading = angle
            turn = math.remainder(angle - self.heading, 2 * math.pi)
            # Finite-turn pilot controller: rotate at vertices before advancing.
            # Nominal VRX jazzy yaw inertia 446 kg m², damping 800 r+800 r|r|.
            # Opposed thrust on the two hulls, 1.03 m off the centreline.
            max_yaw = math.radians(30)
            yaw_torque = 800 * max_yaw * (1 + max_yaw)
            yaw_accel = (yaw_torque - 800 * self.yaw_speed * (1 + self.yaw_speed)) / 446
            turn_rate = min(max_yaw, max(0.01, self.yaw_speed + yaw_accel * available / 2))
            turn_time = min(available, abs(turn) / turn_rate)
            if turn_time:
                self.yaw_speed = turn_rate
                self.heading += math.copysign(turn_rate * turn_time, turn)
                self.speed = max(0.0, self.speed - 0.8 * turn_time)
                available -= turn_time
            if available < 1e-8:
                break
            self.yaw_speed = 0.0
            u, v = dr / dist, dc / dist
            south, east = env.current(self.survey, self.actual_pos, t)
            # Compensate cross-current up to the available through-water speed.
            # Boundary-wave orbital velocity proxy; full local SWAN/VRX validation
            # is separate from this path-constrained integration.
            height, period, bearing = env.wave(self.survey, self.actual_pos, t)
            wy, wx = math.cos(bearing), -math.sin(bearing)
            k = (2 * math.pi / period) ** 2 / 9.81
            phase = 2 * math.pi * t / period - k * (wy * self.pos[0] + wx * self.pos[1])
            orbital = math.pi * height / period * math.cos(phase)
            south += orbital * wy
            east += orbital * wx
            # Surge balance m du/dt = thrust - (100 u + 150 u|u|).
            # Command the thrust required at cruise and integrate the stable
            # first-order factor over this interval, using nominal 180 kg mass.
            rate = (100 + 150 * (CRUISE + self.speed)) / 180
            self.speed = CRUISE + (self.speed - CRUISE) * math.exp(-rate * available)
            cross = south * v - east * u
            # Sway response is finite. A velocity correction proportional to
            # cross-track error steers the boat back towards the planned line.
            error = self.offset[0] * v - self.offset[1] * u
            tau = 180 / (100 + 100 * abs(self.crab))
            command = max(-self.speed, min(self.speed, -cross - error / tau))
            ground = max(
                0.0, math.sqrt(max(0.0, self.speed**2 - self.crab**2)) + south * u + east * v
            )
            move = min(dist, ground * available)
            dt = min(available, dist / ground) if ground else available
            self.crab = command + (self.crab - command) * math.exp(-dt / tau)
            displacement = error + (cross + self.crab) * dt
            self.pos = (self.pos[0] + u * move, self.pos[1] + v * move)
            self.offset = (v * displacement, -u * displacement)
            r, c = self.survey.cell(self.actual_pos)
            if not (
                0 <= r < self.survey.water.shape[0]
                and 0 <= c < self.survey.water.shape[1]
                and self.survey.water[r, c]
            ):
                self.offset = (0.0, 0.0)
            if scan:
                self.progress += move
                while self.next_sample <= self.progress + 1e-8:
                    for cell in self.survey.footprint(
                        self.active, self.next_sample, env.tide[t], self.offset
                    ):
                        coverage[cell] += 1
                    log(
                        "scan",
                        t + 1,
                        boat=self.id,
                        task=self.active,
                        along=self.next_sample,
                        offset=self.offset,
                    )
                    self.next_sample += self.survey.step
            if move < dist - 1e-8:
                break
            self.pos = target
            available -= move / max(ground, 1e-12)
            self.waypoints.popleft()
        if not self.waypoints:
            if self.active:
                log("finish", t + 1, boat=self.id, task=self.active)
                self.node = exit_node(self.active)
                self.active = 0
            elif self.meeting is not None:
                self.node = self.meeting
                self.meeting = None


def best_assignment(survey, boats, eligible, free):
    """Minimum projected finish after insertion, freezing the executing passes."""
    ids = np.array(sorted(free), dtype=int)
    signed = np.concatenate((ids, -ids))
    starts = 2 * np.abs(signed) + (signed < 0)
    ends = 2 * np.abs(signed) + (signed > 0)
    lengths = (survey.distances[starts, ends].astype(float) + 1) * survey.step
    best = None
    for i in eligible:
        boat = boats[i]
        route = boat.queue
        prev = boat.tail_node()
        route_cost = sum(
            math.dist(a, b)
            for (a, _), (b, _) in zip([(boat.pos, False), *boat.waypoints], boat.waypoints)
        )
        for task in route:
            route_cost += survey.step * (
                float(survey.distances[prev, entrance(task)]) + 2
            ) + math.dist(*survey.ends(task))
            prev = exit_node(task)
        prev = boat.tail_node()
        for index in range(len(route) + 1):
            delta = lengths + survey.step * (survey.distances[prev, starts].astype(float) + 1)
            if index < len(route):
                nxt = entrance(route[index])
                delta += survey.step * (
                    survey.distances[ends, nxt].astype(float)
                    + 1
                    - float(survey.distances[prev, nxt])
                )
                prev = exit_node(route[index])
            k = int(np.argmin(delta))
            candidate = (
                route_cost + float(delta[k]),
                abs(int(signed[k])),
                i,
                index,
                int(signed[k]),
            )
            if best is None or candidate < best:
                best = candidate
    return best[2], best[3], best[4]
