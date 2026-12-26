// Turns announced firing and hazard warnings for ships into shapes for the map. No network here, so it can be tested offline.
const MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const POINT = /(\d\d)-(\d\d(?:\.\d+)?)([NS]) (\d{3})-(\d\d(?:\.\d+)?)([EW])/g;
const pointsIn = (s) => [...s.matchAll(POINT)].map((p) => [
  +((+p[1] + p[2] / 60) * (p[3] === 'S' ? -1 : 1)).toFixed(4),
  +((+p[4] + p[5] / 60) * (p[6] === 'W' ? -1 : 1)).toFixed(4),
]);
const NM = 1.852;
const WORDS = Object.fromEntries('ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN'.split(' ').map((w, i) => [w, i + 1]));

// Known launch and missile test sites. Being near one suggests what a notice is for; the notice itself rarely says.
const RANGES = [
  ["India's missile test range at Chandipur and Abdul Kalam Island", 21.1, 87.05],
  ["India's space launch centre at Sriharikota", 13.72, 80.23],
  ["Pakistan's rocket range at Sonmiani", 25.2, 66.75],
];
export function near(s) {
  const pts = s.flatMap((x) => x.polygon || x.line || [x.centre]);
  const hit = RANGES.find(([, la, lo]) => pts.some((p) => 111.2 * Math.hypot(p[0] - la, (p[1] - lo) * Math.cos((la * Math.PI) / 180)) < 60));
  return hit ? hit[0] : null;
}

/** When the warning cancels itself, in ms, or null when it doesn't say. */
export function expires(text) {
  const all = [...text.matchAll(/CANCEL (?:THIS MSG|THIS MESSAGE|PARAGRAPHS? [^.]*?) (\d\d)(\d\d)(\d\d)Z ([A-Z]{3}) (\d\d)/g)];
  const t = all.map((m) => Date.UTC(2000 + +m[5], MON.indexOf(m[4]), +m[1], +m[2], +m[3]));
  return t.length ? Math.max(...t) : null;
}

/** A warning can hold several lettered areas; joining their corners would draw a shape nobody announced. */
export function shapes(text) {
  const out = [];
  for (const part of text.split(/\s(?=[A-Z]\. (?:IN |AREA |BOUND |WITHIN |[A-Z]+ MILES? |\d+(?:\.\d+)? MILES? |\d\d-))/)) {
    const pts = pointsIn(part);
    const r = part.match(/\b(\d+(?:\.\d+)?|[A-Z]+) (?:NAUTICAL )?MILES? OF/);
    const nm = r && (WORDS[r[1]] ?? +r[1]);
    if (nm > 0) for (const p of pts) out.push({ centre: p, radiusKm: +(nm * NM).toFixed(1) });
    else if (/TRACKLINE/.test(part) && pts.length > 1) out.push({ line: pts });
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
      near: near(s), shapes: s, text: w.text, source: 'US National Geospatial-Intelligence Agency', url: urls[w.id.replace(/ \d.*/, '')] || Object.values(urls)[0],
    });
  }
  return out.sort((a, b) => b.issued.localeCompare(a.issued));
}
