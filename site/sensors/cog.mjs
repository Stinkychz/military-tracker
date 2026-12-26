// Reads a small window from a Sentinel-2 image without downloading the 300 MB file. Runs in the browser and in Node.
// Supports what the sentinel-cogs archive uses: classic little-endian TIFF, tiled, deflate, 8-bit or 16-bit samples side by side.
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8 };

async function range(url, from, length) {
  const r = await fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` }, signal: AbortSignal.timeout(20000) });
  if (r.status !== 206) throw new Error(`image server answered ${r.status}`);
  return new DataView(await r.arrayBuffer());
}
async function inflate(view) {
  const s = new Blob([view]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Reads the first image directory: the full-size picture. */
export async function openCog(url) {
  let v = await range(url, 0, 65536);
  if (v.getUint16(0, true) !== 0x4949 || v.getUint16(2, true) !== 42) throw new Error('not a TIFF this reader knows');
  const at = v.getUint32(4, true), n = v.getUint16(at, true), tag = {};
  for (let i = 0; i < n; i++) {
    const p = at + 2 + i * 12, type = v.getUint16(p + 2, true), count = v.getUint32(p + 4, true), size = (SIZE[type] || 1) * count;
    const off = size <= 4 ? p + 8 : v.getUint32(p + 8, true);
    tag[v.getUint16(p, true)] = { type, count, off, size };
  }
  const num = async (id, i = 0) => {
    const t = tag[id];
    if (!t) return undefined;
    const step = SIZE[t.type], pos = t.off + i * step;
    const w = pos + step <= v.byteLength ? [v, pos] : [await range(url, pos, step), 0];
    return t.type === 3 ? w[0].getUint16(w[1], true) : t.type === 12 ? w[0].getFloat64(w[1], true) : t.type === 1 ? w[0].getUint8(w[1]) : w[0].getUint32(w[1], true);
  };
  const g = { url, num, width: await num(256), height: await num(257), bands: (await num(277)) ?? 1, tw: await num(322), th: await num(323), predictor: (await num(317)) ?? 1 };
  const compression = await num(259), planar = (await num(284)) ?? 1, bits = await num(258);
  if (![8, 32946].includes(compression) || planar !== 1 || ![8, 16].includes(bits) || !g.tw || ![1, 2].includes(g.predictor)) throw new Error('image layout not supported');
  g.bits = bits;
  g.scale = await num(33550, 0); g.west = await num(33922, 3); g.north = await num(33922, 4);
  if (!g.scale) throw new Error('image has no map position');
  return g;
}

async function tile(g, tx, ty) {
  const i = ty * Math.ceil(g.width / g.tw) + tx, len = await g.num(325, i);
  if (!len) return null; // empty tile: no data there
  const raw = await inflate(await range(g.url, await g.num(324, i), len)), px = g.bits === 16 ? new Uint16Array(raw.buffer, raw.byteOffset, raw.length >> 1) : raw, row = g.tw * g.bands;
  if (g.predictor === 2) for (let y = 0; y < g.th; y++) for (let x = g.bands; x < row; x++) px[y * row + x] += px[y * row + x - g.bands];
  return px;
}

/** Cuts a square of `size` pixels centred on a UTM point. Pixels outside the image stay 0. */
export async function cut(g, east, north, size) {
  const x0 = Math.round((east - g.west) / g.scale - size / 2), y0 = Math.round((g.north - north) / g.scale - size / 2);
  const data = new (g.bits === 16 ? Uint16Array : Uint8Array)(size * size * g.bands), jobs = [];
  const tx1 = Math.min(Math.ceil(g.width / g.tw) - 1, Math.floor((x0 + size - 1) / g.tw)), ty1 = Math.min(Math.ceil(g.height / g.th) - 1, Math.floor((y0 + size - 1) / g.th));
  for (let ty = Math.max(0, Math.floor(y0 / g.th)); ty <= ty1; ty++) for (let tx = Math.max(0, Math.floor(x0 / g.tw)); tx <= tx1; tx++) {
    jobs.push(tile(g, tx, ty).then((px) => {
      if (!px) return;
      const xa = Math.max(x0, tx * g.tw), xb = Math.min(x0 + size, (tx + 1) * g.tw, g.width);
      for (let y = Math.max(y0, ty * g.th); y < Math.min(y0 + size, (ty + 1) * g.th, g.height); y++) {
        const s = ((y - ty * g.th) * g.tw + xa - tx * g.tw) * g.bands;
        data.set(px.subarray(s, s + (xb - xa) * g.bands), ((y - y0) * size + xa - x0) * g.bands);
      }
    }));
  }
  await Promise.all(jobs);
  return { size, bands: g.bands, data };
}

/** Latitude and longitude to UTM metres, for an EPSG code of 326xx (north) or 327xx (south). Good to about a metre. */
export function toUtm(lat, lon, epsg) {
  const zone = epsg % 100, south = Math.floor(epsg / 100) === 327;
  if (!south && Math.floor(epsg / 100) !== 326) throw new Error('not a UTM code');
  const a = 6378137, e2 = 0.00669437999014, k0 = 0.9996, r = Math.PI / 180, ep = e2 / (1 - e2);
  const p = lat * r, l = (lon - (zone * 6 - 183)) * r, N = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), T = Math.tan(p) ** 2, C = ep * Math.cos(p) ** 2, A = l * Math.cos(p);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  return {
    east: 500000 + k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep) * A ** 5 / 120),
    north: (south ? 1e7 : 0) + k0 * (M + N * Math.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep) * A ** 6 / 720)),
  };
}

/** The ready-made picture turns pale desert pure white. True when over a quarter of the pixels are lost that way. */
export function washedOut(data, bands) {
  let n = 0;
  for (let i = 0; i < data.length; i += bands) if (data[i] === 255) n++;
  return n * bands > data.length / 4;
}

/** Red, green and blue measurements to one 8-bit picture, with one brightness scale for all three so colours stay true. */
export function stretch(cuts) {
  const seen = cuts.flatMap((c) => Array.from(c.data).filter((v, i) => v && i % 7 === 0)).sort((a, b) => a - b);
  const lo = seen[Math.floor(seen.length * 0.01)] ?? 0, hi = Math.max(lo + 1, seen[Math.floor(seen.length * 0.99)] ?? 1);
  const data = new Uint8ClampedArray(cuts[0].data.length * 3);
  cuts.forEach((c, b) => c.data.forEach((v, i) => { data[i * 3 + b] = v ? (255 * (v - lo)) / (hi - lo) : 0; }));
  return { data, bands: 3 };
}

/** Draws one entry of data/sensor-photos.json on a canvas. `size` is in 10 m pixels: 400 covers 4 km. */
export async function drawPhoto(canvas, shot, lat, lon, size = 400) {
  if (!shot.image.startsWith('https://sentinel-cogs.s3.us-west-2.amazonaws.com/')) throw new Error('unexpected image address');
  const p = toUtm(lat, lon, shot.epsg), read = async (u) => cut(await openCog(u), p.east, p.north, size);
  let { data, bands } = await read(shot.image);
  if (washedOut(data, bands)) ({ data, bands } = stretch(await Promise.all(['B04', 'B03', 'B02'].map((b) => read(shot.image.replace(/TCI\.tif$/, `${b}.tif`))))));
  const img = new ImageData(size, size);
  for (let i = 0; i < size * size; i++) { img.data.set(data.subarray(i * bands, i * bands + 3), i * 4); img.data[i * 4 + 3] = 255; }
  canvas.width = canvas.height = size;
  canvas.getContext('2d').putImageData(img, 0, 0);
}
