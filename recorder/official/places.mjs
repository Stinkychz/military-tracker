// The situations being watched. `main` gets a status line every run; the others only show up when something changes.
// box: [south, west, north, east], used for ship warnings. codes: flight region names used in FAA notices.
export const SITUATIONS = {
  cuba: { main: 'Cuba', countries: ['Cuba'], box: [18, -86, 27, -73], codes: ['muha', 'mufh'], usStates: ['FL', 'PR', 'VI'] },
  iran: { main: 'Iran', countries: ['Iran', 'Israel', 'Iraq', 'Lebanon', 'Kuwait', 'Bahrain', 'Qatar', 'United Arab Emirates', 'Jordan', 'Saudi Arabia', 'Oman'], box: [21, 31, 38, 62], codes: ['tehran', 'baghdad', 'oiix', 'orbb', 'oejd', 'okac', 'obbb', 'omae', 'llll', 'olbb', 'ojac', 'persian', 'gulf of oman'], usStates: [] },
  taiwan: { main: 'Taiwan', countries: ['Taiwan', 'China'], box: [18, 114, 30, 127], codes: ['taipei', 'rcaa'], usStates: ['GU'] },
  baltic: { main: 'Lithuania', countries: ['Lithuania', 'Latvia', 'Estonia', 'Poland'], box: [53, 13, 61, 31], codes: ['eyvl', 'evrr', 'eett', 'epww', 'vilnius', 'riga', 'tallinn', 'warsaw'], usStates: [] },
};
// Middle of each country, only to place its record on the map.
export const CENTRE = {
  Cuba: [21.8, -79.5], Iran: [32.4, 53.7], Israel: [31.4, 35], Iraq: [33.2, 43.7], Lebanon: [33.9, 35.9], Kuwait: [29.3, 47.5], Bahrain: [26.05, 50.55],
  Qatar: [25.3, 51.2], 'United Arab Emirates': [24, 54], Jordan: [31.2, 36.8], 'Saudi Arabia': [24, 45], Oman: [21, 57], Taiwan: [23.7, 121],
  China: [35, 104], Lithuania: [55.2, 23.9], Latvia: [56.9, 24.9], Estonia: [58.7, 25.5], Poland: [52.1, 19.4],
};
export const situationOf = (country) => Object.keys(SITUATIONS).find((s) => SITUATIONS[s].countries.includes(country)) || null;
export const allCountries = Object.values(SITUATIONS).flatMap((s) => s.countries);
