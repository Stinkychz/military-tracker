// Works out the odds in assessments.json from dated evidence. Fixed rules only: evidence counts from its date and drops out by itself.
// Two methods are averaged. How each was tested: buildup/backtest/.
const DAY = 86400;
const secs = (d) => Date.parse(d) / 1000, iso = (t) => new Date(t * 1000).toISOString(), sig = (x) => 1 / (1 + Math.exp(-x));
export const r5 = (p) => Math.round(p * 20) / 20;
const STALE_DAYS = 21;
const MOVES = ['air', 'naval', 'ground'];

/** The state of the evidence on one day. `flip` is the set of disputed entries to read the other way. */
export function stateAt(sit, m, t, flip = new Set(), live = []) {
  const s = { signals: Object.fromEntries(Object.keys(m.checklist.weights).map((k) => [k, 0])), threats: 0 }, days = new Set();
  sit.evidence.forEach((e, i) => {
    const from = secs(e.date), keep = (e.keepDays ?? m.keepDays[e.signal]) * DAY;
    if (!(e.signal in m.keepDays)) throw new Error('unknown signal ' + e.signal);
    if (t < from || t >= from + keep || (e.counts !== false) === flip.has(i)) return;
    if (e.signal in s.signals) s.signals[e.signal] = 1;
    // An ultimatum is also a threat. Several on one day are one threat.
    if (e.signal === 'threat' || e.signal === 'deadline') days.add(e.date);
  });
  for (const k of live) s.signals[k] = 1;
  s.threats = days.size;
  s.moves = MOVES.filter((k) => s.signals[k]).length;
  const last = sit.lastForce?.date ? Math.floor((t - secs(sit.lastForce.date)) / DAY) : Infinity;
  s.daysSinceForce = Math.min(Math.max(last, m.record.minDays), m.record.maxDays);
  if (last <= 365) s.signals.recent = 1;
  return s;
}

export function record(s, m) { const r = m.record; return sig(r.intercept + r.lnDays * Math.log(s.daysSinceForce) + r.threats * Math.log1p(s.threats) + r.moves * Math.log1p(s.moves)); }
export function checklist(s, m) { return sig(m.checklist.intercept + Object.entries(m.checklist.weights).reduce((x, [k, w]) => x + w * s.signals[k], 0)); }
export const odds = (s, m) => (record(s, m) + checklist(s, m)) / 2;

/** Counts from recorded aircraft and dated ship reports. Full numbers are used, so aircraft we missed still count.
 * The ends of a range count only where something was seen: a 10% chance that an unseen ship is near is not a sign it is. */
export function liveMoves(rows, id, m, end = 'estimate') {
  const n = (kind) => Math.max(0, ...rows.filter((r) => r.situation === id && r.kind === kind).map((r) => (r.count || end === 'estimate' ? r[end] : null) ?? r.count ?? 0)), c = n('carrier');
  return [n('tanker') >= m.moveRules.tankers || n('bomber') > 0 || n('fighter') >= m.moveRules.fighters ? 'air' : null, c >= 2 || (c >= 1 && n('amphib') >= 1) ? 'naval' : null].filter(Boolean);
}

export function assess(sit, m, now, forces = []) {
  const { evidence, lastForce, situation, ...rest } = sit, W = m.windowDays;
  const live = liveMoves(forces, situation, m), all = [];
  const cur = stateAt(sit, m, now, new Set(), live), unsure = evidence.flatMap((e, i) => (e.unsure ? [i] : []));
  // Old evidence fades from the estimate, but nobody has looked since, so the range must not shrink: it also keeps what the evidence gave when last checked.
  const checked = evidence.map((e) => e.checked || e.date).sort().at(-1), old = Math.floor((now - secs(checked)) / DAY), stale = old > STALE_DAYS;
  for (const t of stale ? [now, secs(checked)] : [now]) for (const end of ['low', 'estimate', 'high']) for (let b = 0; b < 2 ** unsure.length; b++)
    all.push(odds(stateAt(sit, m, t, new Set(unsure.filter((_, j) => (b >> j) & 1)), liveMoves(forces, situation, m, end)), m));
  const show = (p) => ({ force: r5(p), none: +(1 - r5(p)).toFixed(2) }), p = show(odds(cur, m));
  // The past is recomputed from the same dated evidence, so an estimate that fades with age shows up here too.
  const history = [], first = secs(evidence.map((e) => e.date).sort()[0]), today = secs(iso(now).slice(0, 10));
  for (let d = first; d <= today; d += DAY) {
    const q = show(d === today ? odds(cur, m) : odds(stateAt(sit, m, d), m)), at = iso(d).slice(0, 10);
    if (history.length && history.at(-1).p.force === q.force) continue;
    const e = evidence.filter((x) => x.date === at && x.counts !== false), had = history.length > 0;
    history.push({ at, p: q, why: e.length ? e.map((x) => x.text).join(' ') : had ? 'Older evidence dropped out, or recorded forces changed.' : 'First day with evidence.', url: e.at(-1)?.url || history.at(-1)?.url || evidence[0].url });
  }
  const seen = evidence.filter((e) => now >= secs(e.date) && now < secs(e.date) + (e.keepDays ?? m.keepDays[e.signal]) * DAY);
  // What one more change would do. Nothing here has happened.
  const what = [['A carrier and landing ships arrive nearby', { signals: { naval: 1 } }], ['A public ultimatum', { signals: { deadline: 1 }, threats: 1 }], ['Congress, the UN or NATO authorizes force', { signals: { legal: 1 } }], ['US embassy staff or citizens are told to leave', { signals: { evac: 1 } }], ['The leadership publicly rules out an attack', { signals: { disavow: 1 }, threats: -cur.threats }]];
  const ifs = what.filter(([, c]) => Object.keys(c.signals).every((k) => !cur.signals[k])).map(([label, c]) => {
    const s = { ...cur, signals: { ...cur.signals, ...c.signals }, threats: cur.threats + (c.threats || 0) }; s.moves = MOVES.filter((k) => s.signals[k]).length;
    return { label, p: r5(odds(s, m)) };
  });
  return { ...rest, asOf: iso(now), evidenceChecked: checked, stale, ...(stale ? { staleNote: `Not updated: the evidence was last checked ${old} days ago, on ${checked}. Statements and moves since then may be missing, so the range is kept wide.` } : {}), windowDays: W, windowEnds: iso(now + W * DAY).slice(0, 10),
    outcomes: [{ id: 'force', label: `Force used within ${W} days`, p: p.force }, { id: 'none', label: `No force within ${W} days`, p: p.none }],
    range: { outcome: 'force', low: r5(Math.min(...all)), high: r5(Math.max(...all)), why: rest.rangeWhy || 'What the same rules give if the disputed evidence goes the other way.' },
    tested: true, testedNote: m.testedNote, method: m.version, ifs,
    signals: cur.signals, counts: { daysSinceForce: cur.daysSinceForce, threats: cur.threats, moves: cur.moves },
    because: [{ text: lastForce.text, source: lastForce.source, url: lastForce.url, date: lastForce.date }, ...seen.map((e) => ({ text: `${e.counts === false ? 'Not counted' : 'Counted'}${e.unsure ? ' (disputed)' : ''}: ${e.text}`, source: e.source, url: e.url, date: e.date }))], history };
}
