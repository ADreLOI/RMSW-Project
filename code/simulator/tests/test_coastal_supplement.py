import unittest
from types import SimpleNamespace

from usv_sim.coastal import simulate
from usv_sim.coastal_intervention import Intervention, Revision
from usv_sim.coastal_survey import DATA, dates


class SupplementalExperiments(unittest.TestCase):
    def test_controlled_loss_keeps_prelude_and_recovers_on_exact_tick(self):
        trial = Intervention("short", prelude=(-84., -90.), blackout_s=2)
        self.assertEqual([trial.received_signal(t,-50) for t in range(5)],
                         [-84., -90., -150., -150., -40.])

    def test_revision_requires_notice_and_protects_active_work(self):
        survey = SimpleNamespace(lines={1:((0,0),(2,0)),2:((0,8),(2,8)),3:((0,9),(2,9))})
        rev = Revision(survey)
        boat = SimpleNamespace(id=1, queue=[1,-3,2], active=3)
        events=[]
        log=lambda *args,**data: events.append(data)
        rev.notify(boat,12,log)
        rev.notify(boat,13,log)
        self.assertEqual(boat.queue,[1,2])
        self.assertEqual(boat.active,3)
        self.assertEqual(events,[dict(boat=1,removed=[-3])])

    def test_nominal_arm_matches_standard_model_and_counts_rf(self):
        args=("rainsford",dates()[0],"2.4","S4-T")
        field=DATA/"20260602T000000Z-swan.npz"
        baseline=simulate(*args,limit=60,wave_file=field)
        trial=simulate(*args,limit=60,wave_file=field,intervention=Intervention("power-18"))
        for key in baseline:
            self.assertEqual(baseline[key], trial[key])
        self.assertGreater(trial["tx_airtime_s"],0)
        self.assertAlmostEqual(trial["rf_output_j"],trial["tx_airtime_s"]*10**(-1.2))

    def test_revisions_inside_and_after_the_observation_window(self):
        for t in (10,65):
            events=[]
            def log(kind,tick,**data):
                if kind.startswith("revision"):
                    events.append((kind,tick,data))
            simulate("rainsford",dates()[0],"2.4","S3",60,link="ideal",log=log,
                     intervention=Intervention("beacon",revision_s=t))
            if t==10:
                self.assertEqual([e[2]["boat"] for e in events if e[0]=="revision_received"],[0,1])
                self.assertTrue(all(e[1]==10 for e in events))
            else:
                self.assertFalse(events)
