"""Find ships in one Sentinel-1 radar scene, inside one box of sea.

Metal ships reflect radar strongly and open water does not, so a ship is a small patch far brighter than the water
around it in both polarisations. Radar shows that a ship is there and roughly how long it is. It cannot tell whose
it is, or a warship from a tanker, and it can't be trusted near land, so a 300 m band along every shore is left out.
"""
import math
import numpy as np
import rasterio
from rasterio.windows import Window
from scipy import ndimage as nd
from scipy.interpolate import RegularGridInterpolator
from common import S1, WORLDCOVER

STEP = 5           # land mask cells are 5 pixels, about 50 m
SHORE_CELLS = 6    # 300 m
SIGMA = 5.0        # how far above the surrounding water a pixel must be, in both polarisations
MIN_PIXELS = 6
MAX_LENGTH_M = 420 # the longest ships are 400 m; anything longer is a pier, a platform row or an artefact


def _locator(ds):
    pts = ds.gcps[0]
    r, c = (np.array(sorted({getattr(p, k) for p in pts})) for k in ("row", "col"))
    x, y = np.full((len(r), len(c)), np.nan), np.full((len(r), len(c)), np.nan)
    for p in pts:
        i, j = np.searchsorted(r, p.row), np.searchsorted(c, p.col)
        x[i, j], y[i, j] = p.x, p.y
    f = [RegularGridInterpolator((r, c), v, bounds_error=False, fill_value=None) for v in (x, y)]
    return lambda rows, cols: tuple(g(np.stack([rows, cols], -1)) for g in f)


def _is_water(lon, lat):
    out = np.ones(lon.shape, bool)
    ty, tx = np.floor(lat / 3).astype(int) * 3, np.floor(lon / 3).astype(int) * 3
    for y, x in np.unique(np.stack([ty.ravel(), tx.ravel()], -1), axis=0):
        url = WORLDCOVER % ("N" if y >= 0 else "S", abs(y), "E" if x >= 0 else "W", abs(x))
        try:
            tile = rasterio.open("/vsicurl/" + url)
        except rasterio.errors.RasterioIOError as e:
            if "404" in str(e) or "does not exist" in str(e):
                continue  # tiles that are all open sea aren't published
            raise
        m = (ty == y) & (tx == x)
        c, r = (~tile.transform) * (lon[m], lat[m])
        c, r = np.clip(c.astype(int), 0, tile.width - 1), np.clip(r.astype(int), 0, tile.height - 1)
        a = tile.read(1, window=Window(c.min(), r.min(), np.ptp(c) + 1, np.ptp(r) + 1))
        v = a[r - r.min(), c - c.min()]
        out[m] = (v == 80) | (v == 0)
    return out


def _bright(a, sea):
    """How many standard deviations each pixel stands above the water around it."""
    share = nd.uniform_filter(sea.astype("f4"), 81) + 1e-6
    v = np.where(sea, np.minimum(a, np.percentile(a[sea][::7], 99.5)), 0)  # capped, so a ship doesn't hide its neighbour
    mean = nd.uniform_filter(v, 81) / share
    var = nd.uniform_filter(v * v, 81) / share - mean * mean
    return (a - mean) / np.sqrt(np.maximum(var, 1))


def find_ships(path, box):
    """Returns [[lat, lon, length_m, strength]], or None when the scene doesn't cover the box."""
    lon0, lat0, lon1, lat1 = box
    vv, vh = (rasterio.open(f"/vsicurl/{S1}{path}/measurement/iw-{p}.tiff") for p in ("vv", "vh"))
    where = _locator(vv)
    rr, cc = np.meshgrid(np.linspace(0, vv.height - 1, 500), np.linspace(0, vv.width - 1, 500), indexing="ij")
    x, y = where(rr, cc)
    inside = (x >= lon0) & (x <= lon1) & (y >= lat0) & (y <= lat1)
    if inside.sum() < 20:
        return None
    r0, r1, c0, c1 = (int(v) for v in (rr[inside].min(), rr[inside].max(), cc[inside].min(), cc[inside].max()))
    h, w = (r1 - r0) // STEP * STEP, (c1 - c0) // STEP * STEP
    if min(h, w) < 200:
        return None
    win = Window(c0, r0, w, h)
    a, b = vv.read(1, window=win).astype("f4"), vh.read(1, window=win).astype("f4")
    gr, gc = np.meshgrid(np.arange(h // STEP) * STEP + r0 + 2, np.arange(w // STEP) * STEP + c0 + 2, indexing="ij")
    lon, lat = where(gr, gc)
    in_box = (lon >= lon0) & (lon <= lon1) & (lat >= lat0) & (lat <= lat1)
    land = nd.binary_opening(~_is_water(lon, lat), iterations=1)  # single cells are usually ships in the land map itself
    ok = ~nd.binary_dilation(land, iterations=SHORE_CELLS) & in_box
    sea = np.repeat(np.repeat(ok, STEP, 0), STEP, 1) & (a > 0) & (b > 0)
    sea &= ~nd.binary_dilation(nd.binary_opening(a == 0, iterations=3), iterations=20)  # the scene's ragged edge
    if sea.mean() < 0.002:
        return []
    za, zb = _bright(a, sea), _bright(b, sea)
    hit = nd.binary_closing((za > SIGMA) & (zb > SIGMA) & sea, iterations=2)
    label, _ = nd.label(hit, np.ones((3, 3)))
    found = []
    for i, sl in enumerate(nd.find_objects(label), 1):
        yy, xx = np.nonzero(label[sl] == i)
        if len(yy) < MIN_PIXELS:
            continue
        yy, xx = yy + sl[0].start, xx + sl[1].start
        length = 4 * math.sqrt(max(np.linalg.eigvalsh(np.cov(np.vstack([yy, xx])))[1], 0.1)) * 10
        if length > MAX_LENGTH_M:
            continue
        lo, la = where(np.array([yy.mean() + r0]), np.array([xx.mean() + c0]))
        found.append([round(float(la[0]), 4), round(float(lo[0]), 4), int(round(length, -1)), round(float(np.minimum(za, zb)[yy, xx].max()), 1), yy.mean(), xx.mean()])
    # A very strong reflector throws faint copies around itself; keep only the strongest within 400 m.
    found.sort(key=lambda f: -f[3])
    keep = []
    for f in found:
        if not any(math.hypot(f[4] - k[4], f[5] - k[5]) < 40 and k[3] > 3 * f[3] for k in keep):
            keep.append(f)
    return [f[:4] for f in keep]
