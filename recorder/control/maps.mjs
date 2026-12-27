// The wars whose areas of control are read from a map picture on Wikimedia Commons that volunteers keep up to date.
// `view` is where the picture's edges lie: [west, east, north, south]. It was fitted to the country's outline, and every reading checks it again.
// `check` is the outline to compare with, where the picture shows more than `outline`.
// `since` leaves out older versions that marked a side only with dots, which would read as no ground held.
// `until` pins a map whose fit can't be checked by outline: a newer version is reported, not read, until someone fits it.
// `colors` is [side, red, green, blue], or by hue for maps with hills shaded in (see raster.mjs). Side null is a color for everything outside the war; `true` at the end marks one the legend uses too.
const OUTSIDE = [[null, 224, 224, 224], [null, 198, 236, 255]];
// The country file draws the Gaza Strip too coarsely for a map of this scale, so its border is traced from the map itself.
const GAZA = [[[[34.49, 31.595], [34.52, 31.571], [34.565, 31.541], [34.55, 31.522], [34.54, 31.515], [34.51, 31.493], [34.49, 31.476], [34.47, 31.459], [34.447, 31.439], [34.41, 31.413], [34.38, 31.387], [34.367, 31.369], [34.372, 31.338], [34.372, 31.292], [34.352, 31.264], [34.32, 31.247], [34.29, 31.238], [34.268, 31.22], [34.222, 31.324], [34.235, 31.336], [34.327, 31.421], [34.397, 31.488], [34.443, 31.542], [34.47, 31.574], [34.49, 31.595]]]];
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
  {
    // One picture for Mali, Burkina Faso and the west of Niger. Niger is cut off at the edge, so only the first two are read.
    id: 'sahel', file: 'MaliWar.svg', outline: ['Mali', 'Burkina Faso'], area: ['MLI', 'BFA'], step: 0.04, speck: 20, check: ['Mali', 'Burkina Faso', 'Niger'], view: [-12.585, 4.773, 25.477, 9.683], fits: 0.94,
    attacker: 'JNIM', defender: 'GOV', note: 'Shares are of Mali and Burkina Faso together.',
    sides: { GOV: { name: 'Armies of Mali and Burkina Faso, and allies' }, JNIM: { name: 'JNIM (al-Qaeda)' }, FLA: { name: 'Azawad Liberation Front' }, IS: { name: 'Islamic State in the Greater Sahara' }, PLATFORM: { name: 'Pro-government militias' } },
    colors: [['GOV', 255, 170, 170], ['JNIM', 255, 255, 246], ['FLA', 170, 255, 170], ['IS', 180, 178, 174], ['PLATFORM', 255, 238, 170], [null, 225, 225, 225]],
  },
  {
    id: 'gaza', file: 'October 2023 Gaza\u2212Israel conflict.svg', outline: GAZA, area: ['PSE'], step: 0.004, view: [34.1771, 34.8163, 31.6656, 31.1877], fits: 0.78, since: '2026-04-28',
    attacker: 'ISRAEL', defender: 'PALESTINIAN', note: 'Shares are of the Gaza Strip. The line has moved further in since this map: Israel spoke of 60% in July 2026 and news reports in December of 70%.',
    sides: { PALESTINIAN: { name: 'Palestinian side' }, ISRAEL: { name: 'Israel' } },
    colors: [['PALESTINIAN', 'hue', 350, 15, 0.15, 0.45], ['ISRAEL', 'hue', 215, 245, 0.12, 0.45], [null, 'hue', 40, 205, 0.1]],
  },
];
