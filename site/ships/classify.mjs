// Decides whether a ship heard on AIS is a military or government vessel, and says why.
// AIS is typed in by the crew, so this is "says it is", never proof. Shared by the map and the recorder.

const NAME_NAVY = /\bWAR ?SHIP|\bNAVY\b|\bNAVAL (VESSEL|SHIP|UNIT|AUXILIARY)\b|^USS |^US[ _]?NAVY/;
const NAME_GOV = /^(US|U\.S\.)[ _]?(GOV|GOVT|GOVERNMENT)\b|^US_GOVT|\bGOV(T|ERNMENT)?[ _](VSL|VESSEL)\b/;
const NAME_SUPPORT = /^(USNS|RFA) /;
const NAME_COASTGUARD = /^(USCGC?|CGC|CG|KV|KBV)( \S|\d)|\bCOAST ?GUARD\b/;
// Prefixes navies use but private owners also like, so they count only when the ship type doesn't say otherwise.
const NAME_WEAK = /^(HMS|HMCS|HMAS|HMNZS|HNLMS|ZRMS|HDMS|KNM|HNOMS|FGS|FNS|HSWMS|ORP|NRP|ESPS|ITS|TCG|BNS|JS|JDS|ROKS|INS|PNS|KRI|KD|BRP|RSS|HTMS|SAS|LE|FS|ROS|BAP|ARA|ARC) \S/;
// Numbers nobody was given: a country code, then one digit six times. Real warships use them too, so alone they prove nothing.
const MADE_UP = /^\d{3}(\d)\1{5}$/;
const TOWING = (t) => t === 31 || t === 32;
const CIVIL_TYPE = (t) => (t >= 30 && t <= 34) || t === 36 || t === 37 || t === 52 || (t >= 60 && t <= 89);

export function classify({ mmsi, name = '', type = 0, length = 0 }) {
  const n = name.toUpperCase().trim(), id = String(mmsi).padStart(9, '0');
  if (!/^[2-7]\d{8}$/.test(id)) return null; // buoys, beacons, shore stations and invalid numbers
  if (NAME_COASTGUARD.test(n)) return { category: 'coastguard', basis: 'Its broadcast name is a coast guard name' };
  if (NAME_SUPPORT.test(n)) return { category: 'support', basis: 'Its broadcast name has a naval support ship prefix' };
  if (NAME_NAVY.test(n) && TOWING(type) && MADE_UP.test(id)) return { category: 'doubtful', basis: 'Its broadcast name says warship, but it also says it is a towing vessel and its radio number looks made up. It may not be a warship.' };
  if (NAME_NAVY.test(n) && type !== 36 && type !== 37) return { category: 'navy', basis: 'Its broadcast name says warship or navy' };
  if (NAME_GOV.test(n)) return { category: 'government', basis: 'Its broadcast name says government vessel, a name US warships often use' };
  // US numbers starting 338 are mostly private boats, and some set the military type by mistake.
  if (type === 35 && id.startsWith('338') && !(length >= 30)) return null;
  if (/^(POLICE|POLITI|POLIZEI)\b/.test(n)) return null;
  if (NAME_WEAK.test(n) && !CIVIL_TYPE(type) && type !== 0) return { category: 'navy', basis: 'Its broadcast name has a navy prefix' };
  // The crew chose this type. Some fishery, research and training ships use it too, so it is not called navy.
  if (type === 35) return { category: 'military', basis: 'It broadcasts the military ship type' };
  return null;
}

// AISHub's terms allow showing ships but not passing positions on; aisstream publishes no terms.
// Only these may be written to files other people can download.
export const mayStore = (source = '') => /^(station|udp|http|mmsi)(:|$)/.test(source) || ['kystverket', 'barentswatch', 'digitraffic'].includes(source);

// Name searches that find ships whose type is wrong or missing. Each search matches the start of a name, worldwide.
export const NAME_SEARCHES = ['US WARSHIP', 'US GOV', 'US_GOV', 'US NAVY', 'USS ', 'USNS', 'USCGC', 'WARSHIP', 'NATO', 'COALITION', 'FRENCH WARSHIP', 'BRITISH WARSHIP',
  'SPANISH WARSHIP', 'ITALIAN', 'GERMAN WARSHIP', 'NAVAL', 'NAVY', 'RUSSIAN', 'CHINESE', 'TURKISH', 'PHIL NAVY', 'RMN WARSHIP', 'INDIAN', 'HMS ', 'RFA ', 'HMCS', 'HMAS', 'HNLMS', 'KNM', 'JS ', 'ROKS'];
