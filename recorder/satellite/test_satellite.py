import pathlib, sys, unittest
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from collect import add_pass
from radar import _bright


class Tests(unittest.TestCase):
    def test_a_ship_stands_out_and_rough_water_does_not(self):
        rng = np.random.default_rng(1)
        a = rng.gamma(4, 25, (400, 400)).astype("f4")
        a[200:203, 200:215] = 2500
        z = _bright(a, np.ones(a.shape, bool))
        self.assertTrue((z[200:203, 200:215] > 5).all())
        z[195:208, 195:220] = 0
        self.assertLess((z > 5).mean(), 1e-3)

    def test_passes(self):
        info = lambda take, t: {"missionId": "S1C", "missionDataTakeId": take, "startTime": t, "s3Ingestion": "2026-12-26T05:00:00.1Z"}
        area = {"passes": [], "ships": []}
        add_pass(area, info(1, "2026-12-24T02:00:00"), 0.6, [[26.0, 56.0, 200, 30.0]])
        add_pass(area, info(1, "2026-12-24T02:00:25"), 0.5, [[26.0005, 56.0, 200, 29.0], [26.5, 56.0, 90, 12.0]])
        self.assertEqual([len(area["passes"]), area["passes"][0]["cover"], len(area["ships"])], [1, 1, 2])
        self.assertEqual(area["passes"][0]["ships"], 2)  # the overlap between two scenes is counted once
        add_pass(area, info(2, "2026-12-26T02:00:00"), 1, [[26.0003, 56.0, 200, 30.0], [26.9, 56.0, 60, 9.0]])
        self.assertEqual([s[4] for s in area["ships"]], [1, 0])
        add_pass(area, info(3, "2026-12-25T02:00:00"), 1, [])
        self.assertEqual(len(area["ships"]), 2)  # a late, older pass doesn't replace a newer picture
        self.assertEqual([p["t"][8:10] for p in area["passes"]], ["24", "25", "26"])


if __name__ == "__main__":
    unittest.main()
