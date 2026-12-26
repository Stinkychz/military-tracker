#!/usr/bin/env python3
"""How many ships does the radar finder catch? Compares it with ships that say they are at anchor in the same water.

Usage: python recorder/satellite/accuracy.py --out <dir>
Only counts are written: most of the live positions used here may not be passed on. An anchored ship can have arrived
after the pass, so the share found is a low estimate. `chance` is the share matched when the finds are moved 3 km aside.
"""
import argparse, json, pathlib, sys, time, urllib.request
from datetime import datetime, timedelta, timezone

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from collect import iso, metres
from common import read_json, write_json


def compare(ships, anchored):
    near = lambda a, dy: any(metres(a, (s[0] + dy, s[1])) < 500 for s in ships)
    return sum(near(a, 0) for a in anchored), sum(near(a, 0.027) for a in anchored)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=pathlib.Path, required=True)
    out = p.parse_args().out
    now, rows = datetime.now(timezone.utc), read_json(out / "accuracy.json", {}).get("checks", [])
    for a in read_json(out / "latest.json", {"areas": []})["areas"]:
        last = next((q for q in a["passes"] if q["id"] == a.get("shipsPass")), None)
        if not last or last["cover"] < 0.95 or now - datetime.fromisoformat(last["t"]) > timedelta(hours=12) or any(r["pass"] == last["id"] and r["area"] == a["id"] for r in rows):
            continue
        x0, y0, x1, y1 = a["box"]
        req = urllib.request.Request(f"https://ais.openwaters.io/v1/vessels?bbox={y0},{x0},{y1},{x1}&kind=vessel&max_age=6h", headers={"User-Agent": "open-source-military-tracker"})
        ais = json.loads(urllib.request.urlopen(req, timeout=30).read())["features"]
        time.sleep(3.1)  # 20 area searches a minute are allowed
        pts = [f["geometry"]["coordinates"][::-1] for f in ais if f["properties"].get("nav_status") == 1 and f["properties"].get("sog", 9) < 0.5 and f["properties"].get("length", 0) >= 100]
        if len(pts) >= 5:
            hit, chance = compare(a["ships"], pts)
            rows.append({"area": a["id"], "pass": last["id"], "t": last["t"], "anchoredOver100m": len(pts), "found": hit, "chance": chance})
            print(rows[-1])
    rows = rows[-300:]
    n = sum(r["anchoredOver100m"] for r in rows)
    write_json(out / "accuracy.json", {"v": 1, "generated": iso(now), "foundShare": round(sum(r["found"] for r in rows) / n, 2) if n else None,
                                       "chanceShare": round(sum(r["chance"] for r in rows) / n, 2) if n else None, "sample": n, "checks": rows})
    print(f"accuracy: {n} anchored ships of 100 m or more compared")


if __name__ == "__main__":
    main()
