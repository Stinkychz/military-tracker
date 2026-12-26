# Which sea each half-degree cell is in. Natural Earth marine areas (public domain).
# Usage: python3 -I regions.py <ne_50m_geography_marine_polys.shp> <land.bin.gz> <out.json.gz>
import gzip, json, sys
import numpy as np, shapefile, shapely
from scipy import ndimage
shp, land, out = sys.argv[1:]
W, H = 720, 360
bits = np.unpackbits(np.frombuffer(gzip.open(land).read(), np.uint8))[:1800 * 3600].reshape(1800, 3600)
water = 1 - bits
frac = water.reshape(H, 5, W, 5).mean(axis=(1, 3))   # row 0 = -90
sea = frac > 0.12
r = shapefile.Reader(shp)
shapes = sorted(((shapely.geometry.shape(s.shape.__geo_interface__), s.record['name'] or '') for s in r.iterShapeRecords()), key=lambda x: x[0].area)
lons = -180 + (np.arange(W) + .5) * .5; lats = -90 + (np.arange(H) + .5) * .5
LO, LA = np.meshgrid(lons, lats)
names, idx = [], np.full((H, W), -1, int)
for g, n in shapes:
    if not n: continue
    n = ' '.join(w if w in ('of', 'the', 'and') else w[:1] + w[1:].lower() for w in n.split())
    m = shapely.contains_xy(g if g.is_valid else g.buffer(0), LO, LA) & (idx < 0) & sea
    if not m.any(): continue
    if n not in names: names.append(n)
    idx[m] = names.index(n)
# Cells the outlines miss (coasts) take the nearest named sea.
d, (yy, xx) = ndimage.distance_transform_edt(idx < 0, return_indices=True)
idx = np.where(sea, idx[yy, xx], -1)
def split(name, parts):
    if name not in names: print('no', name); return
    k = names.index(name)
    for lo, hi, label in parts:
        if label not in names: names.append(label)
        idx[(idx == k) & (LO >= lo) & (LO < hi)] = names.index(label)
split('North Pacific Ocean', [(100, 170, 'Northwest Pacific'), (170, 180, 'Central Pacific'), (-180, -140, 'Central Pacific'), (-140, -60, 'Eastern Pacific')])
split('South Pacific Ocean', [(100, 180, 'Southwest Pacific'), (-180, -60, 'Southeast Pacific')])
split('North Atlantic Ocean', [(-100, -40, 'Western Atlantic'), (-40, 30, 'Eastern Atlantic')])
split('Indian Ocean', [(0, 75, 'Western Indian Ocean'), (75, 180, 'Eastern Indian Ocean')])
used = sorted(set(idx[idx >= 0].tolist())); re = {k: i for i, k in enumerate(used)}
rows = []
for y in range(H):  # run lengths: [cells, sea] with -1 for land
    row, run = [], None
    for v in idx[y]:
        v = re[v] if v >= 0 else -1
        if run and run[1] == v: run[0] += 1
        else: run = [1, v]; row.append(run)
    rows.append([n for r in row for n in r])
with gzip.GzipFile(out, 'wb', mtime=0) as f: f.write(json.dumps({'names': [names[k] for k in used], 'rows': rows}, separators=(',', ':')).encode())
print(len(used), [names[k] for k in used], sea.sum())
