// Draws the 3D models. They stand where the map's own markers stand and add none: the map decides which markers fit, and close in this layer puts a model in their place.
import {MODEL, AIRBORNE} from './models.js';
import {COLOR} from './icons.js';

const VERTEX = `#version 300 es
in vec3 p; in vec3 n; in vec4 c; uniform mat3 turn; uniform vec2 at, view; uniform float size, slice, grow, lift; uniform vec3 sun; uniform highp int pass; out vec3 dir; out vec4 col;
void main() {
  vec3 q = p; dir = turn * n; col = c;
  if (pass == 0) q = vec3(p.xy - sun.xy / sun.z * (p.z + lift), 0.0); else q.z += lift;
  vec3 v = turn * q * size; if (pass == 1 || pass == 4) v.xy += normalize(dir.xy + vec2(1e-5)) * grow;
  gl_Position = vec4((at.x + v.x) / view.x * 2.0 - 1.0, 1.0 - (at.y - v.y) / view.y * 2.0, slice - (pass == 0 ? 0.0 : v.z / size * 0.006), 1.0);
}`;
const PIXEL = `#version 300 es
precision highp float; in vec3 dir; in vec4 col; uniform vec3 tone, light; uniform float alpha; uniform highp int pass; out vec4 paint;
void main() {
  if (pass == 0) { paint = vec4(0.0, 0.0, 0.0, 0.36 * alpha); return; }
  if (pass == 1) { paint = vec4(0.012, 0.022, 0.036, 1.0) * alpha; return; }
  if (pass == 4) { paint = vec4(tone, 1.0) * alpha; return; }
  if (pass == 3) { float a = col.a * alpha; paint = vec4(vec3(0.86, 0.93, 1.0) * a, a); return; }
  vec3 d = normalize(dir); if (d.z < 0.0) d = -d;
  vec3 base = mix(col.rgb, tone * (0.45 + 0.65 * dot(col.rgb, vec3(0.3, 0.59, 0.11))), col.a > 0.9 ? 0.96 : col.a * 0.5);
  float key = max(dot(d, light), 0.0), sky = 0.5 + 0.5 * d.y, rim = pow(1.0 - d.z, 3.0), shine = pow(max(dot(d, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 40.0);
  vec3 lit = base * (vec3(0.34, 0.39, 0.48) * (0.6 + 0.5 * sky) + vec3(1.02, 0.96, 0.86) * key) + tone * rim * 0.22 + shine * 0.2;
  paint = vec4(min(lit, 1.0) * alpha, alpha);
}`;
const SUN = [-0.5, 0.42, 0.76]; // from the upper left, as on most maps
// How long each model is drawn next to the others. True sizes would leave a fighter beside a carrier too small to see.
const SCALE = {carrier: 1.5, rampcarrier: 1.42, amphib: 1.3, landing: 1.12, support: 1.15, destroyer: 1.12, patrol: 0.86, sub: 1.05, missilesub: 1.22, bomber: 1.2, transport: 1.18, radarplane: 1.05, jet: 1.02, fourjet: 1.06, flyingwing: 1.15, prop: 1, smallprop: 0.8, trainer: 0.7, fighter: 0.86, heli: 0.82, twinrotor: 0.86, tiltrotor: 0.82, drone: 0.76, tank: 0.8, launcher: 0.9};
export const modelSize = (shape, zoom) => (34 + 34 * Math.max(0, Math.min(1, (zoom - 4) / 5.5))) * (SCALE[shape] || 1);
/** Which way a direction on the ground points on the screen: columns are the model's starboard, bow and up. `far` holds the place and the map's centre on a globe. */
export function turning(heading, pitch, bearing = 0, far = null) {
  const R = Math.PI / 180, h = (heading - bearing) * R, p = pitch * R, s = Math.sin(h), c = Math.cos(h);
  let axes = [[c, -s, 0], [s, c, 0], [0, 0, 1]]; // in east, north, up of the place itself
  if (far) { // The ground there is tilted away from the ground in the middle of the view.
    const E = o => [-Math.sin(o), Math.cos(o), 0], N = (o, a) => [-Math.sin(a) * Math.cos(o), -Math.sin(a) * Math.sin(o), Math.cos(a)], U = (o, a) => [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const [x, y, x0, y0] = far.map(v => v * R), here = [E(x), N(x, y), U(x, y)], mid = [E(x0), N(x0, y0), U(x0, y0)];
    axes = axes.map(a => mid.map(m => here.reduce((sum, v, i) => sum + a[i] * dot(v, m), 0)));
  }
  return axes.flatMap(([e, n, u]) => [e, n * Math.cos(p) + u * Math.sin(p), u * Math.cos(p) - n * Math.sin(p)]);
}

/** The drawing itself, apart from any map. */
export function painter(gl) {
  const part = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const prog = gl.createProgram(); gl.attachShader(prog, part(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, PIXEL)); ['p', 'n', 'c'].forEach((a, i) => gl.bindAttribLocation(prog, i, a)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'models');
  const u = Object.fromEntries(['turn', 'at', 'view', 'size', 'slice', 'grow', 'lift', 'sun', 'light', 'pass', 'tone', 'alpha'].map(k => [k, gl.getUniformLocation(prog, k)])), kept = {};
  const buffers = shape => kept[shape] ??= (() => {
    const m = shape === 'wake' ? WAKE : MODEL(shape), vao = gl.createVertexArray(), c = new Uint8Array(m.c.length); m.c.forEach((v, i) => { c[i] = i % 4 === 3 ? v * 255 : v; }); gl.bindVertexArray(vao);
    [[new Float32Array(m.p), 3, gl.FLOAT, false], [new Float32Array(m.n), 3, gl.FLOAT, false], [c, 4, gl.UNSIGNED_BYTE, true]].forEach(([data, k, type, norm], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, type, norm, 0, 0); });
    gl.bindVertexArray(null); return {vao, count: m.p.length / 3};
  })();
  const tones = {}, tone = t => tones[t] ??= [1, 3, 5].map(i => parseInt((COLOR[t] || COLOR.other).slice(i, i + 2), 16) / 255), len = Math.hypot(...SUN), light = SUN.map(v => v / len);
  /** things: [{shape, tone, x, y, size, turn, heading, alpha, wake}] in screen pixels. */
  return (things, width, height) => {
    if (!things.length) return;
    gl.useProgram(prog); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.depthRange(0, 1); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(u.view, width, height); gl.uniform3fv(u.light, light); 
    const order = [...things].sort((a, b) => a.y - b.y), step = 1.8 / order.length, pass = (n, b, slice) => { gl.uniform1i(u.pass, n); gl.uniform1f(u.slice, slice); gl.bindVertexArray(b.vao); gl.drawArrays(gl.TRIANGLES, 0, b.count); };
    order.forEach((t, i) => {
      const b = buffers(t.shape), near = 0.9 - i * step, up = AIRBORNE.has(t.shape) ? 0.42 : 0, h = (t.heading || 0) * Math.PI / 180;
      gl.uniformMatrix3fv(u.turn, false, t.turn); gl.uniform2f(u.at, t.x, t.y); gl.uniform1f(u.size, t.size); gl.uniform1f(u.lift, up); gl.uniform3fv(u.tone, tone(t.tone)); gl.uniform1f(u.alpha, t.alpha ?? 1);
      // The sun stays where it is while the model turns, so its direction is turned the other way.
      gl.uniform3f(u.sun, light[0] * Math.cos(h) - light[1] * Math.sin(h), light[0] * Math.sin(h) + light[1] * Math.cos(h), light[2]);
      if (t.wake) { gl.depthMask(false); pass(3, buffers('wake'), near + step * 0.4); gl.depthMask(true); }
      pass(0, b, near + step * 0.35); gl.depthMask(false); gl.uniform1f(u.grow, 2.9); pass(4, b, near + step * 0.14); gl.uniform1f(u.grow, 1.2); pass(1, b, near + step * 0.1); gl.depthMask(true); pass(2, b, near - step * 0.2);
    });
    gl.bindVertexArray(null);
  };
}
// White water: two arms from the bow and a trail behind, fading out.
const WAKE = (() => { const p = [], n = [], c = [], v = (x, y, a) => { p.push(x, y, 0); n.push(0, 0, 1); c.push(255, 255, 255, a); }, quad = (a, b, d, e) => { for (const k of [a, b, d, a, d, e]) v(...k); }; for (const f of [1, -1]) quad([f * 0.012, 0.47, 0.75], [f * 0.03, 0.42, 0.65], [f * 0.24, -0.62, 0], [f * 0.13, -0.62, 0]); quad([-0.045, -0.44, 0.6], [0.045, -0.44, 0.6], [0.085, -1.05, 0], [-0.085, -1.05, 0]); return {p, n, c}; })();

