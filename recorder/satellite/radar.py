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
MAX_SMEAR_M = 600  # strong echoes smear, so a 400 m ship can look this long; anything longer is a pier, a platform row or an artefact
ROWS = 2500        # rows looked at together, to save memory
EDGE = 100         # overlap between them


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


def length_m(smeared):
    """Ship length from the length of its echo, fitted to 306 ships of known length (see accuracy.md)."""
    return int(round(min(400, max(20, 0.78 * smeared - 9)), -1))


def _bright(a, sea, cap=None):
    """How many standard deviations each pixel stands above the water around it."""
    if cap is None:
        cap = np.percentile(a[sea][::7], 99.5)
    share = nd.uniform_filter(sea.astype("f4"), 81) + 1e-6
    v = np.where(sea, np.minimum(a, cap), 0)  # capped, so a ship doesn't hide its neighbour
    mean = nd.uniform_filter(v, 81) / share
    var = nd.uniform_filter(v * v, 81) / share - mean * mean
    return (a - mean) / np.sqrt(np.maximum(var, 1))


def load(path, box):
    """The part of a scene inside the box: both polarisations, where water is checked, and how to get back to lat and lon. None when it isn't covered."""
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
    a, b = vv.read(1, window=win), vh.read(1, window=win)
    gr, gc = np.meshgrid(np.arange(h // STEP) * STEP + r0 + 2, np.arange(w // STEP) * STEP + c0 + 2, indexing="ij")
    lon, lat = where(gr, gc)
    in_box = (lon >= lon0) & (lon <= lon1) & (lat >= lat0) & (lat <= lat1)
    land = nd.binary_opening(~_is_water(lon, lat), iterations=1)  # single cells are usually ships in the land map itself
    edge = nd.binary_dilation(nd.binary_opening(a[2::STEP, 2::STEP][:h // STEP, :w // STEP] == 0), iterations=4)  # the scene's ragged edge
    ok = ~nd.binary_dilation(land, iterations=SHORE_CELLS) & in_box & ~edge
    sea = np.repeat(np.repeat(ok, STEP, 0), STEP, 1) & (a > 0) & (b > 0)
    return a, b, sea, lambda rows, cols: where(rows + r0, cols + c0)


def find_ships(path, box):
    """Returns [[lat, lon, length_m, strength]], or None when the scene doesn't cover the box."""
    scene = load(path, box)
    return scene and detect(*scene)


def detect(a, b, sea, where):
    if sea.mean() < 0.002:
        return []
    caps = [np.percentile(x[::3, ::3][sea[::3, ::3]], 99.5) for x in (a, b)]
    found = []
    for top in range(0, len(a), ROWS):
        lo, hi = max(0, top - EDGE), min(len(a), top + ROWS + EDGE)
        for f in _patches(a[lo:hi].astype("f4"), b[lo:hi].astype("f4"), sea[lo:hi], caps):
            if top <= f[2] + lo < top + ROWS:  # the overlap belongs to the neighbour
                x, y = where(np.array([f[2] + lo]), np.array([f[3]]))
                found.append([round(float(y[0]), 4), round(float(x[0]), 4), f[0], f[1], f[2] + lo, f[3]])
    # A very strong reflector throws faint copies around itself; keep only the strongest within 400 m.
    found.sort(key=lambda f: -f[3])
    keep = []
    for f in found:
        if not any(math.hypot(f[4] - k[4], f[5] - k[5]) < 40 and k[3] > 3 * f[3] for k in keep):
            keep.append(f)
    return [f[:4] for f in keep]


def _patches(a, b, sea, caps):
    if not sea.any():
        return []
    za, zb = (_bright(x, sea, c) for x, c in zip((a, b), caps))
    hit = nd.binary_closing((za > SIGMA) & (zb > SIGMA) & sea, iterations=2)
    label, _ = nd.label(hit, np.ones((3, 3)))
    out = []
    for i, sl in enumerate(nd.find_objects(label), 1):
        yy, xx = np.nonzero(label[sl] == i)
        if len(yy) < MIN_PIXELS:
            continue
        yy, xx = yy + sl[0].start, xx + sl[1].start
        smeared = 4 * math.sqrt(max(np.linalg.eigvalsh(np.cov(np.vstack([yy, xx])))[1], 0.1)) * 10
        if smeared <= MAX_SMEAR_M:
            out.append((length_m(smeared), round(float(np.minimum(za, zb)[yy, xx].max()), 1), yy.mean(), xx.mean()))
    return out
