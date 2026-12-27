#!/usr/bin/env python3
"""Look for new satellite passes over the watched seas and naval bases, and write what they show.

Usage: python recorder/satellite/collect.py --out <dir> [--minutes 12] [--only area,area]
Writes latest.json, photos.json and photos/*.jpg. Stops starting new work when the time is up and carries on next run.
"""
import argparse, json, math, pathlib, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import mgrs
import numpy as np
import rasterio
from PIL import Image
from rasterio.warp import transform
from rasterio.windows import Window
from shapely.geometry import box as rect, shape

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import CREDIT, S1, S2, fetch, folders, gdal, metres, read_json, write_json
from fixed import again, evening, spots_from
from radar import find_ships

HERE = pathlib.Path(__file__).parent
LOOKBACK_DAYS = 3
FIRST_DAYS = 12    # a sea with no pass yet is looked for this far back, so a newly added one doesn't wait days for its first picture
KEEP_PASSES = 60
METHOD = 2         # raise when finds are made differently: older counts can't be compared, so they are dropped and recent passes read again
LONG_M = 100       # rocks and buoys show up on some passes only, so a shorter find is dropped if anything was ever seen there; a longer one, which could be a ship back at its anchorage, only if it was seen repeatedly
FIXED_M = 60       # a find this close to something that never moves is not a ship
PHOTO_DAYS = 60


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def new_scenes(state, now, days):
    names = []
    for d in range(days):
        day = now - timedelta(days=d)
        prefix = f"GRD/{day.year}/{day.month}/{day.day}/IW/DV/"
        names += [prefix + n for n in folders(S1, prefix)]
    known = set(state.get("checked", []))
    fresh = [n for n in names if n not in known]

    def info(n):
        try:
            return n, json.loads(fetch(f"{S1}{n}/productInfo.json"))
        except Exception:
            return n, None  # not fully copied yet; looked at again next run
    with ThreadPoolExecutor(24) as pool:
        got = [(n, i) for n, i in pool.map(info, fresh) if i]
    return set(names), got


def usable(saved, area):
    """How many older passes from the same side the shown finds were checked against. 0 when that is too few to trust."""
    n = "shipsAt" in area and sum(k["evening"] == evening(area["shipsAt"], area["box"][0]) for k in saved.get("looks", []))
    return n if n >= 3 else 0


def split_fixed(ships, spots):
    """(ships, how many finds were turbines, platforms, reefs and the like)"""
    near = lambda s: any(abs(o[0] - s[0]) < 0.002 and metres(o, s) < FIXED_M and (s[2] < LONG_M or again(o)) for o in spots)
    left = [s for s in ships if not near(s)]
    return left, len(ships) - len(left)


