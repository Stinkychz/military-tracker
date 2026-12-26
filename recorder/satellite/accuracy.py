#!/usr/bin/env python3
"""How many ships does the radar find, and how many finds are not ships? Compares old passes with every ship that broadcast.

Usage: python recorder/satellite/accuracy.py --area skagen --day 2026-12-19 --fixed <dir> --out <dir>
Denmark (2 to 3 days late) and the US (up to 2024) publish every signal their coast stations hear. For each pass this
puts every ship where it was at that second, then where radar would show it: a moving ship's echo is shifted along the
satellite's track, by its speed towards the satellite times about 70 s. Results so far are in accuracy.md.
"""
import argparse, csv, io, json, math, pathlib, sys, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta

import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist
from shapely.geometry import box as rect, shape

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import S1, fetch, folders, gdal, read_json, write_json
from fixed import evening, spots_from
from collect import split_fixed
from radar import detect, load

AREAS = {"skagen": ("dk", [10.3, 57.3, 11.6, 58.1]), "kattegat": ("dk", [10.9, 56.2, 12.2, 57.2]), "bornholm": ("dk", [13.5, 54.7, 15.5, 55.6]),
         "la-long-beach": ("us", [-118.6, 33.3, -117.8, 33.8]), "san-diego-approaches": ("us", [-118.0, 32.3, -117.15, 33.0])}
SOURCES = {"dk": "http://aisdata.ais.dk.s3.eu-central-1.amazonaws.com/aisdk-{0:%Y-%m-%d}.zip", "us": "https://coast.noaa.gov/htdata/CMSP/AISDataHandler/{0:%Y}/AIS_{0:%Y_%m_%d}.zip"}
COLUMNS = {"dk": ("timestamp", "mmsi", "latitude", "longitude", "type of mobile", "sog", "length"), "us": ("basedatetime", "mmsi", "lat", "lon", "transceiverclass", "sog", "length")}
SHIFT_S = 70       # fitted: with it 186 of 291 fast ships fall within 200 m of a find, without it 58
MATCH_PX = 35      # 350 m
LONG_M = 50


def lines(url):
    """Lines of the single file in a zip, without keeping either in memory."""
    r, buf = urllib.request.urlopen(url, timeout=60), b""
    head = r.read(30)
    r.read(int.from_bytes(head[26:28], "little") + int.from_bytes(head[28:30], "little"))
    z = zlib.decompressobj(-15)
    while (part := r.read(1 << 20)) and not z.eof:
        *full, buf = (buf + z.decompress(part)).split(b"\n")
        yield from full
    yield buf


def broadcasts(country, day, box, times):
    """Signals inside the box within 8 minutes of each time: {time: {mmsi: [(seconds, lat, lon, class, knots, length)]}}"""
    fmt = "%d/%m/%Y %H:%M" if country == "dk" else "%Y-%m-%dT%H:%M"
    minute = {}  # neighbouring scenes are seconds apart, so one signal can serve several
    for t in times:
        for k in range(-8, 9):
            minute.setdefault((t + timedelta(minutes=k)).strftime(fmt).encode(), []).append(t)
    rows, cols, out = lines(SOURCES[country].format(day)), None, {t: {} for t in times}
    for line in rows:
        if cols is None:
            head = [c.strip("# \r").lower() for c in line.decode().split(",")]
            cols = [head.index(c) for c in COLUMNS[country]]
            continue
        parts = line.split(b",", cols[0] + 1)
        near = minute.get(parts[cols[0]][:16]) if len(parts) > cols[0] else None
        if not near:
            continue
        v = next(csv.reader(io.StringIO(line.decode("utf-8", "replace"))))
        try:
            when, mmsi, lat, lon, kind, knots, length = (v[c] for c in cols)
            lat, lon = float(lat), float(lon)
        except (ValueError, IndexError):
            continue
        if box[0] - 0.1 <= lon <= box[2] + 0.1 and box[1] - 0.1 <= lat <= box[3] + 0.1 and kind.strip() in ("Class A", "Class B", "A", "B"):
            when = datetime.strptime(when, "%d/%m/%Y %H:%M:%S") if country == "dk" else datetime.fromisoformat(when)
            for t in near:
                out[t].setdefault(mmsi, []).append(((when - t).total_seconds(), lat, lon, float(knots or 0), float(length or 0)))
    return out


