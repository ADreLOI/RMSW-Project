"""Failure gates and diagnostic retention when CI runs tests separately."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from usv_sim.workflow import pipeline


class PipelineGatesTests(unittest.TestCase):
    def test_default_test_failure_blocks_simulation_and_retains_diagnostics(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory)
            with patch("usv_sim.workflow.provenance"), \
                 patch("usv_sim.workflow.subprocess.run", return_value=subprocess.CompletedProcess([], 1)), \
                 patch("usv_sim.workflow.run_bundle") as simulate:
                with self.assertRaisesRegex(RuntimeError, "tests failed"):
                    pipeline(destination)
            simulate.assert_not_called()
            with zipfile.ZipFile(destination / "evidence.zip") as archive:
                record = json.loads(archive.read("pipeline.json"))
                self.assertEqual(record["status"], "failed")
                self.assertEqual(record["steps"][0]["status"], "failed")
                self.assertIn("tests.log", archive.namelist())

    def test_delegated_tests_do_not_hide_simulation_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory)
            with patch("usv_sim.workflow.provenance"), \
                 patch("usv_sim.workflow.subprocess.run") as command, \
                 patch("usv_sim.workflow.run_bundle", side_effect=ValueError("invalid trace")):
                with self.assertRaisesRegex(ValueError, "invalid trace"):
                    pipeline(destination, run_tests=False)
            command.assert_not_called()
            with zipfile.ZipFile(destination / "evidence.zip") as archive:
                record = json.loads(archive.read("pipeline.json"))
                self.assertEqual(record["status"], "failed")
                self.assertEqual(record["steps"][0]["status"], "skipped")
                self.assertNotIn("tests.log", archive.namelist())


if __name__ == "__main__":
    unittest.main()
