// Turns a colored map picture into areas of control: read the picture, name each spot by its color, and follow the borders.
import zlib from 'node:zlib';

/** Reads a PNG as Commons makes them: 8 bits a channel, not interlaced. Gives RGB bytes, laid over white where see-through. */
export function readPng(buf) {
  if (buf.length < 60 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  const idat = []; let w, h, type, palette, alpha;
  for (let p = 8; p < buf.length;) {
    const n = buf.readUInt32BE(p), k = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n);
    if (k === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || d[12] || ![0, 2, 3, 6].includes(type) || w * h > 2e7) throw new Error('a kind of PNG this cannot read'); }
    if (k === 'PLTE') palette = d; if (k === 'tRNS') alpha = d; if (k === 'IDAT') idat.push(d); if (k === 'IEND') break;
    p += 12 + n;
  }
  const c = { 0: 1, 2: 3, 3: 1, 6: 4 }[type], raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: (w * c + 1) * h }), row = w * c, px = new Uint8Array(row * h), rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], s = y * (row + 1) + 1, o = y * row;
    for (let i = 0; i < row; i++) {
      const a = i >= c ? px[o + i - c] : 0, b = y ? px[o + i - row] : 0, e = i >= c && y ? px[o + i - row - c] : 0;
      let v = 0;
      if (f === 1) v = a; else if (f === 2) v = b; else if (f === 3) v = (a + b) >> 1;
      else if (f === 4) { const q = a + b - e, x = Math.abs(q - a), z = Math.abs(q - b), u = Math.abs(q - e); v = x <= z && x <= u ? a : z <= u ? b : e; }
      px[o + i] = raw[s + i] + v;
    }
  }
  for (let i = 0; i < w * h; i++) {
    let r, g, b, a = 255;
    if (type === 3) { const n = px[i]; [r, g, b] = [palette[n * 3], palette[n * 3 + 1], palette[n * 3 + 2]]; a = alpha?.[n] ?? 255; }
    else if (type === 0) r = g = b = px[i];
    else { r = px[i * c]; g = px[i * c + 1]; b = px[i * c + 2]; if (c === 4) a = px[i * 4 + 3]; }
    rgb[i * 3] = r + (255 - r) * (255 - a) / 255; rgb[i * 3 + 1] = g + (255 - g) * (255 - a) / 255; rgb[i * 3 + 2] = b + (255 - b) * (255 - a) / 255;
  }
  return { w, h, rgb };
}

/** Where a place falls on the picture, as a part of its width and height. `fit` is [x at lon 0, x per degree, y at lat 0, y per degree]. */
export const onPicture = (fit, lon, lat) => [fit[0] + fit[1] * lon, fit[2] + fit[3] * lat];

/** A grid over a country: which cells lie inside its outline. */
export function countryGrid(polygons, step) {
  let [x1, y1, x2, y2] = [180, 90, -180, -90];
  for (const [r] of polygons) for (const [x, y] of r) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); }
  const lon = Math.floor(x1 / step) * step, lat = Math.floor(y1 / step) * step, w = Math.ceil((x2 - lon) / step), h = Math.ceil((y2 - lat) / step), land = new Uint8Array(w * h);
  // Row by row: the crossings of the outline with the middle of the row say where the country starts and stops.
  for (let j = 0; j < h; j++) {
    const y = lat + (j + 0.5) * step, cuts = [];
    for (const p of polygons) for (const r of p) for (let i = 1; i < r.length; i++) if ((r[i - 1][1] > y) !== (r[i][1] > y)) cuts.push(r[i - 1][0] + (y - r[i - 1][1]) * (r[i][0] - r[i - 1][0]) / (r[i][1] - r[i - 1][1]));
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.max(0, Math.ceil((cuts[k] - lon) / step - 0.5)); i < w && lon + (i + 0.5) * step < cuts[k + 1]; i++) land[j * w + i] = 1;
  }
  return { lon, lat, step, w, h, land };
}

/** Whether a point has a color. A color is [side, red, green, blue], or [side, 'hue', from, to, least saturation, most] for maps with hills shaded in. */
const near = (rgb, i, c, d = 6) => {
  if (c[1] !== 'hue') return Math.abs(rgb[i] - c[1]) <= d && Math.abs(rgb[i + 1] - c[2]) <= d && Math.abs(rgb[i + 2] - c[3]) <= d;
  const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2], max = Math.max(r, g, b), s = max - Math.min(r, g, b);
  if (max < 60 || s / max < c[4] || s / max > (c[5] ?? 1)) return false;
  const h = (60 * (max === r ? (g - b) / s : max === g ? 2 + (b - r) / s : 4 + (r - g) / s) + 360) % 360;
  return c[2] <= c[3] ? h >= c[2] && h < c[3] : h >= c[2] || h < c[3];
};
/**
 * Names every cell of the grid by the side whose color fills it. `colors` is [[side, r, g, b], ...]; side null is a color that means "not part of this", such as the sea and the neighbors.
 * A fifth value of true marks a color the picture also uses for its legend, which is no good for checking the fit.
 * `rest` is the side that holds whatever lies beyond the edge of the picture, for a map of part of a country.
 * Town names, roads and rivers cover small spots. Those take the side around them.
 */
