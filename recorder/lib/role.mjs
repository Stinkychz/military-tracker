// Whose aircraft is it? The feed's own "military" mark also covers flying clubs, royal jets and police helicopters, and misses military aircraft
// on civil registrations. This decides from published evidence only: registries, plane-alert-db, tail numbers and call signs.
// Rule: no aircraft is ever called military because of where or how it flies.

const FORCE = /air ?force|aerospace force|space forces?\b|rocket forces?|air component|air corps|\bnavy\b|naval|\barmy\b|marine corps|marines|defen[cs]e forces?\b|armed forces|air and space force|\busaf|\braf\b|\bsocom\b|special operations command|ussocom|missile defen[cs]e|ministry of defen[cs]e|fleet air arm|\bmrtt\b|\bnato\b|heavy airlift wing|essais en vol|aeronautical systems group|red arrows|battle of britain|bundeswehr/i;
const COAST = /coast ?guard|guardia costiera/i, POLICE = /police|polizia|polic[ií]a|gendarmerie|customs|border|carabinieri|marechaussee|garda\b|guardia (?:civil|di finanza)/i;
const STATE = /^(?:gov(?:ernment|t)?\b|kingdom of|ministry|department|dept|us government)|government|royal|amiri|presidential|state transport|special flight|desert wings|special detachment|bundesamt|dubai air wing|home office|fire service|securit[eé] civile/i;
export const CLUB = /aero ?club|flying club|flight training center|\bftc\b/i;
const MUSEUM = /museum|heritage|historic|commemorative|flying machine|legend/i;
/** Companies whose aircraft play the enemy, tow targets, refuel or watch for armed forces, by plane-alert-db's own tags. */
const HIRED = /aggressor squadron|avdef|adversary simulator|target practice|air2air|defen[cs]e contractor/i;
const WATCHERS = /^(?:isr platforms|metrea|l-?3 ?harris|bear defen[cs]e|tenax aerospace|hawker hunter aviation)/i;
/** Address blocks that countries give to their armed forces. */
const BLOCKS = 'adf7c8-afffff 010070-01008f 0a4000-0a4fff 33ff00-33ffff 350000-37ffff 3aa000-3affff 3b7000-3bffff 3ea000-3ebfff 3f4000-3fbfff 400000-40003f 43c000-43cfff 444000-446fff 44f000-44ffff 457000-457fff 45f400-45f4ff 468000-4683ff 473c00-473c0f 478100-4781ff 480000-480fff 48d800-48d87f 497c00-497cff 498420-49842f 4b7000-4b7fff 4b8200-4b82ff 70c070-70c07f 710258-71028f 710380-71039f 738a00-738aff 7cf800-7cfaff 800200-8002ff c20000-c3ffff e40000-e41fff'
  .split(' ').map((r) => r.split('-').map((x) => parseInt(x, 16)));
