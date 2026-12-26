// Top-down silhouettes, drawn once per kind and nation. Filled = the place is known. Outline = only a region is known.
export const COLOR = {us: '#62b6ff', cn: '#ff86b8', ru: '#b79cff', other: '#8fe0c0', fight: '#ff5436', tension: '#ffc24b', ink: '#eaf5f3', dim: '#a3bcbf'};
const P = {
  carrier: 'M-5-19 L3-19 L5-9 L9-6 L9 9 L6 12 L6 19 L-5 19 L-7 12 L-7-10Z',
  amphib: 'M0-19 L6-10 L6 19 L-6 19 L-6-10Z',
  surface: 'M0-19 C5-10 5-4 5 4 L4 18 L-4 18 L-5 4 C-5-4-5-10 0-19Z',
  support: 'M0-17 C6-11 6-6 6 0 L6 17 L-6 17 L-6 0 C-6-6-6-11 0-17Z',
  sub: 'M0-19 C5-17 5-10 5 0 C5 9 3 15 1 17 L5 20 L-5 20 L-1 17 C-3 15-5 9-5 0 C-5-10-5-17 0-19Z',
  aircraft: 'M0-18 C2-16 2-12 2-7 L17 3 L17 7 L2 3 L1.5 12 L6 16 L6 18 L0 16.5 L-6 18 L-6 16 L-1.5 12 L-2 3 L-17 7 L-17 3 L-2-7 C-2-12-2-16 0-18Z',
  heli: 'M0-8 C5-8 5 2 1.5 5 L1.5 15 L5 15 L5 18 L-5 18 L-5 15 L-1.5 15 L-1.5 5 C-5 2-5-8 0-8Z',
  air: 'M0-14 L4-3 L15 5 L15 9 L3 6 L2 12 L6 15 L-6 15 L-2 12 L-3 6 L-15 9 L-15 5 L-4-3Z',
  ground: 'M-14-9 L14-9 L14 9 L-14 9Z',
  base: 'M-7-7 L7-7 L7 7 L-7 7Z',
  home: 'M-9 9 L-9-3 L0-11 L9-3 L9 9Z',
  event: 'M0-12 L12 0 L0 12 L-12 0Z',
  nuke: 'M-2.2 -3.9 L-7.5 -13.0 A15 15 0 0 1 7.5 -13.0 L2.3 -3.9 A4.5 4.5 0 0 0 -2.2 -3.9Z M4.5 0.0 L15.0 0.0 A15 15 0 0 1 7.5 13.0 L2.3 3.9 A4.5 4.5 0 0 0 4.5 0.0Z M-2.2 3.9 L-7.5 13.0 A15 15 0 0 1 -15.0 0.0 L-4.5 0.0 A4.5 4.5 0 0 0 -2.2 3.9Z M0-2.6 A2.6 2.6 0 1 1 0 2.6 A2.6 2.6 0 1 1 0-2.6Z',
  missile: 'M0-18 C4-14 4-10 4-6 L4 7 L10 15 L4 14 L4 17 L-4 17 L-4 14 L-10 15 L-4 7 L-4-6 C-4-10-4-14 0-18Z',
  patrol: 'M-15 0 A15 15 0 1 1 0 15 M0 15 L5 10 M0 15 L5 20',
  report: 'M-14 0 A14 14 0 1 0 14 0 A14 14 0 1 0 -14 0Z M-9 9 L9-9 M-13.5 3 L3-13.5 M-3 13.5 L13.5-3',
  contact: 'M0-9 A9 9 0 1 1 0 9 A9 9 0 1 1 0-9Z',
  sat: 'M-4-6 L4-6 L4 6 L-4 6Z M-17-4 L-6-4 L-6 4 L-17 4Z M6-4 L17-4 L17 4 L6 4Z',
};
const DETAIL = {carrier: 'M-3 16 L2-17 M5-3 L8-3 L8 3 L5 3Z', sub: 'M0-9 L0-2', surface: 'M0-6 L0 8', amphib: 'M-3 6 L3 6 L3 14 L-3 14Z', support: 'M-3 5 L3 5 M0 2 L0 8', ground: 'M-14-9 L14 9 M14-9 L-14 9'};
export function iconPath(kind) { return P[kind] || P.surface; }
export function drawIcon(id) {
  const [kind, tone, fill] = id.split('|'), s = 96, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'); g.translate(s / 2, s / 2); g.scale(2, 2); g.lineJoin = 'round'; g.lineCap = 'round';
  const p = new Path2D(P[kind] || P.surface), col = COLOR[tone] || COLOR.other;
  g.strokeStyle = '#071317'; g.lineWidth = 5.5; g.stroke(p);
  if (kind === 'nuke') { g.fillStyle = '#071317'; g.beginPath(); g.arc(0, 0, 18.5, 0, 7); g.fill(); g.strokeStyle = col; g.lineWidth = 1.6; g.stroke(); g.fillStyle = col; if (fill === 'solid') g.fill(p); else { g.lineWidth = 1.4; g.stroke(p); } return g.getImageData(0, 0, s, s); }
  if (fill === 'solid') { g.fillStyle = col; g.fill(p); g.strokeStyle = '#071317'; g.lineWidth = 1; g.stroke(p); g.lineWidth = 1.7; }
  else { g.fillStyle = '#0b1a1f'; g.fill(p); g.strokeStyle = col; g.lineWidth = 2.4; if (fill === 'dots') g.setLineDash([0.1, 4]); g.stroke(p); g.setLineDash([]); g.lineWidth = 1.6; if (fill === 'dots') return g.getImageData(0, 0, s, s); }
  if (DETAIL[kind]) g.stroke(new Path2D(DETAIL[kind]));
  if (kind === 'heli') { g.strokeStyle = col; g.lineWidth = 2; g.stroke(new Path2D('M-13-14 L13 8 M13-14 L-13 8')); }
  return g.getImageData(0, 0, s, s);
}
export const isHeli = t => /^(H\d|AS|EC|UH|CH|MH|AH|SH|S\d\d|R44|R66|B06|B4|A1[0-6]9|LYNX|NH90|MI\d|KA\d|TIGR|GAZL|PUMA|V22|EH10|BK17|B412|B429)/i.test(t || '');
