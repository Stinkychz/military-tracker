// Decides which changes are big enough to alert on, and combines them so there are few.
// Pure functions: what is known now + remembered state in, alerts out.
import { km } from '../lib/geo.mjs';

export const RULES = {
  oddsStep: 0.1, oddsBig: 0.2,       // change in the shown probability since the last alert
  shipMinKm: 800, shipFreshDays: 10,
  rearmHours: 48,                    // a pattern must be gone this long before it can alert again
  reportHours: 72,                   // one alert per quiet area for unreviewed reports of force
  quietHours: 6,                     // least time between two non-urgent alerts on one topic
  perDay: 4,                         // most non-urgent alerts in 24 h; the rest wait and are combined
  night: [22, 7], zone: 'America/Phoenix',
};
export const LABEL = {
  reported: 'Reported by a named source',
  unreviewed: 'Not confirmed: collected automatically, nobody has checked it',
  pattern: 'Not confirmed: a pattern found automatically, cause unknown',
  assessment: 'Assessment: an estimate, not a fact',
  notice: 'Official notice',
  test: 'Test',
};
const H = 3600, DAY = 86400;
const FORCE_USED = new Set(['war', 'active']);
const FORCE = /\b(air ?strikes?|strikes?|struck|attack(s|ed)?|bomb(s|ed|ing|ings)?|missiles?|shell(s|ed|ing)?|invad(es|ed|ing)|invasion|raid(s|ed)?|shoots? down|shot down|sinks?|sank|destroy(s|ed)|open(s|ed) fire)\b/i;
export const NOT_YET = /\b(threat(s|en|ens|ened|ening)?|warn(s|ed|ing)?|could|may|might|would|plans?|planned|prepar\w+|exercises?|drills?|tests?|test-fir\w+|den(y|ies|ied)|anniversary)\b/i;
const pct = (p) => `${Math.round(p * 100)}%`;
const topicOf = (s) => String(s || '').replace(/^(buildup|assess)-/, '');
const secs = (d) => (typeof d === 'number' ? d : Date.parse(d) / 1000);
const https = (u) => (/^https:\/\//.test(u || '') ? u : '');

export const newState = () => ({ v: 1, known: {}, odds: {}, conflicts: {}, buildups: {}, patterns: {}, ships: {}, clues: {}, reports: {}, reportAt: {}, waiting: [], sent: [] });

/** Each finder returns items {topic, urgent, title, what, label, source, url, asOf}. The first look at a file only fills in the baseline. */
export function findChanges(state, d, now, R = RULES) {
  const items = [];
  const first = (k) => { const f = !state.known[k]; state.known[k] = true; return f; };
  const names = new Map((d.conflicts || []).map((c) => [c.id, c.name]));

  if (d.assessments) {
    const base = first('assessments');
    for (const a of d.assessments) {
      const o = a.outcomes?.[0]; if (!o || !Number.isFinite(o.p)) continue;
      const was = state.odds[a.id];
      if (was === undefined || base) { state.odds[a.id] = o.p; continue; }
      const diff = Math.abs(o.p - was), crossed = (was < 0.5) !== (o.p < 0.5);
      if (diff < R.oddsStep - 1e-9 && !crossed) continue;
      state.odds[a.id] = o.p;
      const h = a.history?.at(-1);
      items.push({ topic: topicOf(a.id), urgent: diff >= R.oddsBig - 1e-9 || crossed, title: `${a.title} ${pct(was)} to ${pct(o.p)}`,
        what: `"${o.label}" went from ${pct(was)} to ${pct(o.p)}.${a.range ? ` The range is ${pct(a.range.low)} to ${pct(a.range.high)}.` : ''}${h?.why ? ` Why: ${h.why}` : ''}`,
        label: 'assessment', source: 'Tracker estimate, latest evidence linked', url: https(h?.url), asOf: a.asOf });
    }
  }
  if (d.conflicts) {
    const base = first('conflicts');
    const added = d.conflicts.filter((c) => !(c.id in state.conflicts));
    for (const c of d.conflicts) {
      const was = state.conflicts[c.id]; state.conflicts[c.id] = c.status;
      // Many new entries at once means somebody extended the list, not that several wars began.
      const isNew = was === undefined && !base && added.length <= 2 && FORCE_USED.has(c.status) && now - secs(c.asOf) < 3 * DAY;
      const up = was !== undefined && !FORCE_USED.has(was) && FORCE_USED.has(c.status);
      const calmer = FORCE_USED.has(was) && !FORCE_USED.has(c.status);
      if (!isNew && !up && !calmer) continue;
      items.push({ topic: c.id, urgent: !calmer, title: isNew ? `New conflict: ${c.name}` : up ? `${c.name}: fighting reported` : `${c.name}: now ${c.status}`,
        what: `${isNew ? 'Added to the map as' : `Changed from ${was} to`} ${c.status}. ${c.summary || ''}`.trim(), label: 'reported', source: c.source, url: https(c.url), asOf: c.asOf });
    }
  }
  if (d.reports) {
    const base = first('reports');
    const quiet = new Set((d.conflicts || []).filter((c) => c.status === 'tension').map((c) => c.id));
    const fresh = d.reports.filter((r) => !(r.id in state.reports));
    for (const r of fresh) state.reports[r.id] = now;
    for (const [id, t] of Object.entries(state.reports)) if (now - t > 30 * DAY) delete state.reports[id];
    const by = new Map();
    for (const r of base ? [] : fresh) if (quiet.has(r.conflictId) && now - secs(r.date) < 3 * DAY && FORCE.test(r.text) && !NOT_YET.test(r.text)) by.set(r.conflictId, [...(by.get(r.conflictId) || []), r]);
    for (const [c, rs] of by) {
      if (now - (state.reportAt[c] || 0) < R.reportHours * H) continue;
      state.reportAt[c] = now;
      items.push({ topic: c, urgent: true, title: `${names.get(c) || c}: report of force`, what: `${rs[0].text}${rs.length > 1 ? ` (${rs.length - 1} more like it.)` : ''} The tracker lists this area as tension only.`,
        label: 'unreviewed', source: `${rs[0].sources?.[0]?.source || 'News source'}, via Wikipedia current events`, url: https(rs[0].sources?.[0]?.url || rs[0].page), asOf: rs[0].date });
    }
  }
  if (d.buildups) {
    const base = first('buildups');
    for (const b of d.buildups) {
      if (b.id.startsWith('auto-')) continue; // the same pattern arrives through d.findings
      const seen = b.id in state.buildups; state.buildups[b.id] = now;
      if (seen || base) continue;
      const s = b.signals?.find((x) => x.supports);
      items.push({ topic: topicOf(b.id), urgent: false, title: b.title, what: `${s ? `${s.label}: ${s.observed} ` : ''}${b.reading || ''}`.trim(), label: 'assessment', source: s?.source || 'Tracker', url: https(s?.url), asOf: b.asOf });
    }
  }
  if (d.findings) {
    const base = first('findings');
    for (const f of d.findings) {
      const k = [f.kind, f.situation || `${Math.round(f.lat ?? 0)},${Math.round(f.lon ?? 0)}`, f.place || ''].join('|');
      const was = state.patterns[k];
      if (f.state !== 'alert') continue;
      const again = !was || now - was.last > R.rearmHours * H;
      const grew = was && (f.count >= was.count * 1.5 || (f.strength === 'strong' && was.strength !== 'strong'));
      if (!again && !grew) { was.last = now; continue; }
      state.patterns[k] = { last: now, count: f.count, strength: f.strength };
      // Lost signals have many ordinary causes, so only a strong group is worth a phone alert.
      if (base || (f.kind === 'group_dark' && f.strength !== 'strong')) continue;
      items.push({ topic: topicOf(f.situation) || 'signals', urgent: false, title: f.title, what: `${(f.evidence || []).join(' ')}${f.ordinary?.length ? ` It could also be: ${f.ordinary[0].toLowerCase()}.` : ''}`,
        label: 'pattern', source: f.kind === 'ship_convergence' ? 'Dated ship reports' : 'Recorded signals, adsb.lol', url: f.kind === 'ship_convergence' ? 'https://news.usni.org/category/fleet-tracker' : 'https://www.adsb.lol/', asOf: f.asOf });
    }
    for (const [k, p] of Object.entries(state.patterns)) if (now - p.last > 60 * DAY) delete state.patterns[k];
  }
  if (d.ships) {
    const base = first('ships');
    for (const s of d.ships) {
      if (s.kind !== 'carrier') continue;
      const at = { lat: s.lat, lon: s.lon, radiusKm: s.radiusKm || 0, place: s.place, status: s.status, asOf: s.asOf };
      const was = state.ships[s.id];
      if (!was || base) { state.ships[s.id] = at; continue; }
      if (!(secs(s.asOf) > secs(was.asOf))) continue; // a corrected record is not a movement
      const dist = km(was.lat, was.lon, s.lat, s.lon);
      const inPort = (x) => x === 'port' || x === 'maintenance';
      const left = inPort(was.status) && !inPort(s.status);
      if (!left && dist < Math.max(R.shipMinKm, was.radiusKm + at.radiusKm)) continue; // keep the old baseline, so slow moves add up
      state.ships[s.id] = at;
      if (now - secs(s.asOf) > R.shipFreshDays * DAY) continue;
      items.push({ topic: 'carriers', urgent: false, title: left ? `${s.name} left ${was.place}` : `${s.name} moved to ${s.place}`,
        what: `Was: ${was.place} (${was.asOf}). Now: ${s.place} (${s.asOf}).`, label: 'reported', source: s.source, url: https(s.url), asOf: s.asOf });
    }
  }
  if (d.usReports) { // the Navy's own headlines, collected hourly, so usually earlier than the hand-checked positions above
    const base = first('usReports');
    state.usReports ||= {};
    for (const r of d.usReports) {
      const c = r.ships?.find((s) => /^CVN-\d+$/.test(s.hull));
      if (!c || !['arrived', 'departed'].includes(r.move) || !r.place) continue;
      const seen = r.id in state.usReports; state.usReports[r.id] = now;
      if (seen || base || now - secs(r.date) > R.shipFreshDays * DAY) continue;
      const id = `us-${c.hull.toLowerCase()}`, was = state.ships[id], status = r.move === 'arrived' ? 'port' : 'underway';
      if (was && secs(was.asOf) > secs(r.date)) continue; // a newer position is already known
      if (was && was.status === status && Number.isFinite(r.lat) && km(was.lat, was.lon, r.lat, r.lon) < 50) continue;
      // Moving the baseline keeps the same trip from alerting again when the hand-checked file catches up.
      if (was && Number.isFinite(r.lat)) state.ships[id] = { lat: r.lat, lon: r.lon, radiusKm: r.radiusKm || 0, place: r.place, status, asOf: r.date };
      items.push({ topic: 'carriers', urgent: false, title: `${c.name} ${r.move === 'arrived' ? 'arrived at' : 'left'} ${r.place}`, what: `${r.source} headline: "${r.title}"`, label: 'reported', source: r.source, url: https(r.url), asOf: r.date });
    }
    for (const [id, t] of Object.entries(state.usReports)) if (now - t > 30 * DAY) delete state.usReports[id];
  }
  if (d.signs) {
    state.signs ||= {};
    const seenNow = (sit) => d.signs.filter((g) => g.situation === sit && g.state === 'seen').length;
    for (const g of d.signs) {
      const was = state.signs[g.id], seen = g.state === 'seen';
      state.signs[g.id] = { lastSeen: seen ? now : was?.lastSeen || 0 };
      // The first look at a sign is silent. A gap in the data, or flickering on and off, is not a new sign.
      if (!seen || !was || now - was.lastSeen < R.rearmHours * H) continue;
      const n = seenNow(g.situation); // one sign alone has many ordinary causes; several at once should not wait for morning
      items.push({ topic: topicOf(g.situation), urgent: n >= 2, title: `Warning sign: ${g.label}`, what: `${g.text}${n >= 2 ? ` ${n} of the ${d.signs.filter((x) => x.situation === g.situation).length} signs watched here are now seen.` : ''} ${g.limits || ''}`.trim(),
        label: 'pattern', source: g.source, url: https(g.url), asOf: g.time });
    }
  }
  if (d.clues) {
    const base = first('clues');
    for (const c of d.clues) {
      if (c.supports !== true) continue;
      const k = [c.kind, c.situation, c.label].join('|'), was = state.clues[k];
      state.clues[k] = { last: now, value: String(c.value ?? '') };
      if (base || (was && now - was.last < R.rearmHours * H && was.value === String(c.value ?? ''))) continue;
      if (c.kind !== 'travel_advice') continue; // the others are common, and already count toward the assessments
      items.push({ topic: topicOf(c.situation), urgent: false, title: `${c.label} changed`, what: `Now: ${c.value}. Before: ${c.normal}.${c.falseAlarms ? ` ${c.falseAlarms}` : ''}`, label: 'notice', source: c.source, url: https(c.url), asOf: c.time });
    }
    for (const [k, c] of Object.entries(state.clues)) if (now - c.last > 30 * DAY) delete state.clues[k];
  }
  return items;
}

const hourIn = (t, zone) => Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(t * 1000));
export const isNight = (t, R = RULES) => { const h = hourIn(t, R.zone); return h >= R.night[0] || h < R.night[1]; };

