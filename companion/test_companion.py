"""python3 -m unittest -v   (no robot, camera or extra packages needed)"""

import json
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

from affect import AffectTracker, tension
from robot import GestureRunner
from server import Companion, allowed, make_handler

RELAXED = {"mouthSmileLeft": 0.1, "mouthSmileRight": 0.1, "browDownLeft": 0.05, "browDownRight": 0.05}
TENSE = {"browDownLeft": 0.8, "browDownRight": 0.8, "noseSneerLeft": 0.5, "noseSneerRight": 0.5,
         "mouthPressLeft": 0.6, "mouthPressRight": 0.6}


def feed(tracker, start, seconds, blend, fps=8):
    t = start
    for _ in range(int(seconds * fps)):
        tracker.update(t, blend)
        t += 1 / fps
    return t


class TensionTest(unittest.TestCase):
    def test_range(self):
        self.assertEqual(tension({}), 0.0)
        self.assertLess(tension(RELAXED), 0.05)
        self.assertGreater(tension(TENSE), 0.3)
        self.assertLessEqual(tension({k: 1.0 for k in TENSE}), 1.0)

    def test_one_part_of_the_face_is_enough(self):
        # A frown on its own, with nothing else moving, must get past "tense"
        self.assertGreater(tension({"browDownLeft": 0.4, "browDownRight": 0.4}), AffectTracker().enter)

    def test_disgust_counts(self):
        self.assertGreater(tension({"noseSneerLeft": 0.4, "noseSneerRight": 0.4}), AffectTracker().enter)
        self.assertGreater(tension({"mouthUpperUpLeft": 0.5, "mouthUpperUpRight": 0.5}), AffectTracker().enter)

    def test_a_smile_eases_it(self):
        self.assertLess(tension({**TENSE, "mouthSmileLeft": 1, "mouthSmileRight": 1}), tension(TENSE))


class TrackerTest(unittest.TestCase):
    def test_unknown_until_calibrated(self):
        tr = AffectTracker()
        t = feed(tr, 0, 5, RELAXED)
        self.assertEqual(tr.state(t)["state"], "unknown")
        t = feed(tr, t, 6, RELAXED)
        self.assertEqual(tr.state(t)["state"], "calm")

    def test_tense_only_when_it_lasts_then_calm_again(self):
        tr = AffectTracker()
        t = feed(tr, 0, 11, RELAXED)
        t = feed(tr, t, 0.5, TENSE)              # a passing frown
        self.assertEqual(tr.state(t)["state"], "calm")
        t = feed(tr, t, 6, TENSE)                # a lasting one
        self.assertEqual(tr.state(t)["state"], "tense")
        t = feed(tr, t, 1, RELAXED)              # doesn't flip straight back
        self.assertEqual(tr.state(t)["state"], "tense")
        t = feed(tr, t, 10, RELAXED)
        self.assertEqual(tr.state(t)["state"], "calm")

    def test_measured_against_your_own_resting_face(self):
        # Someone whose resting face reads as a slight frown isn't "tense" for it
        tr = AffectTracker()
        stern = {"browDownLeft": 0.5, "browDownRight": 0.5, "mouthPressLeft": 0.4, "mouthPressRight": 0.4}
        t = feed(tr, 0, 30, stern)
        self.assertEqual(tr.state(t)["state"], "calm")

    def test_no_face_means_unknown(self):
        tr = AffectTracker()
        t = feed(tr, 0, 11, RELAXED)
        t = feed(tr, t, 6, None)
        self.assertEqual(tr.state(t), {"state": "unknown", "confidence": 0.0, "calibrated": True})


class FakeRobot:
    name = "fake"

    def __init__(self):
        self.done = []
        self.event = threading.Event()

    def gesture(self, kind):
        self.done.append(kind)
        self.event.set()

    def close(self):
        pass


class RunnerTest(unittest.TestCase):
    def test_drops_unknown_and_too_soon(self):
        now = [0.0]
        robot = FakeRobot()
        r = GestureRunner(robot, min_gap_s=1.5, clock=lambda: now[0])
        self.assertFalse(r.submit("dance"))
        self.assertTrue(r.submit("flag-red"))
        robot.event.wait(1)
        self.assertFalse(r.submit("accepted"))   # too soon
        while r._busy:                           # let the first gesture finish
            time.sleep(0.01)
        now[0] = 2.0
        self.assertTrue(r.submit("accepted"))
        robot.event.clear()
        robot.event.wait(1)
        self.assertEqual(robot.done[0], "flag-red")


class AllowedTest(unittest.TestCase):
    def test_only_the_extension(self):
        self.assertTrue(allowed("chrome-extension://abc", "1", None))
        self.assertTrue(allowed(None, "1", None))                      # Origin stripped by the extension
        self.assertFalse(allowed("https://evil.example", "1", None))
        self.assertFalse(allowed("chrome-extension://abc", None, None))
        self.assertFalse(allowed("chrome-extension://other", "1", "abc"))
        self.assertTrue(allowed("chrome-extension://abc", "1", "abc"))


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.robot = FakeRobot()
        companion = Companion(GestureRunner(self.robot), "fake", None)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(companion, None))
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def call(self, path, body=None, headers=None):
        h = {"X-Sentiment-Guide": "1", "Origin": "chrome-extension://abc", **(headers or {})}
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, headers=h, method="POST" if data else "GET")
        try:
            with urllib.request.urlopen(req, timeout=2) as res:
                return res.status, json.loads(res.read())
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read())

    def test_health_state_event(self):
        self.assertEqual(self.call("/health"), (200, {"ok": True, "robot": "fake", "camera": False}))
        self.assertEqual(self.call("/state")[1]["state"], "unknown")
        self.assertEqual(self.call("/event", {"kind": "flag-yellow"}), (200, {"ok": True, "moved": True}))
        self.robot.event.wait(1)
        self.assertEqual(self.robot.done, ["flag-yellow"])

    def test_web_pages_are_refused(self):
        self.assertEqual(self.call("/state", headers={"Origin": "https://evil.example"})[0], 403)
        self.assertEqual(self.call("/event", {"kind": "flag-red"}, headers={"X-Sentiment-Guide": ""})[0], 403)


if __name__ == "__main__":
    unittest.main()
