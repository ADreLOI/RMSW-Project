"""Offline electrical scenarios for the 924 coastal missions. Run from code/simulator."""

import argparse
import csv
import gzip
import hashlib
import json
import math
import re
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from statistics import mean, median

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from usv_sim.coastal_survey import CRUISE, Survey


@lru_cache(maxsize=2)
def geometry(site):
    return Survey(site)


def recovery_distance(survey, pos, boat):
    # A pass may terminate precisely on the boundary of its last wet cell.
    cells = [(r, c) for r in {math.ceil(pos[0]/survey.step-.50000001),
                                math.floor(pos[0]/survey.step+.50000001)}
             for c in {math.ceil(pos[1]/survey.step-.50000001),
                       math.floor(pos[1]/survey.step+.50000001)}
             if 0 <= r < survey.water.shape[0] and 0 <= c < survey.water.shape[1]
             and survey.water[r, c]]
    if not cells:
        raise ValueError(f"Outside the navigable grid: {pos}")
    home = survey.starts[boat]
    return min(sum(map(math.dist, route, route[1:]))
               for cell in cells for route in [(pos, survey.xy(cell),
                   *survey.path(cell, survey.cell(home)))])


def mission(marker):
    case = json.loads(marker.read_bytes())
    bundle = marker.parent / case["bundle"]
    summary = json.loads((bundle/"summary.json").read_bytes())
    key = {k:summary[k] for k in ("site", "date", "profile", "policy")}
    if list(key.values()) != case["case"]:
        raise ValueError(f"Unexpected case in {marker}")
    compressed = (bundle/"events.jsonl.gz").read_bytes()
    if hashlib.sha256(compressed).hexdigest() != summary["events_sha256"]:
        raise ValueError(f"Changed recording in {bundle}")
    data = gzip.decompress(compressed)
    last = data.rindex(b'{"event":"track"')
    track = json.loads(data[last:data.index(b'\n',last)])
    end = track["t"]
    if end != summary["restricted_s"]:
        raise ValueError("Missing terminal track")
    task_time = [0, 0]
    started = [None, None]
    for match in re.finditer(rb'^\{"event":"(?:start|finish)".*$',data,re.M):
        ev = json.loads(match[0])
        boat = ev["boat"]
        if ev["event"] == "start":
            if started[boat] is not None:
                raise ValueError("Overlapping tasks")
            started[boat] = ev["t"]
        else:
            task_time[boat] += ev["t"] - started[boat]
            started[boat] = None
    for boat, t in enumerate(started):
        if t is not None:
            task_time[boat] += end-t
    free = [end-t for t in task_time]
    idle = summary["idle_boat_seconds"]
    if not 0 <= idle <= sum(free) or (key["policy"] != "S5" and idle != sum(free)):
        raise ValueError("Task durations and waiting counters disagree")
    survey = geometry(key["site"])
    row = dict(**key, sonar_full=summary["first_full_area_s"] is not None,
               tasks_complete=summary["complete"], end_s=end, idle_fleet_s=idle,
               mac_bytes=summary["mac_bytes"], events_sha256=summary["events_sha256"],
               predictor_calls=(data.count(b'"a":true,"b":true') if key["policy"].startswith("S4") else 0))
    for i,pos in enumerate(track["positions"]):
        row[f"idle{i}_min_s"] = max(0, idle-free[1-i])
        row[f"idle{i}_max_s"] = min(idle,free[i])
        row[f"recovery{i}_m"] = recovery_distance(survey,pos,i)
    return row


# Equivalent cruise electrical load derived from VRX surge drag times speed,
# divided by an assumed combined drivetrain efficiency. Turning uses the same
# average load. Waiting power and return speed over ground are scenario inputs.
MECHANICAL_W = (100*CRUISE + 150*CRUISE**2)*CRUISE
SCENARIOS = {"low":(.80, 0, 5), "central":(.65, 250, 4), "high":(.50, 500, 3)}


