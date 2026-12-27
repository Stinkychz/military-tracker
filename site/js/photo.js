// Photos of ships and aircraft types, looked up on Wikipedia when an item is opened. Only freely licensed ones, always with the photographer and license.
// Nothing is copied to this site: the visitor's browser asks Wikipedia for that one picture.
import {el, link} from './util.js';
import {opt} from './data.js';

// Radar type codes, as aircraft signals give them, and the Wikipedia article on that type.
const KINDS = `
ATR 42: AT43 AT45
ATR 72: AT72 AT75 AT76
Aermacchi MB-339: M339
Aero L-39 Albatros: L39
AgustaWestland AW101: EH10
AgustaWestland AW109: A109
AgustaWestland AW139: A139
AgustaWestland AW169: A169
AgustaWestland AW189: A189
Air Tractor AT-802: AT8T
Airbus A310: A310
Airbus A318: A318
Airbus A319: A319
Airbus A320 family: A320
Airbus A320neo family: A21N
Airbus A321: A321
Airbus A330: A332 A333
Airbus A330neo: A339
Airbus A340: A342 A343 A345 A346
Airbus A350: A359
Airbus A400M Atlas: A400
Airbus Beluga: A3ST
Airbus Helicopters H160: H160
Airbus Helicopters H175: EC75
Alenia Aermacchi M-346 Master: M346
Alenia C-27J Spartan: C27J
Antonov An-12: AN12
Antonov An-124 Ruslan: A124
Antonov An-225 Mriya: A225
Antonov An-24: AN24
Antonov An-26: AN26
Antonov An-30: AN30
Antonov An-32: AN32
Antonov An-72: AN72
Aérospatiale SA 330 Puma: PUMA
BAE Systems Hawk: HAWK
Basler BT-67: DC3T
Beechcraft 1900: B190
Beechcraft C-12 Huron: C12
Beechcraft King Air: BE9L
Beechcraft Super King Air: B350 BE20
Beechcraft T-6 Texan II: TEX2
Bell 206: B06
Bell 407: B407
Bell 412: B412
Bell 429 GlobalRanger: B429
Bell Boeing V-22 Osprey: V22
Boeing 707: B703
Boeing 737 AEW&C: E737
Boeing 737 Classic: B733 B734
Boeing 737 MAX: B38M
Boeing 737 Next Generation: B737 B738 B739
Boeing 747-400: B744
Boeing 747-8: B748
Boeing 757: B752
Boeing 767: B762 B763
Boeing 777: B772 B77W
Boeing 787 Dreamliner: B788 B789
Boeing AH-64 Apache: H64
Boeing B-52 Stratofortress: B52
Boeing C-135 Stratolifter: C135
Boeing C-17 Globemaster III: C17
Boeing CH-47 Chinook: H47
Boeing E-3 Sentry: E3 E3CF E3TF
Boeing E-6 Mercury: E6
Boeing F/A-18E/F Super Hornet: F18S
Boeing KC-135 Stratotanker: K35E K35R
Boeing KC-46 Pegasus: KC46
Boeing P-8 Poseidon: P8
Boeing RC-135: R135
Bombardier CRJ100/200: CRJ2
Bombardier Challenger 600 series: CL60
Bombardier Global 7500: GL7T
Bombardier Global Express: GL5T GLEX
British Aerospace 125: H25B
British Aerospace 146: B461 B462
British Aerospace Jetstream: JS32
CASA C-212 Aviocar: C212
CASA/IPTN CN-235: CN35
Canadair CL-415: CL2T
Cessna 172: C172
Cessna 182 Skylane: C182
Cessna 208 Caravan: C208
Cessna Citation II: C550
Cessna Citation Sovereign: C680
Cessna Citation V: C560
Cessna CitationJet/M2: C525
Daher TBM: TBM7 TBM8 TBM9
Dassault Falcon 2000: F2TH
Dassault Falcon 50: FA50
Dassault Falcon 6X: FA6X
Dassault Falcon 7X: FA7X
Dassault Falcon 8X: FA8X
Dassault Falcon 900: F900
Dassault Mirage 2000: MIR2
Dassault Mirage F1: MRF1
Dassault Rafale: RFAL
Dassault/Dornier Alpha Jet: AJET
De Havilland Canada DHC-6 Twin Otter: DHC6
De Havilland Canada Dash 8: DH8A DH8B DH8C DH8D
Diamond DA40 Diamond Star: DA40
Diamond DA42 Twin Star: DA42
Dornier 228: D228
Dornier 328: D328
EADS CASA C-295: C295
Embraer C-390 Millennium: C390 E390
Embraer E-Jet family: E170 E190 E75L
Embraer EMB 120 Brasilia: E120
Embraer EMB 312 Tucano: TUCA
Embraer EMB 314 Super Tucano: E314
Embraer ERJ family: E135 E145
Embraer Legacy 600: E35L
Eurocopter AS332 Super Puma: AS32
Eurocopter AS350 Écureuil: AS50 H125
Eurocopter AS365 Dauphin: AS65
Eurocopter EC120 Colibri: EC20
Eurocopter EC130: EC30
Eurocopter EC135: EC35
Eurocopter EC145: EC45
Eurocopter EC225 Super Puma: EC25
Eurofighter Typhoon: EUFI
Fairchild Dornier 328JET: J328
Fairchild Republic A-10 Thunderbolt II: A10
Fairchild Swearingen Metroliner: SW4
General Atomics MQ-9 Reaper: Q9
General Dynamics F-16 Fighting Falcon: F16
Grob G 115: G115
Grob G 120: G120
Grob G 120TP: G12T
Grumman A-6 Intruder: A6
Grumman C-2 Greyhound: C2
Grumman S-2 Tracker: S2
Gulfstream G500/G600: GA5C GA6C
Gulfstream G650/G700/G800: GLF6
Gulfstream III: GLF3
Gulfstream IV: GLF4
Gulfstream V: GLF5
Harbin Y-12: Y12
Hawker 400: BE40
IAI Kfir: KFIR
Ilyushin Il-18: IL18
Ilyushin Il-62: IL62
Ilyushin Il-76: IL76
Ilyushin Il-96: IL96
Kaman K-MAX: KMAX
Kawasaki C-2: KC2
Kawasaki P-1: P1
Learjet 35: LJ35
Learjet 45: LJ45
Learjet 60: LJ60
Let L-410 Turbolet: L410
Lockheed C-130 Hercules: C130
Lockheed C-5 Galaxy: C5 C5M
Lockheed Martin C-130J Super Hercules: C30J
Lockheed Martin F-22 Raptor: F22
Lockheed Martin F-35 Lightning II: F35
Lockheed P-3 Orion: P3
Lockheed U-2: U2
Martin B-57 Canberra: WB57
McDonnell Douglas F-15 Eagle: F15
McDonnell Douglas F/A-18 Hornet: F18H
McDonnell Douglas KC-10 Extender: DC10
Mikoyan MiG-29: MG29
Mil Mi-17: MI17
Mil Mi-24: MI24
Mil Mi-26: MI26
Mil Mi-28: MI28
Mil Mi-8: MI8
NHIndustries NH90: NH90
North American T-6 Texan: T6
Northrop Grumman B-2 Spirit: B2
Northrop Grumman E-2 Hawkeye: E2
Northrop Grumman RQ-4 Global Hawk: Q4
Northrop T-38 Talon: T38
PZL M28 Skytruck: M28
PZL W-3 Sokół: W3
Panavia Tornado: TOR
Partenavia P.68: P68
Piaggio P.180 Avanti: P180
Pilatus PC-12: PC12 U28A
Pilatus PC-21: PC21
Pilatus PC-24: PC24
Pilatus PC-6 Porter: PC6T
Pilatus PC-7: PC7
Pilatus PC-9: PC9
Piper PA-46: P46T
Rockwell B-1 Lancer: B1
Saab 2000: SB20
Saab 340: SF34
Saab JAS 39 Gripen: SB39
Sikorsky CH-53 Sea Stallion: H53
Sikorsky CH-53E Super Stallion: H53S
Sikorsky S-76: S76
Sikorsky S-92: S92
Sikorsky SH-3 Sea King: S61
Sikorsky UH-60 Black Hawk: H60
Sukhoi Su-24: SU24
Sukhoi Su-25: SU25
Sukhoi Su-27: SU27
Sukhoi Su-30: SU30
Sukhoi Superjet 100: SU95
Transall C-160: C160
Tupolev Tu-134: T134
Tupolev Tu-154: T154
Tupolev Tu-160: T160
Tupolev Tu-204: T204
Tupolev Tu-22M: T22M
Tupolev Tu-95: TU95
Westland Lynx: LYNX
Xi'an Y-20: Y20
Yakovlev Yak-40: YK40
Yakovlev Yak-42: YK42`;
const TYPES = new Map(KINDS.trim().split('\n').flatMap(l => { const [name, codes] = l.split(': '); return codes.split(' ').map(c => [c, name]); }));
/** "K35R" in words: "Boeing KC-135 Stratotanker". The US flies its 767s as KC-46 tankers; the feeds use one code for both. */
export const typeName = (code, nation) => TYPES.get(code === 'B762' && nation === 'US' ? 'KC46' : code) || code || '';

