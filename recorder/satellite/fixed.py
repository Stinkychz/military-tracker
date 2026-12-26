#!/usr/bin/env python3
"""Find what never moves: wind turbines, oil platforms, reefs, buoys and fish farms all look like ships to the radar.

Usage: python recorder/satellite/fixed.py --area <id> --out <dir> [--before 2026-12-05]
Looks at passes from the past months, at least a week apart, and writes everything found on them to <dir>/<id>.json.
collect.py then uses standing() to tell what was there again and again. A ship can lie at anchor for a week, but
seldom in the same few metres on several passes over months.

Radar looks sideways, so tall things lean towards it: a wind turbine appears up to 200 m from where it stands, on one
side in the morning pass and on the other in the evening pass. So the two are always compared separately.
"""
import argparse, json, pathlib, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import numpy as np
from shapely import contains_xy
from shapely.geometry import Polygon, shape

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import gdal, metres, write_json
from fixed_todo import METHOD
from radar import find_ships

SEARCH = "https://earth-search.aws.element84.com/v1/search"
WANTED = 5      # morning passes, and evening passes, wanted over every part of the box
MAX_PASSES = 8  # of each
APART_DAYS = 7
SPOT_M = 60


def search(box, start, end):
    body = {"collections": ["sentinel-1-grd"], "bbox": box, "datetime": f"{start}T00:00:00Z/{end}T00:00:00Z", "limit": 100}
    out, url = [], SEARCH
    while url:
        r = urllib.request.Request(url, json.dumps(body).encode(), {"content-type": "application/json"})
        page = json.loads(urllib.request.urlopen(r, timeout=60).read())
        out += page["features"]
        more = next((x for x in page.get("links", []) if x["rel"] == "next"), None)
        url, body = (more["href"], more.get("body", body)) if more and page["features"] else (None, body)
    return out


def folder(f):
    """The folder in the AWS archive, from any of the scene's files."""
    href = f["assets"]["vv"]["href"]
    return href[href.index("GRD/"):href.index("/measurement")]


def evening(t, lon):
    """Which way the satellite was looking. It crosses every place at about 6 in the morning or 6 in the evening, sun time."""
    t = datetime.fromisoformat(t[:19])
    return 12 <= (t.hour + t.minute / 60 + lon / 15) % 24


def choose(scenes, box):
    late = [f for f in scenes if evening(f["properties"]["datetime"], (box[0] + box[2]) / 2)]
    early = [f for f in scenes if f not in late]
    return [(when, *p) for when, part in (("morning", early), ("evening", late)) for p in _choose(part, box)]


def _choose(scenes, box):
    """Passes that together see every part of the box WANTED times, newest first, a week or more apart."""
    x, y = (g.ravel() for g in np.meshgrid(np.linspace(box[0], box[2], 22)[1:-1], np.linspace(box[1], box[3], 22)[1:-1]))
    passes = {}
    for f in scenes:
        p = f["properties"]
        if p["sar:instrument_mode"] == "IW" and "VV" in p["sar:polarizations"] and "VH" in p["sar:polarizations"]:
            passes.setdefault((p["datetime"][:10], p["sat:absolute_orbit"], p["platform"]), {})[p["datetime"][:19]] = f
    seen = {k: np.any([contains_xy(shape(f["geometry"]).buffer(0), x, y) for f in v.values()], axis=0) for k, v in passes.items()}
    picked, times = [], np.zeros(len(x), int)
    while len(picked) < MAX_PASSES:
        free = [k for k in seen if all(abs((date.fromisoformat(k[0]) - date.fromisoformat(q[0])).days) >= APART_DAYS for q in picked)]
        gain = {k: int((seen[k] & (times < WANTED)).sum()) for k in free}
        best = max(sorted(free, reverse=True), key=gain.get, default=None)
        if best is None or gain[best] < len(x) * 0.03:
            break
        picked.append(best)
        times += seen[best]
    return [(k[0], [(folder(f), shape(f["geometry"]).buffer(0)) for f in passes[k].values()]) for k in sorted(picked)]


def standing(looks):
    """looks: [(footprints, finds)] per pass. Returns [[lat, lon, passes with something there, passes that covered it]]."""
    spots = []
    for n, (_, finds) in enumerate(looks):
        for s in finds:
            near = [o for o in spots if abs(o[0] - s[0]) < 0.002 and metres(o, s) < SPOT_M]
            if near:
                min(near, key=lambda o: metres(o, s))[2].add(n)
            else:
                spots.append((s[0], s[1], {n}))
    return [[lat, lon, len(on), sum(any(contains_xy(f, lon, lat) for f in feet) for feet, _ in looks)] for lat, lon, on in spots]


def again(spot):
    """Something stood here on several passes, so it is fixed. Once can be chance."""
    return spot[2] >= 2 and spot[2] >= 0.3 * spot[3]


def spots_from(saved):
    """{evening: spots}, from what main() saved"""
    looks = {e: [([Polygon(f) for f in k["feet"]], k["finds"]) for k in saved.get("looks", []) if k["evening"] == e] for e in (False, True)}
    return {e: standing(v) for e, v in looks.items()}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--area", required=True)
    a.add_argument("--out", type=pathlib.Path, required=True)
    a.add_argument("--before")
    a.add_argument("--box", help="lon,lat,lon,lat, for a place that isn't watched")
    a = a.parse_args()
    box = [float(v) for v in a.box.split(",")] if a.box else next(s["box"] for s in json.loads((pathlib.Path(__file__).parent / "watch.json").read_text())["seas"] if s["id"] == a.area)
    end = date.fromisoformat(a.before) if a.before else datetime.now(timezone.utc).date() - timedelta(days=APART_DAYS)
    passes = choose(search(box, end - timedelta(days=130), end), box)

    def look(path):
        t = time.time()
        try:
            with gdal():
                return find_ships(path, box), time.time() - t
        except Exception as e:
            print(f"{path}: {e}", file=sys.stderr)
            return e, 0
    with ThreadPoolExecutor(2) as pool:  # each scene needs up to about 3 GB
        got = {path: pool.submit(look, path) for *_, scenes in passes for path, _ in scenes}
    looks, failed = [], sum(isinstance(g.result()[0], Exception) for g in got.values())
    for when, day, scenes in passes:
        seen = [(foot, *got[path].result()) for path, foot in scenes if isinstance(got[path].result()[0], list)]
        if seen:
            looks.append({"day": day, "evening": when == "evening", "feet": [[[round(x, 3), round(y, 3)] for x, y in foot.exterior.coords] for foot, *_ in seen],
                          "finds": [s for _, finds, _ in seen for s in finds]})
            print(f"{a.area} {day} {when}: {len(seen)} scenes, {len(looks[-1]['finds'])} finds, {sum(k[2] for k in seen):.0f} s", flush=True)
    if max(sum(k["evening"] == e for k in looks) for e in (False, True)) < 3:
        print(f"{a.area}: {len(looks)} passes, too few to tell what is fixed", file=sys.stderr)
        return 1
    saved = {"v": METHOD, "area": a.area, "box": box, "upTo": str(end), "failed": failed, "looks": looks}
    write_json(a.out / f"{a.area}.json", saved)
    print(f"{a.area}: {sum(again(o) for v in spots_from(saved).values() for o in v)} fixed spots from {len(looks)} passes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
