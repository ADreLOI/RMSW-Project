"""Coastal mission and reproducible matched campaign, separate from the frozen core."""

import argparse
import gzip
import json
import math
import struct
import tempfile
import time
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path

import numpy as np

from .coastal_boat import Boat, best_assignment, entrance, exit_node
from .coastal_intervention import Revision
from .coastal_radio import PROFILES, Orders, draw, probability, signal, telemetry_packet
from .coastal_survey import CRUISE, DATA, LIMIT, SITES, Environment, Survey, dates

POLICIES = ("S1", "S2", "S3", "S4-P", "S4-T", "S5")
MODEL = "coastal-pilot-v1"


def campaign():
    for date in dates()[1:]:
        for site in SITES:
            yield site, date, "independent", "S1"
            for profile in PROFILES:
                for policy in POLICIES[1:]:
                    yield site, date, profile, policy


def receive(boat, task):
    """Receiver deterministically inserts its directed pass among unstarted work."""
    s = boat.survey
    prev = boat.tail_node()
    costs = []
    for nxt in boat.queue:
        onward = entrance(nxt)
        costs.append(
            int(s.distances[prev, entrance(task)])
            + int(s.distances[exit_node(task), onward])
            - int(s.distances[prev, onward])
        )
        prev = exit_node(nxt)
    costs.append(int(s.distances[prev, entrance(task)]))
    boat.queue.insert(min(range(len(costs)), key=costs.__getitem__), task)


def rendezvous(survey, boats):
    # Meet on a reachable pass end, minimizing latest arrival, then total travel.
    endpoints = [exit_node(b.queue[-1]) if b.queue else b.tail_node() for b in boats]
    cost = []
    for b, node in zip(boats, endpoints):
        route = [b.pos, *[p for p, _ in b.waypoints]]
        remaining = sum(math.dist(a, z) for a, z in zip(route, route[1:]))
        prev = b.tail_node()
        for task in b.queue:
            remaining += (
                1 + float(survey.distances[prev, entrance(task)])
            ) * survey.step + math.dist(*survey.ends(task))
            prev = exit_node(task)
        cost.append(remaining + survey.distances[node].astype(float) * survey.step)
    latest = np.maximum(*cost)
    node = int(np.lexsort((np.arange(len(latest)), cost[0] + cost[1], latest))[0])
    return node, int(math.ceil(latest[node] / CRUISE))


def forecast(policy, profile, survey, previous, current):
    t, positions, rssi, level = current
    predicted = rssi
    if policy == "S4-T" and previous is not None:
        old, old_positions, _, _ = previous
        ahead = [
            tuple(x + 5 * (x - y) / (t - old) for x, y in zip(p, q))
            for p, q in zip(positions, old_positions)
        ]
        old_budget = signal(profile, survey, *positions, level)
        predicted += signal(profile, survey, *ahead, level) - old_budget
    mac_ack = probability(predicted, 14)

    def unicast(app_bytes):
        success = probability(predicted, app_bytes + 64) * mac_ack
        return 1 - (1 - success) ** 8

    return unicast(23) * unicast(8) < 0.5