/** An aircraft's type in words. `model` is its military type name, because a bare "Boeing 737" looks like an airliner. */
export const airType = x => x.model || typeName(x.type, x.country);
/** Whose aircraft it is, where that is not plainly the armed forces. */
export const whose = x => x.role ? `${x.role[0].toUpperCase()}${x.role.slice(1)} aircraft` : x.maybe ? 'Probably military' : '';

const SHIPS = new Set(['carrier', 'amphib', 'surface', 'support', 'ship', 'mine', 'patrol', 'sub']);
const isAir = x => x.kind === 'air' || x.live && x.layer !== 'ship', isShip = x => SHIPS.has(x.kind) || x.live && x.layer === 'ship';
/** Which article shows this item, and whether it is about this very ship or only its class or type. */
export function articleOf(x, list = {}) {
  if (isAir(x)) return TYPES.has(x.type) ? {title: typeName(x.type, x.country), own: false} : null;
  if (!isShip(x)) return null;
  const own = x.article || list[x.id] || (x.country === 'US' && /^(USS|USNS|USCGC) /.test(x.name) && /^[A-Z]+-\d+$/.test(x.hull || '') ? `${x.name} (${x.hull})` : null);
  if (own) return {title: own, own: true};
  return /^[^,()]+-class [a-z -]+$/i.test(x.type || '') ? {title: x.type, own: false} : null;
}

