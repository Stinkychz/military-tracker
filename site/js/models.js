// 3D models of ships, aircraft and vehicles, built from plain shapes when first needed. Drawn for this project, so nothing here has another owner.
// Axes: x to starboard, y forward, z up. Every model is about 1 long or wide, with z = 0 at the waterline or the ground (aircraft: the middle of the body).
// They show a type, not one exact ship: a destroyer stands for destroyers, a four-engined transport for C-17s and the like.

// Red, green, blue, and a number that says how a part is painted: 0 as given, 0.3 the navy's deck paint, 0.5 its hull or skin paint, 1 the side's bold colour.
const HULL = [168, 180, 194, 0.5], SIDE = [150, 162, 176, 0.5], DECK = [96, 106, 118, 0.3], TOP = [205, 214, 224, 0.5], DARK = [38, 45, 54, 0], GLASS = [24, 34, 48, 0], MARK = [240, 244, 248, 0], GOLD = [240, 196, 84, 0], BODY = [196, 206, 216, 0.5], WING = [178, 190, 203, 0.5], METAL = [120, 130, 142, 0], BOLD = [210, 210, 210, 1];

function mesh() {
  const p = [], n = [], c = [];
  const cross = (a, b, d) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...q) || 1; return q.map(k => k / l); };
  const tri = (a, b, d, m, ns) => { const f = ns ? null : cross(a, b, d); [a, b, d].forEach((v, i) => { p.push(...v); n.push(...(ns ? ns[i] : f)); c.push(...m); }); return M; };
  const quad = (a, b, d, e, m, ns) => { tri(a, b, d, m, ns && [ns[0], ns[1], ns[2]]); return tri(a, d, e, m, ns && [ns[0], ns[2], ns[3]]); };
  const area = r => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
  // Fills an outline that may bend inwards, such as a carrier's deck.
  const fill = (ring, z, m, down) => {
    const r = area(ring) < 0 ? [...ring].reverse() : [...ring], side = (a, b, d) => (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]), at = v => [v[0], v[1], v[2] ?? z];
    for (let guard = 0; r.length > 2 && guard < 400; guard++) for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], d = r[(i + 1) % r.length]; if (side(a, b, d) <= 1e-9 && r.length > 3) continue;
      if (r.some(q => q !== a && q !== b && q !== d && side(a, b, q) >= 0 && side(b, d, q) >= 0 && side(d, a, q) >= 0)) continue;
      down ? tri(at(a), at(d), at(b), m) : tri(at(a), at(b), at(d), m); r.splice(i, 1); break;
    }
  };
  const M = {
    tri, quad, fill,
    /** An outline pulled up from z0 to z1. `flare` widens the top. */
    slab(ring, z0, z1, m, top = m, flare = 1) {
      const r = area(ring) < 0 ? [...ring].reverse() : ring, low = r.map(v => [v[0] / flare, v[1], z0]);
      r.forEach((a, i) => { const j = (i + 1) % r.length, b = r[j]; quad(low[i], low[j], [b[0], b[1], z1], [a[0], a[1], z1], m); });
      fill(r, z1, top); fill(low, z0, m, true); return M;
    },
    /** A block, optionally narrower at the top by `t` on each side. */
    box(x0, x1, y0, y1, z0, z1, m, t = 0, top = m) {
      const a = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], b = [[x0 + t, y0 + t, z1], [x1 - t, y0 + t, z1], [x1 - t, y1 - t, z1], [x0 + t, y1 - t, z1]];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(a[i], a[j], b[j], b[i], m); } quad(b[0], b[1], b[2], b[3], top); return M;
    },
    /** A round body along y: rings of [y, half width, half height, z]. */
    body(rings, m, s = 14, x = 0) {
      const at = ([y, w, h = w, z = 0], i) => { const a = i / s * 2 * Math.PI; return [x + Math.cos(a) * w, y, z + Math.sin(a) * h]; }, dir = i => { const a = i / s * 2 * Math.PI; return [Math.cos(a), 0, Math.sin(a)]; };
      for (let k = 1; k < rings.length; k++) for (let i = 0; i < s; i++) quad(at(rings[k - 1], i), at(rings[k], i), at(rings[k], i + 1), at(rings[k - 1], i + 1), typeof m === 'function' ? m(k, i / s) : m, [dir(i), dir(i), dir(i + 1), dir(i + 1)]);
      return M;
    },
    /** A wing or tail on both sides: root and tip as [x, front y, back y, z]. */
    wing(root, tip, thick, m, both = true) {
      for (const f of both ? [1, -1] : [1]) {
        const [a, b, d, e] = [[f * root[0], root[1], root[3]], [f * tip[0], tip[1], tip[3]], [f * tip[0], tip[2], tip[3]], [f * root[0], root[2], root[3]]], up = (v, k) => [v[0], v[1], v[2] + k], t = thick / 2, q = thick / 5;
        const T = [up(a, t), up(b, q), up(d, q), up(e, t)], B = [up(a, -t), up(b, -q), up(d, -q), up(e, -t)], Q = (w, x, y, z) => f > 0 ? quad(w, z, y, x, m) : quad(w, x, y, z, m);
        Q(...T); Q(B[3], B[2], B[1], B[0]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; Q(B[i], B[j], T[j], T[i]); }
      } return M;
    },
    /** An upright fin at x: outline of [y, z], leaning out by `lean`. */
    fin(ring, thick, m, x = 0, lean = 0) {
      const z0 = Math.min(...ring.map(v => v[1])), side = f => ring.map(([y, z]) => [x + lean * (z - z0) + f * thick / 2, y, z]), a = side(1), b = side(-1), both = (u, v, w) => { tri(u, v, w, m); tri(u, w, v, m); };
      for (let i = 1; i < a.length - 1; i++) { both(a[0], a[i], a[i + 1]); both(b[0], b[i], b[i + 1]); }
      a.forEach((v, i) => { const j = (i + 1) % a.length; both(v, a[j], b[j]); both(v, b[j], b[i]); }); return M;
    },
    /** An upright drum. */
    drum(x, y, r, z0, z1, m, r1 = r, s = 14, top = m) {
      for (let i = 0; i < s; i++) { const [a, b] = [i, i + 1].map(k => k / s * 2 * Math.PI), P = (t, q, z) => [x + Math.cos(t) * q, y + Math.sin(t) * q, z], N = t => [Math.cos(t), Math.sin(t), 0]; quad(P(a, r, z0), P(b, r, z0), P(b, r1, z1), P(a, r1, z1), m, [N(a), N(b), N(b), N(a)]); tri([x, y, z1], P(a, r1, z1), P(b, r1, z1), top); tri([x, y, z0], P(b, r, z0), P(a, r, z0), m); } return M;
    },
    /** A flat strip painted on a deck, from one point to another. */
    line(x0, y0, x1, y1, w, z, m) { const l = Math.hypot(x1 - x0, y1 - y0), a = -(y1 - y0) / l * w / 2, b = (x1 - x0) / l * w / 2; quad([x0 - a, y0 - b, z], [x1 - a, y1 - b, z], [x1 + a, y1 + b, z], [x0 + a, y0 + b, z], m); return M; },
    add(o, x, y, z, k, turn = 0) { const s = Math.sin(turn), q = Math.cos(turn), R = (a, b) => [a * q - b * s, a * s + b * q]; for (let i = 0; i < o.p.length; i += 3) { const [a, b] = R(o.p[i], o.p[i + 1]), [u, v] = R(o.n[i], o.n[i + 1]); p.push(x + a * k, y + b * k, z + o.p[i + 2] * k); n.push(u, v, o.n[i + 2]); } c.push(...o.c); return M; },
    done: () => ({p, n, c}),
  };
  return M;
}

