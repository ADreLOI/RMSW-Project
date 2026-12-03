import unittest

from usv_sim.battery import battery_budget


class BatteryBudgetTests(unittest.TestCase):
    def test_bounds_cover_every_possible_idle_split_including_high_station_keeping(self):
        for working, waiting in [(1000, 100), (100, 1000), (500, 500)]:
            for fleet_idle in (0, 40, 100, 150, 200):
                result = battery_budget(100, fleet_idle, packs=4, available_fraction=1,
                                        working_w=working, waiting_w=waiting)
                highest = []
                for first in range(max(0, fleet_idle - 100), min(100, fleet_idle) + 1):
                    loads = [(working * (100 - t) + waiting * t) / 3600
                             for t in (first, fleet_idle - first)]
                    self.assertAlmostEqual(sum(loads), result["fleet_demand_wh"])
                    highest.append(max(loads))
                self.assertAlmostEqual(min(highest), result["higher_demand_boat_wh_lower"])
                self.assertAlmostEqual(max(highest), result["higher_demand_boat_wh_upper"])

    def test_independent_batteries(self):
        for load, status in [(1400, "both_within_budget"), (2000, "depends_on_idle_split"),
                             (3000, "at_least_one_exceeds_budget")]:
            result = battery_budget(3600, 3600, packs=4, available_fraction=.1,
                                    working_w=load, waiting_w=0)
            self.assertEqual(result["budget_status"], status)
        with self.assertRaises(ValueError):
            battery_budget(3600, 7201, packs=6, available_fraction=1, working_w=0, waiting_w=0)
