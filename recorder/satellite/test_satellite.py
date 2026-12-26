import json, pathlib, sys, tempfile, unittest
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from shapely.geometry import box
from collect import add_pass, split_fixed
from fixed import choose, evening, standing
from fixed_todo import METHOD, todo
from radar import _bright, detect, length_m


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

    def test_finds_come_out_once_and_in_place(self):
        rng = np.random.default_rng(2)
        a, b = (rng.gamma(4, m, (5200, 400)).astype("u2") for m in (25, 10))
        for top in (300, 2498, 4000):  # the second lies across the seam between two strips
            a[top:top + 20, 200:203], b[top:top + 20, 200:203] = 3000, 900
        got = detect(a, b, np.ones(a.shape, bool), lambda r, c: (c / 1000, r / 1000))
        self.assertEqual(sorted(round(g[0], 2) for g in got), [0.31, 2.51, 4.01])
        self.assertTrue(all(length_m(20) <= g[2] <= 230 for g in got))

    def test_what_never_moves_is_not_a_ship(self):
        whole, half = box(10, 56, 12, 57), box(10, 56, 11, 57)
        turbine, ship = [56.5, 11.5, 150, 20.0], [56.2, 10.5, 150, 20.0]
        looks = [([whole], [turbine, ship])] + [([whole], [[56.5003, 11.5, 90, 20.0]])] * 2 + [([half], [])] * 5
        self.assertEqual(standing(looks), [[56.5, 11.5, 3, 3], [56.2, 10.5, 1, 8]])  # passes that didn't reach it don't count against it
        self.assertEqual(split_fixed([turbine, ship], standing(looks)), ([ship], 1))
        self.assertEqual(split_fixed([[56.2, 10.5, 60, 20.0]], standing(looks)), ([], 1))  # short finds: once is enough
        area = {"passes": [], "ships": []}
        add_pass(area, {"missionId": "S1C", "missionDataTakeId": 1, "startTime": "2026-12-24T02:00:00"}, 1, [turbine, ship], standing(looks))
        self.assertEqual([area["passes"][0]["ships"], area["passes"][0]["fixed"], len(area["ships"])], [1, 1, 1])

    def test_passes_are_a_week_apart(self):
        scene = lambda day, orbit: {"geometry": box(9, 55, 13, 58).__geo_interface__, "assets": {"vv": {"href": "s3://x/GRD/2026/11/1/IW/DV/n/measurement/iw-vv.tiff"}},
                                    "properties": {"datetime": f"2026-11-{day:02}T05:00:00Z", "platform": "s", "sat:absolute_orbit": orbit, "sar:instrument_mode": "IW", "sar:polarizations": ["VV", "VH"]}}
        got = choose([scene(d, d) for d in (1, 3, 9, 20, 22)], [10, 56, 12, 57])
        self.assertEqual([(when, day[-2:]) for when, day, _ in got], [("morning", "01"), ("morning", "09"), ("morning", "22")])
        self.assertEqual(got[0][2][0][0], "GRD/2026/11/1/IW/DV/n")

    def test_morning_and_evening_passes_are_told_apart(self):
        self.assertTrue(evening("2026-12-25T01:48:00", -117.5))   # San Diego
        self.assertFalse(evening("2026-12-26T13:43:00", -117.5))
        self.assertTrue(evening("2026-12-25T10:00:00", 119.6))    # Taiwan Strait
        self.assertFalse(evening("2026-12-26T02:14:00", 56.5))    # Hormuz

    def test_only_new_or_moved_areas_are_read_again(self):
        with tempfile.TemporaryDirectory() as d:
            old = pathlib.Path(d)
            for name, box_, v in (("a", [0, 0, 1, 1], METHOD), ("b", [0, 0, 1, 1], METHOD), ("c", [0, 0, 1, 1], METHOD - 1)):
                (old / f"{name}.json").write_text(json.dumps({"v": v, "box": box_}))
            self.assertEqual(todo([{"id": "a", "box": [0, 0, 1, 1]}, {"id": "b", "box": [0, 0, 2, 1]}, {"id": "c", "box": [0, 0, 1, 1]}, {"id": "d", "box": [0, 0, 1, 1]}], old), ["b", "c", "d"])


if __name__ == "__main__":
    unittest.main()