// --- ships. The hull is a set of cross-sections: [y, half width at the deck, half width at the water, deck height].
function hull(M, st, side = SIDE, deck = DECK) {
  for (let i = 1; i < st.length; i++) {
    const [a, b] = [st[i - 1], st[i]];
    for (const f of [1, -1]) {
      const low = s => [f * s[2], s[0] - (s[4] || 0), 0], keel = s => [f * s[2] * 0.7, s[0] - (s[4] || 0) * 1.6, -0.012], top = s => [f * s[1], s[0], s[3]], Q = (w, x, y, z, m) => f > 0 ? M.quad(w, x, y, z, m) : M.quad(w, z, y, x, m);
      Q(low(a), low(b), top(b), top(a), side); Q(keel(a), keel(b), low(b), low(a), DARK); const up = (v, w, k) => v.map((q, i) => q + (w[i] - q) * k), o = f * 0.0016, out = v => [v[0] + o, v[1], v[2]]; Q(out(up(low(a), top(a), 0.62)), out(up(low(b), top(b), 0.62)), out(top(b)), out(top(a)), BOLD);
    }
    M.quad([a[1], a[0], a[3]], [b[1], b[0], b[3]], [-b[1], b[0], b[3]], [-a[1], a[0], a[3]], deck);
  }
  const s = st[0]; M.quad([s[2], s[0], 0], [s[1], s[0], s[3]], [-s[1], s[0], s[3]], [-s[2], s[0], 0], side); return M;
}
const gun = (M, y, z, k = 1) => M.box(-0.011 * k, 0.011 * k, y - 0.014 * k, y + 0.014 * k, z, z + 0.014 * k, TOP, 0.003 * k).box(-0.0022 * k, 0.0022 * k, y + 0.012 * k, y + 0.055 * k, z + 0.007 * k, z + 0.011 * k, METAL);
const mast = (M, y, z, h, w = 0.02) => M.box(-w / 2, w / 2, y - w / 2, y + w / 2, z, z + h, TOP, w * 0.36).box(-0.024, 0.024, y - 0.003, y + 0.003, z + h * 0.62, z + h * 0.67, METAL).drum(0, y, 0.006, z + h, z + h + 0.01, METAL);
const pad = (M, y, z, r) => { for (let i = 0; i < 20; i++) { const [a, b] = [i, i + 1].map(k => k / 20 * 2 * Math.PI); M.quad([Math.cos(a) * r, y + Math.sin(a) * r, z], [Math.cos(b) * r, y + Math.sin(b) * r, z], [Math.cos(b) * r * 0.84, y + Math.sin(b) * r * 0.84, z], [Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84, z], MARK); } return M.line(-r * 0.5, y, r * 0.5, y, r * 0.16, z, MARK).line(-r * 0.5, y - r * 0.4, -r * 0.5, y + r * 0.4, r * 0.16, z, MARK).line(r * 0.5, y - r * 0.4, r * 0.5, y + r * 0.4, r * 0.16, z, MARK); };

function flatTop(M, ramp) {
  const dz = 0.05, deck = ramp ? [[-0.05, 0.4], [-0.045, 0.5], [0.045, 0.5], [0.055, 0.38], [0.085, 0.2], [0.085, -0.34], [0.06, -0.47], [-0.055, -0.49], [-0.095, -0.38], [-0.1, 0.02], [-0.07, 0.16]]
    : [[-0.034, 0.5], [0.05, 0.5], [0.06, 0.36], [0.1, 0.2], [0.105, -0.3], [0.08, -0.36], [0.075, -0.47], [-0.06, -0.49], [-0.075, -0.4], [-0.125, -0.24], [-0.13, 0.12], [-0.055, 0.24]];
  hull(M, [[-0.48, 0.05, 0.042, 0.036], [-0.3, 0.062, 0.055, 0.036], [0.2, 0.062, 0.052, 0.036], [0.36, 0.05, 0.03, 0.036, 0.01], [0.49, 0.03, 0.002, 0.036, 0.045]], SIDE, DARK);
  M.slab(deck, 0.034, dz, HULL, DECK, 1.12);
  const z = dz + 0.0012;
  if (ramp) { M.quad([-0.044, 0.4, z], [0.05, 0.4, z], [0.044, 0.505, z + 0.026], [-0.044, 0.505, z + 0.026], HULL); M.tri([0.05, 0.4, dz], [0.044, 0.505, dz], [0.044, 0.505, z + 0.026], HULL); M.tri([-0.044, 0.4, dz], [-0.044, 0.505, z + 0.026], [-0.044, 0.505, dz], HULL); M.quad([-0.044, 0.505, dz], [-0.044, 0.505, z + 0.026], [0.044, 0.505, z + 0.026], [0.044, 0.505, dz], HULL); }
  // The landing strip runs at an angle, off to port.
  M.line(-0.028, -0.47, -0.104, 0.12, 0.004, z, MARK).line(0.026, -0.47, -0.062, 0.17, 0.004, z, MARK).line(-0.002, -0.46, -0.084, 0.14, 0.003, z, GOLD);
  if (!ramp) for (const x of [-0.01, 0.028]) M.line(x, 0.2, x, 0.485, 0.0035, z, MARK);
  for (const y of [-0.3, -0.27, -0.24, -0.21]) M.line(-0.052, y, 0.012, y + 0.004, 0.0022, z, MARK);
  // Lifts, the island with its bridge, funnel and radars, and aircraft parked along the edge.
  for (const [x, y] of [[0.085, 0.13], [0.085, -0.2]]) M.box(x - 0.016, x + 0.016, y - 0.026, y + 0.026, dz, z + 0.0006, METAL);
  M.box(0.056, 0.094, -0.1, 0.0, dz, dz + 0.042, HULL, 0.003).box(0.058, 0.09, -0.07, -0.006, dz + 0.042, dz + 0.062, TOP, 0.004, BOLD).box(0.056, 0.092, -0.024, -0.0045, dz + 0.048, dz + 0.056, GLASS).box(0.066, 0.086, -0.094, -0.074, dz + 0.042, dz + 0.066, DARK, 0.002);
  M.drum(0.074, -0.04, 0.005, dz + 0.062, dz + 0.108, TOP, 0.0025, 8).box(0.05, 0.098, -0.042, -0.038, dz + 0.084, dz + 0.088, METAL).box(0.06, 0.088, -0.022, -0.017, dz + 0.062, dz + 0.076, METAL);
  const jet = small(); for (const [x, y, t] of [[0.072, 0.31, 2.2], [0.078, 0.25, 2.2], [0.078, 0.06, 2.3], [0.08, -0.13, 2.3], [0.076, -0.26, 2.2], [0.066, -0.32, 2.2], [0.062, -0.38, 2.3], [-0.096, -0.18, -0.9], [-0.106, -0.1, -0.9], ...(ramp ? [] : [[0.028, 0.3, 0.05], [-0.01, 0.4, 0]])]) M.add(jet, x, y, dz + 0.007, 0.05, t);
  return M;
}
// A few flat pieces are enough for an aircraft standing on a deck.
let smallOne; const small = () => smallOne ??= mesh().body([[-0.45, 0.05], [0.1, 0.075], [0.55, 0.005]], BODY, 6).wing([0.05, 0.18, -0.28, 0], [0.38, -0.16, -0.3, 0], 0.03, WING).wing([0.05, -0.3, -0.48, 0], [0.2, -0.44, -0.54, 0], 0.02, WING).fin([[-0.22, 0.04], [-0.42, 0.24], [-0.5, 0.24], [-0.45, 0.04]], 0.02, WING).done();