/** Adds new items to the waiting list and releases at most one alert per topic. Urgent items take everything waiting on their topic with them. */
export function release(state, items, now, R = RULES) {
  state.waiting.push(...items.map((i) => ({ ...i, found: now })));
  state.sent = state.sent.filter((s) => now - s.t < 7 * DAY);
  const out = [];
  const topics = [...new Set(state.waiting.map((i) => i.topic))];
  const urgentFirst = (t) => (state.waiting.some((i) => i.topic === t && i.urgent) ? 0 : 1);
  for (const topic of topics.sort((a, b) => urgentFirst(a) - urgentFirst(b))) {
    const mine = state.waiting.filter((i) => i.topic === topic), urgent = mine.some((i) => i.urgent);
    const last = Math.max(0, ...state.sent.filter((s) => s.topic === topic).map((s) => s.t));
    const today = state.sent.filter((s) => !s.urgent && now - s.t < DAY).length;
    if (!urgent && (isNight(now, R) || now - last < R.quietHours * H || today >= R.perDay)) continue;
    state.waiting = state.waiting.filter((i) => i.topic !== topic);
    mine.sort((a, b) => Number(b.urgent) - Number(a.urgent));
    const carriers = topic === 'carriers' && mine.length > 1;
    const a = { id: `${topic}-${now}`, t: now, topic, urgent, title: carriers ? `${mine.length} aircraft carriers changed position` : mine[0].title + (mine.length > 1 ? ` (+${mine.length - 1} more)` : ''), items: mine };
    state.sent.push({ id: a.id, topic, t: now, urgent });
    out.push(a);
  }
  return out;
}