def place(track):
    """(lat, lon, metres/s north, metres/s east, length) at second 0, from the signals either side of it."""
    before, after = [p for p in track if p[0] <= 0], [p for p in track if p[0] > 0]
    if not before or not after:
        return None
    a, b = max(before), min(after)
    if b[0] - a[0] > 200:
        return None
    k = -a[0] / (b[0] - a[0])
    lat, lon = a[1] + k * (b[1] - a[1]), a[2] + k * (b[2] - a[2])
    return lat, lon, (b[1] - a[1]) / (b[0] - a[0]), (b[2] - a[2]) / (b[0] - a[0]), max(a[4], b[4])


def to_pixels(where, shape_):
    """lat, lon -> row, column, fitted on a grid of the scene."""
    r, c = (g.ravel() for g in np.meshgrid(np.linspace(0, shape_[0] - 1, 60), np.linspace(0, shape_[1] - 1, 60), indexing="ij"))
    lon, lat = where(r, c)
    m = lat.mean(), lon.mean()
    terms = lambda la, lo: np.stack([la ** i * lo ** j for i in range(4) for j in range(4 - i)], -1)
    fit = np.linalg.lstsq(terms(lat - m[0], lon - m[1]), np.stack([r, c], -1), rcond=None)[0]
    return lambda la, lo: terms(np.asarray(la) - m[0], np.asarray(lo) - m[1]) @ fit


def compare(scene, finds, ships):
    a, _, sea, where = scene
    px, ships = to_pixels(where, a.shape), np.array(ships).reshape(-1, 5)
    at = px(ships[:, 0], ships[:, 1])
    at[:, 0] -= SHIFT_S * (px(ships[:, 0] + ships[:, 2], ships[:, 1] + ships[:, 3]) - at)[:, 1]
    r, c = np.round(at).astype(int).T
    inside = (r >= 0) & (c >= 0) & (r < a.shape[0]) & (c < a.shape[1])
    checked = inside.copy()
    checked[inside] = sea[r[inside], c[inside]]
    f = np.array([s[:3] for s in finds]).reshape(-1, 3)
    d = cdist(at, px(f[:, 0], f[:, 1])) if len(f) and len(at) else np.full((len(at), len(f)), 1e9)
    near = d.min(1, initial=1e9) < MATCH_PX  # two ships side by side make one echo, and both count as found
    row = {}
    for name, lo, hi in (("under25m", 1, 25), ("25to50m", 25, 50), ("50to100m", 50, 100), ("over100m", 100, 999)):
        k = checked & (ships[:, 4] >= lo) & (ships[:, 4] < hi)
        row[name] = [int(k.sum()), int((k & near).sum())]
    i, j = linear_sum_assignment(np.where(d < MATCH_PX, d, 1e4))
    real = set(j[d[i, j] < MATCH_PX])
    long = {n for n in range(len(f)) if f[n, 2] >= LONG_M}
    return row | {"finds": len(f), "findsBroadcasting": len(real), "longFinds": len(long), "longFindsBroadcasting": len(real & long)}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--area", choices=AREAS, required=True)
    p.add_argument("--day", type=date.fromisoformat, required=True)
    p.add_argument("--fixed", type=pathlib.Path, required=True)
    p.add_argument("--out", type=pathlib.Path, required=True)
    a = p.parse_args()
    country, box = AREAS[a.area]
    spots, b = spots_from(read_json(a.fixed / f"{a.area}.json", {})), rect(*box)
    prefix, scenes = f"GRD/{a.day.year}/{a.day.month}/{a.day.day}/IW/DV/", []
    hours = range(4, 18) if country == "dk" else range(0, 24)
    names = [n for n in folders(S1, prefix) if int(n.split("_")[4][9:11]) in hours]
    with ThreadPoolExecutor(24) as pool:
        infos = list(pool.map(lambda n: json.loads(fetch(f"{S1}{prefix}{n}/productInfo.json")), names))
    for n, info in zip(names, infos):
        if shape(info["footprint"]).buffer(0).intersection(b).area > 0.08 * b.area:
            start, stop = (datetime.fromisoformat(info[k][:19]) for k in ("startTime", "stopTime"))
            scenes.append((prefix + n, start + (stop - start) / 2))
    heard = broadcasts(country, a.day, box, [t for _, t in scenes]) if scenes else {}
    rows = []
    for path, t in scenes:
        with gdal():
            scene = load(path, box)
        if scene:
            raw = detect(*scene)
            finds, fixed = split_fixed(raw, spots[evening(t.isoformat(), box[0])])
            ships = [s for s in map(place, heard[t].values()) if s]
            rows.append({"area": a.area, "t": f"{t:%Y-%m-%dT%H:%MZ}", "fixedLeftOut": fixed, **compare(scene, finds, ships)})
            print(rows[-1], flush=True)
    write_json(a.out / f"{a.area}-{a.day}.json", rows)


if __name__ == "__main__":
    main()