const SHIPS = {
  carrier: () => flatTop(mesh(), false),
  rampcarrier: () => flatTop(mesh(), true),
  // The British carriers have two islands and a ramp.
  twincarrier() { const M = flatTop(mesh(), true), z = 0.05; return M.box(0.056, 0.092, -0.27, -0.2, z, z + 0.04, HULL, 0.003).box(0.058, 0.09, -0.262, -0.21, z + 0.04, z + 0.062, TOP, 0.004, BOLD).box(0.062, 0.084, -0.25, -0.222, z + 0.062, z + 0.082, DARK, 0.003).drum(0.074, -0.215, 0.004, z + 0.062, z + 0.105, TOP, 0.002, 8); },
  // A helicopter carrier: straight deck, square stern, the island amidships.
  amphib() {
    const M = hull(mesh(), [[-0.48, 0.062, 0.058, 0.055], [0.2, 0.062, 0.055, 0.055], [0.38, 0.05, 0.028, 0.055, 0.012], [0.49, 0.034, 0.002, 0.055, 0.04]], SIDE, DARK), dz = 0.068, z = dz + 0.0012;
    M.slab([[-0.045, 0.5], [0.05, 0.5], [0.074, 0.34], [0.076, -0.48], [-0.07, -0.48], [-0.072, 0.34]], 0.052, dz, HULL, DECK, 1.1).line(-0.05, -0.46, -0.05, 0.4, 0.0035, z, MARK).line(-0.012, -0.47, -0.012, 0.47, 0.003, z, GOLD);
    for (const y of [-0.36, -0.22, -0.08, 0.06, 0.2, 0.33]) { M.line(-0.045, y, -0.015, y, 0.003, z, MARK); }
    M.box(0.04, 0.072, -0.16, 0.1, dz, dz + 0.04, HULL, 0.003).box(0.042, 0.07, -0.02, 0.09, dz + 0.04, dz + 0.058, TOP, 0.003).box(0.04, 0.071, 0.07, 0.0915, dz + 0.044, dz + 0.052, GLASS).box(0.046, 0.066, -0.07, -0.04, dz + 0.04, dz + 0.062, DARK, 0.002).box(0.046, 0.066, -0.14, -0.115, dz + 0.04, dz + 0.058, DARK, 0.002).drum(0.056, 0.02, 0.005, dz + 0.058, dz + 0.105, TOP, 0.0025, 8).drum(0.056, -0.095, 0.004, dz + 0.04, dz + 0.085, TOP, 0.002, 8).box(0.036, 0.076, 0.018, 0.022, dz + 0.082, dz + 0.086, METAL);
    const h = MODEL('heli'), j = small(); for (const y of [-0.29, -0.15, 0.13]) M.add(h, -0.03, y, dz + 0.012, 0.075); for (const y of [-0.42, -0.35, -0.28]) M.add(j, 0.05, y, dz + 0.007, 0.05, 1.9); return M;
  },
  destroyer() {
    const M = hull(mesh(), [[-0.5, 0.052, 0.044, 0.034], [-0.3, 0.06, 0.05, 0.036], [0.0, 0.063, 0.052, 0.042], [0.2, 0.054, 0.036, 0.05, 0.006], [0.36, 0.034, 0.014, 0.058, 0.018], [0.5, 0.003, 0.001, 0.068, 0.05]]), d = 0.05;
    gun(M, 0.3, 0.053, 1.25); M.box(-0.026, 0.026, 0.2, 0.25, 0.044, 0.056, METAL); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) M.box(-0.022 + i * 0.0115, -0.0125 + i * 0.0115, 0.204 + j * 0.0145, 0.216 + j * 0.0145, 0.056, 0.0572, DARK);
    // The bridge block, with the flat radar faces, then funnels, hangar and helicopter deck.
    M.box(-0.053, 0.053, 0.055, 0.19, 0.04, 0.082, HULL, 0.008).box(-0.04, 0.04, 0.075, 0.176, 0.082, 0.112, TOP, 0.008).box(-0.034, 0.034, 0.16, 0.1745, 0.1, 0.108, GLASS); for (const f of [1, -1]) M.box(f > 0 ? 0.036 : -0.05, f > 0 ? 0.05 : -0.036, 0.14, 0.17, 0.078, 0.094, METAL, 0.004);
    mast(M, 0.09, 0.11, 0.075, 0.018); M.box(-0.044, 0.044, -0.2, 0.05, 0.038, 0.06, HULL, 0.005);
    for (const y of [0.012, -0.12]) M.box(-0.026, 0.026, y - 0.034, y + 0.026, 0.06, 0.098, TOP, 0.007).box(-0.016, 0.016, y - 0.024, y + 0.016, 0.098, 0.104, DARK);
    for (const f of [1, -1]) M.box(f * 0.02 - 0.007, f * 0.02 + 0.007, -0.07, -0.035, 0.06, 0.072, METAL); M.box(-0.045, 0.045, -0.3, -0.2, 0.036, 0.07, HULL, 0.004, DECK).box(-0.02, 0.02, -0.27, -0.23, 0.07, 0.0712, DARK).drum(0, -0.185, 0.008, 0.06, 0.082, MARK, 0.006, 10);
    return pad(M, -0.4, 0.0372, 0.034);
  },
  // Russian cruisers and destroyers: big missile tubes leaning up along both sides, a stepped pyramid of masts, a red-brown deck.
  missileship() {
    const M = hull(mesh(), [[-0.5, 0.052, 0.044, 0.04], [-0.3, 0.06, 0.05, 0.04], [0.02, 0.064, 0.052, 0.046], [0.24, 0.054, 0.034, 0.056, 0.008], [0.38, 0.034, 0.014, 0.066, 0.022], [0.5, 0.003, 0.001, 0.078, 0.06]]);
    gun(M, 0.35, 0.062, 1.5); M.box(-0.045, 0.045, 0.1, 0.25, 0.05, 0.095, HULL, 0.006).box(-0.034, 0.034, 0.12, 0.225, 0.095, 0.135, TOP, 0.006, BOLD).box(-0.03, 0.03, 0.212, 0.2245, 0.118, 0.13, GLASS); M.box(-0.022, 0.022, 0.12, 0.17, 0.135, 0.215, HULL, 0.013).box(-0.03, 0.03, 0.14, 0.15, 0.2, 0.226, METAL);
    for (const f of [1, -1]) for (let i = 0; i < 4; i++) { const y = -0.02 + i * 0.066, a = [f * 0.05, y - 0.05, 0.062], b = [f * 0.053, y + 0.055, 0.1], w = 0.0115; for (const [u, v, m] of [[[-w, 0], [w, 0], TOP], [[-w, w * 1.7], [w, w * 1.7], TOP], [[-w, 0], [-w, w * 1.7], TOP], [[w, 0], [w, w * 1.7], TOP]]) M.quad([a[0] + u[0], a[1], a[2] + u[1]], [b[0] + u[0], b[1], b[2] + u[1]], [b[0] + v[0], b[1], b[2] + v[1]], [a[0] + v[0], a[1], a[2] + v[1]], m); M.quad([b[0] - w, b[1], b[2]], [b[0] + w, b[1], b[2]], [b[0] + w, b[1], b[2] + w * 1.7], [b[0] - w, b[1], b[2] + w * 1.7], DARK); }
    M.box(-0.034, 0.034, -0.2, 0.08, 0.044, 0.085, HULL, 0.006).box(-0.026, 0.026, -0.12, -0.04, 0.085, 0.125, DARK, 0.007).box(-0.018, 0.018, -0.03, 0.02, 0.085, 0.17, HULL, 0.01).box(-0.032, 0.032, -0.012, -0.004, 0.158, 0.186, METAL).drum(0, -0.19, 0.022, 0.085, 0.112, MARK, 0.012, 12); M.box(-0.04, 0.04, -0.33, -0.23, 0.04, 0.078, HULL, 0.004, DECK); return pad(M, -0.41, 0.0412, 0.036);
  },
  // Chinese destroyers: smooth and stealthy, one tall sealed mast, flat radar faces around the bridge.
  stealthship() {
    const M = hull(mesh(), [[-0.5, 0.054, 0.046, 0.044], [-0.3, 0.062, 0.05, 0.046], [0.05, 0.064, 0.05, 0.05], [0.22, 0.054, 0.034, 0.056, 0.006], [0.37, 0.034, 0.013, 0.064, 0.02], [0.5, 0.003, 0.001, 0.074, 0.056]]);
    gun(M, 0.34, 0.06, 1.3); M.box(-0.03, 0.03, 0.23, 0.3, 0.054, 0.0625, METAL); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) M.box(-0.026 + i * 0.0135, -0.0145 + i * 0.0135, 0.234 + j * 0.016, 0.247 + j * 0.016, 0.0625, 0.0637, DARK);
    M.box(-0.06, 0.06, 0.04, 0.21, 0.048, 0.1, HULL, 0.016).box(-0.043, 0.043, 0.07, 0.19, 0.1, 0.132, TOP, 0.012).box(-0.034, 0.034, 0.172, 0.181, 0.112, 0.124, GLASS); for (const f of [1, -1]) M.box(f > 0 ? 0.04 : -0.054, f > 0 ? 0.054 : -0.04, 0.15, 0.185, 0.066, 0.092, METAL, 0.005); M.box(-0.026, 0.026, 0.09, 0.15, 0.132, 0.215, BOLD, 0.018).drum(0, 0.12, 0.005, 0.215, 0.235, METAL, 0.002, 8);
    M.box(-0.05, 0.05, -0.17, 0.04, 0.046, 0.07, HULL, 0.01).box(-0.03, 0.03, -0.1, 0.0, 0.07, 0.125, HULL, 0.014).box(-0.014, 0.014, -0.078, -0.022, 0.125, 0.13, DARK).box(-0.052, 0.052, -0.3, -0.17, 0.044, 0.088, HULL, 0.012).drum(0, -0.2, 0.012, 0.088, 0.106, MARK, 0.008, 12); return pad(M, -0.4, 0.0465, 0.038);
  },
  // European and other frigates: one tall mast with a ball on top.
  frigate() {
    const M = hull(mesh(), [[-0.5, 0.056, 0.048, 0.04], [-0.25, 0.066, 0.054, 0.042], [0.08, 0.066, 0.05, 0.048], [0.26, 0.054, 0.032, 0.058, 0.008], [0.39, 0.034, 0.012, 0.066, 0.022], [0.5, 0.003, 0.001, 0.076, 0.055]]);
    gun(M, 0.33, 0.06, 1.4); M.box(-0.058, 0.058, 0.02, 0.23, 0.046, 0.09, HULL, 0.01).box(-0.044, 0.044, 0.09, 0.215, 0.09, 0.122, TOP, 0.008).box(-0.036, 0.036, 0.198, 0.2075, 0.104, 0.116, GLASS).box(-0.022, 0.022, 0.09, 0.145, 0.122, 0.2, BOLD, 0.013); M.body([[0.088, 0.002, 0.002, 0.222], [0.095, 0.018, 0.018, 0.222], [0.117, 0.026, 0.026, 0.222], [0.139, 0.018, 0.018, 0.222], [0.146, 0.002, 0.002, 0.222]], MARK, 12);
    M.box(-0.045, 0.045, -0.16, 0.02, 0.043, 0.066, HULL, 0.006).box(-0.022, 0.022, -0.09, -0.01, 0.066, 0.115, HULL, 0.008).box(-0.012, 0.012, -0.075, -0.025, 0.115, 0.12, DARK).box(-0.05, 0.05, -0.29, -0.16, 0.042, 0.086, HULL, 0.008); return pad(M, -0.395, 0.0425, 0.04);
  },
  patrol() {
    const M = hull(mesh(), [[-0.5, 0.075, 0.066, 0.045], [0.05, 0.085, 0.07, 0.052], [0.3, 0.06, 0.034, 0.066, 0.01], [0.5, 0.003, 0.001, 0.088, 0.055]]);
    gun(M, 0.28, 0.066, 1.5); M.box(-0.062, 0.062, -0.12, 0.19, 0.05, 0.1, HULL, 0.008).box(-0.048, 0.048, 0.02, 0.17, 0.1, 0.14, TOP, 0.01).box(-0.04, 0.04, 0.148, 0.1675, 0.122, 0.134, GLASS); mast(M, 0.05, 0.138, 0.1, 0.022);
    M.box(-0.03, 0.03, -0.1, -0.03, 0.1, 0.135, DARK, 0.008); for (const f of [1, -1]) M.box(f * 0.045 - 0.012, f * 0.045 + 0.012, -0.3, -0.2, 0.048, 0.068, GOLD, 0.004); return M.box(-0.02, 0.02, -0.44, -0.33, 0.046, 0.07, METAL, 0.004);
  },
  // Tankers and supply ships: bridge far aft, tall posts for passing cargo across.
  support() {
    const M = hull(mesh(), [[-0.49, 0.06, 0.05, 0.05], [-0.36, 0.074, 0.068, 0.05], [0.28, 0.074, 0.066, 0.05], [0.42, 0.045, 0.02, 0.066, 0.01], [0.5, 0.004, 0.001, 0.074, 0.03]]);
    M.box(-0.064, 0.064, -0.42, -0.25, 0.05, 0.1, HULL, 0.004).box(-0.055, 0.055, -0.36, -0.26, 0.1, 0.14, TOP, 0.004).box(-0.052, 0.052, -0.2645, -0.2585, 0.124, 0.134, GLASS).box(-0.018, 0.018, -0.41, -0.37, 0.1, 0.15, DARK, 0.005); mast(M, -0.31, 0.14, 0.05, 0.014);
    for (const y of [-0.13, 0.03, 0.19]) { for (const f of [1, -1]) M.box(f * 0.05 - 0.005, f * 0.05 + 0.005, y - 0.005, y + 0.005, 0.05, 0.13, GOLD, 0.0015); M.box(-0.066, 0.066, y - 0.004, y + 0.004, 0.122, 0.13, GOLD); }
    for (const y of [-0.05, 0.11]) M.box(-0.05, 0.05, y - 0.045, y + 0.045, 0.05, 0.064, METAL, 0.004); return M.box(-0.006, 0.006, -0.2, 0.3, 0.05, 0.062, TOP);
  },
  landing() {
    const M = hull(mesh(), [[-0.5, 0.075, 0.07, 0.05], [0.2, 0.078, 0.068, 0.055], [0.38, 0.05, 0.026, 0.066, 0.012], [0.5, 0.004, 0.001, 0.076, 0.04]]);
    M.box(-0.07, 0.07, -0.14, 0.22, 0.052, 0.1, HULL, 0.006).box(-0.056, 0.056, 0.06, 0.2, 0.1, 0.14, TOP, 0.008).box(-0.048, 0.048, 0.182, 0.1985, 0.122, 0.133, GLASS).box(-0.024, 0.024, -0.1, -0.05, 0.1, 0.14, DARK, 0.006); mast(M, 0.1, 0.138, 0.07, 0.018); mast(M, -0.02, 0.1, 0.07, 0.016); gun(M, 0.32, 0.062, 1.1);
    pad(M, -0.36, 0.0535, 0.048); return pad(M, -0.23, 0.0535, 0.048);
  },
  sub: () => boat(false), missilesub: () => boat(true),
};
function boat(big) {
  const M = mesh(), r = big ? 0.052 : 0.048, z = 0.012;
  M.body([[-0.5, 0.004, 0.004, z], [-0.42, r * 0.5, r * 0.5, z], [-0.28, r * 0.9, r * 0.9, z], [-0.1, r, r, z], [0.34, r, r, z], [0.43, r * 0.82, r * 0.82, z], [0.48, r * 0.5, r * 0.5, z], [0.5, 0.004, 0.004, z]], (k, t) => t > 0.06 && t < 0.44 ? [104, 116, 130, 0.5] : [62, 72, 84, 0.5], 18);
  if (big) M.box(-0.03, 0.03, -0.26, 0.06, z + r * 0.7, z + r + 0.018, [104, 116, 130, 0.5], 0.008); if (big) for (let i = 0; i < 6; i++) for (const f of [1, -1]) M.drum(f * 0.0095, -0.225 + i * 0.05, 0.0075, z + r + 0.018, z + r + 0.0195, DARK, 0.0075, 10);
  const y = big ? 0.16 : 0.1; M.fin([[y - 0.05, z + r * 0.8], [y + 0.055, z + r * 0.8], [y + 0.045, z + r + 0.062], [y - 0.04, z + r + 0.062]], 0.02, BOLD).wing([0.008, y + 0.03, y - 0.005, z + r + 0.036], [0.06, y + 0.018, y - 0.004, z + r + 0.036], 0.006, HULL);
  for (const [k, h] of [[0.02, 0.045], [0.0, 0.03]]) M.drum(0, y + k, 0.0026, z + r + 0.06, z + r + 0.06 + h, TOP, 0.002, 6);
  M.wing([0.012, -0.4, -0.45, z], [0.075, -0.42, -0.455, z], 0.008, HULL).fin([[-0.4, z], [-0.425, z + 0.075], [-0.455, z + 0.075], [-0.45, z]], 0.008, HULL);
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; M.tri([0, -0.498, z], [Math.cos(a) * 0.03, -0.505, z + Math.sin(a) * 0.03], [Math.cos(a + 0.6) * 0.03, -0.498, z + Math.sin(a + 0.6) * 0.03], GOLD); } return M;
}

