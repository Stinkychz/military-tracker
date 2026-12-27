// The Earth itself: satellite pictures, mountains, daylight and the camera's tilt. The plain land and sea of map.js stay underneath, so the map still works when a picture can't be loaded.
import {TONE} from './icons.js';
// Free, without an account. NASA's pictures are in the public domain. EOX's 2016 mosaic is CC BY 4.0; its later years are not free for every use, so don't move to them. Mapterhorn's heights are open data.
const SOURCES = {
  far: {type: 'raster', tileSize: 256, maxzoom: 8, tiles: ['https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg']},
  near: {type: 'raster', tileSize: 256, maxzoom: 13, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg']},
  height: {type: 'raster-dem', tileSize: 512, maxzoom: 12, encoding: 'terrarium', tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp']},
};
/** Who made the pictures in view, for the page's list of sources. */
export const earthCredits = z => [['https://earthdata.nasa.gov/gibs', 'NASA Blue Marble'], ...(z >= NEAR ? [['https://cloudless.eox.at', 'EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0']] : []), ...(z >= HILLS ? [['https://mapterhorn.com/attribution/', 'Mapterhorn heights']] : [])];

const NEAR = 7, HILLS = 5.5, LEAN = [4, 6.5, 48]; // the tilt starts at zoom 4 and is full, 48 degrees, at 6.5
/** From far away the globe is seen straight on. Closer in the view leans back by itself, so mountains and models stand up. */
export const tiltFor = z => { const k = Math.max(0, Math.min(1, (z - LEAN[0]) / (LEAN[1] - LEAN[0]))); return LEAN[2] * k * k * (3 - 2 * k); };
/** Give this to the map as transformCameraUpdate: the tilt then follows every zoom, whoever makes it. */
export function tilting() {
  const t = {flat: false, camera: next => { const pitch = t.flat ? 0 : tiltFor(next.zoom); return Math.abs(pitch - next.pitch) > 0.01 ? {pitch} : {}; }}; return t;
}

/** Puts the pictures over the plain land, below everything that carries meaning. */
export function dressEarth(map, {over = 'border', small = false} = {}) {
  const ramp = (...v) => ['interpolate', ['linear'], ['zoom'], ...v];
  // Toned down, so that the markers stay the brightest things on the map.
  const look = {'raster-saturation': -0.28, 'raster-contrast': 0.06, 'raster-brightness-min': 0.05, 'raster-brightness-max': 0.92, 'raster-fade-duration': 200};
  map.addSource('earth-far', SOURCES.far); map.addLayer({id: 'earth-far', type: 'raster', source: 'earth-far', maxzoom: NEAR + 2, paint: look}, over);
  map.addSource('earth-near', SOURCES.near); map.addLayer({id: 'earth-near', type: 'raster', source: 'earth-near', minzoom: NEAR, paint: {...look, 'raster-brightness-max': 1, 'raster-contrast': 0.12, 'raster-opacity': ramp(NEAR, 0, NEAR + 1.2, 1)}}, over);
  map.setPaintProperty('border', 'line-color', '#c9d8ea'); map.setPaintProperty('border', 'line-opacity', ramp(1, 0.3, 5, 0.5));
  let hills = false, worn = false;
  const rise = () => {
    const want = !worn && !lean.flat && map.getZoom() >= HILLS; if (want === hills) return; hills = want;
    if (want && !map.getSource('height')) {
      map.addSource('height', SOURCES.height); map.addSource('shade', SOURCES.height);
      map.addLayer({id: 'shade', type: 'hillshade', source: 'shade', minzoom: HILLS, paint: {'hillshade-exaggeration': ramp(HILLS, 0, NEAR, 0.35), 'hillshade-shadow-color': TONE.space, 'hillshade-highlight-color': '#dfe9f5', 'hillshade-accent-color': TONE.space, 'hillshade-illumination-direction': 315}}, over);
    }
    map.setTerrain(want ? {source: 'height', exaggeration: 1.6} : null);
  };
  const lean = {flat: false, rise}; map.on('moveend', rise);
  // Mountains are the costliest part of the picture. A device that can't keep up while moving loses them, and keeps the rest.
  let last = 0, slow = 0, seen = 0;
  map.on('render', () => { const now = performance.now(), gap = now - last; last = now; if (!hills || worn || !map.isMoving() || gap > 400) return; seen++; if (gap > 48) slow++; if (seen < 90) return; if (slow > 45) { worn = true; rise(); } seen = slow = 0; });
  return lean;
}
