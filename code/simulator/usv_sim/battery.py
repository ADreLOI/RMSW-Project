"""Post-process verified coastal missions with a two-state electrical load model.

Run python -m usv_sim.battery --help for the assumptions and CSV interface.
"""

import argparse
import csv
import json
import math
import sys
from pathlib import Path


# Nominal energy per pack in the current Ocean Power Technologies WAM-V 16 specification.
PACK_WH = 3500


def battery_budget(end_s, fleet_idle_s, *, packs, available_fraction, working_w, waiting_w):
    """Energy to job end. Bounds follow from knowing only the two boats' total wait."""
    values = (end_s, fleet_idle_s, available_fraction, working_w, waiting_w)
    if not all(math.isfinite(value) for value in values):
        raise ValueError("Mission duration, available fraction and loads must be finite")
    if end_s <= 0 or not 0 <= fleet_idle_s <= 2 * end_s:
        raise ValueError("Invalid elapsed time or fleet idle time")
    if packs not in (4, 6) or not 0 < available_fraction <= 1:
        raise ValueError("Choose 4 or 6 packs and a usable initial fraction in (0, 1]")
    if min(working_w, waiting_w) < 0:
        raise ValueError("Electrical loads must be nonnegative")

    capacity = packs * PACK_WH * available_fraction

    def demand(idle):
        return (working_w * (end_s - idle) + waiting_w * idle) / 3600

    # One boat can wait at most end_s. Equal waiting minimises the larger load.
    balanced = demand(fleet_idle_s / 2)
    extreme = max(demand(max(0, fleet_idle_s - end_s)), demand(min(end_s, fleet_idle_s)))
    if extreme <= capacity:
        status = "both_within_budget"
    elif balanced > capacity:
        status = "at_least_one_exceeds_budget"
    else:
        status = "depends_on_idle_split"
    return {
        "available_wh_per_boat": capacity,
        "fleet_demand_wh": 2 * balanced,
        "higher_demand_boat_wh_lower": balanced,
        "higher_demand_boat_wh_upper": extreme,
        "budget_status": status,
    }


def main():
    parser = argparse.ArgumentParser(description=(
        "Estimate fleet electrical demand from an archived coastal report. Both vessels have "
        "identical packs and specified whole-vessel DC loads. The model covers launch of the "
        "simulated survey through job end, including waiting, transfers and turns."
    ))
    parser.add_argument("report", type=Path, help="Primary coastal report.json")
    parser.add_argument("--packs", type=int, choices=(4, 6), required=True, help="Packs per boat")
    parser.add_argument("--available-fraction", type=float, required=True,
                        help="Initial usable share of nominal pack capacity, after reserve")
    parser.add_argument("--working-w", type=float, required=True,
                        help="Mean total electrical watts per boat during movement and manoeuvres")
    parser.add_argument("--waiting-w", type=float, required=True,
                        help="Mean total electrical watts per waiting boat, including station keeping")
    args = parser.parse_args()
    rows = json.loads(args.report.read_text(encoding="utf-8"))["rows"]
    writer = None
    for row in rows:
        assumptions = dict(packs=args.packs, available_fraction=args.available_fraction,
                           working_w=args.working_w, waiting_w=args.waiting_w)
        try:
            budget = battery_budget(row["end"], round(60 * row["idle"], 6), **assumptions)
        except ValueError as exc:
            parser.error(str(exc))
        record = {key: row[key] for key in ("site", "date", "profile", "policy")}
        record.update(assumptions)
        record.update(budget)
        if writer is None:
            writer = csv.DictWriter(sys.stdout, fieldnames=record)
            writer.writeheader()
        writer.writerow(record)


if __name__ == "__main__":
    main()
