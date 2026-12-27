// Where the sun and moon are, and which parts of the coming nights are truly dark. Short formulas (Astronomical Almanac,
// low precision: about 0.3 degrees for the moon). No network.
const R = Math.PI / 180, { sin, cos, tan, asin, atan2, acos } = Math;
const wrap = (d) => ((d % 360) + 360) % 360;
const days = (ms) => ms / 86400e3 - 10957.5; // since noon UTC on 1 January 2000
const equator = (lon, lat) => { const e = 23.439 * R; return { ra: atan2(sin(lon) * cos(e) - tan(lat) * sin(e), cos(lon)), dec: asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon)) }; };
function sunAt(n) { const g = wrap(357.528 + 0.9856003 * n) * R, lon = (wrap(280.46 + 0.9856474 * n) + 1.915 * sin(g) + 0.02 * sin(2 * g)) * R; return { lon, lat: 0 }; }
function moonAt(n) {
  const M = wrap(134.963 + 13.064993 * n) * R, F = wrap(93.272 + 13.22935 * n) * R, D = wrap(297.85 + 12.190749 * n) * R, S = wrap(357.529 + 0.98560028 * n) * R;
  return { lon: (wrap(218.316 + 13.176396 * n) + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(S)) * R, lat: 5.128 * sin(F) * R };
}
function height(p, n, lat, lon) {
  const { ra, dec } = equator(p.lon, p.lat), h = wrap(280.46062 + 360.98564737 * n + lon) * R - ra;
  return asin(sin(lat * R) * sin(dec) + cos(lat * R) * cos(dec) * cos(h)) / R;
}
/** Height of the sun and moon above the horizon in degrees, and the lit share of the moon from 0 to 1. */
export function sky(ms, lat, lon) {
  const n = days(ms), s = sunAt(n), m = moonAt(n);
  return { sun: height(s, n, lat, lon), moon: height(m, n, lat, lon), lit: (1 - cos(acos(cos(m.lat) * cos(m.lon - s.lon)))) / 2 };
}
const STEP = 15 * 60e3, H = 3600e3;
export const DARK_SUN = -12; // end of nautical twilight: the horizon can no longer be made out
export const THIN = 0.1; // a moon less lit than this gives almost no light
/** The nights that start after `from`: [{ from, to, hours, dark, lit }]. dark = hours with no useful moonlight, longest unbroken stretch in darkFrom and darkTo. */
export function nights(from, count, lat, lon) {
  const out = []; let cur = null, wasDay = false;
  for (let t = Math.ceil(from / STEP) * STEP; out.length < count && t < from + (count + 2) * 24 * H; t += STEP) {
    const s = sky(t, lat, lon);
    if (s.sun >= DARK_SUN) { wasDay = true; if (cur) { out.push(finish(cur, t)); cur = null; } continue; }
    if (!wasDay) continue; // a night already under way is skipped, so every night listed is whole
    cur ||= { from: t, steps: [] };
    cur.steps.push({ t, lit: s.lit, dark: s.moon < 0 || s.lit < THIN });
  }
  return out;
}
function finish(c, to) {
  let best = [0, 0, 0], start = null;
  for (const s of [...c.steps, { t: to, dark: false }]) {
    if (s.dark) start ??= s.t;
    else if (start != null) { if (s.t - start > best[0]) best = [s.t - start, start, s.t]; start = null; }
  }
  return { from: c.from, to, hours: (to - c.from) / H, dark: c.steps.filter((s) => s.dark).length * STEP / H, darkFrom: best[0] ? best[1] : null, darkTo: best[0] ? best[2] : null, lit: c.steps[c.steps.length >> 1].lit };
}
