import {drawFlag, hasFlag} from './flags.js';
// The 3D models arrive after the first map. Until then ships and aircraft are plain shapes.
let above = null; export const showAbove = f => { above = f; };
// Top-down silhouettes, drawn once per kind and nation. Filled = the place is known. Outline = only a region is known. Dots = estimated.
export const COLOR = {us: '#2f7cff', cn: '#ffe81f', ru: '#ff96f8', other: '#00c68a', fight: '#ff4133', tension: '#ff9a2b', ink: '#f1f5fa', dim: '#9fafc2'};
/** Surfaces shared by the map, its markers and the timeline. The same values are in app.css. */
export const TONE = {space: '#05080d', sea: '#0a121c', land: '#1f2a37', edge: '#4a5d73', panel: '#111924', line: '#334255'};
const P = {
  carrier: 'M-4-20 L4-20 L5.5-11 L10.5-6 L10.5 9 L7 13 L7 19 L-6 19 L-6.5 12 L-10-1 L-10-9 L-6-12Z',
  amphib: 'M0-20 C4-16 7.5-12 7.5-6 L7.5 19 L-7.5 19 L-7.5-6 C-7.5-12-4-16 0-20Z',
  surface: 'M0-20 C4.5-13 6.5-7 6.5-1 L6 16 Q5.8 19 3 19 L-3 19 Q-5.8 19-6 16 L-6.5-1 C-6.5-7-4.5-13 0-20Z',
  support: 'M0-18 C6-13 7-8 7-2 L7 15 Q7 18 4 18 L-4 18 Q-7 18-7 15 L-7-2 C-7-8-6-13 0-18Z',
  sub: 'M0-20 C4.5-18 5.5-12 5.5-7 L9-4 L9-1 L5.4-2 C5 7 3.8 12 1.6 16 L6 20 L-6 20 L-1.6 16 C-3.8 12-5 7-5.4-2 L-9-1 L-9-4 L-5.5-7 C-5.5-12-4.5-18 0-20Z',
  aircraft: 'M0-19 C2.4-17 2.6-12 2.6-7 L18 3.5 L18 8 L2.6 4 L2 12 L7 16 L7 18.5 L0 17 L-7 18.5 L-7 16 L-2 12 L-2.6 4 L-18 8 L-18 3.5 L-2.6-7 C-2.6-12-2.4-17 0-19Z',
  heli: 'M0-8 C5.5-8 5.5 2 2 5 L2 15 L5 15 L5 18 L-5 18 L-5 15 L-2 15 L-2 5 C-5.5 2-5.5-8 0-8Z',
  air: 'M0-14 L4-3 L15 5 L15 9 L3 6 L2 12 L6 15 L-6 15 L-2 12 L-3 6 L-15 9 L-15 5 L-4-3Z',
  ground: 'M-15-10 L15-10 L15 10 L-15 10Z',
  base: 'M-5-9 L5-9 Q9-9 9-5 L9 5 Q9 9 5 9 L-5 9 Q-9 9-9 5 L-9-5 Q-9-9-5-9Z',
  home: 'M-10 10 L-10-3 L0-12 L10-3 L10 10Z',
  event: 'M0-13 L13 0 L0 13 L-13 0Z',
  nuke: 'M-2.2 -3.9 L-7.5 -13.0 A15 15 0 0 1 7.5 -13.0 L2.3 -3.9 A4.5 4.5 0 0 0 -2.2 -3.9Z M4.5 0.0 L15.0 0.0 A15 15 0 0 1 7.5 13.0 L2.3 3.9 A4.5 4.5 0 0 0 4.5 0.0Z M-2.2 3.9 L-7.5 13.0 A15 15 0 0 1 -15.0 0.0 L-4.5 0.0 A4.5 4.5 0 0 0 -2.2 3.9Z M0-2.6 A2.6 2.6 0 1 1 0 2.6 A2.6 2.6 0 1 1 0-2.6Z',
  missile: 'M0-19 C4.5-15 4.5-10 4.5-6 L4.5 7 L11 15 L4.5 14 L4.5 18 L-4.5 18 L-4.5 14 L-11 15 L-4.5 7 L-4.5-6 C-4.5-10-4.5-15 0-19Z',
  contact: 'M0-9 A9 9 0 1 1 0 9 A9 9 0 1 1 0-9Z',
  patrol: 'M-15 0 A15 15 0 1 1 0 15 M0 15 L5 10 M0 15 L5 20',
  report: 'M-11-14 L11-14 Q15-14 15-10 L15 4 Q15 8 11 8 L0 8 L-8 16 L-8 8 L-11 8 Q-15 8-15 4 L-15-10 Q-15-14-11-14Z',
  sat: 'M-4-6 L4-6 L4 6 L-4 6Z M-17-4 L-6-4 L-6 4 L-17 4Z M6-4 L17-4 L17 4 L6 4Z',
};
const DETAIL = {carrier: 'M4.5 16 L-5.5-9 M7-3 L7 5', sub: 'M0-11 L0-3', surface: 'M-2-1 L2-1 L2 8 L-2 8Z M0-11 L0-7', amphib: 'M-3 6 L3 6 L3 15 L-3 15Z', support: 'M-3 6 L3 6 M0 1 L0 11', ground: 'M-15-10 L15 10 M15-10 L-15 10', report: 'M-6-3 L6-3', heli: null};
const ROTOR = 'M-13-14 L13 8 M13-14 L-13 8';
export function iconPath(kind) { return P[kind] || P.surface; }
export const iconDetail = kind => DETAIL[kind] || null;
const R = 3; // pixels drawn per screen pixel, enough for the sharpest phones
export const ICON_RATIO = R;
export function drawIcon(id) {
  if (id.startsWith('grp|')) return drawGroup(id); if (id.startsWith('flag|')) return drawBadge(id);
  const [kind, tone, fill] = id.split('|'), s = 48 * R, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d', {willReadFrequently: true}); g.translate(s / 2, s / 2); g.scale(R, R); g.lineJoin = g.lineCap = 'round';
  const p = new Path2D(iconPath(kind)), col = COLOR[tone] || COLOR.other, more = DETAIL[kind] && new Path2D(DETAIL[kind]), done = () => g.getImageData(0, 0, s, s);
  if (kind === 'nuke') {
    g.fillStyle = TONE.space; g.beginPath(); g.arc(0, 0, 19, 0, 7); g.fill(); g.strokeStyle = col; g.lineWidth = 1.8; g.stroke();
    g.fillStyle = col; if (fill === 'solid') g.fill(p); else { g.lineWidth = 1.4; g.stroke(p); } return done();
  }
  if (above && fill === 'solid' && SEEN_FROM_ABOVE[kind]) { fromTop(g, SEEN_FROM_ABOVE[kind], col); return done(); }
  // A dark edge keeps the marker apart from whatever is under it.
  g.strokeStyle = TONE.space; g.lineWidth = 5; g.stroke(p);
  if (kind === 'heli') g.stroke(new Path2D(ROTOR));
  if (fill === 'solid') { g.fillStyle = col; g.fill(p); g.strokeStyle = TONE.space; g.lineWidth = 1.8; }
  else { g.fillStyle = TONE.panel; g.fill(p); g.strokeStyle = col; g.lineWidth = 2.4; if (fill === 'dots') g.setLineDash([0.1, 4]); g.stroke(p); g.setLineDash([]); if (fill === 'dots') return done(); g.lineWidth = 1.7; }
  if (more) g.stroke(more);
  if (kind === 'heli') { g.strokeStyle = col; g.lineWidth = 2; g.stroke(new Path2D(ROTOR)); }
  return done();
}
// Known ships and aircraft are small pictures of the 3D models, seen from straight above, so they look the same far out and close in.
const SEEN_FROM_ABOVE = {carrier: 'carrier', amphib: 'amphib', surface: 'destroyer', patrol: 'patrol', support: 'support', sub: 'sub', aircraft: 'jet', heli: 'heli'};
function fromTop(g, shape, col) {
  const k = shape === 'heli' ? 38 : 43, wide = {jet: 1, heli: 1, carrier: 1.45, amphib: 1.7}[shape] || 1.9, tone = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16)), parts = above(shape); // slim hulls are widened, or they would be a thin line at this size
  const each = paint => { for (const t of parts) { g.beginPath(); for (let i = 0; i < 6; i += 2) g[i ? 'lineTo' : 'moveTo'](t.at[i] * k * wide, -t.at[i + 1] * k); g.closePath(); paint(t); } };
  g.strokeStyle = TONE.space; g.lineWidth = 3.6; each(() => g.stroke());
  each(t => { const grey = (t.c[0] * 0.3 + t.c[1] * 0.59 + t.c[2] * 0.11) / 255, s = Math.min(1, t.c[3] * 1.25), c = t.c.slice(0, 3).map((v, i) => Math.min(255, Math.round((v * (1 - s) + tone[i] * (0.4 + 0.8 * grey) * s) * t.light))); g.fillStyle = g.strokeStyle = `rgb(${c})`; g.lineWidth = 0.25; g.fill(); g.stroke(); });
}
// Several of one kind close together: one pill with the shape and how many. It takes a side's color only when all of them are on that side, and shows the flags of up to three countries in it, the United States, China and Russia first.
function drawGroup(id) {
  const [, kind, tone, fill, n, codes] = id.split('|'), from = (codes || '').split('.').map(codeOf).filter(Boolean).slice(0, 3), pre = from.length ? 8 + 11 * from.length : 0, col = COLOR[tone] || COLOR.ink, c = document.createElement('canvas'), H = 26, font = '600 14px "Archivo Map", sans-serif';
  let g = c.getContext('2d'); g.font = font; const w = Math.ceil(g.measureText(n).width), W = 28 + pre + w + 9;
  c.width = W * R; c.height = H * R; g = c.getContext('2d', {willReadFrequently: true}); g.scale(R, R); g.lineJoin = g.lineCap = 'round';
  g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, (H - 2) / 2); g.fillStyle = TONE.panel; g.fill(); g.strokeStyle = col; g.globalAlpha = tone === 'ink' ? 0.45 : 0.75; g.lineWidth = 1.2; g.stroke(); g.globalAlpha = 1;
  g.save(); g.translate(16 + pre, H / 2); g.scale(0.44, 0.44); const p = new Path2D(iconPath(kind)); g.fillStyle = g.strokeStyle = col;
  if (fill === 'dots') { g.lineWidth = 3.4; g.setLineDash([0.1, 6]); g.stroke(p); } else if (kind === 'patrol') { g.lineWidth = 3; g.stroke(p); } else g.fill(p);
  g.restore(); g.font = font; g.fillStyle = COLOR.ink; g.textBaseline = 'middle'; g.fillText(n, 28 + pre, H / 2 + 0.8); for (let i = from.length - 1; i >= 0; i--) drawFlag(g, from[i], 14 + 11 * i, H / 2, 17, {round: true});
  return g.getImageData(0, 0, c.width, c.height);
}
// The flag beside a single marker, and nothing at all where the country isn't known or has no flag.
function drawBadge(id) {
  const c = document.createElement('canvas'), S = 18; c.width = c.height = S * R; const g = c.getContext('2d', {willReadFrequently: true}); g.scale(R, R); drawFlag(g, id.slice(5), S / 2, S / 2, 15, {round: true}); return g.getImageData(0, 0, S * R, S * R);
}
// The map can only compare numbers within a group, so there a country is a number: its two letters in base 26, from 1. 0 is none.
export const codeNumber = c => /^[A-Z]{2}$/.test(c || '') && hasFlag(c) ? (c.charCodeAt(0) - 65) * 26 + c.charCodeAt(1) - 64 : 0;
export const codeOf = n => +n > 0 ? String.fromCharCode(65 + Math.floor((n - 1) / 26), 65 + (n - 1) % 26) : '';
export const isHeli = t => /^(H\d|AS|EC|UH|CH|MH|AH|SH|S\d\d|R44|R66|B06|B4|A1[0-6]9|LYNX|NH90|MI\d|KA\d|TIGR|GAZL|PUMA|V22|EH10|BK17|B412|B429)/i.test(t || '');
