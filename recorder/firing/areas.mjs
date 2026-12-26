// Turns announced firing and hazard warnings for ships into shapes for the map. No network here, so it can be tested offline.
const MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const POINT = /(\d\d)-(\d\d(?:\.\d+)?)([NS]) (\d{3})-(\d\d(?:\.\d+)?)([EW])/g;
const pointsIn = (s) => [...s.matchAll(POINT)].map((p) => [
  +((+p[1] + p[2] / 60) * (p[3] === 'S' ? -1 : 1)).toFixed(4),
  +((+p[4] + p[5] / 60) * (p[6] === 'W' ? -1 : 1)).toFixed(4),
]);
const NM = 1.852;

/** When the warning cancels itself, in ms, or null when it doesn't say. */
export function expires(text) {
  const all = [...text.matchAll(/CANCEL (?:THIS MSG|THIS MESSAGE|PARAGRAPHS? [^.]*?) (\d\d)(\d\d)(\d\d)Z ([A-Z]{3}) (\d\d)/g)];
  const t = all.map((m) => Date.UTC(2000 + +m[5], MON.indexOf(m[4]), +m[1], +m[2], +m[3]));
  return t.length ? Math.max(...t) : null;
}

/** A warning can hold several lettered areas; joining their corners would draw a shape nobody announced. */
export function shapes(text) {
  const out = [];
  for (const part of text.split(/\s(?=[A-Z]\. (?:IN |AREA |WITHIN |\d\d-))/)) {
    const pts = pointsIn(part);
    const r = part.match(/WITHIN (\d+(?:\.\d+)?) (?:NAUTICAL )?MILES? OF/);
    if (r) for (const p of pts) out.push({ centre: p, radiusKm: +(r[1] * NM).toFixed(1) });
    else if (pts.length >= 3 && /BOUND/.test(text)) out.push({ polygon: pts });
    else for (const p of pts) out.push({ centre: p, radiusKm: null });
  }
  return out;
}

export function firingAreas(lists, now, urls) {
  const all = new Map(lists.flatMap((l) => l.warnings.map((w) => [w.id, { ...w, asOf: l.asOf }])));
  const out = [];
  for (const w of all.values()) {
    if (w.kind === 'other') continue;
    const until = expires(w.text), s = shapes(w.text);
    if (!s.length || (until && until < now)) continue;
    out.push({
      id: w.id, kind: w.kind, issued: new Date(w.issued).toISOString(), expires: until && new Date(until).toISOString(), asOf: new Date(w.asOf).toISOString(),
      shapes: s, text: w.text, source: 'US National Geospatial-Intelligence Agency', url: urls[w.id.replace(/ \d.*/, '')] || Object.values(urls)[0],
    });
  }
  return out.sort((a, b) => b.issued.localeCompare(a.issued));
}