def radar(cfg, out, state, deadline, only, fixed_dir=None):
    now = datetime.now(timezone.utc)
    fixed = {a["id"]: read_json(fixed_dir / f'{a["id"]}.json', {}) if fixed_dir else {} for a in cfg["seas"]}
    fixed = {k: v if v.get("box") == next(a["box"] for a in cfg["seas"] if a["id"] == k) else {} for k, v in fixed.items()}
    spots = {k: spots_from(v) for k, v in fixed.items()}
    if state.get("method") != METHOD:
        state.clear()
        state["method"] = METHOD
        (out / "latest.json").unlink(missing_ok=True)
    old = read_json(out / "latest.json", {})
    areas = {a["id"]: a for a in old.get("areas", [])}
    for a in cfg["seas"]:
        areas[a["id"]] = {"passes": [], "ships": [], **areas.get(a["id"], {}), **a, "fixedSpots": sum(again(o) for v in spots[a["id"]].values() for o in v)}
        if areas[a["id"]]["ships"]:
            areas[a["id"]]["ships"] = split_fixed(areas[a["id"]]["ships"], spots[a["id"]][evening(areas[a["id"]]["shipsAt"], a["box"][0])])[0]  # the list of fixed things may be newer than the pass
    areas = {a["id"]: areas[a["id"]] for a in cfg["seas"]}
    empty = {k for k, a in areas.items() if not a["passes"] and k not in state.get("searched", [])}
    listed, infos = new_scenes(state, now, FIRST_DAYS if empty else LOOKBACK_DAYS)
    recent = iso(now - timedelta(days=LOOKBACK_DAYS))
    todo = {}
    for name, i in infos:
        foot = shape(i["footprint"]).buffer(0)
        for a in cfg["seas"]:
            b = rect(*a["box"])
            cover = foot.intersection(b).area / b.area
            if cover >= 0.1 and (not only or a["id"] in only) and (i["startTime"] >= recent or a["id"] in empty):
                todo.setdefault(name, (i, []))[1].append((a["id"], cover))
    done = {n for n, _ in infos if n not in todo}
    failed = 0
    # oldest first, so "seen before" and the counts build up in order; then the search further back, newest first in case the time runs out
    def look(item):
        name, (_, hits) = item
        if time.time() > deadline:
            return item, None, None
        try:
            with gdal():
                return item, [(aid, cover, find_ships(name, areas[aid]["box"])) for aid, cover in hits], None
        except Exception as e:
            return item, None, e
    queue = sorted(todo.items(), key=lambda kv: kv[1][0]["startTime"])
    queue = [q for q in queue if q[1][0]["startTime"] >= recent] + [q for q in queue if q[1][0]["startTime"] < recent][::-1]
    with ThreadPoolExecutor(2) as pool:  # each scene needs up to about 4 GB
        results = list(pool.map(look, queue))
    for (name, (i, _)), got, err in results:
        if got is None and err is None:
            continue
        try:
            if err:
                raise err
            for aid, cover, ships in got:
                add_pass(areas[aid], i, cover, ships, spots[aid][evening(i["startTime"], areas[aid]["box"][0])])
            done.add(name)
            state.get("tries", {}).pop(name, None)
        except Exception as e:
            failed += 1
            tries = state.setdefault("tries", {})
            tries[name] = tries.get(name, 0) + 1
            print(f"{name}: {e}", file=sys.stderr)
            if tries[name] >= 4:
                done.add(name)
    state["checked"] = sorted((set(state.get("checked", [])) | done) & listed)
    if not any(n not in done for n in todo):
        state["searched"] = [a["id"] for a in cfg["seas"]]
    state["tries"] = {k: v for k, v in state.get("tries", {}).items() if k in listed}
    for k, a in areas.items():
        a["fixedPasses"] = usable(fixed[k], a)
    write_json(out / "latest.json", {
        "v": 1, "generated": iso(now), "attribution": CREDIT % now.year, "url": "https://sentinels.copernicus.eu/",
        "landMask": "ESA WorldCover 2021, CC BY 4.0",
        "note": "Ships found by radar. Identity unknown: radar can't tell a warship from a cargo ship. Lengths are rough. Water within 300 m of land is not checked. A moving ship appears up to about 1 km from its true place. In areas with fixedPasses 0, turbines and platforms are still counted as ships.",
        "shipFields": ["lat", "lon", "lengthM", "strength", "seenBefore"], "areas": list(areas.values())})
    waiting = sum(n not in done for n in todo)
    delays = [(datetime.fromisoformat(i["s3Ingestion"][:19]) - datetime.fromisoformat(i["startTime"][:19])).total_seconds() / 3600 for _, i in infos]
    if delays:
        print(f"radar: images arrived a median of {np.median(delays):.1f} h after the pass, 90% within {np.percentile(delays, 90):.1f} h")
    print(f"radar: {len(infos)} new scenes, {len(todo)} over watched seas, {waiting} left for next run, {failed} failed")
    return not (failed and failed == len(todo))


def add_pass(area, info, cover, ships, spots=()):
    if ships is None:
        return
    ships, still = split_fixed(ships, spots)
    key, t = f'{info["missionId"]}-{info["missionDataTakeId"]}', info["startTime"].rstrip("Z") + "Z"
    p = next((p for p in area["passes"] if p["id"] == key), None)
    if p is None:
        p = {"id": key, "t": t, "published": info.get("s3Ingestion", "")[:19] + "Z", "cover": 0, "ships": 0, "over150m": 0, "fixed": 0}
        area["passes"] = sorted(area["passes"] + [p], key=lambda q: q["t"])[-KEEP_PASSES:]
    p["cover"] = round(min(1, p["cover"] + cover), 2)
    if area.get("shipsPass") == key:  # another scene of the pass already shown: neighbouring scenes overlap a little
        ships = [s for s in ships if not any(metres(s, o) < 200 for o in area["ships"])]
        area["ships"] += [s + [0] for s in ships]
    elif p["t"] >= max(q["t"] for q in area["passes"]):
        # seenBefore: passes in a row with something in the same spot, so an anchored ship or a fixed platform stands out
        before = area["ships"]
        area["ships"] = [s + [max([o[4] + 1 for o in before if metres(s, o) < 120], default=0)] for s in ships]
        area["shipsPass"], area["shipsAt"] = key, t
    p["ships"] += len(ships)
    p["fixed"] += still
    p["over150m"] += sum(s[2] >= 150 for s in ships)


