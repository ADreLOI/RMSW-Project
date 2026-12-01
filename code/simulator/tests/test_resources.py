"""Post-hoc memory/energy projection: re-executes frozen runs exactly, never writes to the core."""
import json
import unittest
from pathlib import Path

from usv_sim import model, resources
from usv_sim.model import Config

CORE = Path(__file__).resolve().parents[1] / "results" / "core"


class ResourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runs = json.loads((CORE / "runs.json").read_text(encoding="utf-8"))
        cls.freeze = json.loads((CORE / "frozen-design.json").read_text(encoding="utf-8"))
        cls.c = Config(**cls.freeze["config"])

    def sample(self, policy, complete):
        return next(r for r in self.runs if r["policy"] == policy and r["complete"] == complete)

    def execute(self, frozen):
        return resources._execute((self.freeze["config"], self.freeze["margins"], frozen["seed"],
                                   frozen["fade_length"], frozen["slowdown"], frozen["policy"]))

    def test_reexecution_matches_frozen_record_and_restores_log(self):
        for policy, complete in (("S3", True), ("S4-T", True), ("S2", False), ("S1", True)):
            frozen = self.sample(policy, complete)
            derived = self.execute(frozen)
            for key in resources.CHECKED:
                self.assertEqual(derived["result"][key], frozen[key], (policy, key))
        self.assertIs(model.Log.__name__, "Log")

    def test_queue_occupancy_respects_capacities(self):
        for policy, cap in (("S2", self.c.short_queue), ("S3", self.c.long_queue),
                            ("S4-T", self.c.long_queue), ("S4-P", self.c.long_queue)):
            derived = self.execute(self.sample(policy, policy != "S2"))
            self.assertLessEqual(derived["queue_max_cells"], cap)
            self.assertLessEqual(derived["queue_mean_cells"], derived["queue_max_cells"])
            self.assertLessEqual(derived["peak_batch_bytes"], self.c.max_bytes)
            self.assertLessEqual(derived["peak_datagram_bytes"], derived["peak_batch_bytes"])

    def test_energy_bounds(self):
        p_tx, p_rx = resources.power_w()
        self.assertAlmostEqual(p_tx, 1.26)
        self.assertAlmostEqual(p_rx, 0.54)
        row = {"policy": "S3", "attempted_bytes": 25_000, "stop_s": 1000}
        e = resources.energy(row, self.c)
        self.assertAlmostEqual(e["airtime_s"], 1.0)
        self.assertAlmostEqual(e["energy_airtime_j"], 1.8)
        self.assertAlmostEqual(e["energy_listening_j"], 2 * 0.54 * 1000 + 0.72)
        self.assertAlmostEqual(e["guard_j_per_ms"], 2 * 0.54 * 1e-3 * 100)
        self.assertLess(e["energy_airtime_j"], e["energy_listening_j"])
        silent = resources.energy({"policy": "S1", "attempted_bytes": 0, "stop_s": 1280}, self.c)
        self.assertEqual(silent["energy_listening_j"], 0.0)

    def test_refuses_to_write_into_core(self):
        with self.assertRaises(SystemExit):
            resources.main(["--output", str(CORE / "x"), "--no-figures"])


if __name__ == "__main__":
    unittest.main()
