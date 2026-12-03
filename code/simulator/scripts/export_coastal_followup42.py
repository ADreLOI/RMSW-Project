"""Export the verified 42-date follow-up and descriptive paired contrasts."""

import argparse
import csv
import json
from itertools import product
from pathlib import Path
from statistics import mean, median

from run_coastal_followup42 import POLICIES
from run_coastal_supplement import save


def write_table(dest, records):
    tmp = dest.with_suffix(".tmp")
    with tmp.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(records[0]))
        writer.writeheader()
        writer.writerows(records)
    tmp.replace(dest)


def restricted(row, field):
    return row[field] if row[field] is not None else row["limit_s"]


def export(source, output):
    design = json.loads((source / "design.json").read_text())
    rows = json.loads((source / "followup.json").read_text())
    sites = list(design["natural_and_blackout"])
    days = design["days"]
    conditions = ("power-18", "power-15", "power-12", "short", "long", "beacon", "instant")
    key = { (r["site"], r["date"], r["policy"], r["condition"]): r for r in rows }
    if len(rows) != 2352 or set(key) != set(product(sites, days, POLICIES, conditions)):
        raise ValueError("Incomplete or duplicated design")
    contrasts = []
    for site, policy, control, condition in product(sites, POLICIES, ("S2", "S3"), conditions):
        if policy == control:
            continue
        field = "required_end_s" if condition in ("instant", "beacon") else "full_s"
        pairs = [(key[site,d,policy,condition], key[site,d,control,condition]) for d in days]
        deltas = []
        for a,b in pairs:
            deltas.append(restricted(a, field) - restricted(b, field))
        contrasts.append(dict(site=site, policy=policy, control=control, condition=condition,
                              endpoint=field, dates=len(pairs),
                              completed_policy=sum(a[field] is not None for a,b in pairs),
                              completed_control=sum(b[field] is not None for a,b in pairs),
                              mean_paired_restricted_difference_min=mean(deltas)/60))
    duration_effects = []
    revision_effects = []
    for site, policy in product(sites, POLICIES):
        def extra_seconds(day, strategy):
            return (restricted(key[site,day,strategy,"long"], "full_s")
                    - restricted(key[site,day,strategy,"short"], "full_s"))

        extra = [extra_seconds(day, policy) for day in days]
        relative = [value - extra_seconds(day, "S2") for value, day in zip(extra, days)]
        duration_effects.append(dict(site=site, policy=policy, paired_dates=len(days),
                                     mean_long_minus_short_s=mean(extra),
                                     median_long_minus_short_s=median(extra),
                                     mean_duration_effect_relative_to_S2_s=mean(relative),
                                     days_long_slower=sum(value > 0 for value in extra),
                                     days_long_faster=sum(value < 0 for value in extra)))
        beacon = [key[site,day,policy,"beacon"] for day in days]
        instant = [key[site,day,policy,"instant"] for day in days]
        delays = [r["peer_s"] - r["revision_s"] for r in beacon if r["peer_s"] is not None]
        revision_effects.append(dict(site=site, policy=policy, dates=len(days),
                                     days_revision_issued=sum(r["revision_s"] is not None for r in beacon),
                                     days_with_unfinished_retired_work=sum(bool(r["unfinished_retired"]) for r in beacon),
                                     days_peer_notified=len(delays),
                                     median_delay_among_notified_s=median(delays) if delays else None,
                                     stale_starts_beacon=sum(r["stale_starts"] for r in beacon),
                                     stale_starts_instant=sum(r["stale_starts"] for r in instant),
                                     mean_restricted_beacon_minus_instant_s=mean(
                                         restricted(a, "required_end_s") - restricted(b, "required_end_s")
                                         for a,b in zip(beacon, instant))))
    output.mkdir(exist_ok=True, parents=True)
    save(output/"design.json", design)
    save(output/"followup.json", rows)
    write_table(output/"paired-contrasts.csv", contrasts)
    write_table(output/"blackout-duration.csv", duration_effects)
    write_table(output/"plan-revision.csv", revision_effects)
    print(f"Exported {len(rows)} missions and {len(contrasts)} paired comparisons to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    export(args.source, args.output)
