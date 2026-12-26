const rad = Math.PI / 180;
export function km(aLat, aLon, bLat, bLon) {
  const s = Math.sin((bLat - aLat) * rad / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin((bLon - aLon) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}
export const validPos = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
  && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
/** An older fix (flag o) repeats a position the recorder may already have in full; it is only news if clearly later. */
export const isNewer = (pos, lastT) => pos.t >= lastT + (pos.flag?.includes('o') ? 60 : 0);
export const iso = (t) => new Date(t * 1000).toISOString();
export const dayOf = (t) => iso(t).slice(0, 10);
export const hourOf = (t) => iso(t).slice(11, 13);
