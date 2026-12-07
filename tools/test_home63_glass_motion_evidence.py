"""Refuse stale/5Hz draw claims, unrelated screenshots and privacy regressions."""
import copy
import hashlib
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("motion63", Path(__file__).with_name("home63-glass-motion-evidence.py"))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


def fixture():
    files, cases = {}, []
    for theme in ("light", "dark"):
        start, end = 1_000_000_000, 5_200_000_000
        samples = [{"sequence": i + 1, "sampledAtNanos": start + 20_000_000 + i * 40_000_000,
                    "readyAtNanos": start + 25_000_000 + i * 40_000_000,
                    "drawnAtNanos": start + 30_000_000 + i * 40_000_000,
                    "pixels": 1000, "signature": i % 32} for i in range(104)]
        capture = {"width": 120, "height": 240, "glassBounds": [10, 180, 110, 210]}
        for extension, data in (("png", ("synthetic-native-unit-test-" + theme).encode()),
                                ("xml", b'<hierarchy><node resource-id="home_glass_backdrop" bounds="[10,180][110,210]"/></hierarchy>')):
            name = "home63-motion-" + theme + "." + extension
            files[name] = data
            capture[extension] = {"file": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        cases.append({"theme": theme, "passed": True, "startedAtNanos": start, "endedAtNanos": end,
                      "samples": samples, "p90DrawIntervalMs": 40.0, "p90SampleAgeMs": 10.0,
                      "sourceBefore": {"frame": 10, "scroll": 0, "pageTimeMs": 100, "receivedAtNanos": start},
                      "sourceAfter": {"frame": 200, "scroll": 600, "pageTimeMs": 4300, "receivedAtNanos": end},
                      "capture": capture})
    proof = {"schema": "mouse-home63-glass-motion/v1", "fixture": True, "physicalPhoneVerified": False,
             "passed": True, "cases": cases,
             "guards": [{"guard": name, "before": 400, "after": 400, "elapsedMs": 650}
                        for name in ("overview", "secure", "private")]}
    image = {"width": 120, "height": 240, "data": bytes([200, 50, 80, 255]) * 120 * 240}
    return proof, files, image


class MotionEvidence(unittest.TestCase):
    def verify(self, proof, files, image):
        return reader.verify_motion(proof, files.__getitem__, lambda raw: image)

    def test_complete_scoped_samples_and_original_capture_bindings(self):
        p, files, image = fixture()
        result = self.verify(p, files, image)
        self.assertTrue(result["passed"])
        self.assertEqual(4, len(result["captures"]))

    def test_retired_five_hz_samples_are_rejected(self):
        p, files, image = fixture()
        p["cases"][0]["samples"] = p["cases"][0]["samples"][::6]
        with self.assertRaises(ValueError):
            self.verify(p, files, image)

    def test_long_copy_age_cannot_be_hidden_by_fast_draws(self):
        p, files, image = fixture()
        for row in p["cases"][0]["samples"]:
            row["sampledAtNanos"] -= 150_000_000
        with self.assertRaises(ValueError):
            self.verify(p, files, image)

    def test_repeated_content_is_not_motion(self):
        p, files, image = fixture()
        for row in p["cases"][0]["samples"]:
            row["signature"] = 1
        with self.assertRaises(ValueError):
            self.verify(p, files, image)

    def test_reported_percentile_cannot_replace_raw_timestamps(self):
        p, files, image = fixture()
        p["cases"][0]["p90DrawIntervalMs"] = 16
        with self.assertRaises(ValueError):
            self.verify(p, files, image)

    def test_stale_page_telemetry_and_unmoved_page_are_rejected(self):
        for mutation in (lambda d: d.update(scroll=0), lambda d: d.update(frame=10),
                         lambda d: d.update(receivedAtNanos=999)):
            p, files, image = fixture()
            mutation(p["cases"][0]["sourceAfter"])
            with self.assertRaises(ValueError):
                self.verify(p, files, image)

    def test_out_of_order_or_overlapping_copy_work_is_rejected(self):
        p, files, image = fixture()
        p["cases"][0]["samples"][10]["sampledAtNanos"] = p["cases"][0]["samples"][9]["sampledAtNanos"]
        with self.assertRaises(ValueError):
            self.verify(p, files, image)

    def test_wrong_capture_bytes_or_geometry_are_rejected(self):
        for mutation in (lambda p: p["cases"][0]["capture"]["png"].update(sha256="0" * 64),
                         lambda p: p["cases"][0]["capture"].update(glassBounds=[10, 10, 110, 40])):
            p, files, image = fixture()
            mutation(p)
            with self.assertRaises(ValueError):
                self.verify(p, files, image)

    def test_opaque_placeholder_is_not_real_glass(self):
        p, files, image = fixture()
        image["data"] = bytes([80, 80, 80, 255]) * 120 * 240
        with self.assertRaises(ValueError):
            self.verify(p, files, image)

    def test_capture_during_hidden_secure_or_private_is_rejected(self):
        for index in range(3):
            p, files, image = fixture()
            p["guards"][index]["after"] += 1
            with self.assertRaises(ValueError):
                self.verify(p, files, image)

    def test_failed_or_unscoped_proof_is_not_a_pass(self):
        for key, value in (("passed", False), ("physicalPhoneVerified", True), ("fixture", False)):
            p, files, image = fixture()
            p[key] = value
            with self.assertRaises(ValueError):
                self.verify(p, files, image)


if __name__ == "__main__":
    unittest.main()