export function readAreas(png, fit, grid, colors, { rest = null, speck = 8 } = {}) {
  const { w, h, step } = grid, names = [...new Set(colors.map((c) => c[0]).filter(Boolean))], out = new Int8Array(w * h).fill(-1), rx = Math.max(1, Math.abs(fit[1]) * step * png.w / 2), ry = Math.max(1, Math.abs(fit[3]) * step * png.h / 2);
  let hit = 0, all = 0;
  const vote = new Int32Array(names.length + 1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = j * w + i;
    if (!grid.land[c]) continue;
    const [fx, fy] = onPicture(fit, grid.lon + (i + 0.5) * step, grid.lat + (j + 0.5) * step), x = fx * png.w, y = fy * png.h;
    if (rest && (x < 0 || y < 0 || x >= png.w || y >= png.h)) { out[c] = names.indexOf(rest); continue; }
    vote.fill(0); all++;
    for (let v = Math.max(0, Math.floor(y - ry)); v <= Math.min(png.h - 1, y + ry); v++) for (let u = Math.max(0, Math.floor(x - rx)); u <= Math.min(png.w - 1, x + rx); u++) {
      const k = colors.find((q) => near(png.rgb, (v * png.w + u) * 3, q));
      if (k) vote[k[0] === null ? names.length : names.indexOf(k[0])]++;
    }
    let best = -1, n = 0;
    for (let k = 0; k <= names.length; k++) if (vote[k] > n) { n = vote[k]; best = k; }
    out[c] = best === -1 ? -1 : best === names.length ? -2 : best;
    if (best > -1 && best < names.length) hit++;
  }
  // Fill covered spots from their neighbors, and a thin rim where the picture's border and ours differ a little.
  for (let turn = 0; turn < 12; turn++) {
    const was = out.slice(); let changed = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c = j * w + i;
      if (!grid.land[c] || was[c] >= 0 || (was[c] === -2 && turn > 3)) continue;
      vote.fill(0);
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const x = i + u, y = j + v; if (x >= 0 && y >= 0 && x < w && y < h && was[y * w + x] >= 0) vote[was[y * w + x]]++; }
      let best = -1, n = 0; for (let k = 0; k < names.length; k++) if (vote[k] > n) { n = vote[k]; best = k; }
      if (n >= 3 || (n && was[c] === -1)) { out[c] = best; changed++; }
    }
    if (!changed) break;
  }
  // Specks (under `speck` cells) are the edges of letters and dots. They take the side they touch most.
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || out[s] < 0) continue;
    const group = [s]; seen[s] = 1; vote.fill(0);
    for (let k = 0; k < group.length; k++) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = group[k] % w + u, y = Math.floor(group[k] / w) + v, n = y * w + x;
      if (x < 0 || y < 0 || x >= w || y >= h || out[n] < 0) continue;
      if (out[n] !== out[s]) vote[out[n]]++; else if (!seen[n]) { seen[n] = 1; group.push(n); }
    }
    let best = -1, n = 0; for (let k = 0; k < names.length; k++) if (vote[k] > n) { n = vote[k]; best = k; }
    if (group.length < speck && best >= 0) for (const c of group) out[c] = best;
  }
  return { names, cells: out, filled: hit / all };
}

/** How well the picture's colored land and our outline of the country cover each other, 0 to 1. Falls when a map is cropped or redrawn. */
export function overlap(png, fit, polygons, colors, step = 0.1) {
  const g = countryGrid(polygons, step), pad = 8; let both = 0, either = 0;
  for (let j = -pad; j < g.h + pad; j++) for (let i = -pad; i < g.w + pad; i++) {
    const land = i >= 0 && j >= 0 && i < g.w && j < g.h && g.land[j * g.w + i] === 1;
    const [fx, fy] = onPicture(fit, g.lon + (i + 0.5) * step, g.lat + (j + 0.5) * step), u = Math.round(fx * png.w), v = Math.round(fy * png.h);
    const on = u >= 0 && v >= 0 && u < png.w && v < png.h, k = on && colors.find((q) => near(png.rgb, (v * png.w + u) * 3, q));
    if (!k || k[4] === true) continue; // ink, off the picture, or a color also used for the legend
    if (land && k[0]) both++;
    if (land || k[0]) either++;
  }
  return either ? both / either : 0;
}

/** The borders between unlike cells, in the form shapes.mjs works with. `label(cell)` gives the holder, or null for no one. */
export function gridEdges({ lon, lat, step, w, h }, label) {
  const out = [], at = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? null : label(j * w + i)), p = (i, j) => `${(lon + i * step).toFixed(3)},${(lat + j * step).toFixed(3)}`;
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const here = at(i, j), west = at(i - 1, j), south = at(i, j - 1);
    if (j < h && west !== here) out.push({ a: p(i, j), b: p(i, j + 1), left: west, right: here });
    if (i < w && south !== here) out.push({ a: p(i, j), b: p(i + 1, j), left: here, right: south });
  }
  return out;
}

/** Ground that changed hands between two readings, as connected pieces. Strips one or two cells wide are the picture being redrawn, not a gain, and are left out. */
export function pieces(grid, won) {
  const { w, h } = grid, root = new Int32Array(w * h).fill(-1), list = [];
  for (let s = 0; s < w * h; s++) {
    if (!won[s] || root[s] >= 0) continue;
    const id = list.length, cells = [s]; root[s] = id;
    let solid = false;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k], i = c % w, j = (c - i) / w; let around = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const x = i + u, y = j + v, n = y * w + x;
        if (x < 0 || y < 0 || x >= w || y >= h || !won[n]) continue;
        around++;
        if ((!u || !v) && root[n] < 0) { root[n] = id; cells.push(n); }
      }
      if (around === 9) solid = true;
    }
    list.push({ cells, solid });
  }
  return list.filter((p) => p.solid).map((p) => p.cells);
}