/** Adds the models to the map. `layers` are the marker layers whose items may become models; an item needs a `shape`. Returns a function that says whether models are showing. */
export function addModels(map, {layers, before, from = 4}) {
  const small = matchMedia('(max-width:760px)').matches; let draw, shown = [], key = '', last = 0, ok = true;
  const find = () => {
    last = performance.now(); let list = [];
    let hits = []; if (map.getZoom() >= from) try { hits = map.queryRenderedFeatures({layers: layers.filter(l => map.getLayer(l))}); } catch { return; } // a tile was just emptied; the next frame asks again
    { const seen = new Set(); for (const f of hits) { const q = f.properties; if (!q.shape || seen.has(q.id)) continue; seen.add(q.id); list.push({at: f.geometry.coordinates, q}); } }
    const k = JSON.stringify(list.map(x => [x.q.id, x.at, x.q.rot, x.q.tone, x.q.op])); if (k === key) return; key = k; shown = list; map.triggerRepaint();
  };
  map.addLayer({id: 'models', type: 'custom', renderingMode: '3d',
    onAdd(_, gl) { try { draw = painter(gl); } catch { ok = false; } },
    render(gl) {
      if (!ok || !shown.length || map.getZoom() < from) return;
      const t = map.transform, globe = map.getProjection()?.type === 'globe', c = map.getCenter(), z = map.getZoom(), {clientWidth: w, clientHeight: h} = map.getCanvas(), list = [];
      for (const {at, q} of shown) {
        if (globe && t.isLocationOccluded?.({lng: at[0], lat: at[1]})) continue; const s = map.project(at); if (s.x < -90 || s.y < -90 || s.x > w + 90 || s.y > h + 90) continue;
        const heading = q.rot ?? REST; list.push({shape: q.shape, tone: q.tone, x: s.x, y: s.y, size: modelSize(q.shape, z), heading, turn: turning(heading, map.getPitch(), map.getBearing(), globe && z < 9 ? [at[0], at[1], c.lng, c.lat] : null), alpha: Math.max(0.55, q.op ?? 1), wake: q.wake});
      }
      draw(list, w, h);
    }}, before);
  // Asked again after every drawn frame, at most 7 times a second, and seldom while the map moves, because with mountains on MapLibre stops the graphics chip to answer. When nothing changed it draws nothing, so the map comes to rest.
  let timer = 0; map.on('render', () => { timer ||= setTimeout(() => { timer = 0; find(); }, Math.max(0, (map.isMoving() ? small ? 600 : 300 : 140) - (performance.now() - last))); });
  return () => ok && map.getZoom() >= from;
}
/** Models whose heading nobody reported all stand at this same angle. */
export const REST = 50;
