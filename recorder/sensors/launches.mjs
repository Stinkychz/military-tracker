// Government and secret satellite launches, past week and next two (Launch Library 2; 15 requests an hour without a key).
import { getJson } from '../lib/http.mjs';

export const source = 'The Space Devs, Launch Library 2';
export const url = 'https://thespacedevs.com/llapi';

export function parse(j) {
  return (j.results || []).filter((l) => l.mission?.type === 'Government/Top Secret' && Number.isFinite(Date.parse(l.net))).map((l) => {
    const lat = Number(l.pad?.latitude), lon = Number(l.pad?.longitude), pos = l.pad?.latitude != null && Number.isFinite(lat) && Number.isFinite(lon);
    return {
      id: `launch-${l.id}`, kind: 'launch', situation: null, supports: false,
      label: l.name, value: l.status?.name || 'status not given', normal: 'not measured',
      lat: pos ? lat : null, lon: pos ? lon : null, radiusKm: 5, place: l.pad?.location?.name || '',
      time: new Date(l.net).toISOString(), precision: l.net_precision?.name || '', operator: l.launch_service_provider?.name || '', source, url,
      falseAlarms: 'Launches are planned months ahead, so one on its own says little about a current crisis. Payload names with a question mark are guesses by the source.',
    };
  });
}

export async function read({ now }) {
  const d = (n) => new Date((now + n * 86400) * 1000).toISOString().slice(0, 19) + 'Z';
  const j = await getJson(`https://ll.thespacedevs.com/2.2.0/launch/?net__gte=${d(-7)}&net__lte=${d(14)}&limit=100`);
  if (!Array.isArray(j.results)) throw new Error('unexpected launch list');
  return { signals: parse(j), dataTime: now };
}