// --- aircraft
/** A body with wings. r: half width of the body, wing: [front y at root, chord at root, front y at tip, chord at tip, half span, z, rise], engines: [x, y, z, size] */
function plane({r = 0.045, nose = 0.5, back = -0.5, wing, tail = [-0.36, 0.13, -0.44, 0.07, 0.17], t = false, fin = 0.17, jets = [], props = [], deep = 1, windows = true}) {
  const M = mesh(), [fy, fc, ty, tc, span, z = -0.02, rise = 0.03] = wing;
  M.body([[back, r * 0.16, r * 0.2, r * 0.5], [back + 0.14, r * 0.62, r * 0.66 * deep, r * 0.24], [back + 0.3, r, r * deep, 0], [nose - 0.16, r, r * deep, 0], [nose - 0.06, r * 0.78, r * 0.8 * deep, -r * 0.08], [nose - 0.015, r * 0.38, r * 0.4 * deep, -r * 0.18], [nose, 0.002, 0.002, -r * 0.2]], (k, a) => k > 2 && k < 4 && a > 0.55 && a < 0.95 ? WING : BODY, 16);
  if (windows) M.box(-r * 0.62, r * 0.62, nose - 0.088, nose - 0.05, r * 0.42 * deep, r * 0.72 * deep, GLASS, r * 0.14);
  const cut = 0.74, mid = [r * 0.5 + (span - r * 0.5) * cut, fy + (ty - fy) * cut, fy - fc + (ty - tc - fy + fc) * cut, z + rise * cut]; M.wing([r * 0.5, fy, fy - fc, z], mid, 0.018, WING).wing(mid, [span, ty, ty - tc, z + rise], 0.012, BOLD);
  const top = r * 0.5 + fin; M.fin([[tail[0] + 0.07, r * 0.4], [tail[2] + 0.02, top], [tail[2] - 0.055, top], [back + 0.02, r * 0.4]], 0.01, BOLD);
  M.wing([t ? 0.002 : r * 0.3, tail[0] - (t ? 0.06 : 0), tail[0] - (t ? 0.06 : 0) - tail[1] * (t ? 0.8 : 1), t ? top : r * 0.4], [tail[4], tail[2] - (t ? 0.04 : 0), tail[2] - (t ? 0.04 : 0) - tail[3], t ? top : r * 0.4 + 0.012], 0.01, WING);
  for (const [x, y, ez, k] of jets) for (const f of [1, -1]) M.body([[y - 0.055 * k, 0.012 * k, 0.012 * k, ez], [y - 0.03 * k, 0.02 * k, 0.02 * k, ez], [y + 0.045 * k, 0.024 * k, 0.024 * k, ez], [y + 0.052 * k, 0.02 * k, 0.02 * k, ez], [y + 0.04 * k, 0.002, 0.002, ez]], q => q === 4 ? DARK : METAL, 10, f * x).box(f * x - 0.003, f * x + 0.003, y - 0.04 * k, y + 0.01 * k, Math.min(ez, z), Math.max(ez, z) + 0.01, METAL);
  for (const [x, y, ez, k] of props) for (const f of x ? [1, -1] : [1]) { M.body([[y - 0.09 * k, 0.006 * k, 0.006 * k, ez], [y - 0.02 * k, 0.018 * k, 0.018 * k, ez], [y + 0.05 * k, 0.014 * k, 0.014 * k, ez], [y + 0.07 * k, 0.002, 0.002, ez]], METAL, 8, f * x); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.5, w = 0.16, P = (q, g) => [f * x + Math.cos(g) * q, y + 0.056 * k, ez + Math.sin(g) * q], A = [P(0.004, a), P(0.062 * k, a - w / 2), P(0.062 * k, a + w / 2)]; M.tri(...A, DARK); M.tri(A[0], A[2], A[1], DARK); } }
  return M;
}
function fighter(twin = true) {
  const M = mesh(), e = twin ? 0.036 : 0;
  M.body([[-0.42, 0.034, 0.03, 0], [-0.1, 0.05, 0.04, 0], [0.16, 0.044, 0.04, 0.004], [0.34, 0.026, 0.028, 0.002], [0.5, 0.002, 0.002, -0.006]], BODY, 14);
  M.body([[0.06, 0.004, 0.004, 0.036], [0.14, 0.021, 0.026, 0.038], [0.22, 0.021, 0.028, 0.034], [0.3, 0.004, 0.004, 0.022]], [30, 44, 62, 0], 10);
  for (const f of [1, -1]) { M.box(f * 0.054 - 0.018, f * 0.054 + 0.018, -0.16, 0.13, -0.026, 0.016, SIDE, 0.004).box(f * 0.054 - 0.014, f * 0.054 + 0.014, 0.128, 0.134, -0.02, 0.012, DARK); }
  M.wing([0.05, 0.16, -0.24, 0.004], [0.32, -0.14, -0.25, 0.0], 0.018, WING).wing([0.03, 0.3, 0.12, 0.008], [0.062, 0.14, 0.1, 0.006], 0.012, BODY).wing([0.05, -0.27, -0.43, 0], [0.19, -0.4, -0.49, 0], 0.012, BOLD);
  for (const f of [1, -1]) M.fin([[-0.17, 0.02], [-0.32, 0.17], [-0.41, 0.17], [-0.38, 0.02]], 0.009, BOLD, f * 0.056, f * 0.28);
  for (const f of twin ? [1, -1] : [0]) M.body([[-0.47, 0.022, 0.022, 0], [-0.4, 0.033, 0.031, 0], [-0.3, 0.034, 0.032, 0]], METAL, 10, f * e).body([[-0.44, 0.002, 0.002, 0], [-0.465, 0.021, 0.021, 0]], [255, 168, 92, 0], 10, f * e);
  for (const f of [1, -1]) M.body([[-0.2, 0.006, 0.006, -0.014], [0.02, 0.006, 0.006, -0.014], [0.05, 0.001, 0.001, -0.014]], MARK, 6, f * 0.2).body([[-0.24, 0.005, 0.005, 0], [-0.08, 0.005, 0.005, 0], [-0.05, 0.001, 0.001, 0]], MARK, 6, f * 0.324); return M;
}
const blades = (M, x, y, z, r, n, w = 0.022, turn = 0.4) => { M.drum(x, y, 0.016, z - 0.02, z + 0.006, METAL, 0.012, 8); for (let i = 0; i < n; i++) { const a = turn + i / n * 6.2832, c = Math.cos(a), s = Math.sin(a), P = (q, k) => [x + c * q - s * k, y + s * q + c * k, z]; const A = [P(0.01, -w / 2), P(r, -w / 2), P(r, w / 2), P(0.01, w / 2)]; M.quad(...A, DARK); M.quad(A[3], A[2], A[1], A[0], DARK); } return M; };
const AIR = {
  fighter: () => fighter(true), trainer: () => plane({r: 0.045, wing: [0.12, 0.17, 0.06, 0.1, 0.42, -0.02, 0.03], tail: [-0.34, 0.12, -0.38, 0.08, 0.17], props: [[0, 0.46, -0.008, 1.5]], windows: false}).body([[-0.02, 0.004, 0.004, 0.04], [0.06, 0.028, 0.034, 0.042], [0.2, 0.028, 0.034, 0.04], [0.3, 0.004, 0.004, 0.026]], [30, 44, 62, 0], 10),
  // Russian and Chinese Su-27 family: long drooping nose, engines wide apart, a sting between them, tall straight tails.
  flanker() {
    const M = mesh().body([[-0.5, 0.004, 0.004, 0], [-0.44, 0.014, 0.013, 0], [-0.2, 0.026, 0.02, 0.008], [0.05, 0.036, 0.032, 0.012], [0.2, 0.034, 0.036, 0.012], [0.36, 0.024, 0.026, -0.002], [0.5, 0.002, 0.002, -0.022]], BODY, 14).body([[0.1, 0.004, 0.004, 0.04], [0.17, 0.02, 0.026, 0.042], [0.25, 0.02, 0.027, 0.036], [0.33, 0.004, 0.004, 0.018]], [30, 44, 62, 0], 10);
    M.wing([0.03, 0.15, -0.2, 0.006], [0.23, -0.06, -0.21, 0.003], 0.02, WING).wing([0.23, -0.06, -0.21, 0.003], [0.33, -0.15, -0.23, 0.0], 0.012, BOLD).wing([0.02, 0.3, 0.13, 0.012], [0.1, 0.08, 0.02, 0.008], 0.014, BODY).wing([0.09, -0.3, -0.42, 0], [0.22, -0.4, -0.48, 0], 0.012, WING);
    for (const f of [1, -1]) { M.box(f * 0.07 - 0.026, f * 0.07 + 0.026, -0.3, 0.06, -0.044, 0.004, SIDE, 0.006).box(f * 0.07 - 0.02, f * 0.07 + 0.02, 0.056, 0.064, -0.038, -0.004, DARK).body([[-0.43, 0.022, 0.022, -0.014], [-0.3, 0.03, 0.028, -0.014]], METAL, 10, f * 0.07).body([[-0.4, 0.002, 0.002, -0.014], [-0.425, 0.02, 0.02, -0.014]], [255, 168, 92, 0], 10, f * 0.07).fin([[-0.2, 0.0], [-0.33, 0.17], [-0.41, 0.17], [-0.37, 0.0]], 0.009, BOLD, f * 0.1); } return M;
  },
  // Rafale, Eurofighter, Gripen, J-10: a triangle wing with small wings in front.
  delta() {
    const M = mesh().body([[-0.42, 0.036, 0.034, 0], [-0.1, 0.052, 0.044, 0], [0.16, 0.044, 0.042, 0.004], [0.34, 0.026, 0.028, 0.002], [0.5, 0.002, 0.002, -0.008]], BODY, 14).body([[0.08, 0.004, 0.004, 0.038], [0.15, 0.02, 0.027, 0.04], [0.24, 0.02, 0.028, 0.035], [0.32, 0.004, 0.004, 0.02]], [30, 44, 62, 0], 10);
    M.wing([0.045, 0.12, -0.36, -0.012], [0.24, -0.2, -0.37, -0.014], 0.018, WING).wing([0.24, -0.2, -0.37, -0.014], [0.34, -0.365, -0.385, -0.014], 0.01, BOLD).wing([0.035, 0.27, 0.18, 0.022], [0.15, 0.15, 0.12, 0.026], 0.01, BOLD).fin([[-0.12, 0.03], [-0.32, 0.21], [-0.41, 0.21], [-0.4, 0.03]], 0.01, BOLD);
    for (const f of [1, -1]) M.box(f * 0.036 - 0.022, f * 0.036 + 0.022, -0.05, 0.15, -0.05, -0.012, SIDE, 0.004).box(f * 0.036 - 0.017, f * 0.036 + 0.017, 0.148, 0.154, -0.046, -0.016, DARK).body([[-0.46, 0.017, 0.017, 0], [-0.4, 0.024, 0.024, 0]], METAL, 10, f * 0.024).body([[-0.44, 0.002, 0.002, 0], [-0.458, 0.015, 0.015, 0]], [255, 168, 92, 0], 10, f * 0.024).body([[-0.32, 0.006, 0.006, -0.026], [-0.12, 0.006, 0.006, -0.026], [-0.09, 0.001, 0.001, -0.026]], MARK, 6, f * 0.19); return M;
  },
  // F-22, F-35, J-20, Su-57: faceted, dark, tails leaning far out, nothing hanging under the wings.
  stealthfighter() {
    const dark = [122, 133, 147, 0.5], M = mesh().body([[-0.42, 0.05, 0.026, 0], [-0.12, 0.072, 0.042, 0], [0.14, 0.062, 0.044, 0.002], [0.34, 0.034, 0.026, 0], [0.5, 0.002, 0.002, -0.004]], dark, 8).body([[0.1, 0.004, 0.004, 0.036], [0.18, 0.024, 0.026, 0.038], [0.27, 0.022, 0.024, 0.03], [0.36, 0.004, 0.004, 0.014]], [66, 54, 30, 0], 10);
    M.wing([0.05, 0.14, -0.27, 0], [0.24, -0.08, -0.25, 0], 0.018, dark).wing([0.24, -0.08, -0.25, 0], [0.34, -0.195, -0.24, 0], 0.01, BOLD).wing([0.05, -0.28, -0.44, 0], [0.2, -0.4, -0.48, 0], 0.012, dark); for (const f of [1, -1]) M.fin([[-0.17, 0.02], [-0.31, 0.15], [-0.4, 0.15], [-0.37, 0.02]], 0.009, BOLD, f * 0.07, f * 0.55).box(f * 0.03 - 0.022, f * 0.03 + 0.022, -0.46, -0.4, -0.016, 0.016, METAL, 0.003); return M;
  },
  // B-1 and Tu-160: slim, wings swept back, engines in pairs underneath.
  swingbomber() { const M = plane({r: 0.034, wing: [0.12, 0.24, -0.1, 0.06, 0.42, 0.0, -0.01], tail: [-0.36, 0.12, -0.45, 0.06, 0.18], fin: 0.17}); M.wing([0.02, 0.32, 0.0, 0], [0.11, 0.08, -0.12, 0], 0.022, BODY); for (const x of [0.075, 0.115]) for (const f of [1, -1]) M.box(f * x - 0.018, f * x + 0.018, -0.22, 0.02, -0.044, -0.008, SIDE, 0.004).box(f * x - 0.014, f * x + 0.014, 0.018, 0.026, -0.04, -0.012, DARK); return M; },
  // Tu-95 and Tu-142: swept wings with four big pairs of propellers.
  bear: () => plane({r: 0.036, wing: [0.14, 0.14, -0.12, 0.06, 0.54, 0.012, 0], fin: 0.2, tail: [-0.35, 0.12, -0.43, 0.06, 0.17], props: [[0.16, 0.13, 0.008, 1.3], [0.32, 0.05, 0.008, 1.3]]}),
  // Il-76 and its relatives as radar planes: high wing, T tail and a disc.
  bigradar: () => AIR.transport().drum(0, -0.12, 0.12, 0.15, 0.176, DARK, 0.12, 24, METAL).line(-0.11, -0.12, 0.11, -0.12, 0.034, 0.1772, MARK).box(-0.034, -0.022, -0.16, -0.08, 0.05, 0.152, SIDE).box(0.022, 0.034, -0.16, -0.08, 0.05, 0.152, SIDE),
  // Tankers, airliners and patrol jets: two engines under a low, swept wing.
  jet: () => plane({r: 0.05, wing: [0.14, 0.2, -0.13, 0.055, 0.47], jets: [[0.16, 0.11, -0.056, 1.35]]}),
  fourjet: () => plane({r: 0.046, wing: [0.15, 0.2, -0.13, 0.055, 0.46], jets: [[0.15, 0.12, -0.052, 1], [0.29, 0.02, -0.044, 1]]}),
  // Big transports: high wing, four engines, T tail.
  transport: () => plane({r: 0.062, wing: [0.16, 0.2, -0.08, 0.06, 0.48, 0.05, -0.02], t: true, fin: 0.17, deep: 1.05, jets: [[0.15, 0.13, 0.018, 1.15], [0.28, 0.06, 0.012, 1.15]], tail: [-0.34, 0.13, -0.42, 0.06, 0.18]}),
  radarplane: () => plane({r: 0.048, wing: [0.14, 0.2, -0.13, 0.055, 0.46], jets: [[0.15, 0.12, -0.052, 1], [0.29, 0.02, -0.044, 1]]}).drum(0, -0.14, 0.105, 0.115, 0.138, DARK, 0.105, 24, METAL).line(-0.1, -0.14, 0.1, -0.14, 0.03, 0.1392, MARK).box(-0.03, -0.02, -0.17, -0.11, 0.03, 0.116, SIDE).box(0.02, 0.03, -0.17, -0.11, 0.03, 0.116, SIDE),
  prop: () => plane({r: 0.062, wing: [0.12, 0.13, 0.09, 0.06, 0.52, 0.056, 0.005], deep: 1.1, fin: 0.2, tail: [-0.36, 0.12, -0.38, 0.07, 0.2], props: [[0.15, 0.14, 0.048, 1.15], [0.29, 0.13, 0.05, 1.15]]}),
  smallprop: () => plane({r: 0.05, wing: [0.12, 0.13, 0.08, 0.06, 0.55, -0.02, 0.04], t: true, fin: 0.17, tail: [-0.32, 0.12, -0.38, 0.06, 0.18], props: [[0.17, 0.17, -0.004, 1.3]]}),
  bomber: () => plane({r: 0.036, wing: [0.16, 0.16, -0.19, 0.06, 0.56, 0.02, -0.02], fin: 0.2, tail: [-0.35, 0.13, -0.43, 0.06, 0.17], jets: [[0.15, 0.11, -0.03, 0.75], [0.185, 0.1, -0.03, 0.75], [0.31, 0.0, -0.03, 0.75], [0.345, -0.01, -0.03, 0.75]]}),
  flyingwing() {
    const M = mesh(), edge = [[0, 0.24], [0.5, -0.15], [0.44, -0.21], [0.29, -0.09], [0.17, -0.2], [0.09, -0.13], [0, -0.21]], ring = [...edge, ...edge.slice(1, -1).reverse().map(([x, y]) => [-x, y])], dark = [70, 80, 94, 0.5];
    for (const f of [1, -1]) M.slab([[f * 0.5, -0.15], [f * 0.44, -0.21], [f * 0.39, -0.166], [f * 0.41, -0.08]], 0.0095, 0.0125, BOLD); M.slab(ring, -0.012, 0.01, dark, dark).body([[-0.14, 0.01, 0.006, 0.012], [-0.02, 0.055, 0.034, 0.012], [0.1, 0.05, 0.034, 0.012], [0.21, 0.004, 0.004, 0.006]], [88, 100, 116, 0.5], 14).box(-0.028, 0.028, 0.1, 0.14, 0.026, 0.045, GLASS, 0.01);
    for (const f of [1, -1]) M.body([[-0.12, 0.012, 0.005, 0.01], [0.0, 0.026, 0.02, 0.012], [0.07, 0.026, 0.018, 0.012], [0.072, 0.002, 0.002, 0.012]], q => q === 3 ? DARK : [88, 100, 116, 0.5], 10, f * 0.105); return M;
  },
  heli() {
    const M = mesh().body([[-0.16, 0.026, 0.034, 0.024], [-0.04, 0.072, 0.076, 0], [0.2, 0.074, 0.078, 0], [0.31, 0.05, 0.05, -0.014], [0.36, 0.004, 0.004, -0.024]], BODY, 14).body([[-0.48, 0.012, 0.016, 0.05], [-0.14, 0.026, 0.03, 0.026]], BOLD, 10);
    M.box(-0.056, 0.056, 0.23, 0.315, 0.004, 0.05, GLASS, 0.02).box(-0.05, 0.05, -0.08, 0.15, 0.06, 0.104, SIDE, 0.014).fin([[-0.4, 0.05], [-0.47, 0.16], [-0.51, 0.16], [-0.49, 0.04]], 0.012, BOLD).wing([0.01, -0.42, -0.47, 0.05], [0.1, -0.43, -0.47, 0.05], 0.01, WING);
    for (const f of [1, -1]) M.box(f * 0.07 - 0.008, f * 0.07 + 0.008, 0.08, 0.14, -0.11, -0.04, METAL).box(f * 0.09 - 0.01, f * 0.09 + 0.01, 0.09, 0.13, -0.12, -0.09, DARK); blades(M, 0, 0.05, 0.128, 0.47, 4);
    for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.4, P = (q, g) => [0.022, -0.485 + Math.cos(g) * q, 0.14 + Math.sin(g) * q], A = [P(0.004, a), P(0.075, a - 0.12), P(0.075, a + 0.12)]; M.tri(...A, DARK); M.tri(A[0], A[2], A[1], DARK); } return M;
  },
  twinrotor() {
    const M = mesh().body([[-0.38, 0.05, 0.05, 0.02], [-0.26, 0.068, 0.074, 0], [0.28, 0.068, 0.074, 0], [0.38, 0.05, 0.05, -0.012], [0.43, 0.004, 0.004, -0.02]], BODY, 14).box(-0.05, 0.05, 0.33, 0.395, 0.0, 0.05, GLASS, 0.018).box(-0.03, 0.03, 0.24, 0.35, 0.05, 0.12, SIDE, 0.008).box(-0.034, 0.034, -0.4, -0.25, 0.04, 0.17, BOLD, 0.01);
    for (const f of [1, -1]) M.body([[-0.36, 0.022, 0.022, 0.075], [-0.22, 0.026, 0.026, 0.075], [-0.21, 0.004, 0.004, 0.075]], METAL, 8, f * 0.07).box(f * 0.078 - 0.016, f * 0.078 + 0.016, -0.26, 0.24, -0.06, -0.01, SIDE, 0.006); blades(M, 0, 0.3, 0.142, 0.33, 3, 0.026, 0.3); return blades(M, 0, -0.32, 0.192, 0.33, 3, 0.026, 1.2);
  },
  tiltrotor() {
    const M = plane({r: 0.055, wing: [0.1, 0.13, 0.13, 0.12, 0.36, 0.064, 0.012], tail: [-0.36, 0.1, -0.37, 0.09, 0.18], fin: 0.02}); for (const f of [1, -1]) { M.fin([[-0.34, 0.03], [-0.38, 0.17], [-0.48, 0.17], [-0.47, 0.03]], 0.01, BOLD, f * 0.17).body([[0.0, 0.02, 0.024, 0.07], [0.12, 0.032, 0.036, 0.08], [0.22, 0.014, 0.014, 0.09]], METAL, 10, f * 0.37); blades(M, f * 0.37, 0.16, 0.142, 0.24, 3, 0.03, f * 0.5).drum(f * 0.37, 0.16, 0.02, 0.09, 0.14, METAL, 0.014, 8); } return M;
  },
  drone() {
    const M = mesh().body([[-0.32, 0.018, 0.018, 0], [-0.1, 0.026, 0.026, 0], [0.2, 0.028, 0.03, 0.004], [0.3, 0.036, 0.042, 0.012], [0.37, 0.026, 0.03, 0.008], [0.4, 0.003, 0.003, 0]], BODY, 12).wing([0.015, 0.06, -0.06, 0.012], [0.5, 0.02, -0.025, 0.03], 0.012, WING).drum(0, 0.31, 0.018, -0.05, -0.02, GLASS, 0.018, 10);
    for (const f of [1, -1]) { M.wing([0.012, -0.22, -0.31, 0.0], [0.15, -0.27, -0.33, 0.09], 0.009, BOLD, false).body([[-0.04, 0.007, 0.007, -0.022], [0.07, 0.007, 0.007, -0.022], [0.09, 0.001, 0.001, -0.022]], DARK, 6, f * 0.12).body([[-0.04, 0.007, 0.007, -0.02], [0.07, 0.007, 0.007, -0.02], [0.09, 0.001, 0.001, -0.02]], DARK, 6, f * 0.18); }
    M.wing([-0.012, -0.22, -0.31, 0.0], [-0.15, -0.27, -0.33, 0.09], 0.009, BOLD, false); for (let i = 0; i < 3; i++) { const a = i * 2.094, A = [[0, -0.335, 0], [Math.cos(a) * 0.075, -0.335, Math.sin(a) * 0.075], [Math.cos(a + 0.24) * 0.075, -0.335, Math.sin(a + 0.24) * 0.075]]; M.tri(...A, DARK); M.tri(A[0], A[2], A[1], DARK); } return M;
  },
};

