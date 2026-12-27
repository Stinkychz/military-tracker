// Ships found by radar satellite, and the satellite photos of naval bases.
import {el, link, agoMin, fmtDay, fmtBoth, dayMs, DAY} from './util.js';
import {db, opt} from './data.js';

/** A satellite comes back to a sea after 1 to 12 days, and ships under way have left by then. Only passes this recent are drawn. */
export const RADAR_DAYS = 2;
/** Seas searched by radar satellite, with every ship found on the newest pass. Areas whose turbines, platforms and reefs are not mapped yet are left out. */
export async function loadRadar(ships = false) {
  const [f, p] = await Promise.all([ships ? opt('satellite/latest.json', true, true) : null, opt('satellite/photos.json', true, true)]);
  if (f) db.radar = (f.areas || []).filter(a => a.shipsAt && a.fixedPasses && Array.isArray(a.box)).map(a => {
    const id = 'radar-' + a.id, seen = Date.parse(a.shipsAt), pass = (a.passes || []).find(q => q.id === a.shipsPass) || {}, [x0, y0, x1, y1] = a.box;
    return {...a, id, isRadarArea: true, seen, cover: pass.cover ?? null, lat: (y0 + y1) / 2, lon: (x0 + x1) / 2,
      found: (a.ships || []).map(([lat, lon, lengthM, strength, seenBefore], i) => ({id: `${id}-${i}`, isRadar: true, name: 'Unidentified ship', lat, lon, lengthM, seenBefore, seen, area: id}))};
  });
  if (p) db.photos = (p.photos || []).filter(x => x.corners?.length === 4).map(x => ({...x, lat: (x.corners[0][1] + x.corners[2][1]) / 2, lon: (x.corners[0][0] + x.corners[2][0]) / 2}));
}
export const radarAt = t => db.radar.filter(a => t >= a.seen && t - a.seen < RADAR_DAYS * DAY);
/** Said on the layer's own page, with the seas whose newest pass is too old to draw. */
export function radarPage(t, {many}) {
  const old = db.radar.filter(a => t - a.seen >= RADAR_DAYS * DAY).sort((a, b) => b.seen - a.seen);
  return [el('p', {text: `A radar satellite photographed these seas in the past ${RADAR_DAYS} days. Each ring is where some ship was at that moment, not where it is now, and radar can’t tell whose it is, or a warship from a cargo ship.`}),
    old.length ? el('details', {}, el('summary', {text: `Not drawn, last pass too long ago, ${old.length}`}), many(old)) : null];
}
/** The newest clear satellite photo that shows this base, if there is one. */
export const photoOf = b => db.photos.map(p => ({p, d: Math.hypot(p.lat - b.lat, (p.lon - b.lon) * Math.cos(b.lat * Math.PI / 180))})).filter(x => x.d < 0.035).sort((a, b) => a.d - b.d)[0]?.p || null;
export const subRadar = x => x.isRadar ? `About ${x.lengthM} m long, seen ${agoMin(x.seen, Date.now())}` : `${x.found.length} ships, seen ${agoMin(x.seen, Date.now())}`;
export const findRadar = id => id.startsWith('radar-') ? db.radar.find(a => a.id === id) || db.radar.flatMap(a => a.found).find(s => s.id === id) : null;
const share = v => v == null ? '' : v >= 0.95 ? 'all of it' : `about ${Math.round(v * 100)}% of it`;
export function viewRadar(s, {row, dl}) {
  const a = db.radar.find(x => x.id === s.area);
  return [el('h2', {text: 'Unidentified ship'}), el('p', {class: 'dim', text: `Seen by radar in the ${a.name}`}),
    el('div', {class: 'fresh'}, el('b', {text: `Seen ${agoMin(s.seen, Date.now())}`}), el('span', {class: 'dim', text: s.seenBefore >= 2 ? `Something was in the same spot on the ${s.seenBefore} passes before, so it is probably at anchor.` : 'It will have moved on if it was under way.'})),
    dl([['Time', fmtBoth(s.seen)], ['Length', `About ${s.lengthM} m`], ['Position', `${Math.abs(s.lat).toFixed(3)}°${s.lat < 0 ? 'S' : 'N'} ${Math.abs(s.lon).toFixed(3)}°${s.lon < 0 ? 'W' : 'E'}`]]),
    el('p', {class: 'small dim', text: 'Radar can’t tell a warship from a tanker. A moving ship appears up to about 1 km from its true place.'}), radarSource(), el('h3', {text: 'Found in the same search'}), row(a)];
}
const radarSource = () => el('p', {class: 'small'}, 'Source: ', link('https://sentinels.copernicus.eu/', 'Copernicus Sentinel-1'), '. ', link('https://github.com/Stinkychz/military-tracker/blob/main/recorder/satellite/accuracy.md', 'How accurate this is'));
export function viewRadarArea(a) {
  const big = a.found.filter(s => s.lengthM >= 150).length, past = [...(a.passes || [])].sort((x, y) => y.t.localeCompare(x.t));
  return [el('h2', {text: a.name}), el('p', {class: 'dim', text: 'Sea searched by radar satellite'}),
    el('div', {class: 'fresh'}, el('b', {text: `${a.found.length} ships, ${big} of them 150 m or longer`}), el('span', {class: 'dim', text: `Seen ${agoMin(a.seen, Date.now())}. The satellite covered ${share(a.cover)}.`})),
    el('p', {style: 'margin:12px 0', text: 'Radar works at night and through cloud, and sees ships that don’t broadcast. It can’t tell whose they are. Water within 300 m of land is not searched, and it finds only about half of boats under 50 m.'}), radarSource(),
    past.length ? el('h3', {text: 'Passes'}) : null, past.length ? el('ul', {class: 'past-list'}, past.slice(0, 20).map(p => el('li', {}, `${p.ships} ships, ${p.over150m} long ones`, el('div', {class: 'small dim', text: `${fmtBoth(Date.parse(p.t))}, saw ${share(p.cover)}`})))) : null];
}
/** The newest clear photo of a naval base, or null when there is none. */
export function basePhoto(b) {
  const p = photoOf(b); if (!p) return null;
  const day = fmtDay(dayMs(p.asOf)), img = el('img', {src: 'data/' + p.file, alt: `Satellite photo of ${p.name}, ${day}`, loading: 'lazy', width: 500, height: 500, class: 'photo'}), box = el('figure', {class: 'shot'}, img, el('figcaption', {class: 'small dim'}, `Satellite photo, ${day}. Large ships show, small boats don’t. `, link('https://sentinels.copernicus.eu/', 'Copernicus Sentinel-2')));
  img.addEventListener('error', () => box.remove()); return box;
}