export const militaryBlock = (hex) => { const n = parseInt(hex, 16); return BLOCKS.some(([a, b]) => n >= a && n <= b); };
/** A civil registration, as opposed to a military tail number. */
export const civilReg = (r) => /^(?:N\d{1,5}[A-Z]{0,2}|JA\d\w{3}|HL\d{4}|RA-\d{5}|UK-?\d{5}|B-?\d{4}|B-[A-Z0-9]{4}|OB-\d{4}|YV\d{4}|(?:HB|[A-Z0-9]{1,3})-[A-Z]{3,5})$/.test(r || '') && !/^B-?40\d\d$/.test(r); // China's air force transports use B-40xx
const bare = (s) => (s || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
/** Flying under its own registration or with no call sign, as private aircraft do. */
const plain = (m) => !bare(m.name) || bare(m.name) === bare(m.reg);
const LIGHT = /^(?:C1[5-8]\dR?|C72R|C82R|C77R|C2[01]\d|P28[A-Z]|PA\d\d|P32.|DA20|DA40|DA42|DV20|SR2\d|BE3\d|BE55|TRIN|AA5|G2CA|R22|R44)$/;
const STATE_CALL = /^(?:RSD|RWZ|SUM|MRS|SVA|TRK|GIA|RJA|AUH|TGZ|AHY|NGR|STF)\d/;
/** Airliners on ordinary airline flights. The feed sometimes marks one by mistake. */
const AIRLINER = /^(?:A2|A3|B7|B3[789]M|E1[79]|E2|E75|CRJ|AT[47])/, AIRLINE_CALL = /^[A-Z]{3}\d{1,4}[A-Z]{0,2}$/;
const MIL_TYPE = /^(?:C130|C30J|C295|CN35|C27J|AN32|IL76|KT1|TUCA|TEX2|PC21|A400|C17)$/;
/** Tail numbers and call signs of police, fire and rescue services that no list names. */
const SERVICE = [['CO', /^PNC/, 'police'], ['KR', /^KNP/, 'police'], ['RO', /^MAI\d/, 'police'], ['HU', /^R-?\d{3}$/, 'police'], ['IT', /^(?:VF-|DRAGO)/, 'government'], ['TR', /^(?:OR-|ORMAN)/, 'government'], ['MX', /^XC-/, 'government'], ['IN', /^CG-?\d/, 'coast guard'], ['TH', /^KASET/, 'government']];
/** Registries here are open and well read, so an unlisted aircraft flying under its own registration is taken as private. */
const OPEN_REGISTRY = new Set('US CA GB IE FR DE AT CH IT ES PT NL BE LU DK NO SE FI IS PL CZ SK HU SI HR BG RO GR EE LV LT AU NZ JP'.split(' '));

/**
 * What the published evidence says an aircraft is, or null for a civilian one.
 * @param known the entry from loadAirframes: [registration, operator, type, code, category, group, reason]
 * @returns {{role: 'military'|'government'|'police'|'coast guard', maybe?: string}|null} `maybe` is the reason when it is only probably military
 */
export function roleOf(hex, meta, known = null) {
  const [, op = '', , , cat = '', group = '', tags = ''] = known || [], owner = op || meta.op || '';
  if (group === 'Club' || CLUB.test(meta.op || '') || CLUB.test(op)) return null;
  if (LIGHT.test(meta.type || '') && civilReg(meta.reg) && plain(meta)) return null;
  const is = (role, maybe) => (maybe ? { role, maybe } : { role });
  const byName = () => (COAST.test(owner) ? 'coast guard' : FORCE.test(owner) ? 'military' : POLICE.test(owner) ? 'police' : null);
  if (group === 'Registry') return is('military');
  if (group === 'Mil') return MUSEUM.test(owner) || (cat === 'Historic' && !FORCE.test(owner)) ? null : is(byName() || 'military');
  if (group === 'Pol') return is(COAST.test(owner) ? 'coast guard' : 'police');
  if (group === 'Gov') return is(byName() || 'government');
  if (group === 'Civ') {
    if (MUSEUM.test(owner) || cat === 'Historic') return null;
    const n = byName(); if (n) return is(n);
    // AirTanker's spare tankers also fly holidaymakers, so they are left out.
    if ((HIRED.test(tags) && /^(?:Hired Gun|Oxcart)$/.test(cat) && !/^airtanker/i.test(op)) || WATCHERS.test(owner)) return is('military', `Flown by ${op}, a company that works for armed forces`);
    return STATE.test(owner) ? is('government') : null;
  }
  // On no list: only the feed calls it military.
  if (/^miscode/i.test(owner)) return is('military', 'Its address is set wrongly, so its identity is not certain');
  if (/^allied wings/i.test(owner)) return is('military', 'Trains pilots for the Royal Canadian Air Force');
  const n = byName(); if (n) return is(n);
  if (STATE.test(owner) || /govt\. vip/i.test(owner)) return is('government');
  const s = SERVICE.find(([c, re]) => c === meta.country && (re.test(meta.reg || '') || re.test(meta.name || '')));
  if (s) return is(s[2]);
  if (militaryBlock(hex) || !civilReg(meta.reg)) return is('military');
  if (STATE_CALL.test(meta.name || '')) return is('government');
  if (MIL_TYPE.test(meta.type || '')) return is('military');
  if (AIRLINER.test(meta.type || '') && AIRLINE_CALL.test(meta.name || '')) return null;
  if (meta.country === 'GB' && meta.type === 'G115') return is('military'); // the RAF's Tutor trainers all fly on civil registrations
  if (!plain(meta)) return is('military', 'Uses a military-style call sign on a civil registration, and the feed lists it as military');
  return OPEN_REGISTRY.has(meta.country) ? null : is('government', 'The feed lists it as military, but nothing else confirms it');
}

const SHOWN = /^(?:B7|A3|A2|B38M|B39M|DC|MD|E1|E2|E75|GL|CL|C[256]|F900|FA|LJ|BE|B3|B19|DH8|AT|D328|SW|PC12|C2[05]8|B46|RJ|CRJ|T154|T204|IL96)/;
/** An aircraft's description with its role added; null for a civilian one. Military aircraft of airliner or business-jet types also get the name of the military version. */
export function classify(meta, hex, list) {
  const known = list[hex] || null, r = roleOf(hex, meta, known);
  if (!r) return null;
  const out = { ...meta };
  for (const k of ['role', 'maybe', 'model']) delete out[k];
  if (r.role !== 'military') out.role = r.role;
  if (r.maybe) out.maybe = r.maybe;
  if (known?.[2] && SHOWN.test(out.type || known[3] || '')) out.model = known[2];
  return out;
}
