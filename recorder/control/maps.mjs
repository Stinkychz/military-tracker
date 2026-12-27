// The wars whose areas of control are read from a map picture on Wikimedia Commons that volunteers keep up to date.
// `view` is where the picture's edges lie: [west, east, north, south]. It was fitted to the country's outline, and every reading checks it again.
// `since` leaves out older versions that marked a side only with dots, which would read as no ground held.
// `until` pins a map whose fit can't be checked by outline: a newer version is reported, not read, until someone fits it.
// `colors` is [side, red, green, blue], or by hue for maps with hills shaded in (see raster.mjs). Side null is a color for everything outside the war; `true` at the end marks one the legend uses too.
const OUTSIDE = [[null, 224, 224, 224], [null, 198, 236, 255]];
export const MAPS = [
  {
    id: 'sudan', file: 'War in Sudan (2023).svg', outline: 'Sudan', area: ['SDN'], step: 0.03, view: [21.453, 38.977, 23.292, 8.422], fits: 0.96, since: '2023-10-15',
    attacker: 'RSF', defender: 'SAF',
    sides: { SAF: { name: 'Sudanese army and allies' }, RSF: { name: 'Rapid Support Forces' }, SPLMN: { name: 'SPLM-N (al-Hilu)' }, RSF_SPLMN: { name: 'RSF and SPLM-N (al-Hilu) together' }, SLM: { name: 'Sudan Liberation Movement (al-Nur)' } },
    colors: [['SAF', 255, 204, 204], ['RSF', 127, 166, 166], ['RSF_SPLMN', 255, 174, 112], ['SPLMN', 227, 217, 117], ['SLM', 128, 0, 51], ...OUTSIDE],
  },
  {
    id: 'yemen-saudi', file: 'Yemeni Civil War.svg', outline: 'Yemen', area: ['YEM'], step: 0.02, view: [41.805, 54.688, 19.5, 11.383], fits: 0.97,
    attacker: 'HOUTHI', defender: 'GOV',
    sides: { GOV: { name: 'Government side (Presidential Leadership Council)' }, HOUTHI: { name: 'Houthis' }, AQAP: { name: 'Al-Qaeda in the Arabian Peninsula' } },
    colors: [['GOV', 255, 204, 204], ['HOUTHI', 127, 166, 166], ['AQAP', 255, 255, 255], ...OUTSIDE],
  },
  {
    id: 'myanmar', file: 'Myanmar civil war simplified.svg', outline: 'Myanmar', area: ['MMR'], step: 0.02, view: [92.172, 101.18, 28.539, 9.664], fits: 0.92,
    attacker: 'NUG', defender: 'JUNTA',
    sides: { JUNTA: { name: 'Military government and allies' }, NUG: { name: 'National Unity Government and allied groups' }, NEUTRAL: { name: 'Neutral ethnic armed groups' } },
    colors: [['JUNTA', 255, 170, 170], ['NUG', 202, 231, 196], ['NEUTRAL', 255, 238, 170], ['contested', 255, 255, 255, true], [null, 224, 224, 224], [null, 175, 198, 233]],
  },
  {
    id: 'south-sudan', file: 'Southern Sudan Civil War.svg', outline: 'S. Sudan', area: ['SSD'], step: 0.02, view: [23.188, 36.328, 12.714, 3.172], fits: 0.93,
    attacker: 'SPLMIO', defender: 'GOV',
    sides: { GOV: { name: 'Government of South Sudan and allies' }, SPLMIO: { name: 'SPLM-IO opposition and allies' } },
    colors: [['GOV', 255, 204, 204], ['SPLMIO', 204, 255, 204], [null, 240, 223, 153], [null, 179, 215, 223], ...OUTSIDE], // Kafia Kingi and Abyei are disputed with Sudan
  },
  {
    id: 'somalia', file: 'Map of the Somali Civil War.svg', outline: ['Somalia', 'Somaliland'], area: ['SOM'], step: 0.025, view: [40.453, 51.906, 12.422, -2.086], fits: 0.96,
    attacker: 'SHABAAB', defender: 'GOV',
    sides: { GOV: { name: 'Federal government and allies' }, SHABAAB: { name: 'Al-Shabaab' }, PUNTLAND: { name: 'Puntland' }, SOMALILAND: { name: 'Somaliland' }, JUBALAND: { name: 'Jubaland' } },
    colors: [['GOV', 253, 202, 202], ['SHABAAB', 178, 177, 172], ['PUNTLAND', 238, 185, 238], ['SOMALILAND', 224, 215, 116], ['JUBALAND', 121, 212, 123], [null, 224, 224, 224], [null, 200, 235, 255]],
  },
  {
    id: 'syria', file: 'Syrian Civil War map.svg', outline: 'Syria', area: ['SYR'], step: 0.02, view: [34.883, 42.711, 37.594, 32], fits: 0.96,
    attacker: 'DRUZE', defender: 'GOV',
    sides: { GOV: { name: 'Syrian government' }, DRUZE: { name: 'Druze forces in Suwayda' }, ISRAEL: { name: 'Israel' } },
    colors: [['GOV', 202, 231, 196], ['DRUZE', 229, 165, 229], ['ISRAEL', 132, 138, 204], ...OUTSIDE],
  },
  {
    // Covers only the south. The rest of the country is not contested by Israel's ground forces, so it counts as Lebanon's.
    id: 'lebanon', file: '2026 Lebanon War Map.svg', outline: 'Lebanon', area: ['LBN'], step: 0.01, view: [34.911, 36.055, 33.614, 32.645], fits: 0.9, rest: 'LEBANON',
    attacker: 'ISRAEL', defender: 'LEBANON',
    sides: { LEBANON: { name: 'Lebanon (army and Hezbollah areas together)' }, ISRAEL: { name: 'Israel' } },
    colors: [['LEBANON', 'hue', 340, 40, 0.3], ['ISRAEL', 'hue', 262, 320, 0.25], [null, 'hue', 60, 262, 0.1]],
  },
  {
    // Covers the Kivu provinces only, and is old. Fitted to Goma and Bukavu, because white means both Congo's side and the neighbors.
    id: 'drc', file: 'Zone-de-controle-M23.svg', outline: 'Dem. Rep. Congo', area: ['COD'], step: 0.03, view: [26.473, 30.09, 0.744, -3.951], fits: 0, until: '2025-06-01', rest: 'GOV',
    attacker: 'M23', defender: 'GOV', note: 'The newest open map is from May 2025. Fighting has moved since then, toward Uvira in the south, so this is older than the events beside it.',
    sides: { GOV: { name: 'Congolese army and allies' }, M23: { name: 'M23 and allies' } },
    colors: [['GOV', 255, 255, 255], ['M23', 249, 196, 186], [null, 156, 214, 235]],
  },
];
