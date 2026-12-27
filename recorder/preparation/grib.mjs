// Reads one field from a GRIB2 message packed the way NOAA packs its forecast model: template 5.3, complex packing with
// spatial differencing, on a regular latitude and longitude grid. Anything else is refused, never guessed at.
export function readGrid(buf) {
  if (buf.length < 100 || buf.toString('latin1', 0, 4) !== 'GRIB' || buf[7] !== 2) throw new Error('not a GRIB2 message');
  const sec = {};
  for (let i = 16; i + 5 < buf.length && buf.toString('latin1', i, i + 4) !== '7777';) {
    const len = buf.readUInt32BE(i);
    if (len < 5) throw new Error('broken GRIB2 section');
    sec[buf[i + 4]] = buf.subarray(i, i + len); i += len;
  }
  const g = sec[3], d = sec[5], b = sec[6], v = sec[7];
  if (!g || !d || !b || !v) throw new Error('GRIB2 section missing');
  if (g.readUInt16BE(12) !== 0) throw new Error('not a latitude and longitude grid');
  if (d.readUInt16BE(9) !== 3) throw new Error(`packing ${d.readUInt16BE(9)} is not supported`);
  if (b[5] !== 255) throw new Error('grids with a mask are not supported');
  if (d[22] !== 0) throw new Error('missing values are not supported');
  const signed = (x, o, n) => { let r = x[o] & 127; for (let i = 1; i < n; i++) r = r * 256 + x[o + i]; return x[o] & 128 ? -r : r; };
  const ni = g.readUInt32BE(30), nj = g.readUInt32BE(34), la1 = signed(g, 46, 4) / 1e6, lo1 = signed(g, 50, 4) / 1e6, di = g.readUInt32BE(63) / 1e6, dj = g.readUInt32BE(67) / 1e6;
  if (g[71] !== 0) throw new Error('unexpected order of grid points');
  const n = d.readUInt32BE(5), ref = d.readFloatBE(11), E = 2 ** signed(d, 15, 2), D = 10 ** signed(d, 17, 2), bits = d[19];
  const groups = d.readUInt32BE(31), refWidth = d[35], widthBits = d[36], refLen = d.readUInt32BE(37), lenStep = d[41], lastLen = d.readUInt32BE(42), lenBits = d[46], order = d[47], extra = d[48];
  if (order !== 1 && order !== 2) throw new Error('unexpected differencing order');
  if (n !== ni * nj) throw new Error('grid size does not match');
  let o = 5; const first = [];
  for (let i = 0; i < order; i++) { first.push(signed(v, o, extra)); o += extra; }
  const min = signed(v, o, extra); o += extra;
  let pos = o * 8;
  const take = (w) => { let r = 0; while (w > 0) { const f = 8 - (pos & 7), k = Math.min(f, w); r = r * 2 ** k + ((v[pos >> 3] >> (f - k)) & ((1 << k) - 1)); pos += k; w -= k; } return r; };
  const align = () => { pos = (pos + 7) & ~7; };
  const list = (w) => { const r = Array.from({ length: groups }, () => take(w)); align(); return r; };
  const refs = list(bits), widths = list(widthBits).map((x) => x + refWidth), lens = list(lenBits).map((x) => x * lenStep + refLen);
  lens[groups - 1] = lastLen;
  if (lens.reduce((a, x) => a + x, 0) !== n) throw new Error('group lengths do not add up');
  const x = new Float64Array(n); let k = 0;
  for (let q = 0; q < groups; q++) for (let j = 0; j < lens[q]; j++) x[k++] = refs[q] + take(widths[q]) + min;
  if (pos > v.length * 8) throw new Error('GRIB2 data ends early');
  for (let i = 0; i < order; i++) x[i] = first[i];
  for (let i = order; i < n; i++) x[i] += order === 1 ? x[i - 1] : 2 * x[i - 1] - x[i - 2];
  for (let i = 0; i < n; i++) x[i] = (ref + x[i] * E) / D;
  return { ni, nj, values: x, at: (lat, lon) => x[Math.round((la1 - lat) / dj) * ni + (Math.round((((lon - lo1) % 360) + 360) % 360 / di) % ni)] };
}
