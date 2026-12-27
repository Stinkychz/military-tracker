// The wars whose areas of control are read from a map picture on Wikimedia Commons that volunteers keep up to date.
// `view` is where the picture's edges lie: [west, east, north, south]. It was fitted to the country's outline, and every reading checks it again.
// `colors` is [side, red, green, blue]. Side null is a color for everything outside the war; `true` at the end marks one the legend uses too.
const OUTSIDE = [[null, 224, 224, 224], [null, 198, 236, 255]];
export const MAPS = [
  {
    id: 'sudan', file: 'War in Sudan (2023).svg', outline: 'Sudan', area: ['SDN'], step: 0.03, view: [21.453, 38.977, 23.292, 8.422], fits: 0.96,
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
];
