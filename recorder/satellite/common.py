"""Shared access to free public satellite archives on AWS. No account or key."""
import json, math, re, time, urllib.parse, urllib.request
import rasterio

S1 = "https://sentinel-s1-l1c.s3.eu-central-1.amazonaws.com/"
S2 = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_%s%02d%s%03d_Map.tif"
CREDIT = "Contains modified Copernicus Sentinel data %s"


def gdal():
    return rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="1",
                        GDAL_HTTP_RETRY_CODES="ALL", GDAL_HTTP_TIMEOUT="30", GDAL_NUM_THREADS="4", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES")


def fetch(url, tries=3):
    for i in range(tries):
        try:
            return urllib.request.urlopen(url, timeout=30).read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(1 + i)


def folders(base, prefix):
    """Names directly under a prefix, all pages."""
    out, token = [], None
    while True:
        q = {"list-type": 2, "prefix": prefix, "delimiter": "/"} | ({"continuation-token": token} if token else {})
        x = fetch(base + "?" + urllib.parse.urlencode(q)).decode()
        out += [p[len(prefix):].strip("/") for p in re.findall(r"<CommonPrefixes><Prefix>([^<]+)</Prefix>", x)]
        m = re.search(r"<NextContinuationToken>([^<]+)<", x)
        if not m:
            return out
        token = m[1]


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))


def read_json(path, default):
    try:
        return json.loads(path.read_text())
    except FileNotFoundError:
        return default


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, separators=(",", ":"), ensure_ascii=False))
    tmp.replace(path)
