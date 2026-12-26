// Reads the points of one layer from a Mapbox vector tile (protobuf). Only what the ship tiles use.
const text = new TextDecoder();

function* fields(b, i = 0, end = b.length) {
  const num = () => { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; };
  while (i < end) {
    const k = num(), id = Math.floor(k / 8), w = k & 7;
    if (w === 0) yield [id, num()];
    else if (w === 2) { const n = num(); yield [id, b.subarray(i, i += n)]; }
    else if (w === 5) { yield [id, new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true)]; i += 4; }
    else if (w === 1) { yield [id, new DataView(b.buffer, b.byteOffset + i, 8).getFloat64(0, true)]; i += 8; }
    else throw new Error('Unreadable tile');
  }
}
const zig = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
const packed = (b) => { const out = []; for (let i = 0; i < b.length;) { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c > 127); out.push(v); } return out; };
function value(b) { for (const [id, v] of fields(b)) return id === 1 ? text.decode(v) : id === 6 ? zig(v) : id === 7 ? !!v : v; }

export function decodePoints(tile, layerName, z, x, y) {
  const out = [];
  for (const [id, layer] of fields(tile)) {
    if (id !== 3) continue;
    let name = '', extent = 4096; const keys = [], values = [], feats = [];
    for (const [f, v] of fields(layer)) {
      if (f === 1) name = text.decode(v); else if (f === 2) feats.push(v); else if (f === 3) keys.push(text.decode(v));
      else if (f === 4) values.push(value(v)); else if (f === 5) extent = v;
    }
    if (name !== layerName) continue;
    for (const f of feats) {
      let tags = [], geom = [], type = 0;
      for (const [k, v] of fields(f)) { if (k === 2) tags = packed(v); else if (k === 3) type = v; else if (k === 4) geom = packed(v); }
      if (type !== 1 || geom.length < 3) continue;
      const props = {}; for (let i = 0; i < tags.length; i += 2) props[keys[tags[i]]] = values[tags[i + 1]];
      const px = zig(geom[1]) / extent, py = zig(geom[2]) / extent;
      if (px < 0 || px >= 1 || py < 0 || py >= 1) continue; // the margin belongs to the next tile
      out.push({ props, lon: ((x + px) / 2 ** z) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py)) / 2 ** z))) * 180) / Math.PI });
    }
  }
  return out;
}
