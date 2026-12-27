// Where a ship or aircraft probably is right now, worked out from its last real signal: straight on, at the same speed and course.
// It stops when that guess is no longer better than the last known place. Measured on recorded military flights of 10, 18 and 23 December 2026:
// 5 minutes after a signal half the guesses were within 2 km (the last place itself was 30 km off), after 7 minutes within 6 km, after 10 minutes 36 km, no better than not moving it.
export const LIMIT = {aircraft: 8 * 6e4, ship: 30 * 6e4};
const RAD = Math.PI / 180, R = 6371;

/** {lat, lon} for time t, or null when the asset should stay at its last signal. */
export function project(x, t) {
  const air = x.layer !== 'ship', age = t - x.seen, course = air ? x.hdg : x.cog ?? x.hdg;
  if (!(age >= 0) || age > LIMIT[air ? 'aircraft' : 'ship'] || x.lastSeen || !(x.kt >= (air ? 40 : 1)) || x.kt > 2500 || !Number.isFinite(course) || (air && x.alt === 0)) return null;
  const d = x.kt * 1.852 * age / 36e5 / R, a = x.lat * RAD, h = course * RAD, b = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(h));
  const lon = x.lon + Math.atan2(Math.sin(h) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(b)) / RAD;
  return {lat: b / RAD, lon: (lon + 540) % 360 - 180};
}
/** The asset as it should be drawn at t. `signal` keeps the last real position; `ended` marks one that was moving and has been silent too long to follow. */
export function placed(x, t) {
  if (!x.live || x.lastSeen) return x;
  const p = project(x, t); if (p) return {...x, ...p, projected: true, signal: {lat: x.lat, lon: x.lon}};
  const air = x.layer !== 'ship'; return x.kt >= (air ? 40 : 1) && x.alt !== 0 && t - x.seen > LIMIT[air ? 'aircraft' : 'ship'] ? {...x, ended: true} : x;
}
/** Age of a signal to the second, for a number that counts up on screen. */
export function ageText(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60);
  return s < 60 ? `${s} s` : m < 60 ? `${m} min ${s % 60} s` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor(m / 60) % 24} h`;
}