def photo(base, have, now):
    lon, lat = base["at"]
    half = base["km"] * 500
    dlat, dlon = half / 111320, half / (111320 * math.cos(math.radians(lat)))
    m = mgrs.MGRS()
    squares = {m.toMGRS(lat + y * dlat, lon + x * dlon, MGRSPrecision=0) for x in (-1, 0, 1) for y in (-1, 0, 1)}
    scenes = []
    for back in range(3):
        d = (now.replace(day=1) - timedelta(days=28 * back)) if back else now
        for sq in squares:
            pre = f"sentinel-s2-l2a-cogs/{int(sq[:-3])}/{sq[-3]}/{sq[-2:]}/{d.year}/{d.month}/"
            scenes += [(n.split("_")[2], pre + n) for n in folders(S2, pre)]
    oldest = (now - timedelta(days=PHOTO_DAYS)).strftime("%Y%m%d")
    for day, path in sorted(set(scenes), reverse=True)[:40]:
        if day < oldest or (have and path.split("/")[-1] == have["scene"]):
            return None  # nothing newer that is clear
        with rasterio.open(f"/vsicurl/{S2}{path}/SCL.tif") as r:
            (x,), (y,) = transform("EPSG:4326", r.crs, [lon], [lat])
            row, col = r.index(x, y)
            n = int(half / 20)
            if not (n <= row < r.height - n and n <= col < r.width - n):
                continue
            k = r.read(1, window=Window(col - n, row - n, 2 * n, 2 * n))
            if np.isin(k, (3, 8, 9, 10)).mean() > 0.12 or (k == 0).mean() > 0.01:
                continue  # cloudy, or the edge of the picture
        with rasterio.open(f"/vsicurl/{S2}{path}/TCI.tif") as r:
            row, col = r.index(x, y)
            n = int(half / 10)
            img = r.read(window=Window(col - n, row - n, 2 * n, 2 * n))
            if img.mean() < 12:
                continue  # polar night
            px = [r.xy(row + a * n, col + b * n, offset="ul") for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
            xs, ys = transform(r.crs, "EPSG:4326", [p[0] for p in px], [p[1] for p in px])
        meta = {**{k: base[k] for k in ("id", "name", "country")}, "scene": path.split("/")[-1], "asOf": f"{day[:4]}-{day[4:6]}-{day[6:]}",
                "file": f'satellite/photos/{base["id"]}.jpg', "metresPerPixel": 10,
                "corners": [[round(a, 5), round(b, 5)] for a, b in zip(xs, ys)]}  # top left, top right, bottom right, bottom left
        return Image.fromarray(np.moveaxis(img, 0, -1)), meta
    return None


def photos(cfg, out, deadline):
    now = datetime.now(timezone.utc)
    index = {p["id"]: p for p in read_json(out / "photos.json", {}).get("photos", [])}
    failed = 0

    def one(base):
        if time.time() > deadline:
            return base, None, None
        try:
            with gdal():
                return base, photo(base, index.get(base["id"]), now), None
        except Exception as e:
            return base, None, e
    with ThreadPoolExecutor(6) as pool:
        for base, got, err in pool.map(one, cfg["bases"]):
            if err:
                failed += 1
                print(f'{base["id"]}: {err}', file=sys.stderr)
            if got:
                f = out / "photos" / f'{base["id"]}.jpg'
                f.parent.mkdir(parents=True, exist_ok=True)
                got[0].save(f, quality=78)
                index[base["id"]] = got[1]
    keep = {b["id"] for b in cfg["bases"]}
    write_json(out / "photos.json", {"v": 1, "generated": iso(now), "attribution": CREDIT % now.year, "url": "https://sentinels.copernicus.eu/",
                                     "photos": [p for k, p in sorted(index.items()) if k in keep]})
    print(f'photos: {len(index)} of {len(cfg["bases"])} bases have a clear picture, {failed} failed')
    return failed < len(cfg["bases"])


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--out", type=pathlib.Path, required=True)
    a.add_argument("--minutes", type=float, default=12)
    a.add_argument("--only", default="")
    a.add_argument("--fixed", type=pathlib.Path, help="folder made by fixed.py")
    a = a.parse_args()
    cfg = json.loads((HERE / "watch.json").read_text())
    start = time.time()
    state = read_json(a.out / "state.json", {})
    with gdal():
        ok = photos(cfg, a.out, start + a.minutes * 60 * 0.4)
        ok = radar(cfg, a.out, state, start + a.minutes * 60, set(filter(None, a.only.split(","))), a.fixed) and ok
    write_json(a.out / "state.json", state)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
