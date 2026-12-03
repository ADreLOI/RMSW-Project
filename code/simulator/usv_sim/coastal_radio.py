"""Coastal pilot link budget, CoAP order encoding and confirmed ownership."""

import cmath
import json
import math
import struct
from dataclasses import dataclass
from hashlib import blake2b
from pathlib import Path

import numpy as np

PROFILES = {"2.4": (2.412e9, 18, 5), "5": (5.240e9, 16, 7)}
SEA_FIT = json.loads((Path(__file__).with_name("coastal_data") / "radio.json").read_text())[
    "profiles"
]
# ns-3.45 AwgnErrorTableBcc32, MCS0, 32-byte reference frame.
SNR = np.arange(-3.5, 2.51, 0.5)
PER = (
    1.0,
    0.995,
    0.9408,
    0.8259,
    0.5895,
    0.3083,
    0.1254,
    0.0344,
    0.0085,
    0.0015,
    0.00024,
    0.00009,
    0.0,
)
ANCHOR = float(np.interp(0.1, PER[::-1], SNR[::-1]))


def draw(seed, *key):
    tag = "|".join(map(str, (seed, *key))).encode()
    return int.from_bytes(blake2b(tag, digest_size=8).digest(), "big") / 2**64


def probability(rssi, size):
    error = float(np.interp(rssi + 93 + ANCHOR, SNR, PER))
    return (1 - error) ** (size / 32)


def order_packet(mission, seq, task):
    # A pass has two possible directions; two directed IDs per geometry.
    directed = 2 * (abs(task) - 1) + int(task < 0)
    return (
        struct.pack("!BBHI", 0x44, 3, seq % 65536, seq)
        + b"\xb1o\xff"
        + struct.pack("!III", mission, seq, directed)
    )


def response_packet(seq):
    return struct.pack("!BBHI", 0x64, 68, seq % 65536, seq)


def telemetry_packet(mission, last_sequence, task, position, velocity):
    """Mission and receipt watermark, directed pass, metres and cm/s."""
    speeds = [min(32767, max(-32768, round(100 * v))) for v in velocity]
    return struct.pack("!IIiffhh", mission, last_sequence, task, *position, *speeds)


def signal(profile, survey, a, b, level):
    frequency, tx, gain = PROFILES[profile]
    lam = 299792458 / frequency
    d = max(1.0, math.dist(a, b))
    # Stable phase difference between direct and specular reflected paths.
    reflected = math.hypot(d, 4.0)
    phase = 2 * math.pi * 16 / (lam * (d + reflected))
    fit = SEA_FIT[profile]
    amplitude = abs(1 / d + fit["reflection"] * cmath.exp(-1j * phase) / reflected)
    rssi = (
        tx
        + 2 * gain
        + fit["offset_db"]
        + 20 * math.log10(max(1e-14, lam / (4 * math.pi) * amplitude))
    )
    # Dominant terrain edge; diffraction of secondary obstacles is omitted.
    count = int(d / (2 * survey.step))
    if count >= 2:
        f = np.arange(1, count) / count
        rows = (
            np.floor((a[0] + (b[0] - a[0]) * f) / survey.step + 0.5)
            .astype(int)
            .clip(0, survey.terrain.shape[0] - 1)
        )
        cols = (
            np.floor((a[1] + (b[1] - a[1]) * f) / survey.step + 0.5)
            .astype(int)
            .clip(0, survey.terrain.shape[1] - 1)
        )
        terrain = survey.terrain[rows, cols]
        land = np.isfinite(terrain) & (terrain > level)
        if land.any():
            v = np.max(
                (terrain[land] - level - 2) * np.sqrt(2 / (lam * d * f[land] * (1 - f[land])))
            )
            if v > -0.78:
                rssi -= 6.9 + 20 * math.log10(math.hypot(v - 0.1, 1) + v - 0.1)
    return rssi


@dataclass
class Pending:
    seq: int
    task: int
    attempts: int = 0
    due: float = 0.0
    initial: float = 0.0


class Orders:
    def __init__(self, mission, seed):
        self.mission, self.seed = mission, seed
        self.seq = 0
        self.pending = None
        self.accepted = set()
        self.app_bytes = 0

    def reserve(self, task, t):
        if self.pending is not None:
            raise ValueError("An order is already reserved")
        self.seq += 1
        self.pending = Pending(
            self.seq, task, due=t, initial=2 + draw(self.seed, self.seq, "timeout")
        )

    def attempt(self, t, deliver, accept, log):
        p = self.pending
        if p is None or t < p.due:
            return False
        payload = order_packet(self.mission, p.seq, p.task)
        self.app_bytes += len(payload)
        received = deliver("order", len(payload))
        ack = False
        if received:
            if p.seq not in self.accepted:
                accept(p.task)
                self.accepted.add(p.seq)
            reply = response_packet(p.seq)
            self.app_bytes += len(reply)
            ack = deliver("ack", len(reply))
        log(
            "order",
            t,
            seq=p.seq,
            task=p.task,
            attempt=p.attempts + 1,
            received=received,
            confirmed=ack,
        )
        if ack:
            self.pending = None
        else:
            p.due = t + p.initial * 2**p.attempts
            p.attempts += 1
            if p.attempts >= 5:
                p.due = math.inf
        return ack

    def reconcile(self, t, last_received):
        # A newly received peer status reconciles the order even after an ACK loss.
        if self.pending and self.pending.seq == last_received:
            self.pending = None
        elif self.pending and math.isinf(self.pending.due):
            self.pending.attempts = 0
            self.pending.due = t