def energy(row, name, access):
    efficiency, waiting_w, return_kn = SCENARIOS[name]
    motor_w = MECHANICAL_W/efficiency
    end = row["end_s"]
    speed = return_kn*1852/3600
    departures = [d/speed for d in access["approach_to_start_m"]]
    returns = [departures[i]+row[f"recovery{i}_m"]/speed for i in range(2)]
    transit = [departures[i]+returns[i] for i in range(2)]
    fleet_hours = (2*end+sum(transit))/3600
    idle = row["idle_fleet_s"]
    def motor(i, wait):
        return (motor_w*(end+transit[i]-wait)+waiting_w*wait)/3600
    motor_wh = (motor_w*(2*end+sum(transit)-idle)+waiting_w*idle)/3600
    item = dict(**row, scenario=name, motor_work_w=motor_w, motor_wait_w=waiting_w,
                return_speed_kn=return_kn, motor_fleet_wh=motor_wh,
                radio_ceiling_fleet_wh=7*fleet_hours, pi_scenario_fleet_wh=3.4*fleet_hours,
                nano_scenario_fleet_wh=10*fleet_hours)
    # Largest demand across two boats. Its minimum is at equal energy or a
    # feasible endpoint of the unknown S5 wait split. Its maximum is at an endpoint.
    lo, hi = row["idle0_min_s"], row["idle0_max_s"]
    balanced = (idle + motor_w*(transit[0]-transit[1])/(motor_w-waiting_w))/2
    def peak(wait0):
        return max(motor(0,wait0),motor(1,idle-wait0))
    peak_min = peak(min(hi,max(lo,balanced)))
    peak_max = max(peak(lo),peak(hi))
    for i, ret in enumerate(returns):
        hours = (end+transit[i])/3600
        item.update({f"return{i}_s":ret, f"outbound{i}_s":departures[i], f"motor{i}_min_wh":motor(i,row[f"idle{i}_max_s"]),
                     f"motor{i}_max_wh":motor(i,row[f"idle{i}_min_s"]),
                     f"radio{i}_ceiling_wh":7*hours, f"pi{i}_wh":3.4*hours, f"nano{i}_wh":10*hours,
                     f"radio{i}_pack_wh_at_ceiling_20pct":7*hours/.8,
                     f"pi{i}_pack_wh_20pct":3.4*hours/.8, f"nano{i}_pack_wh_20pct":10*hours/.8})
    for packs in (4,6):
        budget = .8*3500*packs
        item[f"margin{packs}_min_wh"] = budget-peak_max
        item[f"margin{packs}_max_wh"] = budget-peak_min
        item[f"budget{packs}"] = "within" if peak_max <= budget else "over" if peak_min > budget else "uncertain"
        item[f"physical_margin{packs}_min_wh"] = 3500*packs-peak_max
        item[f"physical_margin{packs}_max_wh"] = 3500*packs-peak_min
        for i in range(2):
            return_wh=motor_w*returns[i]/3600
            item[f"before_return{i}_{packs}pack_margin_min_wh"] = budget-item[f"motor{i}_max_wh"]+return_wh
            item[f"before_return{i}_{packs}pack_margin_max_wh"] = budget-item[f"motor{i}_min_wh"]+return_wh
        # Set aside 20% before the return and verify that the port can be reached.
        # Both tests must hold for both boats with the same feasible wait split.
        capacity=3500*packs
        needed_wait=[]
        for i in range(2):
            survey_excess=motor(i,0)-motor_w*returns[i]/3600-budget
            arrival_excess=motor(i,0)-capacity
            needed_wait.append(3600*max(survey_excess,arrival_excess)/(motor_w-waiting_w))
        right=idle-needed_wait[1]
        item[f"return_budget{packs}"] = (
            "within" if needed_wait[0]<=lo and hi<=right else
            "over" if max(lo,needed_wait[0])>min(hi,right) else "uncertain")
    for board,w in (("pi",3.4),("nano",10)):
        item[f"sum_{board}_wh"] = motor_wh+(7+w)*fleet_hours
    return item