def simulate(
    site,
    date,
    profile,
    policy,
    limit=LIMIT,
    link="model",
    log=lambda *a, **kw: None,
    wave_file=None,
    radio_offset_db=0.0,
    intervention=None,
    progress=None,
):
    if policy not in POLICIES or site not in SITES or not 1 <= limit <= LIMIT:
        raise ValueError("Invalid coastal mission")
    if profile not in PROFILES and not (profile == "independent" and policy == "S1"):
        raise ValueError("Invalid coastal radio profile")
    if link not in ("model", "ideal", "outage", "reconnect"):
        raise ValueError("Invalid coastal link mode")
    s = Survey(site)
    env = Environment(site, date, wave_file)
    boats = [Boat(i, s) for i in range(2)]
    coverage = np.zeros_like(s.water, dtype=np.int32)
    planned = np.zeros_like(coverage)
    free = set(s.lines)
    mission = int.from_bytes(sha256((site + date).encode()).digest()[:4], "big")
    orders = Orders(mission, mission)
    previous = None
    last_positions = s.starts
    misses = 0
    outages = []
    alarms = 0
    last_alarm = False
    meeting = None
    telemetry_bytes = 0
    mac_bytes = 0
    finished = set()
    target_pixels = int(s.water.sum())
    full_area_time = None
    revision = Revision(s) if intervention and intervention.revision_s is not None else None
    airtime_s = 0.0

    def event(kind, time, **info):
        if kind == "finish":
            id_ = abs(info["task"])
            if id_ in finished:
                raise RuntimeError("Pass finished twice")
            finished.add(id_)
        elif kind == "scan":
            # Nominal planned overlap for exactly the portions surveyed so far.
            for cell in s.footprint(info["task"], info["along"], s.design_level):
                planned[cell] += 1
        log(kind, time, **info)

    if policy == "S1":
        boats[0].queue, boats[1].queue = s.partition()
        free.clear()
    else:
        for i, b in enumerate(boats):
            _, _, task = best_assignment(s, boats, [i], free)
            b.queue.append(task)
            free.remove(abs(task))
    event(
        "setup",
        0,
        site=site,
        date=date,
        profile=profile,
        policy=policy,
        limit=limit,
        link=link,
        model=MODEL,
        initial=[b.queue.copy() for b in boats],
    )
    if policy == "S5":
        meeting, eta = rendezvous(s, boats)
        event("meeting", 0, node=meeting, planned_time=eta)
    for t in range(limit):
        if progress and t % 300 == 0:
            progress(t, limit)
        if revision and t == intervention.revision_s:
            event("revision", t, retired=sorted(revision.sector))
            free.difference_update(revision.sector)
            revision.notify(boats[0], t, event)
            if intervention.immediate:
                revision.notify(boats[1], t, event)
        for b in boats:
            b.begin(t, event)
        if policy != "S1" or profile != "independent":
            positions = [b.actual_pos for b in boats]
            level = float(env.tide[t])
            rssi = (
                signal(profile, s, *positions, level) + radio_offset_db
                if link == "model"
                else (
                    -150.0
                    if (link == "outage" and t >= 5 or link == "reconnect" and 5 <= t < 120)
                    else -40.0
                )
            )

            def success(kind, size):
                return draw(mission, t, kind) < probability(rssi, size)

            if intervention:
                rssi = intervention.received_signal(t, rssi + intervention.tx_dbm - PROFILES[profile][1])

            # Broadcast beacons do not use MAC retries; A and B have separate slots.
            packets = [
                telemetry_packet(
                    mission,
                    0 if i == 0 else max(orders.accepted, default=0),
                    boat.active,
                    positions[i],
                    tuple(x - y for x, y in zip(positions[i], last_positions[i])),
                )
                for i, boat in enumerate(boats)
            ]
            last_positions = positions
            if revision and revision.seen[0]:
                packets[0] += struct.pack("!I", 1)
            a, b = [success(("beacon", i), len(packet) + 64) for i, packet in enumerate(packets)]
            tick_airtime = sum(36e-6 + (len(packet) + 64) * 8 / 6.5e6 for packet in packets) if intervention else 0
            if revision and revision.seen[0] and a:
                revision.notify(boats[1], t, event)
            if revision and all(revision.seen) and orders.pending and abs(orders.pending.task) in revision.sector:
                event("cancel_pending", t, seq=orders.pending.seq, task=orders.pending.task)
                orders.pending = None
            telemetry_bytes += sum(map(len, packets))
            mac_bytes += sum(len(packet) + 64 for packet in packets)
            bidirectional = a and b
            was_offline = misses >= 5
            misses = 0 if bidirectional else misses + 1
            if misses == 5:
                outages.append([t - 4, None])
            if was_offline and bidirectional:
                outages[-1][1] = t
            event("link", t, a=a, b=b, rssi=round(rssi, 4), positions=positions)
            if b and orders.pending:
                seq = orders.pending.seq
                orders.reconcile(t, struct.unpack_from("!I", packets[1], 4)[0])
                if orders.pending is None:
                    event("reconciled", t, seq=seq)
            warning = False
            if bidirectional:
                observation = (t, positions, rssi, level)
                if policy == "S1":
                    event(
                        "reference_forecast",
                        t,
                        persistence=forecast("S4-P", profile, s, previous, observation),
                        motion=forecast("S4-T", profile, s, previous, observation),
                    )
                if policy in ("S4-P", "S4-T"):
                    warning = forecast(policy, profile, s, previous, observation)
                previous = observation
            if warning and not last_alarm:
                alarms += 1
                event("warning", t)
            last_alarm = warning
            # Airtime includes unicast MAC retries and MAC ACKs. Beacon slots
            # reserve time in this interval; positions are sampled at 1 Hz.
            clock = t + 0.501
            end = t + 0.997

            def deliver(kind, size):
                nonlocal clock, mac_bytes, tick_airtime
                length = size + 64
                for attempt in range(8):
                    key = (kind, orders.seq, orders.pending.attempts, attempt)
                    backoff = (
                        draw(mission, t, *key, "backoff") * min(1023, 16 * 2**attempt - 1) * 9e-6
                    )
                    clock += backoff + 34e-6 + 36e-6 + length * 8 / 6.5e6 + 16e-6 + 44e-6
                    mac_bytes += length
                    if intervention:
                        tick_airtime += 36e-6 + length * 8 / 6.5e6
                    if success(key, length):
                        mac_bytes += 14
                        if intervention:
                            tick_airtime += 44e-6
                        if success((*key, "mac-ack"), 14):
                            return True
                return False

            # A completed work block can be replaced at an early contact.
            if (
                policy == "S5"
                and bidirectional
                and all(not b.queue and not b.active for b in boats)
            ):
                meeting = None
            while clock < end:
                if orders.pending is not None:
                    if clock < orders.pending.due:
                        break
                    done = orders.attempt(
                        clock, deliver, lambda task: receive(boats[1], task), event
                    )
                    if not done:
                        break
                elif bidirectional and free:
                    if policy == "S5" and meeting is not None:
                        break
                    fill = policy == "S3" or warning
                    eligible = [i for i, boat in enumerate(boats) if fill or len(boat.queue) == 0]
                    if not eligible:
                        break
                    owner, index, task = best_assignment(s, boats, eligible, free)
                    free.remove(abs(task))
                    if owner == 0:
                        boats[0].queue.insert(index, task)
                        event("local", clock, task=task)
                    else:
                        orders.reserve(task, clock)
                        event(
                            "reserved",
                            clock,
                            seq=orders.pending.seq,
                            task=task,
                            forecast_trigger=warning,
                        )
                else:
                    break
            if (
                policy == "S5"
                and bidirectional
                and meeting is None
                and (free or any(b.queue for b in boats))
            ):
                new, eta = rendezvous(s, boats)
                mac_bytes += 80
                if success("meeting", 80):
                    mac_bytes += 64
                    if success("meeting-ack", 64):
                        meeting = new
                        event("meeting", t, node=meeting, planned_time=t + eta)
            if policy == "S5" and meeting is not None:
                for boat in boats:
                    if not boat.queue:
                        boat.visit(meeting)
            if intervention:
                airtime_s += tick_airtime
                event("airtime", t, seconds=tick_airtime)
        for boat in boats:
            boat.advance(t, env, coverage, event)
        if full_area_time is None and np.count_nonzero(coverage) == target_pixels:
            full_area_time = t + 1
        event(
            "track",
            t + 1,
            positions=[boat.actual_pos for boat in boats],
            active=[boat.active for boat in boats],
        )
        if len(finished) == len(s.lines) or (
            revision and revision.seen[0] and len(finished | revision.sector) == len(s.lines)
        ):
            break
    seconds = t + 1
    complete = len(finished) == len(s.lines)
    summary = dict(
        model=MODEL,
        site=site,
        date=date,
        profile=profile,
        policy=policy,
        link=link,
        limit_s=limit,
        wave_source="SWAN" if wave_file else "entrance-buoy pilot",
        radio_offset_db=radio_offset_db,
        complete=complete,
        completion_s=seconds if complete else None,
        restricted_s=seconds,
        passes_finished=len(finished),
        passes_total=len(s.lines),
        first_full_area_s=full_area_time,
        target_pixels=int(s.water.sum()),
        covered_pixels=int(np.count_nonzero(coverage)),
        repeat_observations=int(np.maximum(coverage - 1, 0).sum()),
        nominal_repeat_observations=int(np.maximum(planned - 1, 0).sum()),
        idle_boat_seconds=sum(b.wait for b in boats),
        order_app_bytes=orders.app_bytes,
        telemetry_app_bytes=telemetry_bytes,
        mac_bytes=mac_bytes,
        warnings=alarms,
        blackouts=outages,
    )
    if intervention:
        summary["intervention"] = intervention.name
        summary["tx_dbm"] = intervention.tx_dbm
        summary["tx_airtime_s"] = airtime_s
        summary["rf_output_j"] = airtime_s * 10 ** ((intervention.tx_dbm - 30) / 10)
    event("result", seconds, **summary)
    return summary


