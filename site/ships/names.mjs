// Works out which ship is behind a broadcast like "US GOV VESSEL" or "NATO WARSHIP".
// Crews hide the name but usually keep the radio number and call sign. Norway's Coastal Administration publishes the names each number
// has carried since 2016, for ships worldwide. A name counts as certain only when the number and a second fact agree; else it is "probably".
// Everything happens in the viewer's browser, because most live positions may be shown but not passed on. Nothing here is saved to our files.
const REGISTER = 'https://kystdatahuset.kystverket.no/ws/api/ais/static-messages';
const DAY = 864e5, KEEP = 7 * DAY, STORE = 'ship-names-1', BATCH = 40;
const PREFIX = /^(USS|USNS|USCGC|USAV|HMS|HMAS|HMCS|HMNZS|INS|ICGS|PNS|BNS|KRI|KD|RSS|ROKS|JS|JDS|HNLMS|ZRMS|HDMS|HSWMS|HNOMS|KNM|KV|SPS|ESPS|ARA|BAP|ARC|ORP|TCG|NRP|RFA|BRP|LE|SAS|NNS|FGS|FNS|FS|LVNS|ADV|HTMS|ITS|CG|CS|MV|MT|SS|RV) /;
// Words that say what a ship is, not which one.
const GENERIC = /\b(US|USA|U S|UK|GB|NATO|COALITION|EU|AMERICAN|BRITISH|FRENCH|FR|SPANISH|ESP|SP|ITALIAN|GERMAN|DANISH|DNK|DUTCH|NL|NOR|NORWEGIAN|SWEDISH|LV|LVA|LATVIAN|POLISH|PORTUGUESE|TURKISH|GREEK|HELLENIC|CANADIAN|AUSTRALIAN|INDIAN|IDN|INDONESIAN|RMN|PHIL|ROK|ROKS|JAPAN|JAPANESE|CHINESE|RUSSIAN|GOV|GOVT|GOVERNMENT|VSL|VESSEL|SHIP|WARSHIP|WAR|NAVY|NAVAL|MILITARY|PATROL|UNIT|LAW|ENF|VES|OF|THE|NO|HULL|UNKNOWN|NONE|[A-Z]*NAVY|VSL[A-Z]|WARSC?H[A-Z]*|WR?SHP)\b/g;

export const plain = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/Ø/g, 'O').replace(/Æ/g, 'AE').replace(/\bUS_?GOV/g, 'US GOV').replace(/(US|USGOVT?|GOVT?)(?=WARSHIP|GOVT?\b)/g, '$1 ').replace(/WAR SHIP/g, 'WARSHIP').replace(/(WARSHIP|VESSEL|VSL|NAVY)(?=\d)/g, '$1 ').replace(/\b([A-Z])\.(?=[A-Z]\b)/g, '$1').replace(/[^A-Z0-9]+/g, ' ').trim();
/** What is left of a name once prefixes, hull numbers and generic words are gone. */
export const core = (s) => plain(s).replace(PREFIX, '').replace(/\b[A-Z]{0,3} ?\d+\b/g, ' ').replace(GENERIC, ' ').replace(/\s+/g, ' ').trim();
const letters = (s) => s.replace(/[^A-Z]/g, '').length;
const SAYS = /WARSHIP|\bGOVT?\b|GOVERNMENT|\bNAVY\b|\bNAVAL\b/;
export const isHidden = (name) => SAYS.test(plain(name)) && letters(core(name)) < 4;
/** Numbers such as 227000000 are typed in by many ships at once, so they say nothing about which ship this is. */
export const isShared = (mmsi) => /^\d{3}(\d)\1{5}$/.test(mmsi) || /^\d{3}(012345|123456|001234)$/.test(mmsi) || /0{6}$/.test(mmsi);
export const callOf = (s) => { const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z0-9]{4,7}$/.test(c) && /[A-Z]/.test(c) && new Set(c).size > 2 && !/^(TEST|NONE|NULL|ABCD)/.test(c) ? c : ''; };
/** A real IMO number carries its own check digit. */
export const imoOf = (n) => { const s = String(n || ''); return /^[1-9]\d{6}$/.test(s) && [...s.slice(0, 6)].reduce((t, d, i) => t + d * (7 - i), 0) % 10 === +s[6] ? s : ''; };
const hullIn = (name) => plain(name).match(/\b([A-Z]{1,3})? ?(\d{1,4})$/) || [];
const digits = (h) => (String(h).match(/\d+/) || [''])[0].replace(/^0+/, '');

/** The register's answer, cut down to one row per name and call sign: [name, call sign, IMO, years it was seen starting]. */
export function condense(rows) {
  const out = {};
  for (const r of rows) {
    if (!r.name || /\bTEST\b|EX[CE]*R[CS]I[CS]/i.test(r.name) || letters(core(r.name)) < 4) continue;
    const list = (out[r.mmsi] ||= []), call = callOf(r.callSign), imo = imoOf(r.imoNumber), y = String(r.validFrom).slice(0, 4);
    const have = list.find((x) => x[0] === r.name && x[1] === call && x[2] === imo);
    if (!have) list.push([r.name, call, imo, [y]]); else if (!have[3].includes(y)) have[3].push(y);
  }
  return out;
}