def write(path, rows):
    with path.open("w",newline="",encoding="utf-8") as file:
        writer = csv.DictWriter(file,fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def paired(rows):
    lookup = {(r["scenario"],r["site"],r["date"],r["profile"],r["policy"]):r for r in rows}
    groups = defaultdict(list)
    for r in rows:
        for profile in (("2.4","5") if r["policy"]=="S1" else (r["profile"],)):
            ref = lookup[r["scenario"],r["site"],r["date"],profile,"S2"]
            groups[r["scenario"],r["site"],profile,r["policy"]].append((r,ref))
    out = []
    for (scenario,site,profile,policy),pairs in sorted(groups.items()):
        common = [(r,b) for r,b in pairs if r["sonar_full"] and b["sonar_full"]]
        item = dict(scenario=scenario,site=site,profile=profile,policy=policy,days=len(pairs),
                    sonar_full=sum(r["sonar_full"] for r,_ in pairs), paired_full=len(common))
        for packs in (4,6):
            for status in ("within","over","uncertain"):
                item[f"full_{packs}_{status}"] = sum(r["sonar_full"] and r[f"budget{packs}"]==status for r,_ in pairs)
                item[f"full_return_{packs}_{status}"] = sum(
                    r["sonar_full"] and r[f"return_budget{packs}"]==status for r,_ in pairs)
        for metric in ("motor_fleet_wh","radio_ceiling_fleet_wh","pi_scenario_fleet_wh",
                       "nano_scenario_fleet_wh","sum_pi_wh","sum_nano_wh"):
            item[f"paired_mean_diff_{metric}"] = mean(r[metric]-b[metric] for r,b in common) if common else ""
        outcomes = [r["margin4_min_wh"] for r,b in pairs if r["sonar_full"]]
        item["median_lower_margin4_success_wh"] = median(outcomes) if outcomes else ""
        out.append(item)
    return out


def radio_comparison(path):
    rows = json.loads(path.read_bytes())
    if len(rows)!=2352:
        raise ValueError("Expected complete follow-up")
    groups=defaultdict(list)
    for r in rows:
        if r["condition"].startswith("power-"):
            groups[r["site"],r["tx_dbm"],r["policy"]].append(r)
    out=[]
    for (site,db,policy),group in sorted(groups.items()):
        by_date={r["date"]:r for r in groups[site,db,"S2"]}
        if len(by_date)!=42 or {r["date"] for r in group}!=by_date.keys() or len(group)!=42:
            raise ValueError("Unpaired radio cases")
        out.append(dict(site=site,tx_dbm=db,policy=policy,days=len(group),
                        sonar_full=sum(r["full_s"] is not None for r in group),
                        survey_mean_min=mean(r["end_s"]/60 for r in group),
                        fleet_mean_tx_s=mean(r["tx_airtime_s"] for r in group),
                        fleet_mean_rf_j=mean(r["rf_output_j"] for r in group),
                        fleet_mean_mac_kb=mean(r["bytes_mac"]/1000 for r in group),
                        paired_mean_rf_diff_j=mean(r["rf_output_j"]-by_date[r["date"]]["rf_output_j"] for r in group)))
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("campaign",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--access",type=Path,required=True)
    parser.add_argument("--followup",type=Path,required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    markers = sorted(args.campaign.glob("case-*.json"))
    if len(markers)!=924:
        raise ValueError("Expected 924 completed case markers")
    with ThreadPoolExecutor(max_workers=4) as pool:
        cases = list(pool.map(mission,markers))
    if len({(r["site"],r["date"],r["profile"],r["policy"]) for r in cases})!=924:
        raise ValueError("Duplicate case")
    cases.sort(key=lambda r:(r["site"],r["date"],r["profile"],r["policy"]))
    access=json.loads(args.access.read_text(encoding="utf-8-sig"))
    rows = [energy(r,s,access[r["site"]]) for r in cases for s in SCENARIOS]
    write(args.output/"mission_energy.csv",rows)
    write(args.output/"paired_energy.csv",paired(rows))
    write(args.output/"radio_energy.csv",radio_comparison(args.followup))


if __name__ == "__main__":
    main()
