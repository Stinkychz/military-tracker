// The names UCDP and the siren list use, matched to the region ids in recorder/europe/regions.json.
import fs from 'node:fs';
export const REGIONS = JSON.parse(fs.readFileSync(new URL('../europe/regions.json', import.meta.url), 'utf8')).map((r) => ({ ...r, plainName: r.name, name: { 'UA-30': 'Kyiv city', 'UA-32': 'Kyiv region', 'UA-51': 'Odesa', 'UA-43': 'Crimea', 'RU-MOS': 'Moscow city' }[r.id] || r.name }));
const SPECIAL = { 'autonomous republic of crimea': 'UA-43', 'kyiv special republican city': 'UA-30', 'kyiv city': 'UA-30', 'sevastopol city state administration': 'UA-40', kyiv: 'UA-32', kyivska: 'UA-32', odessa: 'UA-51', odesa: 'UA-51', vinnytsya: 'UA-05', zaporizhzhya: 'UA-23', zaporizka: 'UA-23', mykolayiv: 'UA-48',
  moscow: 'RU-MOW', 'moscow gorod': 'RU-MOS', 'moskva gorod': 'RU-MOS', 'saint petersburg gorod': 'RU-SPE', tverskaya: 'RU-TVE', primorskiy: 'RU-PRI', chechnya: 'RU-CE', 'north ossetia': 'RU-SE', adygea: 'RU-AD', dagestan: 'RU-DA', ingushetia: 'RU-IN', 'karachay-cherkessia': 'RU-KC', 'karachayevo-cherkessiya': 'RU-KC', 'jewish autonomous': 'RU-YEV', yakutia: 'RU-SA' };
// The siren list writes Ukrainian regions as adjectives.
const SIREN = { vinnytska: 'UA-05', volynska: 'UA-07', luhanska: 'UA-09', dnipropetrovska: 'UA-12', donetska: 'UA-14', zhytomyrska: 'UA-18', zakarpatska: 'UA-21', 'ivano-frankivska': 'UA-26', kirovohradska: 'UA-35', lvivska: 'UA-46', mykolaivska: 'UA-48', odeska: 'UA-51', poltavska: 'UA-53', rivnenska: 'UA-56', sumska: 'UA-59', ternopilska: 'UA-61', kharkivska: 'UA-63', khersonska: 'UA-65', khmelnytska: 'UA-68', cherkaska: 'UA-71', chernihivska: 'UA-74', chernivetska: 'UA-77' };
const plain = (s) => s.toLowerCase().replace(/ (oblast|krai|republic|autonomous okrug|okrug)$/, '').replace(/^republic of /, '').trim();
const byName = new Map(REGIONS.map((r) => [r.country + plain(r.name.replace(/ (Krai|Republic|Autonomous Okrug|Autonomous Region)$/, '')), r.id]));
/** Region id for a name, or null. `country` is UA or RU. */
export function regionId(name, country) {
  const n = plain(String(name || '')), id = SPECIAL[n] || (country === 'UA' ? SIREN[n] : null) || byName.get(country + n) || null;
  return id?.startsWith(country) ? id : null;
}