// --- on the ground
const wheels = (M, x, ys, r = 0.045) => { for (const y of ys) for (const f of [1, -1]) for (let i = 0; i < 10; i++) { const [a, b] = [i, i + 1].map(k => k / 10 * 6.2832), P = (g, q) => [f * q, y + Math.cos(g) * r, r + Math.sin(g) * r]; M.tri([f * (x + 0.02), y, r], P(a, x + 0.02), P(b, x + 0.02), DARK); M.tri([f * (x + 0.02), y, r], P(b, x + 0.02), P(a, x + 0.02), DARK); M.quad(P(a, x - 0.02), P(b, x - 0.02), P(b, x + 0.02), P(a, x + 0.02), DARK); M.quad(P(a, x + 0.02), P(b, x + 0.02), P(b, x - 0.02), P(a, x - 0.02), DARK); } return M; };
const LAND = {
  tank() {
    const M = mesh(); for (const f of [1, -1]) M.slab([[f * 0.13, -0.34], [f * 0.21, -0.34], [f * 0.21, 0.34], [f * 0.13, 0.34]], 0, 0.1, DARK, METAL).box(f > 0 ? 0.125 : -0.215, f > 0 ? 0.215 : -0.125, -0.35, 0.33, 0.1, 0.118, HULL, 0.004); wheels(M, 0.2, [-0.27, -0.16, -0.05, 0.06, 0.17, 0.28], 0.044);
    M.box(-0.135, 0.135, -0.36, 0.28, 0.05, 0.14, HULL, 0.01, SIDE).quad([-0.135, 0.28, 0.05], [0.135, 0.28, 0.05], [0.12, 0.36, 0.09], [-0.12, 0.36, 0.09], HULL).quad([-0.12, 0.36, 0.09], [0.12, 0.36, 0.09], [0.125, 0.27, 0.14], [-0.125, 0.27, 0.14], HULL).box(-0.1, 0.1, -0.34, -0.2, 0.14, 0.146, DARK);
    M.slab([[-0.09, 0.16], [0.09, 0.16], [0.14, 0.06], [0.13, -0.2], [-0.13, -0.2], [-0.14, 0.06]], 0.142, 0.215, BOLD, HULL, 0.94).body([[0.12, 0.018, 0.018, 0.178], [0.34, 0.014, 0.014, 0.18], [0.35, 0.02, 0.02, 0.18], [0.4, 0.02, 0.02, 0.18], [0.41, 0.013, 0.013, 0.18], [0.64, 0.012, 0.012, 0.182]], METAL, 10); return M.drum(0.05, -0.04, 0.034, 0.215, 0.232, METAL, 0.03, 12).drum(-0.05, -0.02, 0.028, 0.215, 0.224, METAL, 0.026, 12).box(0.044, 0.056, -0.03, 0.06, 0.24, 0.248, DARK);
  },
  // A missile truck with its tubes raised.
  launcher() {
    const M = wheels(mesh(), 0.1, [-0.38, -0.27, -0.06, 0.05, 0.3, 0.41], 0.046); M.box(-0.11, 0.11, -0.46, 0.48, 0.06, 0.1, METAL).box(-0.115, 0.115, 0.3, 0.49, 0.1, 0.21, BOLD, 0.012).box(-0.095, 0.095, 0.47, 0.4865, 0.15, 0.195, GLASS).box(-0.1, 0.1, 0.17, 0.28, 0.1, 0.17, SIDE, 0.006);
    const a = 0.62, C = Math.cos(a), S = Math.sin(a), P = (x, l, h) => [x, -0.42 + l * C - h * S, 0.13 + l * S + h * C]; for (const x of [-0.055, 0.055]) for (const h of [0, 0.1]) { const w = 0.046, L = 0.62, A = [P(x - w, 0, h), P(x + w, 0, h), P(x + w, 0, h + 0.09), P(x - w, 0, h + 0.09)], B = [P(x - w, L, h), P(x + w, L, h), P(x + w, L, h + 0.09), P(x - w, L, h + 0.09)]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; M.quad(A[i], B[i], B[j], A[j], BODY); M.quad(A[i], A[j], B[j], B[i], BODY); } M.quad(B[0], B[3], B[2], B[1], DARK); M.quad(B[0], B[1], B[2], B[3], DARK); M.quad(A[0], A[1], A[2], A[3], DARK); }
    return M;
  },
};