def check_output(root):
    results = Path(__file__).resolve().parents[1] / "results"
    if any(root.resolve().is_relative_to(results / p) for p in ("core", "extension", "posthoc")):
        raise ValueError("Choose a coastal lab directory outside the retained evidence")


def run_bundle(root, site, date, profile, policy, limit, link, wave_file=None, radio_offset_db=0.0,
               intervention=None, progress=None):
    check_output(root)
    root.mkdir(parents=True, exist_ok=True)
    name = datetime.now(timezone.utc).strftime("coastal-%Y%m%dT%H%M%SZ-")
    folder = Path(tempfile.mkdtemp(prefix=name, dir=root))
    wall0, cpu0 = time.perf_counter(), time.process_time()
    with gzip.open(folder / "events.jsonl.gz", "wt", encoding="utf-8") as stream:

        def record(kind, t, **kw):
            stream.write(
                json.dumps(dict(event=kind, t=t, **kw), separators=(",", ":"), allow_nan=False)
                + "\n"
            )

        result = simulate(
            site, date, profile, policy, limit, link, record, wave_file, radio_offset_db, intervention, progress
        )
    if wave_file:
        result["swan_sha256"] = sha256(Path(wave_file).read_bytes()).hexdigest()
    result["host"] = {
        "wall_s": time.perf_counter() - wall0,
        "process_cpu_s": time.process_time() - cpu0,
    }
    result["events_sha256"] = sha256((folder / "events.jsonl.gz").read_bytes()).hexdigest()
    result["code_sha256"] = {
        f.name: sha256(f.read_bytes()).hexdigest()
        for f in sorted(Path(__file__).parent.glob("coastal*.py"))
    }
    result["inputs_sha256"] = {
        f.name: sha256(f.read_bytes()).hexdigest() for f in sorted(DATA.iterdir()) if f.is_file()
    }
    (folder / "summary.json").write_text(json.dumps(result, indent=2) + "\n")
    return folder


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--list",
        action="store_true",
        help="list 924 evaluation configurations without running them",
    )
    parser.add_argument("--site", choices=SITES, default="the-narrows")
    parser.add_argument("--date", help="UTC window start; defaults to a separate June pilot")
    parser.add_argument("--policy", choices=POLICIES, default="S1")
    parser.add_argument("--radio", choices=PROFILES, default="2.4")
    parser.add_argument(
        "--link", choices=("model", "ideal", "outage", "reconnect"), default="model"
    )
    parser.add_argument("--limit", type=int, default=LIMIT)
    parser.add_argument(
        "--radio-offset-db",
        type=int,
        choices=(-2, 0, 2),
        default=0,
        help="Receiver sensitivity diagnostic",
    )
    parser.add_argument(
        "--waves", type=Path, help="Window-specific SWAN field from prepare_coastal_waves.py"
    )
    parser.add_argument(
        "--probe",
        action="store_true",
        help="Measure radio and both forecasts along fixed S1 routes",
    )
    parser.add_argument(
        "--output", type=Path, default=Path(__file__).resolve().parents[1] / "results" / "lab"
    )
    args = parser.parse_args()
    if args.list:
        for case in campaign():
            print(",".join(case))
        return
    date = args.date or dates()[0]
    if not args.waves:
        tag = datetime.fromisoformat(date.rstrip("Z")).strftime("%Y%m%dT%H%M%SZ")
        field = DATA / (tag + "-swan.npz")
        if field.exists():
            args.waves = field
        elif date != dates()[0]:
            parser.error("Supply the SWAN wave field for this evaluation date with --waves")
    folder = run_bundle(
        args.output,
        args.site,
        date,
        "independent" if args.policy == "S1" and not args.probe else args.radio,
        args.policy,
        args.limit,
        args.link,
        args.waves,
        args.radio_offset_db,
    )
    print(folder)
    print((folder / "summary.json").read_text())


if __name__ == "__main__":
    main()
