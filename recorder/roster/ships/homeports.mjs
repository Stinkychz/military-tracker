// Turns the home port that a ship list names in plain words into the Wikipedia article of that port, so that its position can be looked up.
// Only China's and Russia's ships are missing here: their lists name a fleet, not a port.

/** country -> the words a list uses, up to the first comma -> article. '' means the words name no single port. */
const PORTS = {
  US: { 'Norfolk': 'Naval Station Norfolk', 'Little Creek': 'Joint Expeditionary Base–Little Creek', 'Pearl Harbor': 'Pearl Harbor', 'Point Loma': 'Naval Base Point Loma', 'Naval Weapons Station Earle': 'Leonardo, New Jersey', 'Key West': 'Key West', 'Port Canaveral': 'Port Canaveral', 'San Pedro': 'San Pedro, Los Angeles', 'Corona del Mar': 'Corona del Mar, Newport Beach', 'Naval Air Station Joint Reserve Base New Orleans': 'Naval Air Station Joint Reserve Base New Orleans', 'Santa Rita': 'Apra Harbor', 'Apra Harbor': 'Apra Harbor', 'Rota': 'Naval Station Rota', 'Manama': 'Naval Support Activity Bahrain', 'Sasebo': 'United States Fleet Activities Sasebo', 'Yokosuka': 'United States Fleet Activities Yokosuka', 'Diego Garcia': 'Diego Garcia', 'Guantanamo Bay': 'Guantanamo Bay Naval Base', 'Kings Bay': 'Naval Submarine Base Kings Bay', 'Everett': 'Naval Station Everett', 'Galveston': 'Galveston, Texas', 'Charleston': 'Charleston, South Carolina', 'Pensacola': 'Pensacola, Florida', 'Rockland': 'Rockland, Maine', 'Galliano': 'Galliano, Louisiana', 'Atlantic Beach': 'Atlantic Beach, North Carolina', 'Boston': 'Coast Guard Base Boston', 'Woods Hole': 'Woods Hole, Massachusetts', 'St. Petersburg': 'St. Petersburg, Florida', 'South Padre Island': 'Port Isabel, Texas', 'Integrated Support Command Alameda': 'Coast Guard Island', 'Alameda': 'Coast Guard Island', 'Honolulu': 'Honolulu', 'USCG Base Honolulu': 'Honolulu', 'San Juan': 'San Juan, Puerto Rico', 'Port of Miami': 'PortMiami', 'Port of Vermilion': 'Abbeville, Louisiana', 'Santa Barbara Harbor': 'Santa Barbara, California', 'San Diego': 'San Diego', 'Seattle': 'Seattle', 'San Francisco': 'San Francisco', 'Houston': 'Houston', 'New Orleans': 'New Orleans', 'Philadelphia': 'Philadelphia', 'Cleveland': 'Cleveland', 'St. Louis': 'St. Louis', 'Miami': 'Miami', 'Detroit': 'Detroit' },
  GB: { 'Portsmouth': 'HMNB Portsmouth', 'Devonport': 'HMNB Devonport', 'Clyde': 'HMNB Clyde', 'Marchwood Military Port': 'Marchwood Military Port', 'Falmouth': 'Falmouth Docks', 'Gibraltar': 'Gibraltar' },
  FR: { 'Toulon': 'Toulon', 'Brest': 'Brest, France', 'Port des Galets': 'Le Port, Réunion', 'Réunion': 'Le Port, Réunion', 'Tahiti': 'Papeete', 'Fort de France': 'Fort-de-France', 'Nouméa': 'Nouméa' },
  DE: { 'Wilhelmshaven': 'Wilhelmshaven', 'Kiel': 'Kiel', 'Warnemünde': 'Warnemünde', 'Rostock': 'Rostock', 'Eckernförde': 'Eckernförde' },
  IT: { 'La Spezia': 'La Spezia', 'Taranto': 'Taranto', 'Brindisi': 'Brindisi', 'La Maddalena': 'La Maddalena' },
  ES: { 'Cartagena': 'Cartagena, Spain', 'Rota': 'Naval Station Rota', 'Ferrol': 'Ferrol', 'Cádiz': 'Cádiz', 'Malaga': 'Málaga', 'Ceuta': 'Ceuta', 'Melilla': 'Melilla', 'Tui': 'Tui, Pontevedra', 'San Fernando': 'San Fernando, Spain' },
  CA: { 'Atlantic': 'CFB Halifax', 'Pacific': 'CFB Esquimalt', "St. John's": "St. John's, Newfoundland and Labrador", 'Dartmouth': 'Dartmouth, Nova Scotia', 'Dartmouth (Halifax) Nova Scotia': 'Dartmouth, Nova Scotia', 'Patricia Bay': 'Patricia Bay', 'Quebec': 'Quebec City', 'IRB Station Quebec': 'Quebec City', 'Victoria': 'Victoria, British Columbia', 'Prescott': 'Prescott, Ontario', 'Parry Sound': 'Parry Sound, Ontario', 'Charlottetown': 'Charlottetown', 'Burlington': 'Burlington, Ontario', 'Sorel-Tracy': 'Sorel-Tracy' },
  JP: { 'Yokosuka': 'United States Fleet Activities Yokosuka', 'Kure': 'Kure', 'Sasebo': 'United States Fleet Activities Sasebo', 'Maizuru': 'Maizuru', 'Ominato': 'Ōminato Guard District' },
  KR: { 'Busan': 'Busan Naval Base' },
  TW: { 'Zuoying': 'Zuoying Naval Base', 'Tsoying': 'Zuoying Naval Base', 'Kaohsiung': 'Kaohsiung' },
  AU: { 'Fleet Base West': 'HMAS Stirling', 'HMAS Coonawarra': 'HMAS Coonawarra', 'Sydney': 'Fleet Base East' },
  NZ: { 'New Plymouth': '' },
  ID: { 'Surabaya': 'Surabaya', 'Ujung Koarmada II': 'Surabaya', 'Sorong': 'Sorong', 'Ratai Bay': 'Lampung Bay', 'Tanjungpinang': 'Tanjungpinang', 'Tanjung Priok': 'Port of Tanjung Priok' },
  SG: { 'Changi': 'Changi Naval Base', 'Tuas': 'Tuas Naval Base' },
  MY: { 'Sepanggar': 'Sepanggar' },
  VN: { 'Cam Ranh': 'Cam Ranh Base', 'Nha Trang': 'Nha Trang' },
  TH: { 'Sattahip': 'Sattahip Naval Base', 'Chonburi': 'Chonburi' },
  PH: { 'Subic': 'Subic Bay', 'Subic Bay Freeport Zone': 'Subic Bay' },
  IN: { 'Kochi': 'INS Venduruthy', 'Vishakhapatnam': 'Visakhapatnam', 'Chennai': 'Chennai' },
  PK: { 'Karachi': 'Port of Karachi', 'Karachi Naval Dockyard': 'Port of Karachi' },
  BD: { 'Chittagong': 'Chittagong', 'Chattogram': 'Chittagong', 'RRB': 'Chittagong', 'Khulna': 'Khulna', 'Mongla': 'Port of Mongla' },
  LK: { 'SLN Dockyard': 'Trincomalee' },
  IR: { 'Bandar Abbas': 'Bandar Abbas' },
  SA: { 'King Faisal': 'Jeddah' },
  DZ: { 'Mers El Kébir': 'Mers El Kébir' },
  MA: { 'Ksar es-Seghir': 'Ksar es-Seghir' },
  ZA: { "Simon's Town": "Naval Base Simon's Town" },
  GR: { 'Salamis': 'Salamis Naval Base' },
  NL: { 'Den Helder': 'Nieuwe Haven Naval Base', 'Nieuwe Haven': 'Nieuwe Haven Naval Base' },
  BE: { 'Zeebrugge': 'Zeebrugge' },
  IE: { 'Haulbowline': 'Haulbowline' },
  NO: { 'Haakonsvern': 'Haakonsvern Naval Base' },
  SE: { 'Karlskrona': 'Karlskrona', 'Berga': 'Muskö' },
  DK: { 'Korsør': 'Korsør', 'Frederikshavn': 'Frederikshavn' },
  FI: { 'Upinniemi': 'Upinniemi' },
  EE: { 'Tallinn': 'Tallinn' },
  PL: { 'Oksywie': 'Oksywie' },
  HR: { 'Lora': 'Split, Croatia' },
  SI: { 'Port of Koper': 'Port of Koper' },
  RO: { 'Constanța': 'Constanța' },
  MT: { 'Hay Wharf': 'Floriana' },
  BR: { 'Rio de Janeiro': 'Rio de Janeiro', 'Niterói': 'Niterói' },
  AR: { 'Puerto Belgrano': 'Punta Alta', 'Ushuaia': 'Ushuaia', 'Mar del Plata': 'Mar del Plata', 'Buenos Aires': 'Buenos Aires' },
  CL: { 'Valparaíso': 'Valparaíso', 'Valparaiso': 'Valparaíso' },
  PE: { 'Callao': 'Callao' },
  EC: { 'Guayaquil': 'Guayaquil' },
  UA: { 'Indefinitely based in the United Kingdom due to the Montreux Conventio': '' },
  MX: { 'Acapulco': 'Acapulco', 'Manzanillo': 'Manzanillo, Colima' },
  DO: { 'Santo Domingo': 'Santo Domingo' },
};
const STATES = Object.fromEntries('AL Alabama|AK Alaska|CA California|CT Connecticut|FL Florida|GA Georgia|HI Hawaii|IA Iowa|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|NH New Hampshire|NJ New Jersey|NY New York|NC North Carolina|OH Ohio|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|TN Tennessee|TX Texas|VA Virginia|WA Washington|WI Wisconsin'.split('|').map((s) => [s.slice(0, 2), s.slice(3)]));

/** Article of the port named, '' when the words name no single port the ship can be based at, null when they are not in the table. */
export function portArticle(country, text) {
  // "until 2024" and "former" name a port the ship has left.
  if (!text) return null;
  if (/\((?:until|former|\d{4}\s*[–-]\s*\d{4}|\d{4}s)|\/|\?/i.test(text)) return '';
  const own = PORTS[country] || {}, parts = text.replace(/,?\s*U\.?S\.?A?\.?$/, '').split(',').map((s) => s.trim());
  const head = parts[0], short = head.replace(/^(?:CCG (?:Base|Station)|CCG|Coast Guard (?:Station|Base)|JMSDF)\s+/i, ''), place = short.replace(/\s+Naval (?:Base|Dockyard)$/i, '').replace(/^Naval Base\s+/i, '');
  for (const k of [head, short, place]) if (Object.hasOwn(own, k)) return own[k];
  if (country !== 'US') return null;
  if (/^Naval (?:Station|Base|Air Station)/.test(head)) return head.replace(/ in .*$/, '');
  const state = STATES[parts.at(-1)] || parts.at(-1);
  return parts.length > 1 && Object.values(STATES).includes(state) ? `${place}, ${state}` : null;
}
