import math
import tempfile
import unittest
from pathlib import Path

import numpy as np
from usv_sim.coastal import campaign, dates, forecast, run_bundle, simulate
from usv_sim.coastal_radio import (
    SEA_FIT,
    Orders,
    order_packet,
    probability,
    response_packet,
    signal,
)
from usv_sim.coastal_survey import DATA, SITES, Environment, Survey
from usv_sim.coastal_verify import score_warnings, verify


class CoastalTests(unittest.TestCase):
    def test_packed_field_covers_each_survey_at_each_snapshot(self):
        with np.load(DATA / "20260602T000000Z-swan.npz") as field:
            waves = field["fields"]
            wet = (
                np.isfinite(waves).all(axis=1)
                & (waves[:, 0] >= 0)
                & (waves[:, 1] > 0)
                & (waves[:, 2] >= 0)
            )
            for site in SITES:
                s = Survey(site)
                rr, cc = np.nonzero(s.water)
                y = np.rint(
                    (s.top - s.step / 2 - rr * s.step - field["south"]) / field["step"]
                ).astype(int)
                x = np.rint(
                    (s.left + s.step / 2 + cc * s.step - field["west"]) / field["step"]
                ).astype(int)
                for a, b in zip(wet, wet[1:]):
                    nearby = np.logical_or.reduce(
                        [(a & b)[y + dy, x + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
                    )
                    self.assertTrue(nearby.all(), site)

    def test_open_sea_field_fit_applied_to_received_power(self):
        s = Survey("the-narrows")
        for band in ("2.4", "5"):
            self.assertGreater(SEA_FIT[band]["check_samples"], 500)
            self.assertLess(SEA_FIT[band]["check_mae_db"], 2)
            power = signal(band, s, (60, 40), (60, 140), 100)
            self.assertTrue(-77 < power < -55)

    def test_fill_uses_contact_bandwidth(self):
        counts = {}
        for policy in ("S2", "S3"):
            result = simulate("rainsford", dates()[0], "2.4", policy, 1, "ideal")
            counts[policy] = result["order_app_bytes"]
        self.assertGreater(counts["S3"], 10 * counts["S2"])

    def test_warning_scores_one_hit_per_outage(self):
        stats = score_warnings([1, 5, 6, 40], [[9, 14], [25, 32]], [(6.1, 7.3)])
        self.assertEqual((stats["hits"], stats["misses"], stats["false_alarms"]), (1, 1, 3))
        self.assertEqual(stats["hits_with_confirmed_reserve"], 1)

    def test_matched_campaign(self):
        cases = list(campaign())
        self.assertEqual(len(set(cases)), 924)
        self.assertEqual(len({t for _, t, _, _ in cases}), 42)
        self.assertNotIn(dates()[0], {t for _, t, _, _ in cases})
        for day in dates()[1:]:
            self.assertEqual(sum(case[1] == day for case in cases), 22)
            for site in SITES:
                Environment(site, day)

    def test_complete_plan_and_navigable_connectors(self):
        for site, count in zip(SITES, (185, 243)):
            survey = Survey(site)
            plan = survey.partition()
            ids = [abs(t) for route in plan for t in route]
            self.assertEqual(sorted(ids), list(range(1, count + 1)))
            for boat, route in enumerate(plan):
                src = survey.cell(survey.starts[boat])
                for task in route:
                    target = survey.cell(survey.apron(task))
                    points = [survey.xy(src), *survey.path(src, target)]
                    for a, b in zip(points, points[1:]):
                        y, x = survey.cell(a)
                        r, c = survey.cell(b)
                        self.assertTrue(
                            survey.water[min(y, r) : max(y, r) + 1, min(x, c) : max(x, c) + 1].all()
                        )
                    src = survey.cell(survey.apron(-task))

    def test_order_and_lost_confirmation(self):
        self.assertEqual(len(order_packet(77, 1, -2)), 23)
        self.assertEqual(len(response_packet(1)), 8)
        o = Orders(77, 1)
        accepted = []
        o.reserve(-2, 0)
        self.assertFalse(
            o.attempt(0, lambda kind, size: kind == "order", accepted.append, lambda *a, **kw: None)
        )
        self.assertFalse(o.attempt(1, lambda *a: True, accepted.append, lambda *a, **kw: None))
        self.assertTrue(o.attempt(3, lambda *a: True, accepted.append, lambda *a, **kw: None))
        self.assertEqual(accepted, [-2])
        self.assertEqual(o.app_bytes, 62)

    def test_exhausted_retries_reconcile_same_reservation(self):
        o = Orders(1, 2)
        o.reserve(3, 0)
        for i in range(5):
            o.attempt(o.pending.due, lambda *args: False, self.fail, lambda *args, **kw: None)
        self.assertTrue(math.isinf(o.pending.due))
        o.reconcile(200, 0)
        self.assertEqual((o.pending.task, o.pending.seq, o.pending.due), (3, 1, 200))

    def test_packet_size_and_sensitivity(self):
        self.assertAlmostEqual(probability(-93, 32), 0.9)
        self.assertLess(probability(-93, 87), probability(-93, 32))
        self.assertEqual(probability(-150, 87), 0.0)

    def test_persistence_needs_only_present_observation(self):
        survey = Survey("rainsford")
        obs = (3, survey.starts, -96.0, 0.0)
        self.assertTrue(forecast("S4-P", "2.4", survey, None, obs))

    def test_fixed_plan_independent_of_radio(self):
        a = simulate("rainsford", dates()[0], "independent", "S1", 180, "ideal")
        b = simulate("rainsford", dates()[0], "5", "S1", 180, "outage")
        for key in ("covered_pixels", "passes_finished", "idle_boat_seconds"):
            self.assertEqual(a[key], b[key])

    def test_reactive_resumes_after_blackout(self):
        events = []
        result = simulate(
            "rainsford",
            dates()[0],
            "5",
            "S2",
            900,
            "reconnect",
            lambda kind, t, **kw: events.append((kind, t, kw)),
        )
        self.assertEqual(result["blackouts"], [[5, 120]])
        self.assertTrue(
            any(kind == "order" and kw["confirmed"] and t >= 120 for kind, t, kw in events)
        )

    def test_six_policies_and_blackouts(self):
        for p in ("S1", "S2", "S3", "S4-P", "S4-T", "S5"):
            with self.subTest(policy=p), tempfile.TemporaryDirectory() as d:
                path = run_bundle(Path(d), "rainsford", dates()[0], "5", p, 900, "outage")
                metrics = verify(path)
                self.assertEqual(metrics["blackouts"], [[5, None]])
                self.assertGreater(metrics["covered_pixels"], 0)

    def test_swan_window_spatial_field(self):
        s = Survey("rainsford")
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory) / "swan.npz"
            grid = np.ones((24, 3, 3, 3))
            grid[:, 0] = 0.4
            grid[:, 1] = 5
            grid[:, 2] = 350
            grid[1, 2] = 10
            xy = s.starts[0]
            np.savez(
                p,
                west=s.left + s.step / 2 + xy[1] - 50,
                south=s.top - s.step / 2 - xy[0] - 50,
                date=dates()[0],
                fields=grid,
                step=50,
            )
            env = Environment("rainsford", dates()[0], p)
            h, period, direction = env.wave(s, xy, 600)
            self.assertAlmostEqual(h, 0.4)
            self.assertEqual(period, 5)
            self.assertAlmostEqual(math.sin(direction), 0.0, places=6)
            with self.assertRaises(ValueError):
                Environment("rainsford", dates()[1], p)


if __name__ == "__main__":
    unittest.main()