const API = 'https://en.wikipedia.org/w/api.php?', found = new Map();
let ships = null;
const ask = async q => { const r = await fetch(API + new URLSearchParams({action: 'query', format: 'json', formatversion: 2, origin: '*', ...q}), {signal: AbortSignal.timeout(12000)}); if (!r.ok) throw new Error(r.status); return (await r.json()).query?.pages?.[0]; };
/** Wikipedia gives names as HTML. Only the words are kept. */
export const words = html => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
/** A picture's address, photographer and license, or null when any of them is missing or it is a drawing. */
export function usable(info, plain = words) {
  const m = info?.extmetadata || {}, license = m.LicenseShortName?.value, by = plain(m.Artist?.value).slice(0, 240);
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(info?.thumburl) || !/^image\/jpeg$/.test(info.mime) || !license || !/^(CC|Public domain|PD|OGL|GODL|KOGL|FAL|Attribution)/i.test(license) || !by && !/^(Public domain|PD|CC0)/i.test(license)) return null;
  return {src: info.thumburl, w: info.thumbwidth, h: info.thumbheight, by, license, page: info.descriptionurl};
}
async function look(title) {
  const p = await ask({titles: title, redirects: 1, prop: 'pageimages', piprop: 'name', pilicense: 'free'}); if (!p?.pageimage) return null;
  return usable((await ask({titles: 'File:' + p.pageimage, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', iiurlwidth: 640}))?.imageinfo?.[0]);
}
// A title that failed, for example because Wikipedia is busy, is not asked again for 10 minutes, however often the page redraws.
const get = title => { if (!found.has(title)) { const job = {done: false, pic: null}; job.wait = look(title).then(p => { job.pic = p; job.done = true; }, () => { job.done = true; setTimeout(() => found.delete(title), 10 * 6e4); }); found.set(title, job); } return found.get(title); };
function fill(box, a, x, pic) {
  const what = a.own ? x.name : a.title;
  box.replaceChildren(el('img', {src: pic.src, width: pic.w, height: pic.h, alt: a.own ? `Photo of ${x.name}` : `Photo of ${/-class /.test(what) ? 'a' : 'the'} ${what}, not this one`, class: 'photo', referrerpolicy: 'no-referrer', onerror: () => box.remove()}),
    el('figcaption', {class: 'small dim'}, a.own ? '' : isAir(x) ? `Another ${a.title}, not this aircraft. ` : 'Another ship of this class. ', 'Photo: ', link(pic.page, [pic.by, pic.license].filter(Boolean).join(', '))));
}
/** The picture's space is kept free while it loads, so nothing below it moves. No picture, no space. */
export function photo(x) {
  if (navigator.onLine === false || !(isAir(x) ? TYPES.has(x.type) : isShip(x))) return null;
  const box = el('figure', {class: 'shot wide'}, el('div', {class: 'photo'})); let gone = false;
  const show = () => { const a = articleOf(x, ships || {}), j = a && get(a.title), put = pic => { if (pic) fill(box, a, x, pic); else { gone = true; box.remove(); } }; if (!j || j.done) put(j?.pic); else j.wait.then(() => put(j.pic)); };
  if (ships || isAir(x)) show(); else opt('roster/ship-articles.json', true, true).then(f => { ships = f?.articles || {}; show(); });
  return gone ? null : box;
}