/** The ship lists, arranged for looking ships up. rows: see nameRows in recorder/lib/ship-radio.mjs. */
export function lists(rows = []) {
  const name = new Map(), hull = new Map(), call = new Map();
  const add = (m, k, u) => m.set(k, m.has(k) ? null : u); // null: more than one ship, so it settles nothing
  for (const [country, n, h, type, id, article, c, homePort, op] of rows) {
    const u = { country, name: n, hull: h, type, id, article, homePort, op };
    if (letters(core(n)) >= 3) add(name, `${country}|${core(n)}`, u);
    if (h) { add(hull, `${country}|${plain(h).replace(/ /g, '')}`, u); add(hull, `${country}|#${digits(h)}`, u); }
    if (c) add(call, `${country}|${c}`, u);
  }
  return { name, hull, call };
}

/** The ship behind one hidden broadcast, or null. known: its rows from condense(). `sure` needs two facts that agree. */
export function identify(ship, known = [], { name, hull, call } = lists()) {
  if (!isHidden(ship.name)) return null;
  const id = String(ship.mmsi), cs = callOf(ship.call), imo = imoOf(ship.imo), [, side = '', num = ''] = hullIn(ship.name), no = num.replace(/^0+/, '');
  const by = new Map(), at = (k, u, shown) => by.get(k) || by.set(k, { unit: u, name: u?.name || shown.replace(/^\d+ /, '').trim(), facts: new Set(), years: new Set() }).get(k);
  if (!isShared(id)) for (const [n, c, i, years] of known) {
    const k = core(n), x = at(k, name.get(`${ship.country}|${k}`), n);
    x.facts.add('radio number'); for (const y of years) x.years.add(y);
    if (cs && c === cs) x.facts.add('call sign');
    if (imo && i === imo) x.facts.add('IMO number');
  }
  const listed = cs && call.get(`${ship.country}|${cs}`);
  if (listed) at(core(listed.name), listed).facts.add('call sign');
  const byHull = no && (side ? hull.get(`${ship.country}|${side}${num}`) || hull.get(`${ship.country}|${side}${no}`) : hull.get(`${ship.country}|#${no}`));
  if (byHull) at(core(byHull.name), byHull).facts.add('hull number');
  for (const x of by.values()) {
    if (no && x.unit?.hull) { if (digits(x.unit.hull) === no) x.facts.add('hull number'); else x.clash = true; }
    if (x.years.size > 1) x.facts.add('same name in several years');
  }
  const rank = (x) => (x.clash ? -1 : 0) + x.facts.size + Math.min(x.years.size, 9) / 10;
  const [best, next] = [...by.values()].sort((a, b) => rank(b) - rank(a));
  // Ship lists have hull number mistakes too, so a different number is forgiven when three other facts agree.
  if (!best || (best.clash && best.facts.size < 3)) return null;
  // Two names that fit about equally well: a wrong name is worse than none.
  if (next && rank(best) - rank(next) < 0.1) return null;
  const u = best.unit || {};
  return { name: best.name, hull: u.hull || undefined, type: u.type || undefined, op: u.op || undefined, country: ship.country, homePort: u.homePort || undefined, article: u.article || undefined, id: u.id,
    sure: best.facts.size > 1, facts: [...best.facts] };
}

/** Keeps asking the register about hidden ships it hasn't looked up yet. find(ships) resolves to { mmsi: identity }. */
export function namer({ loadRows, fetch: get = (...a) => fetch(...a), store = globalThis.localStorage, now = () => Date.now() }) {
  let kept = {}, ships = null, failedAt = -Infinity;
  try { kept = JSON.parse(store.getItem(STORE)) || {}; } catch { /* first visit, or storage is off */ }
  async function ask(list) {
    const d = new Date(now()), end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10);
    const r = await get(`${REGISTER}?start=2016-01-01&end=${end}&${list.map((m) => 'mmsi=' + m).join('&')}`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const found = condense((await r.json()).data || []);
    for (const m of list) kept[m] = { t: now(), n: found[m] || [] };
  }
  return async function find(all) {
    const hidden = all.filter((s) => isHidden(s.name)); if (!hidden.length) return {};
    const need = hidden.map((s) => String(s.mmsi)).filter((m) => !isShared(m) && !(now() - kept[m]?.t < KEEP));
    if (need.length && now() - failedAt > 10 * 60e3) {
      try { for (let i = 0; i < need.length; i += BATCH) await ask(need.slice(i, i + BATCH)); } catch { failedAt = now(); } // older answers still work
      for (const m of Object.keys(kept)) if (now() - kept[m].t > 4 * KEEP) delete kept[m];
      try { store.setItem(STORE, JSON.stringify(kept)); } catch { /* storage is full or off */ }
    }
    if (!ships) { const rows = await loadRows().catch(() => null); if (rows) ships = lists(rows); }
    const out = {};
    for (const s of hidden) { const r = identify(s, kept[s.mmsi]?.n, ships || undefined); if (r) out[s.mmsi] = r; }
    return out;
  };
}