const ALL = {...SHIPS, ...AIR, ...LAND}, made = {};
export const SHAPES = Object.keys(ALL), AIRBORNE = new Set(Object.keys(AIR));
/** The finished model: p positions, n directions the faces look, c colours (red, green, blue, strength of the side's colour). */
export function MODEL(shape) { return made[shape] ??= ALL[shape]().done(); }

const has = (re, t) => re.test(t);
/** Which model stands for an item: its kind first, then its type as the source names it. Null when no model fits. */
export function shapeOf(kind, type = '', country = '') {
  const t = String(type || '');
  if (kind === 'carrier') return has(/Nimitz|Ford|Gaulle|Fujian|Type 003/i, t) || (!t && country === 'US') ? 'carrier' : has(/Queen Elizabeth/i, t) || country === 'GB' ? 'twincarrier' : 'rampcarrier';
  if (kind === 'amphib') return has(/assault|LHD|LHA|Type 075|Mistral|Canberra|Juan Carlos|Izumo|Hyuga|Dokdo|Wasp|America|Trieste|Anadolu|helicopter/i, t) ? 'amphib' : 'landing';
  if (kind === 'sub') return has(/ballistic|SSBN|Ohio|Columbia|Vanguard|Triomphant|Borei|Delta|Typhoon|Type 09[46]|Jin|Arihant/i, t) ? 'missilesub' : 'sub';
  if (kind === 'support' || kind === 'ship') return 'support'; if (kind === 'patrol') return 'patrol';
  if (kind === 'surface') return has(/patrol|cutter|corvette|missile boat|coast guard|Buyan|Karakurt|Type 056|minehunter|minesweeper/i, t) ? 'patrol' : has(/support|replenishment|tanker|survey|tug|tender|cargo|hospital/i, t) ? 'support' : has(/Arleigh|Ticonderoga|Zumwalt|Atago|Maya|Kongo|Sejong|Hobart/i, t) || country === 'US' ? 'destroyer' : country === 'RU' || has(/Slava|Udaloy|Sovremenn/i, t) ? 'missileship' : country === 'CN' || has(/^Type 05/i, t) ? 'stealthship' : 'frigate';
  if (kind === 'ground') return 'tank'; if (kind === 'missile') return 'launcher';
  if (kind !== 'aircraft' && kind !== 'air' && kind !== 'heli') return null;
  if (has(/^(B212|B222|B230|B105|A189|W3|SURN|EXPL|ALO[23]|SCOU)$/i, t)) return 'heli';
  if (has(/^(H47|CH47|V107|CH46)/i, t)) return 'twinrotor'; if (has(/^(V22|B609)/i, t)) return 'tiltrotor'; if (kind === 'heli') return 'heli';
  if (has(/^(MQ|RQ|Q[1-9]|HRON|HERM|TB2|BTB2|ANKA|DRON|AKIN|WLNG|GLF?HK|U2$)/i, t)) return 'drone'; if (has(/^(B2|B21)$/i, t)) return 'flyingwing'; if (has(/^(T95|TU95|T142)/i, t)) return 'bear'; if (has(/^(B1|T160|TU16|T22M|TU22)$/i, t)) return 'swingbomber'; if (has(/^(B52|H6)$/i, t) && kind !== 'heli') return 'bomber'; if (has(/^(A50|KJ20|KJ2K)$/i, t)) return 'bigradar';
  if (has(/^(E3(CF|TF)?|E767|A50|KJ20|KJ2K|E2|B703W)$/i, t)) return 'radarplane';
  if (has(/^(F22|F35|VF35|J20|J35|SU57)$/i, t)) return 'stealthfighter'; if (has(/^(SU27|SU3[0-7]|SU24|J11|J15|J16|MG29|MG31)$/i, t)) return 'flanker'; if (has(/^(EUFI|RFAL|SB39|GRIP|J10|MIR|MIR2|MIR4|TEJS|KFIR)$/i, t)) return 'delta';
  if (has(/^(F[1-9]|F[1-3]\d|F1[0-9][A-Z]?|F18[SH]|F4[EF]|FA?18|F18[SH]|EUFI|RFAL|MIR|MIR2|J\d|J1\d|JF17|MG\d|SU[2-57]|GRIP|TOR|A4$|A10|A6|EA18|AV8|HAR|HAWK|M346|T38|T50|L39|L159|AJET|M339|B1$|T160|TU16|TU22|T22M|K8|KFIR|SB3[0-9]|M345|VF35)$/i, t)) return 'fighter';
  if (has(/^(C17A?|C5|C5M|IL76|IL78|A124|A225|Y20|A148|A158|KC2|C2JP|AN72|C141|E390|KC39)$/i, t)) return 'transport';
  if (has(/^(C130|C30J|L100|A400|P3|AN12|Y8|Y9|IL18|IL38|US2|C160|DHC7|SH5)/i, t)) return 'prop';
  if (has(/^(TEX2|PC[679]|PC21|T34|TUCA|E314|G120|G115|SR2|C1[578]\d|C208|C20[68]|PC12|TB|DA\d|KODI|AT8T|SIRA|Z4\d|P28|MF17|TUCR|F260|CT4|M7|SF26|G12T|KT1|T6|HURK|F406S)/i, t)) return 'trainer';
  if (has(/^(BE\d|M28|D328|E121|F50|F406|AN28|A748|SB05|C2[17]\d|B190|B350|C12|BE9L|AT[47]|C27J|CN35|C295|C212|AN2[46]|AN3[02]|DH8|D228|DHC6|SW[34]|F50|F27|SF34|JS\d|P180|E110|E120|E2|Y12|MA60|L410|AC[69]|C441|MC12|DC3T|G222|N262|PA|DA42|DA62|BN2|P68)/i, t)) return 'smallprop';
  if (has(/^(K35|KC?135|R135|C135|W135|E6|E8|DC8|B703|B74\d|A34\d|A38\d|IL96|IL62|IL86|RJ|B46\d|TU4)/i, t)) return 'fourjet';
  return 'jet';
}

/** A flat picture of the model from straight above, for small markers: triangles from low to high, as [x, y] corners with a shade. */
export function fromAbove(shape) {
  const {p, n, c} = MODEL(shape), out = [];
  for (let i = 0; i < p.length; i += 9) {
    const nz = (n[i + 2] + n[i + 5] + n[i + 8]) / 3; if (nz <= 0.02) continue;
    const nx = (n[i] + n[i + 3] + n[i + 6]) / 3, ny = (n[i + 1] + n[i + 4] + n[i + 7]) / 3, k = i / 9 * 12;
    out.push({z: Math.min(p[i + 2], p[i + 5], p[i + 8]) + Math.max(p[i + 2], p[i + 5], p[i + 8]), at: [p[i], p[i + 1], p[i + 3], p[i + 4], p[i + 6], p[i + 7]], light: 0.62 + 0.5 * Math.max(0, nx * -0.45 + ny * 0.45 + nz * 0.77), c: c.slice(k, k + 4)});
  }
  return out.sort((a, b) => a.z - b.z);
}
